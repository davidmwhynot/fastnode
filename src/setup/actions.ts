/**
 * Capability action registry — the individually-callable building blocks
 * behind Apple credential provisioning.
 *
 * `oneClickSetup` composes these in sequence for first-time setup, but each
 * action is also standalone and idempotent, so a "select → type → go" UI can
 * add ONE capability (an app extension, an App Group, an APNs key, an extra
 * cert) to an already-provisioned credential without re-running the whole
 * flow — as long as it has a live Apple session (re-auth on demand when the
 * server-side session has expired).
 *
 * Actions return portable `ProvisionArtifact`s (raw Apple bytes + ids). The
 * API layer is responsible for persisting them (Vault + apple_credential_certs
 * / credential patches) — this module stays free of any DB coupling.
 */
import type { AppleSession } from "../client/apple-session.js";
import type { AppStoreConnectClient } from "../client/index.js";
import { PortalClient } from "../client/portal.js";
import { generateRSACSR } from "../cert/csr.js";
import { bundleP12 } from "../cert/p12.js";
import { ensureAppGroup, randomPassword, createPushCert } from "./one-click.js";

// ── Shared context + result shapes ──────────────────────────────────────────

export interface ActionContext {
  session: AppleSession;
  teamId: string;
  /** The primary app bundle id the credential is for (host app). */
  bundleIdentifier: string;
  /** Human-readable app name, used for cert/profile friendly names. */
  appName: string;
  /** Password to encrypt any generated .p12. Random if omitted. */
  certPassword?: string;
  /**
   * Token-authenticated ASC REST client, when the credential has an ASC API
   * key. Some capabilities (Associated Domains, Push, SIWA) can only be
   * flipped via the ASC REST API — Apple removed their legacy portal
   * endpoints — so actions that need it throw a clear error when absent.
   */
  ascClient?: AppStoreConnectClient;
  onLog?: (m: string) => void;
}

export type ArtifactKind =
  | "apns_key"
  | "aps_production"
  | "aps_sandbox"
  | "distribution_cert"
  | "provisioning_profile"
  | "app_group"
  | "extension";

/**
 * A portable provisioning result. `base64` holds the primary blob
 * (.p8 / .p12), `secret` the secondary secret (a .p12 password, or an APNs
 * Key ID), and `ids`/`meta` any Apple-side identifiers the caller may want
 * to persist. The API layer maps each kind to its storage:
 *   apns_key / aps_* → apple_credential_certs
 *   distribution_cert → credential patch (dist/private-key/password secrets)
 *   app_group / extension → metadata / entitlements
 */
export interface ProvisionArtifact {
  kind: ArtifactKind;
  base64?: string;
  secret?: string;
  name?: string;
  ids?: Record<string, string>;
  meta?: Record<string, unknown>;
}

export interface ActionResult {
  artifacts: ProvisionArtifact[];
  warnings: string[];
  /** One-line human summary for the UI. */
  summary: string;
}

// ── Input-field descriptors (drive the "type" step of the UI) ───────────────

export interface ActionField {
  key: string;
  label: string;
  type: "text" | "bundleId" | "select" | "boolean";
  required?: boolean;
  placeholder?: string;
  help?: string;
  options?: { value: string; label: string }[];
  /** Default value the UI pre-fills. */
  default?: string | boolean;
  /**
   * When set, the UI offers the team's existing values (fetched via
   * listCapabilityInventory) as a pick-from-list-or-type-new combobox instead
   * of a bare text input. `bundleIds` → existing App IDs; `appGroups` →
   * existing App Groups.
   */
  source?: "bundleIds" | "appGroups";
  /** With `source`: several values, sent comma-separated, picked as a checklist rather than one. */
  multiple?: boolean;
}

export interface CapabilityAction {
  key: string;
  label: string;
  description: string;
  fields: ActionField[];
  run(ctx: ActionContext, params: Record<string, any>): Promise<ActionResult>;
}

// ── Helpers ─────────────────────────────────────────────────────────────────

/** Resolve an App ID's internal id by bundle identifier, creating it if absent. */
async function resolveAppIdId(
  portal: PortalClient,
  identifier: string,
  name: string,
  log: (m: string) => void
): Promise<string> {
  const appIds = await portal.listAppIds();
  const hit = appIds.find((a: any) => a.identifier === identifier);
  if (hit) return hit.appIdId;
  log(`Registering App ID ${identifier}…`);
  const created = await portal.createAppId({ identifier, name, enablePush: true });
  return created.appIdId;
}

function csv(value: unknown): string[] {
  return String(value ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Generate an App Store provisioning profile for a bundle id and return it as
 * a downloadable artifact. Shared by the standalone Provisioning Profile
 * action and the Extension action (so an extension's profile is created up
 * front and stored, never minted at build time). Assumes the App ID already
 * exists and its capabilities are enabled — the profile snapshots them.
 */
async function generateStoreProfileArtifact(
  portal: PortalClient,
  bundleId: string,
  appName: string,
  appIdId: string,
  log: (m: string) => void
): Promise<ProvisionArtifact> {
  // Include BOTH the legacy "iOS Distribution" (R58UK2EWSO) and the modern
  // unified "Apple Distribution" (WXV89964HE) cert types — the profile must
  // contain whichever cert the credential actually signs with, or Xcode fails
  // with "profile doesn't include signing certificate 'Apple Distribution: …'".
  const certs = await portal.listCertificates([
    PortalClient.CERT_TYPES.IOS_DISTRIBUTION,
    PortalClient.CERT_TYPES.APPLE_DISTRIBUTION,
  ]);
  const certIds = (certs ?? []).map((c: any) => c.certificateId).filter(Boolean);
  if (!certIds.length) {
    throw new Error(
      "No distribution certificate in the team. Add a Distribution Certificate first, then regenerate the profile."
    );
  }
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
  const name = `${bundleId} App Store ${stamp}`.replace(/[^0-9A-Za-z .\-]/g, " ");
  log(`Creating App Store provisioning profile for ${bundleId}…`);
  const profile = await portal.createProfile({
    appIdId,
    name,
    distributionType: "store",
    certificateIds: certIds,
  });
  const profileId = String(
    profile.provisioningProfileId ?? profile.provisioningProfileIdString ?? profile.id ?? ""
  );
  if (!profileId) throw new Error("Profile created but Apple returned no profile id to download.");
  const content = await portal.downloadProfile(profileId);
  return {
    kind: "provisioning_profile",
    base64: content.toString("base64"),
    name,
    ids: { provisioningProfileId: profileId },
    meta: { bundleIdentifier: bundleId },
  };
}

/**
 * A capability change (e.g. a newly associated App Group) alters a bundle's
 * entitlements, which makes its previously-stored provisioning profile stale —
 * the build would then sign against a profile that lacks the new entitlement.
 * Regenerate + return a fresh App Store profile for each affected bundle so the
 * API layer stores it and the build worker reuses it directly, exactly like the
 * distribution cert. Best-effort per bundle: a failure (e.g. no distribution
 * cert yet) becomes a warning, not a hard error, so the capability change itself
 * still succeeds and the profile can be regenerated later.
 */
async function regenerateStoredProfiles(
  portal: PortalClient,
  bundleIds: string[],
  appName: string,
  log: (m: string) => void,
  warnings: string[]
): Promise<ProvisionArtifact[]> {
  const out: ProvisionArtifact[] = [];
  for (const bundleId of bundleIds) {
    try {
      const appIdId = await resolveAppIdId(portal, bundleId, appName, log);
      out.push(await generateStoreProfileArtifact(portal, bundleId, appName, appIdId, log));
    } catch (e: any) {
      warnings.push(
        `Capability updated for ${bundleId}, but its provisioning profile could not be regenerated (${e.message}). ` +
        `Run Provisioning Profile for ${bundleId} once a Distribution Certificate exists.`
      );
    }
  }
  return out;
}

// ── Actions ─────────────────────────────────────────────────────────────────

/** Apple's iMessage/Notification/etc. extension product families. Informational
 *  for the UI — the actual target type is baked into the app's Xcode project;
 *  this action just prepares the App ID + App Group the extension needs. */
const EXTENSION_TYPES: { value: string; label: string }[] = [
  { value: "messages", label: "iMessage extension (GamePigeon-style)" },
  { value: "notification-service", label: "Notification Service" },
  { value: "notification-content", label: "Notification Content" },
  { value: "share", label: "Share extension" },
  { value: "widget", label: "Widget / Live Activity" },
  { value: "other", label: "Other app extension" },
];

const apnsAuthKeyAction: CapabilityAction = {
  key: "apns_auth_key",
  label: "APNs Authentication Key (.p8)",
  description:
    "Team-wide push key that works for every app and never expires — the modern replacement for per-app push certs.",
  fields: [],
  async run(ctx) {
    const log = ctx.onLog ?? (() => {});
    const portal = new PortalClient(ctx.session, ctx.teamId);
    await portal.init();
    log("Creating APNs Authentication Key…");
    const key = await portal.createApnsAuthKey(`${ctx.appName} APNs`);
    return {
      artifacts: [
        {
          kind: "apns_key",
          base64: Buffer.from(key.pem, "utf-8").toString("base64"),
          secret: key.keyId,
          name: key.keyId,
          ids: { apnsAuthKeyId: key.keyId },
        },
      ],
      warnings: [],
      summary: `Created APNs Authentication Key ${key.keyId}.`,
    };
  },
};

const applePayAction: CapabilityAction = {
  key: "apple_pay",
  label: "Apple Pay (merchant ID)",
  description:
    "Registers an Apple Pay merchant ID, enables the Apple Pay capability on this bundle, links the merchant to it, and regenerates the provisioning profile. Bundle-specific — a merchant is never shared across apps.",
  fields: [
    {
      key: "merchantIdentifier",
      label: "Merchant identifier",
      type: "text",
      required: false,
      placeholder: "merchant.com.example.app",
      help: "Reverse-DNS id prefixed with \"merchant.\". Leave empty to use merchant.<bundle id>.",
    },
  ],
  async run(ctx, params) {
    const log = ctx.onLog ?? (() => {});
    const portal = new PortalClient(ctx.session, ctx.teamId);
    await portal.init();

    const merchantId =
      String(params.merchantIdentifier ?? "").trim() || `merchant.${ctx.bundleIdentifier}`;
    if (!merchantId.startsWith("merchant.")) {
      throw new Error(`Merchant identifier must start with "merchant." — got "${merchantId}".`);
    }

    log(`Registering merchant ${merchantId}…`);
    const omcId = await portal.createMerchant({
      identifier: merchantId,
      name: `${ctx.appName} Merchant`,
    });

    const appIdId = await resolveAppIdId(portal, ctx.bundleIdentifier, ctx.appName, log);
    log("Enabling Apple Pay capability…");
    await portal.enableApplePay(appIdId);
    log(`Linking ${merchantId} to ${ctx.bundleIdentifier}…`);
    await portal.assignMerchants({ appIdId, omcIds: [omcId] });

    // The capability + merchant link changed the bundle's entitlements — its
    // stored profile is now stale (builds fail with "profile doesn't include
    // the Apple Pay capability"). Regenerate so the API layer stores a fresh
    // one that snapshots the new entitlement set.
    const warnings: string[] = [];
    const artifacts = await regenerateStoredProfiles(
      portal,
      [ctx.bundleIdentifier],
      ctx.appName,
      log,
      warnings
    );

    return {
      artifacts,
      warnings,
      summary: `Enabled Apple Pay on ${ctx.bundleIdentifier} with merchant ${merchantId} and regenerated its provisioning profile.`,
    };
  },
};

const pushCertAction: CapabilityAction = {
  key: "push_cert",
  label: "APNs Push Certificate (.p12)",
  description:
    "Legacy per-app push certificate. Prefer the APNs Authentication Key unless a downstream service specifically needs cert-based push.",
  fields: [
    {
      key: "environment",
      label: "Environment",
      type: "select",
      required: true,
      default: "production",
      options: [
        { value: "production", label: "Production" },
        { value: "sandbox", label: "Sandbox (development)" },
      ],
    },
    {
      key: "bundleIdentifier",
      label: "Bundle identifier",
      type: "bundleId",
      required: false,
      source: "bundleIds",
      help: "Defaults to the credential's app bundle id.",
    },
  ],
  async run(ctx, params) {
    const log = ctx.onLog ?? (() => {});
    const kind: "production" | "sandbox" = params.environment === "sandbox" ? "sandbox" : "production";
    const bundleId = params.bundleIdentifier || ctx.bundleIdentifier;
    const portal = new PortalClient(ctx.session, ctx.teamId);
    await portal.init();
    const appIdId = await resolveAppIdId(portal, bundleId, ctx.appName, log);
    const type =
      kind === "production" ? PortalClient.CERT_TYPES.IOS_PRODUCTION_PUSH : PortalClient.CERT_TYPES.IOS_DEVELOPMENT_PUSH;
    log(`Creating ${kind} push certificate for ${bundleId}…`);
    const cert = await createPushCert(portal, appIdId, type);
    const password = ctx.certPassword ?? randomPassword();
    const p12 = bundleP12({
      certificate: cert.certContent,
      privateKeyPem: cert.privateKeyPem,
      password,
      friendlyName: `${ctx.appName} APNs ${kind}`,
    });
    return {
      artifacts: [
        {
          kind: kind === "production" ? "aps_production" : "aps_sandbox",
          base64: p12.toString("base64"),
          secret: password,
          name: `${ctx.appName} APNs ${kind}`,
          ids: { certificateId: cert.certificateId },
          meta: { bundleIdentifier: bundleId },
        },
      ],
      warnings: [],
      summary: `Created ${kind} push certificate for ${bundleId}.`,
    };
  },
};

const distCertAction: CapabilityAction = {
  key: "distribution_cert",
  label: "Distribution Certificate (.p12)",
  description: "Generate a fresh iOS Distribution certificate + private key, bundled into a .p12.",
  fields: [],
  async run(ctx) {
    const log = ctx.onLog ?? (() => {});
    const portal = new PortalClient(ctx.session, ctx.teamId);
    await portal.init();
    log("Creating distribution certificate…");
    const { csr, privateKey } = generateRSACSR();
    const cert = await portal.createCertificate({
      type: PortalClient.CERT_TYPES.IOS_DISTRIBUTION,
      csrContent: csr,
    });
    const certContent: Buffer = cert.certificateContent
      ? Buffer.from(cert.certificateContent, "base64")
      : await portal.downloadCertificate(cert.certificateId, PortalClient.CERT_TYPES.IOS_DISTRIBUTION);
    const password = ctx.certPassword ?? randomPassword();
    const p12 = bundleP12({
      certificate: certContent,
      privateKeyPem: privateKey,
      password,
      friendlyName: `${ctx.appName} Distribution`,
    });
    return {
      artifacts: [
        {
          kind: "distribution_cert",
          base64: p12.toString("base64"),
          secret: password,
          name: `${ctx.appName} Distribution`,
          ids: { certificateId: cert.certificateId },
        },
      ],
      warnings: [],
      summary: `Created distribution certificate ${cert.certificateId}.`,
    };
  },
};

const provisioningProfileAction: CapabilityAction = {
  key: "provisioning_profile",
  label: "Provisioning Profile",
  description:
    "Generate a fresh App Store provisioning profile — it snapshots the bundle's currently-enabled capabilities (e.g. a newly-added App Group) — and store it on this credential so builds reuse it directly, no build-time minting.",
  fields: [
    {
      key: "bundleIdentifier",
      label: "Bundle identifier",
      type: "bundleId",
      required: false,
      source: "bundleIds",
      help: "Defaults to the credential's app bundle id — that's the profile builds reuse for the main app.",
    },
  ],
  async run(ctx, params) {
    const log = ctx.onLog ?? (() => {});
    const bundleId = params.bundleIdentifier || ctx.bundleIdentifier;
    const portal = new PortalClient(ctx.session, ctx.teamId);
    await portal.init();
    const appIdId = await resolveAppIdId(portal, bundleId, ctx.appName, log);
    const artifact = await generateStoreProfileArtifact(portal, bundleId, ctx.appName, appIdId, log);
    return {
      artifacts: [artifact],
      warnings: [],
      summary: `Created App Store provisioning profile for ${bundleId}.`,
    };
  },
};

const appGroupAction: CapabilityAction = {
  key: "app_group",
  label: "App Group",
  description:
    "Shared container (e.g. group.com.your.app) that lets a host app and its extensions share data such as an auth token.",
  fields: [
    {
      key: "groupIdentifier",
      label: "App Group identifier",
      type: "text",
      required: true,
      placeholder: "group.com.your.app",
      source: "appGroups",
    },
    {
      key: "bundleIdentifiers",
      label: "Associate with bundle ids",
      type: "text",
      required: false,
      source: "bundleIds",
      multiple: true,
      help: "The app and each extension that shares the group. Defaults to the credential's app bundle id.",
    },
  ],
  async run(ctx, params) {
    const bundleIdentifiers = csv(params.bundleIdentifiers);
    if (!bundleIdentifiers.length) bundleIdentifiers.push(ctx.bundleIdentifier);
    const log = ctx.onLog ?? (() => {});
    const warnings: string[] = [];

    const result = await ensureAppGroup({
      session: ctx.session,
      teamId: ctx.teamId,
      groupIdentifier: params.groupIdentifier,
      bundleIdentifiers,
      onLog: ctx.onLog,
    });
    warnings.push(...result.warnings);

    const artifacts: ProvisionArtifact[] = [
      {
        kind: "app_group",
        name: result.identifier,
        ids: { appGroupId: result.appGroupId },
        meta: { associated: result.associated },
      },
    ];

    // Associating the App Group changed the entitlements of every bundle it was
    // applied to (the host app and/or extensions), so their stored provisioning
    // profiles are now stale. Regenerate + store a fresh profile for each so the
    // build reuses it directly — never minted at build time.
    const portal = new PortalClient(ctx.session, ctx.teamId);
    await portal.init();
    artifacts.push(...(await regenerateStoredProfiles(portal, bundleIdentifiers, ctx.appName, log, warnings)));
    const regenerated = artifacts.filter((a) => a.kind === "provisioning_profile").length;

    return {
      artifacts,
      warnings,
      summary:
        `App Group ${result.identifier} associated with ${result.associated.join(", ") || "(none)"}` +
        (regenerated ? `; regenerated ${regenerated} provisioning profile(s).` : "."),
    };
  },
};

const associatedDomainsAction: CapabilityAction = {
  key: "associated_domains",
  label: "Associated Domains",
  description:
    "Enables the Associated Domains capability (universal links, passkeys / webcredentials, app clips) on this bundle and regenerates its provisioning profile. The domain list itself lives in the app's entitlements (e.g. app.json ios.associatedDomains) — Apple's portal only holds the on/off switch, so no domains are entered here.",
  fields: [],
  async run(ctx) {
    const log = ctx.onLog ?? (() => {});
    // Associated Domains has no working legacy-portal toggle — the ASC REST
    // API (JWT) is the only programmatic path, same as Push / SIWA.
    if (!ctx.ascClient) {
      throw new Error(
        "Associated Domains can only be enabled through the App Store Connect API, and this " +
          "credential has no ASC API key. Add an ASC key to the credential (or its signing account), then retry."
      );
    }

    const bundle = await ctx.ascClient.bundleIds.find(ctx.bundleIdentifier);
    if (!bundle) {
      throw new Error(
        `Bundle id ${ctx.bundleIdentifier} was not found via the ASC API on team ${ctx.teamId}.`
      );
    }

    const existing = await ctx.ascClient.capabilities.listForBundleId(bundle.id);
    const alreadyEnabled = existing.some(
      (c) => c.attributes?.capabilityType === "ASSOCIATED_DOMAINS"
    );
    if (alreadyEnabled) {
      log("Associated Domains capability is already enabled — regenerating the profile only…");
    } else {
      log("Enabling Associated Domains capability…");
      await ctx.ascClient.capabilities.enable({
        bundleIdId: bundle.id,
        capabilityType: "ASSOCIATED_DOMAINS",
      });
    }

    // The capability changed the bundle's entitlement set, so the stored
    // profile is stale — regenerate so builds sign against one that carries
    // com.apple.developer.associated-domains.
    const warnings: string[] = [];
    const portal = new PortalClient(ctx.session, ctx.teamId);
    await portal.init();
    const artifacts = await regenerateStoredProfiles(
      portal,
      [ctx.bundleIdentifier],
      ctx.appName,
      log,
      warnings
    );

    // Never persist a profile that does NOT carry the entitlement we just
    // enabled — replacing a working profile with an equally-stale one only
    // resets state for no gain. Apple occasionally needs a moment to
    // propagate a capability flip into freshly-minted profiles.
    const profile = artifacts.find((a) => a.kind === "provisioning_profile" && a.base64);
    if (profile?.base64) {
      const decoded = Buffer.from(profile.base64, "base64").toString("utf-8");
      if (!decoded.includes("com.apple.developer.associated-domains")) {
        throw new Error(
          "Associated Domains was enabled on the bundle, but the regenerated profile still lacks " +
            "com.apple.developer.associated-domains — Apple may not have propagated the change yet. " +
            "Nothing was stored; retry in a minute."
        );
      }
    } else if (!warnings.length) {
      throw new Error("Profile regeneration returned no profile and no explanation.");
    }

    return {
      artifacts,
      warnings,
      summary:
        (alreadyEnabled
          ? `Associated Domains was already enabled on ${ctx.bundleIdentifier}`
          : `Enabled Associated Domains on ${ctx.bundleIdentifier}`) +
        (profile
          ? "; regenerated its provisioning profile (entitlement verified)."
          : "; profile regeneration pending — see warnings."),
    };
  },
};

const extensionAction: CapabilityAction = {
  key: "extension",
  label: "App Extension",
  description:
    "Register an app extension (iMessage, Notification Service, Share, Widget…): creates its App ID and, if an App Group is given, shares it between the host app and the extension.",
  fields: [
    {
      key: "extensionBundleId",
      label: "Extension bundle identifier",
      type: "bundleId",
      required: true,
      placeholder: "com.your.app.MessagesExtension",
      source: "bundleIds",
    },
    {
      key: "extensionType",
      label: "Extension type",
      type: "select",
      required: false,
      default: "messages",
      options: EXTENSION_TYPES,
    },
    {
      key: "appGroupIdentifier",
      label: "Shared App Group (optional)",
      type: "text",
      required: false,
      placeholder: "group.com.your.app",
      source: "appGroups",
      help: "If set, the group is created and shared between the host app and this extension.",
    },
  ],
  async run(ctx, params) {
    const log = ctx.onLog ?? (() => {});
    const extBundleId: string = params.extensionBundleId;
    if (!extBundleId) throw new Error("extensionBundleId is required.");
    const portal = new PortalClient(ctx.session, ctx.teamId);
    await portal.init();

    const warnings: string[] = [];
    const artifacts: ProvisionArtifact[] = [];

    // 1. Register the extension's App ID.
    const extAppIdId = await resolveAppIdId(portal, extBundleId, `${ctx.appName} Extension`, log);
    const extArtifact: ProvisionArtifact = {
      kind: "extension",
      name: extBundleId,
      ids: { appIdId: extAppIdId },
      meta: { extensionType: params.extensionType ?? "other", bundleIdentifier: extBundleId },
    };
    artifacts.push(extArtifact);

    // 2. If a shared App Group is requested, create + associate it with BOTH
    //    the host app and the extension so they can share data (e.g. auth token).
    if (params.appGroupIdentifier) {
      const group = await ensureAppGroup({
        session: ctx.session,
        teamId: ctx.teamId,
        groupIdentifier: params.appGroupIdentifier,
        bundleIdentifiers: [ctx.bundleIdentifier, extBundleId],
        onLog: ctx.onLog,
      });
      extArtifact.meta!.appGroup = group.identifier;
      artifacts.push({
        kind: "app_group",
        name: group.identifier,
        ids: { appGroupId: group.appGroupId },
        meta: { associated: group.associated },
      });
      warnings.push(...group.warnings);
    }

    // 3. Regenerate + store the App Store provisioning profile for every bundle
    //    whose entitlements just changed: the extension (its App ID is new) and,
    //    when a shared App Group was associated, the HOST app too — associating
    //    the group added the App Group entitlement to the host, making its
    //    stored profile stale. Both are stored and REUSED at build time; the
    //    build never mints a profile.
    const bundlesToRefresh = [extBundleId];
    if (params.appGroupIdentifier) bundlesToRefresh.push(ctx.bundleIdentifier);
    const certs = await portal.listCertificates([
      PortalClient.CERT_TYPES.IOS_DISTRIBUTION,
      PortalClient.CERT_TYPES.APPLE_DISTRIBUTION,
    ]);
    if (certs && certs.length > 0) {
      artifacts.push(...(await regenerateStoredProfiles(portal, bundlesToRefresh, ctx.appName, log, warnings)));
    } else {
      warnings.push(
        `Extension App ID + App Group are set up. ` +
        `Add a Distribution Certificate to the team, then run Provisioning Profile for ${bundlesToRefresh.join(" and ")} to generate their profiles.`
      );
    }

    return {
      artifacts,
      warnings,
      summary:
        `Registered extension ${extBundleId}` +
        (params.appGroupIdentifier ? ` sharing ${params.appGroupIdentifier} with ${ctx.bundleIdentifier}` : "") +
        (artifacts.some((a) => a.kind === "provisioning_profile") ? " + stored its provisioning profile." : "."),
    };
  },
};

// ── Registry ────────────────────────────────────────────────────────────────

export const CAPABILITY_ACTIONS: Record<string, CapabilityAction> = {
  [extensionAction.key]: extensionAction,
  [appGroupAction.key]: appGroupAction,
  [associatedDomainsAction.key]: associatedDomainsAction,
  [applePayAction.key]: applePayAction,
  [provisioningProfileAction.key]: provisioningProfileAction,
  [apnsAuthKeyAction.key]: apnsAuthKeyAction,
  [pushCertAction.key]: pushCertAction,
  [distCertAction.key]: distCertAction,
};

/** Serializable descriptors (no `run`) for a UI to render the action picker + forms. */
export function listCapabilityActions(): Array<Omit<CapabilityAction, "run">> {
  return Object.values(CAPABILITY_ACTIONS).map(({ key, label, description, fields }) => ({
    key,
    label,
    description,
    fields,
  }));
}

export interface CapabilityInventory {
  /** Existing App ID identifiers in the team, sorted. */
  bundleIds: string[];
  /** Existing App Groups in the team. */
  appGroups: { identifier: string; name: string }[];
}

/**
 * List the team's existing App IDs + App Groups, for the UI to offer as
 * pick-from-existing options in fields tagged with a `source`. Read-only.
 */
export async function listCapabilityInventory(
  session: AppleSession,
  teamId: string
): Promise<CapabilityInventory> {
  const portal = new PortalClient(session, teamId);
  await portal.init();
  const [appIds, groups] = await Promise.all([portal.listAppIds(), portal.listAppGroups()]);
  return {
    bundleIds: (appIds ?? [])
      .map((a: any) => a.identifier)
      .filter((x: unknown): x is string => typeof x === "string" && x.length > 0)
      .sort(),
    appGroups: (groups ?? [])
      .filter((g: any) => typeof g.identifier === "string" && g.identifier)
      .map((g: any) => ({ identifier: g.identifier as string, name: (g.name as string) ?? g.identifier }))
      .sort((a: { identifier: string }, b: { identifier: string }) => a.identifier.localeCompare(b.identifier)),
  };
}

/** Run a single capability action by key. Throws on unknown key. */
export function runCapabilityAction(
  key: string,
  ctx: ActionContext,
  params: Record<string, any>
): Promise<ActionResult> {
  const action = CAPABILITY_ACTIONS[key];
  if (!action) throw new Error(`Unknown capability action: ${key}`);
  return action.run(ctx, params);
}
