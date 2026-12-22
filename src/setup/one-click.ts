/**
 * One-click Apple Developer setup — given an authenticated portal session,
 * provisions everything needed to code-sign and upload iOS builds:
 *
 *   • Bundle ID (Developer Portal App ID, created or reused)
 *   • Distribution certificate + RSA private key bundled into a .p12
 *   • App Store provisioning profile
 *   • App Store Connect API key (.p8) for TestFlight uploads
 *   • APNs Authentication Key (.p8) for push notifications
 *   • Push / Sign in with Apple capabilities on the bundle
 *   • App Store Connect app record (the "My Apps" entry uploads need)
 *   • Optional legacy APNs Production / Sandbox push certificates (.p12)
 *   • Optional revocation of existing distribution certificates first
 *     (used when the team is at the 3-cert distribution limit)
 *
 * Returns values shaped to match the `apple_credentials` form in the
 * App Release product so an HTTP route or the in-page wizard can pre-fill
 * the existing form fields.
 */

import { randomBytes, X509Certificate } from "node:crypto";
import type { AppleSession } from "../client/apple-session.js";
import { PortalClient } from "../client/portal.js";
import { IrisClient } from "../client/iris.js";
import { listProviders, switchProvider } from "../client/providers.js";
import { createTeamAscKey } from "./asc-key.js";
import { AppStoreConnectClient } from "../client/index.js";
import { generateRSACSR } from "../cert/csr.js";
import { bundleP12 } from "../cert/p12.js";

// ── Types ───────────────────────────────────────────────────────────────────

export interface OneClickInventory {
  team: { id: string; name?: string };
  bundleIds: {
    appIdId: string;
    identifier: string;
    name: string;
    capabilities?: string[];
  }[];
  /** Active distribution certs. Apple caps a team at 3. */
  distributionCerts: {
    certificateId: string;
    name: string;
    serialNumber?: string;
    expirationDate?: string;
    /** True when the cert is associated with a developer the user can identify. */
    ownerName?: string;
  }[];
  distCertCapacity: { used: number; max: number };
  /** Active APNs Authentication Keys. Apple caps a team at 2. */
  apnsAuthKeys: {
    keyId: string;
    keyName: string;
    dateCreated?: string;
  }[];
  apnsKeyCapacity: { used: number; max: number };
  pushCerts: {
    certificateId: string;
    name: string;
    type: "production" | "sandbox" | "other";
    bundleIdentifier?: string;
    expirationDate?: string;
  }[];
  profiles: {
    provisioningProfileId: string;
    name: string;
    type: string;
    status?: string;
    expirationDate?: string;
  }[];
}

export interface OneClickOptions {
  /** Generate a new distribution certificate. Default true; required for new credentials. */
  generateDistributionCert?: boolean;
  /** Generate an App Store provisioning profile. Default true. */
  generateStoreProfile?: boolean;
  /**
   * Generate an App Store Connect API key (.p8). Default true. Created
   * via Apple's iris admin API and downloaded via the sparse-fieldset
   * endpoint that @expo/apple-utils uses. Required for TestFlight
   * uploads via altool.
   */
  generateAscApiKey?: boolean;
  /**
   * Generate an APNs Authentication Key (.p8) for push notifications.
   * Default true. ONE key per team works for ALL apps and never expires.
   * The modern replacement for the legacy per-app .p12 push certs.
   *
   * Apple allows multiple APNs keys per team — the wizard always
   * creates a new one when this flag is set, regardless of what's
   * already in the team. Unrelated existing keys are not affected.
   */
  generateApnsAuthKey?: boolean;
  /**
   * Generate an APNs **Production** push certificate (.p12). Default
   * false — the modern APNs Auth Key (.p8) above replaces this and is
   * generally preferred. Only enable if a downstream integration
   * specifically requires the legacy cert-based APNs path.
   *
   * Apple caps these at 1 per bundle per environment, so existing
   * production push certs for the bundle are left alone (the wizard
   * skips with a warning rather than revoking).
   */
  generatePushProductionCert?: boolean;
  /**
   * Generate an APNs **Sandbox** (development) push certificate (.p12).
   * Default false. Same caveats as `generatePushProductionCert`.
   */
  generatePushSandboxCert?: boolean;
  /** Enable Sign in with Apple capability on the bundle ID. Default true. */
  enableSignInWithApple?: boolean;
  /** Enable Push Notifications capability on the bundle ID. Default true. */
  enablePushNotifications?: boolean;
  /** Enable Apple Pay capability on the bundle ID. Default false. Required for Stripe. */
  enableApplePay?: boolean;
  /**
   * Enable the Associated Domains capability on the bundle ID (universal
   * links, passkeys / webcredentials, app clips). Default false. The domain
   * list itself ships in the app's entitlements — Apple only stores the
   * on/off switch. Requires the ASC API key (same JWT-only path as Push).
   */
  enableAssociatedDomains?: boolean;
  /** Merchant ID to register for Apple Pay (e.g. "merchant.com.example.app"). Required when enableApplePay is true. */
  merchantId?: string;
  /**
   * Create the App Store Connect **app record** (the "My Apps" entry that
   * TestFlight and App Store uploads require). Default true. Distinct
   * from registering the bundle id in the Developer Portal — you need
   * both. Requires an ASC API key to be created (step 7) since the call
   * goes through the JWT-authenticated REST API. Non-fatal — if the app
   * record can't be created (or already exists), the orchestrator
   * records a warning and continues.
   */
  createAscAppRecord?: boolean;
  /** Distribution cert IDs to revoke before creating the new one (for the 3-cert limit). */
  revokeCertIds?: string[];
  /** APNs auth key IDs to revoke before creating the new one (Apple caps APNs keys at 2/team). */
  revokeApnsKeyIds?: string[];
}

export interface OneClickInput {
  session: AppleSession;
  teamId: string;
  bundleIdentifier: string;
  appName: string;
  options?: OneClickOptions;
  /**
   * Reuse an existing shared distribution certificate instead of minting a new
   * one (Apple caps a team at 3). The provisioning profile is still created —
   * against this cert's portal id (resolved by serial when only the serial is
   * known). When set, the result's dist_cert / private_key / cert_password come
   * back empty because the secret lives on the shared signing account, not here.
   */
  reuseDistributionCert?: { certificateId?: string; certSerial?: string };
  /** Defaults to a random 32-char password. Override for deterministic tests. */
  certPassword?: string;
  /**
   * SKU for the App Store Connect app record. Arbitrary unique string
   * Apple uses internally. Defaults to `<bundle_identifier>.<timestamp>`
   * which is good enough for most automated flows.
   */
  sku?: string;
  /**
   * Primary locale for the App Store Connect app record. Defaults to
   * `en-US`. Changing this after creation requires a support ticket so
   * err on the side of sensible defaults.
   */
  primaryLocale?: string;
  /**
   * Structured progress callback invoked at every step transition. The
   * wizard UI uses this to render a live list of "in progress / done /
   * failed" rows.
   */
  onProgress?: (event: ProgressEvent) => void;
}

export type ProgressEvent =
  | { type: "step_start"; step: string; label: string }
  | { type: "step_done"; step: string; label: string; detail?: string }
  | { type: "step_failed"; step: string; label: string; error: string };

export interface AdditionalCertResult {
  cert_type: "aps_production" | "aps_sandbox" | "apns_key";
  cert_base64: string;
  /**
   * For .p12 cert types this is the .p12 password. For `apns_key` this
   * is the APNs Key ID (the existing certs route stores it in the
   * cert_password column for apns_key — see apple-credentials/certs/route.ts).
   */
  cert_password: string;
}

export interface OneClickResult {
  // Auto-populated `apple_credentials` form fields
  team_id: string;
  bundle_identifier: string;
  name: string;
  dist_cert_base64: string;
  private_key_base64: string;
  cert_password: string;
  /**
   * Serial of the distribution certificate this run MINTED, and when it
   * expires. Empty when the run reused a shared certificate rather than
   * minting one.
   *
   * The serial is the only handle a later run can reuse a certificate by:
   * reuse matches on serialNumber, while creation returns a certificateId,
   * and the two are different identifiers. Without this the caller has a p12
   * and no way to name what is inside it, so it stores a certificate nothing
   * can ever reuse — and the next "use existing" mints another.
   */
  dist_cert_serial: string;
  dist_cert_expires_at: string;
  provisioning_profile_base64: string;
  profile_name: string;

  // ASC API key fields — populated when iris key creation succeeds,
  // otherwise empty strings (caller leaves the form fields editable).
  asc_key_id: string;
  asc_issuer_id: string;
  asc_api_key_base64: string;

  /**
   * App Store Connect app-record id, populated when the record was
   * created fresh OR already existed and we reused it. Empty string
   * when creation was skipped or failed — check `warnings` for the
   * reason in that case.
   */
  asc_app_id: string;

  /** Additional certs to write to apple_credential_certs after credential is created. */
  additional_certs: AdditionalCertResult[];

  /** IDs of resources created (for debugging / rollback) */
  created: {
    bundleIdId?: string;
    certificateId?: string;
    provisioningProfileId?: string;
    profileUuid?: string;
    apnsAuthKeyId?: string;
    ascApiKeyId?: string;
    ascAppId?: string;
    revokedCertIds: string[];
  };
  /** Non-fatal issues — e.g. "used existing bundle id" */
  warnings: string[];
}

// ── Constants ───────────────────────────────────────────────────────────────

const DIST_CERT_TYPE = PortalClient.CERT_TYPES.IOS_DISTRIBUTION;
const PUSH_PROD_TYPE = PortalClient.CERT_TYPES.IOS_PRODUCTION_PUSH;
const PUSH_DEV_TYPE = PortalClient.CERT_TYPES.IOS_DEVELOPMENT_PUSH;

/**
 * True when two certificate serials name the same certificate. The portal
 * lists a cert's serial as `serialNum`, while the one we store comes from
 * node's X509Certificate — same hex, but either side may differ in case,
 * separators or leading zeros, so compare them normalised.
 */
export function sameCertSerial(a: string | null | undefined, b: string | null | undefined): boolean {
  const norm = (s: string | null | undefined) =>
    (s ?? "").replace(/[^0-9a-f]/gi, "").toUpperCase().replace(/^0+/, "");
  const na = norm(a);
  return na !== "" && na === norm(b);
}

// ── Helpers ─────────────────────────────────────────────────────────────────

export function randomPassword(length = 32): string {
  // Alphanumeric only — codesign / keychain don't love special chars in p12 passwords
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) out += alphabet[bytes[i] % alphabet.length];
  return out;
}

/**
 * Extract Name and UUID from a .mobileprovision file without needing the
 * macOS `security` binary. The file is a CMS-signed PKCS#7 envelope
 * containing an XML plist; the plist text appears verbatim inside the DER
 * bytes between `<?xml` and `</plist>`. A regex over the raw bytes is
 * good enough for the two strings we need and works on any platform.
 */
function extractProfileMetadata(profile: Buffer): { name?: string; uuid?: string } {
  const text = profile.toString("binary");
  const start = text.indexOf("<?xml");
  const end = text.indexOf("</plist>");
  if (start < 0 || end < 0) return {};
  const plistXml = text.slice(start, end + "</plist>".length);
  const nameMatch = plistXml.match(/<key>Name<\/key>\s*<string>([^<]+)<\/string>/);
  const uuidMatch = plistXml.match(/<key>UUID<\/key>\s*<string>([^<]+)<\/string>/);
  return { name: nameMatch?.[1], uuid: uuidMatch?.[1] };
}

function classifyPushCertType(typeString: string | undefined): "production" | "sandbox" | "other" {
  if (!typeString) return "other";
  const t = typeString.toLowerCase();
  if (t.includes("production")) return "production";
  if (t.includes("development") || t.includes("sandbox")) return "sandbox";
  return "other";
}

/**
 * Pick a non-colliding provisioning profile name.
 *
 * Always tags the name with the current date so re-running the wizard
 * doesn't try to reuse yesterday's name. If the dated name still collides
 * (e.g. you ran the wizard twice in one day), append " (1)", " (2)", etc.
 * until we find a free slot.
 */
function buildProfileName(appName: string, existingNames: string[]): string {
  const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
  const base = `${appName} App Store ${today}`;
  const taken = new Set(existingNames);
  if (!taken.has(base)) return base;
  let n = 1;
  while (taken.has(`${base} (${n})`)) n++;
  return `${base} (${n})`;
}

// ── Public API ──────────────────────────────────────────────────────────────

export interface PortalTeam {
  teamId: string;
  name: string;
  /** The team's role for this user (e.g. "Account Holder", "Admin", "Developer") */
  role?: string;
  /** The team's status (e.g. "active") */
  status?: string;
}

/**
 * List the developer-portal teams the user belongs to. Returns the
 * 10-character alphanumeric `teamId` strings used by every other portal
 * endpoint — these are different from the numeric `providerId` returned
 * by the olympus session, which only works for App Store Connect REST
 * API calls (and is not what the legacy portal endpoints want).
 */
export async function oneClickListTeams(session: AppleSession): Promise<PortalTeam[]> {
  // listTeams() doesn't strictly need a CSRF token (it's the bootstrap
  // call that returns one), so we can call it without a teamId.
  const portal = new PortalClient(session, "");
  const teams = await portal.listTeams();
  return (teams ?? []).map((t: any) => ({
    teamId: t.teamId,
    name: t.name,
    role: t.userRole?.name ?? t.type,
    status: t.status,
  }));
}

export interface EnsureAppGroupInput {
  session: AppleSession;
  teamId: string;
  /** The App Group identifier, e.g. `group.com.playspina.com`. */
  groupIdentifier: string;
  /** Human-readable name for the group. Defaults to the identifier. */
  groupName?: string;
  /**
   * Bundle identifiers to associate the group with — typically the host
   * app plus its extension(s), e.g. `["com.playspina.com",
   * "com.playspina.com.MessagesExtension"]`. Each is resolved to its App ID
   * (created if missing) before the group is enabled + associated.
   */
  bundleIdentifiers: string[];
  onLog?: (msg: string) => void;
}

export interface EnsureAppGroupResult {
  /** Apple's internal handle for the group (used by profiles/association). */
  appGroupId: string;
  /** The `group.com.…` identifier. */
  identifier: string;
  /** Bundle identifiers successfully associated with the group. */
  associated: string[];
  /** Non-fatal issues (e.g. a capability toggle that Apple reported as already-on). */
  warnings: string[];
}

/**
 * Idempotently ensure an App Group exists and is associated with the given
 * bundle identifiers, enabling the App Groups capability on each App ID
 * first. This is the piece the `.p8` build pipeline cannot do — it requires
 * the Apple ID session that onboarding already collects (see PortalClient's
 * Application Groups section for why).
 *
 * Safe to re-run: the group is reused if it exists, capability-enable is
 * best-effort (Apple no-ops when already on), and association is declarative.
 */
export async function ensureAppGroup(input: EnsureAppGroupInput): Promise<EnsureAppGroupResult> {
  const log = input.onLog ?? (() => {});
  const warnings: string[] = [];
  const portal = new PortalClient(input.session, input.teamId);
  await portal.init();

  // 1. Create (or reuse) the App Group identifier.
  log(`Ensuring App Group ${input.groupIdentifier}…`);
  const group = await portal.createAppGroup({
    identifier: input.groupIdentifier,
    name: input.groupName ?? input.groupIdentifier,
  });
  // Apple's opaque internal id lives under a few possible keys depending on
  // whether the group was just created vs. read back from the list endpoint.
  const appGroupId: string =
    group.applicationGroup ?? group.applicationGroupId ?? group.appGroupId ?? group.id;
  if (!appGroupId) {
    throw new Error(
      `ensureAppGroup: could not resolve internal group id from ${JSON.stringify(group).slice(0, 300)}`
    );
  }
  log(`App Group ready: ${input.groupIdentifier} (${appGroupId})`);

  // 2. For each bundle id: resolve the App ID, enable the capability, associate.
  const associated: string[] = [];
  const appIds = await portal.listAppIds();
  for (const bundleId of input.bundleIdentifiers) {
    let appIdId = appIds.find((a: any) => a.identifier === bundleId)?.appIdId;
    if (!appIdId) {
      log(`Registering App ID ${bundleId}…`);
      const created = await portal.createAppId({ identifier: bundleId, name: bundleId });
      appIdId = created.appIdId;
    }
    if (!appIdId) {
      warnings.push(`Could not resolve App ID for ${bundleId}; skipped.`);
      continue;
    }

    try {
      await portal.enableAppGroups(appIdId);
    } catch (e: any) {
      warnings.push(`enable App Groups on ${bundleId}: ${e.message}`);
    }
    try {
      await portal.assignAppGroups({ appIdId, appGroupIds: [appGroupId] });
      associated.push(bundleId);
      log(`Associated ${input.groupIdentifier} → ${bundleId}`);
    } catch (e: any) {
      warnings.push(`associate group with ${bundleId}: ${e.message}`);
    }
  }

  return { appGroupId, identifier: input.groupIdentifier, associated, warnings };
}

/**
 * Read the team's current state: bundle IDs, distribution cert capacity,
 * push certs, profiles. Used by the wizard to render the configure screen
 * and warn about hitting the 3-cert distribution limit.
 */
export async function oneClickInventory(
  session: AppleSession,
  teamId: string
): Promise<OneClickInventory> {
  const portal = new PortalClient(session, teamId);
  await portal.init();

  const [appIds, allCerts, profiles, pushCerts, apiKeys] = await Promise.all([
    portal.listAppIds(),
    portal.listCertificates([DIST_CERT_TYPE]),
    portal.listProfiles(),
    portal.listPushCertificates(),
    portal.listApiKeys().catch(() => ({ keys: [] as any[] })),
  ]);

  const distributionCerts = (allCerts ?? []).map((c: any) => ({
    certificateId: c.certificateId,
    name: c.name ?? "Distribution",
    serialNumber: c.serialNum,
    expirationDate: c.expirationDateString,
    ownerName: c.ownerName,
  }));

  // Filter the unified key list down to APNs Authentication Keys —
  // they're the ones whose `services` array contains an APNs entry.
  // Apple caps team-scoped APNs auth keys at 2 per team (resultCode
  // 29135 surfaces when you exceed it).
  const apnsAuthKeys = ((apiKeys.keys ?? []) as any[])
    .filter((k) =>
      (k.services ?? []).some(
        (s: any) =>
          s.id === PortalClient.APNS_SERVICE_ID || /apns/i.test(s.name ?? "")
      )
    )
    .map((k) => ({
      keyId: k.keyId,
      keyName: k.keyName,
      dateCreated: k.dateCreated,
    }));

  return {
    team: { id: teamId },
    bundleIds: (appIds ?? []).map((a: any) => {
      const caps: string[] = [];
      const features = a.features ?? {};
      if (features.push === true || features.PUSH_NOTIFICATIONS === true) caps.push("PUSH_NOTIFICATIONS");
      if (features.signInWithApple === true || features.APPLE_ID_AUTH === true) caps.push("APPLE_ID_AUTH");
      if (features.applePay === true || features.APPLE_PAY === true) caps.push("APPLE_PAY");
      if (features.inAppPurchase === true || features.IN_APP_PURCHASE === true) caps.push("IN_APP_PURCHASE");
      return {
        appIdId: a.appIdId,
        identifier: a.identifier,
        name: a.name,
        capabilities: caps,
      };
    }),
    distributionCerts,
    distCertCapacity: { used: distributionCerts.length, max: 3 },
    apnsAuthKeys,
    apnsKeyCapacity: { used: apnsAuthKeys.length, max: 2 },
    pushCerts: (pushCerts ?? []).map((c: any) => ({
      certificateId: c.certificateId,
      name: c.name ?? "Push",
      type: classifyPushCertType(c.typeString),
      bundleIdentifier: c.appId?.identifier,
      expirationDate: c.expirationDateString,
    })),
    profiles: (profiles ?? []).map((p: any) => ({
      provisioningProfileId: p.provisioningProfileId,
      name: p.name,
      type: p.type,
      status: p.status,
      expirationDate: p.expirationDate,
    })),
  };
}

async function ensureBundleId(
  portal: PortalClient,
  identifier: string,
  name: string,
  warnings: string[]
): Promise<string> {
  const existing = await portal.listAppIds();
  const hit = existing.find((a: any) => a.identifier === identifier);
  if (hit) {
    warnings.push(`Bundle ID ${identifier} already existed and was reused.`);
    return hit.appIdId;
  }
  const created = await portal.createAppId({ identifier, name, enablePush: true });
  return created.appIdId;
}

export async function createDistCert(
  portal: PortalClient
): Promise<{ certificateId: string; privateKeyPem: string; certContent: Buffer }> {
  const { csr, privateKey } = generateRSACSR();
  const cert = await portal.createCertificate({ type: DIST_CERT_TYPE, csrContent: csr });
  let certContent: Buffer;
  if (cert.certificateContent) {
    certContent = Buffer.from(cert.certificateContent, "base64");
  } else {
    certContent = await portal.downloadCertificate(cert.certificateId, DIST_CERT_TYPE);
  }
  return { certificateId: cert.certificateId, privateKeyPem: privateKey, certContent };
}

/**
 * Generate a legacy per-bundle APNs push certificate (.p12). Bound to a
 * specific bundle id — Apple caps these at 1 per bundle per environment.
 * The orchestrator pre-checks for an existing match before calling this
 * to avoid the "You already have a current Apple Push Services
 * certificate" hard error.
 */
export async function createPushCert(
  portal: PortalClient,
  appIdId: string,
  type: typeof PUSH_PROD_TYPE | typeof PUSH_DEV_TYPE
): Promise<{ certificateId: string; privateKeyPem: string; certContent: Buffer }> {
  const { csr, privateKey } = generateRSACSR();
  const cert = await portal.createCertificate({ type, csrContent: csr, appIdId });
  let certContent: Buffer;
  if (cert.certificateContent) {
    certContent = Buffer.from(cert.certificateContent, "base64");
  } else {
    certContent = await portal.downloadCertificate(cert.certificateId, type);
  }
  return { certificateId: cert.certificateId, privateKeyPem: privateKey, certContent };
}

/** Find existing per-bundle push certs of a given environment. Pre-check
 *  before creating to avoid Apple's "you already have one" hard error. */
function findExistingPushCertForBundle(
  pushCerts: any[],
  appIdId: string,
  bundleIdentifier: string,
  kind: "production" | "sandbox"
): { certificateId: string; name: string; expirationDate?: string } | null {
  for (const c of pushCerts) {
    const appMatches =
      c.appId?.appIdId === appIdId || c.appId?.identifier === bundleIdentifier;
    if (!appMatches) continue;
    const ts = (c.typeString ?? "").toLowerCase();
    const name = (c.name ?? "").toLowerCase();
    const looksLikePush =
      ts.includes("push") || ts.includes("apns") || name.includes("apple push services");
    if (!looksLikePush) continue;
    const isProduction = ts.includes("production");
    const isSandbox = ts.includes("development") || ts.includes("sandbox");
    const isUnified = !isProduction && !isSandbox;
    if (!isUnified) {
      if (kind === "production" && !isProduction) continue;
      if (kind === "sandbox" && !isSandbox) continue;
    }
    return {
      certificateId: c.certificateId,
      name: c.name ?? "Apple Push Services",
      expirationDate: c.expirationDateString,
    };
  }
  return null;
}

/**
 * Run the orchestration. Emits structured progress events the wizard
 * polls / streams to the browser. Throws on the first hard failure;
 * recoverable issues land in `result.warnings`.
 */
export async function oneClickSetup(input: OneClickInput): Promise<OneClickResult> {
  const opts: Required<OneClickOptions> = {
    generateDistributionCert: input.options?.generateDistributionCert ?? true,
    generateStoreProfile: input.options?.generateStoreProfile ?? true,
    generateAscApiKey: input.options?.generateAscApiKey ?? true,
    generateApnsAuthKey: input.options?.generateApnsAuthKey ?? true,
    generatePushProductionCert: input.options?.generatePushProductionCert ?? false,
    generatePushSandboxCert: input.options?.generatePushSandboxCert ?? false,
    enableSignInWithApple: input.options?.enableSignInWithApple ?? true,
    enablePushNotifications: input.options?.enablePushNotifications ?? true,
    enableAssociatedDomains: input.options?.enableAssociatedDomains ?? false,
    createAscAppRecord: input.options?.createAscAppRecord ?? true,
    revokeCertIds: input.options?.revokeCertIds ?? [],
    revokeApnsKeyIds: input.options?.revokeApnsKeyIds ?? [],
    enableApplePay: input.options?.enableApplePay ?? false,
    merchantId: input.options?.merchantId ?? '',
  };
  const onProgress = input.onProgress ?? (() => {});

  const warnings: string[] = [];
  const created: OneClickResult["created"] = { revokedCertIds: [] };
  const additionalCerts: AdditionalCertResult[] = [];

  const reuseCert = input.reuseDistributionCert;
  if (!opts.generateStoreProfile || (!opts.generateDistributionCert && !reuseCert)) {
    throw new Error("A store profile plus a distribution cert (new or reused) are required for an apple_credentials row.");
  }

  // Helper to wrap a step in start/done/failed events.
  async function step<T>(id: string, label: string, fn: () => Promise<T>): Promise<T> {
    onProgress({ type: "step_start", step: id, label });
    try {
      const result = await fn();
      onProgress({ type: "step_done", step: id, label });
      return result;
    } catch (err) {
      onProgress({
        type: "step_failed",
        step: id,
        label,
        error: err instanceof Error ? err.message : String(err),
      });
      throw err;
    }
  }

  const portal = new PortalClient(input.session, input.teamId);
  await step("init", "Initialize Apple Developer portal session", () => portal.init());

  // 1. Revoke any certs the user opted to remove (3-cert limit handling)
  for (const certId of opts.revokeCertIds) {
    await step(`revoke:${certId}`, `Revoke distribution certificate ${certId}`, async () => {
      await portal.revokeCertificate(certId, DIST_CERT_TYPE);
      created.revokedCertIds.push(certId);
    });
  }

  // 2. Bundle ID
  const appIdId = await step(
    "bundle_id",
    `Bundle identifier ${input.bundleIdentifier}`,
    () => ensureBundleId(portal, input.bundleIdentifier, input.appName, warnings)
  );
  created.bundleIdId = appIdId;

  // (Capability toggles for Push / Sign in with Apple now happen AFTER
  // the API key is created — see step 8 — because the legacy
  // portal endpoint Apple used for capability management has been removed
  // and the only working path is the JWT-authenticated REST API, which
  // requires an active App Store Connect API key.)

  // 3 + 4. Distribution certificate — either mint a new one (+ bundle a .p12),
  // or reuse a shared cert already on the team (find its portal id by serial),
  // in which case the profile below is cut against it and the secret material
  // stays on the shared signing account (returned empty here).
  let distCertId: string;
  let distP12Base64 = "";
  let distPrivateKeyBase64 = "";
  let certPassword = "";
  let distCertSerial = "";
  let distCertExpiresAt = "";
  if (reuseCert) {
    distCertId = await step("dist_cert_reuse", "Reuse shared distribution certificate", async () => {
      if (reuseCert.certificateId) return reuseCert.certificateId;
      if (!reuseCert.certSerial) {
        throw new Error("Reuse requested but neither a certificate id nor a serial was provided.");
      }
      const certs = await portal.listCertificates([DIST_CERT_TYPE]);
      const match = (certs ?? []).find(
        (c: any) => sameCertSerial(c.serialNum ?? c.serialNumber, reuseCert.certSerial)
      );
      if (!match) {
        throw new Error(
          `Shared distribution certificate (serial ${reuseCert.certSerial}) was not found on this team — it may have been revoked. Create a new one instead.`
        );
      }
      return match.certificateId;
    });
    created.certificateId = distCertId;
  } else {
    const dist = await step("dist_cert", "Distribution certificate", () => createDistCert(portal));
    created.certificateId = dist.certificateId;
    distCertId = dist.certificateId;
    certPassword = input.certPassword ?? randomPassword();
    const distP12 = await step("p12", "Bundle distribution .p12", async () =>
      bundleP12({
        certificate: dist.certContent,
        privateKeyPem: dist.privateKeyPem,
        password: certPassword,
        friendlyName: `${input.appName} Distribution`,
      })
    );
    distP12Base64 = distP12.toString("base64");
    distPrivateKeyBase64 = Buffer.from(dist.privateKeyPem, "utf-8").toString("base64");
    // Read the serial off the certificate we just minted. Apple's create
    // response carries a certificateId, not a serial, and reuse matches on the
    // serial — so this is where the two are reconciled.
    try {
      const parsed = new X509Certificate(dist.certContent);
      distCertSerial = parsed.serialNumber;
      distCertExpiresAt = new Date(parsed.validTo).toISOString();
    } catch {
      // A serial we cannot read is not worth failing a provision over; it
      // costs reuse later, and the caller surfaces that rather than guessing.
    }
  }

  // 5. Provisioning profile is created LATER (step 8.5) — AFTER capabilities
  // are enabled. Apple snapshots the App ID's capabilities into the profile
  // at creation time and never updates an already-generated profile, so a
  // profile cut here (before the step-8 push/SIWA flips) would be missing
  // aps-environment and break signing. See step 8.5 below.

  // 6. APNs Authentication Key (.p8) — created unconditionally when
  // requested. Apple permits multiple APNs keys per team, so existing
  // unrelated keys don't block us.
  // Revoke any APNs keys the user opted to replace before creating a new
  // one — Apple caps APNs keys at 2 per team, so this is the equivalent
  // of the dist-cert revoke list above.
  for (const keyId of opts.revokeApnsKeyIds) {
    await step(`revoke_apns:${keyId}`, `Revoke APNs auth key ${keyId}`, async () => {
      await portal.revokeApiKey(keyId);
    });
  }

  if (opts.generateApnsAuthKey) {
    await step("apns_auth_key", "APNs Authentication Key (.p8)", async () => {
      try {
        const key = await portal.createApnsAuthKey(`${input.appName} APNs`);
        created.apnsAuthKeyId = key.keyId;
        additionalCerts.push({
          cert_type: "apns_key",
          cert_base64: Buffer.from(key.pem, "utf-8").toString("base64"),
          cert_password: key.keyId,
        });
      } catch (err) {
        warnings.push(
          `APNs Authentication Key could not be created: ${(err as Error).message}. ` +
            `You can upload an existing .p8 manually from the credentials list.`
        );
      }
    });
  }

  // 6b. Legacy per-bundle APNs push certificates (.p12) — opt-in, off by
  // default. The modern .p8 path above is preferred and covers both
  // production + sandbox in one key. These are only useful for
  // downstream integrations that specifically require cert-based APNs
  // (older push backends, third-party services that haven't migrated
  // to JWT / token-based push).
  let pushCertCache: any[] | null = null;
  const loadPushCerts = async (): Promise<any[]> => {
    if (pushCertCache == null) {
      pushCertCache = await portal.listPushCertificates();
    }
    return pushCertCache;
  };
  async function provisionLegacyPushCert(
    stepId: "push_prod_cert" | "push_sandbox_cert",
    label: string,
    kind: "production" | "sandbox",
    pushType: typeof PUSH_PROD_TYPE | typeof PUSH_DEV_TYPE,
    certType: "aps_production" | "aps_sandbox",
    friendlyName: string
  ) {
    await step(stepId, label, async () => {
      try {
        const existing = findExistingPushCertForBundle(
          await loadPushCerts(),
          appIdId,
          input.bundleIdentifier,
          kind
        );
        if (existing) {
          warnings.push(
            `${label} already exists for ${input.bundleIdentifier} ("${existing.name}"` +
              (existing.expirationDate ? `, expires ${existing.expirationDate}` : "") +
              `). Skipped — Apple caps these at 1 per bundle per environment and we can't recover the existing private key. ` +
              `Revoke it manually in Apple Developer Portal and re-run if you need a sitepong-managed copy.`
          );
          return;
        }
        const c = await createPushCert(portal, appIdId, pushType);
        const pushPassword = randomPassword();
        const p12 = bundleP12({
          certificate: c.certContent,
          privateKeyPem: c.privateKeyPem,
          password: pushPassword,
          friendlyName,
        });
        additionalCerts.push({
          cert_type: certType,
          cert_base64: p12.toString("base64"),
          cert_password: pushPassword,
        });
      } catch (err) {
        warnings.push(
          `${label} could not be created: ${(err as Error).message}. ` +
            `You can upload an existing .p12 manually from the credentials list.`
        );
      }
    });
  }
  if (opts.generatePushProductionCert) {
    await provisionLegacyPushCert(
      "push_prod_cert",
      "APS Production push certificate (.p12)",
      "production",
      PUSH_PROD_TYPE,
      "aps_production",
      `${input.appName} APNs Production`
    );
  }
  if (opts.generatePushSandboxCert) {
    await provisionLegacyPushCert(
      "push_sandbox_cert",
      "APS Sandbox push certificate (.p12)",
      "sandbox",
      PUSH_DEV_TYPE,
      "aps_sandbox",
      `${input.appName} APNs Sandbox`
    );
  }

  // 7. App Store Connect API key (.p8) — via iris admin API + the
  // sparse-fieldset download trick reverse-engineered from the current
  // @expo/apple-utils package. Required for altool TestFlight uploads.
  let ascKeyId = "";
  let ascIssuerId = "";
  let ascP8Base64 = "";
  let ascP8Pem = "";
  if (opts.generateAscApiKey) {
    await step("asc_api_key", "App Store Connect API key (.p8)", async () => {
      try {
        // iris makes the key in whichever App Store Connect team the session
        // is in, which for an Apple ID in several teams may not be this one —
        // so a key is only kept once it can see this team's bundle id.
        const iris = new IrisClient(input.session);
        const result = await createTeamAscKey(
          {
            listProviders: () => listProviders(input.session),
            switchProvider: (id) => switchProvider(input.session, id),
            createKey: () =>
              iris.createApiKey({
                nickname: `${input.appName} SitePong`,
                roles: ["APP_MANAGER"],
                allAppsVisible: true,
                keyType: "PUBLIC_API",
              }),
            // EAS's magic: sparse fieldset + provider include returns BOTH
            // the .p8 (base64) AND the team's issuer id in one request.
            download: (id) => iris.fetchApiKeyPrivateKey(id),
            canSeeBundle: async (key) =>
              !!(await new AppStoreConnectClient({ keyId: key.kid, issuerId: key.issuerId, privateKey: key.pem }).bundleIds.find(
                input.bundleIdentifier
              )),
            deleteKey: (id) => iris.deleteApiKey(id),
            log: (m) => console.log(`[one-click] ${m}`),
          },
          input.bundleIdentifier
        );
        if (result.revoked.length) {
          warnings.push(`Revoked App Store Connect API key(s) made in another team: ${result.revoked.join(", ")}.`);
        }
        if (!result.key) {
          warnings.push(result.reason);
          return;
        }
        created.ascApiKeyId = result.key.id;
        ascKeyId = result.key.kid;
        ascIssuerId = result.key.issuerId;
        ascP8Pem = result.key.pem;
        ascP8Base64 = Buffer.from(result.key.pem, "utf-8").toString("base64");
      } catch (err) {
        warnings.push(
          `Could not auto-create ASC API key: ${(err as Error).message}. ` +
            `Upload a .p8 manually after the wizard finishes.`
        );
      }
    });
  }

  // Steps 8 + 9 both need an authenticated ASC client and the REST
  // API's primary-key for the bundle id. Fetch once and share.
  let ascClient: AppStoreConnectClient | null = null;
  let restBundleId: string | null = null;
  const needsAsc =
    opts.enablePushNotifications ||
    opts.enableSignInWithApple ||
    opts.enableAssociatedDomains ||
    opts.createAscAppRecord;
  if (needsAsc && ascKeyId && ascIssuerId && ascP8Pem) {
    ascClient = new AppStoreConnectClient({
      keyId: ascKeyId,
      issuerId: ascIssuerId,
      privateKey: ascP8Pem,
    });
    try {
      const restBundle = await ascClient.bundleIds.find(input.bundleIdentifier);
      if (restBundle) {
        restBundleId = restBundle.id;
      } else {
        warnings.push(
          `Could not look up bundle id ${input.bundleIdentifier} via REST API — capability flips and app-record creation skipped.`
        );
      }
    } catch (err) {
      warnings.push(`REST API bundle lookup failed: ${(err as Error).message}`);
    }
  } else if (needsAsc && !ascKeyId) {
    warnings.push(
      "Push / Sign in with Apple capabilities and App Store Connect app-record creation couldn't run automatically (no ASC API key). Enable them manually after the wizard."
    );
  }

  // 8. Capabilities (Push, Sign in with Apple) — JWT REST API path. Apple
  // killed the legacy portal capability endpoint for these, so this is the
  // only programmatic path. Apple Pay is handled separately in step 8.2 (it
  // needs a portal-registered + linked merchant ID, not just a capability flip).
  if (
    (opts.enablePushNotifications || opts.enableSignInWithApple || opts.enableAssociatedDomains) &&
    ascClient &&
    restBundleId
  ) {
    const capLabels = [
      opts.enablePushNotifications && "Push",
      opts.enableSignInWithApple && "SIWA",
      opts.enableAssociatedDomains && "Associated Domains",
    ].filter(Boolean).join(", ");
    await step("capabilities", `Enable bundle capabilities (${capLabels})`, async () => {
      try {
        const existing = await ascClient!.capabilities.listForBundleId(restBundleId!);
        const existingTypes = new Set(existing.map((c) => c.attributes?.capabilityType as string));
        // Sign in with Apple's REST API requires a non-empty `settings`
        // payload — Apple errors with "Please select at least one
        // configuration for Sign In with Apple" otherwise. The standard
        // setting tells Apple this bundle is the "primary" SIWA app
        // (which is what 99% of apps want — the alternative is
        // SECONDARY_APP_CONSENT for additional bundles in a SIWA group).
        const wanted: {
          type: string;
          label: string;
          settings?: { key: string; options: { key: string }[] }[];
        }[] = [];
        if (opts.enablePushNotifications) {
          wanted.push({ type: "PUSH_NOTIFICATIONS", label: "Push Notifications" });
        }
        if (opts.enableAssociatedDomains) {
          // No settings payload — the domain list lives in the app's
          // entitlements, Apple only stores the capability switch.
          wanted.push({ type: "ASSOCIATED_DOMAINS", label: "Associated Domains" });
        }
        if (opts.enableSignInWithApple) {
          wanted.push({
            type: "APPLE_ID_AUTH",
            label: "Sign in with Apple",
            settings: [
              {
                key: "APPLE_ID_AUTH_APP_CONSENT",
                options: [{ key: "PRIMARY_APP_CONSENT" }],
              },
            ],
          });
        }
        // Apple Pay is NOT enabled here via the ASC REST API — it needs a
        // merchant ID registered + linked on the legacy portal (step 8.2),
        // which also enables the OM633U5T5G AppService. Enabling the bare
        // capability here would just produce a profile that fails at build
        // time with "doesn't support the merchant.… Merchant ID".
        for (const w of wanted) {
          if (existingTypes.has(w.type)) continue;
          try {
            await ascClient!.capabilities.enable({
              bundleIdId: restBundleId!,
              capabilityType: w.type as any,
              settings: w.settings,
            });
          } catch (err) {
            warnings.push(`Could not enable ${w.label}: ${(err as Error).message}`);
          }
        }
      } catch (err) {
        warnings.push(`Capability setup failed: ${(err as Error).message}`);
      }
    });
  }

  // 8.2 Apple Pay merchant — enabling the APPLE_PAY capability (step 8) is
  // not enough: the profile only supports Apple Pay when a merchant ID is
  // registered AND linked to the App ID. Merchants are legacy-portal-only
  // (like App Groups). Must run BEFORE the profile (step 8.5) so it snapshots
  // the merchant entitlement — otherwise builds fail with "profile doesn't
  // support the merchant.… Merchant ID".
  if (opts.enableApplePay && opts.merchantId) {
    await step("apple_pay_merchant", `Apple Pay merchant (${opts.merchantId})`, async () => {
      try {
        const omcId = await portal.createMerchant({
          identifier: opts.merchantId!,
          name: `${input.appName} Merchant`,
        });
        await portal.enableApplePay(appIdId);
        await portal.assignMerchants({ appIdId, omcIds: [omcId] });
      } catch (err) {
        warnings.push(
          `Apple Pay merchant setup failed (${(err as Error).message}). ` +
          `Add it later via Add Capability → Apple Pay (merchant ID).`
        );
      }
    });
  }

  // 8.5 Provisioning profile — created AFTER capabilities (step 8) so it
  // snapshots the App ID's FINAL entitlement set (push / Sign in with Apple /
  // Apple Pay). Generating it before the capability flips produced App Store
  // profiles missing aps-environment, which broke code signing. This also
  // covers reused bundle IDs, whose push capability is only enabled in step 8.
  const existingProfiles = await portal.listProfiles();
  const profileName = buildProfileName(
    input.appName,
    (existingProfiles ?? []).map((p: any) => p.name)
  );
  const profile = await step("profile", `App Store provisioning profile (${profileName})`, async () => {
    const p = await portal.createProfile({
      appIdId,
      name: profileName,
      distributionType: "store",
      certificateIds: [distCertId],
    });
    const content = await portal.downloadProfile(p.provisioningProfileId);
    return { id: p.provisioningProfileId, content };
  });
  created.provisioningProfileId = profile.id;
  const profileMeta = extractProfileMetadata(profile.content);
  if (profileMeta.uuid) created.profileUuid = profileMeta.uuid;

  // 9. App Store Connect app record — the "My Apps" entry uploads need.
  // Distinct from the Developer Portal bundle id (created in step 2).
  // Without this, `upload_to_testflight` fails with "Couldn't find app
  // '<bundle>' on the account…" even with a perfect archive.
  let ascAppId = "";
  if (opts.createAscAppRecord && ascClient && restBundleId) {
    await step("asc_app_record", "App Store Connect app record", async () => {
      try {
        const existing = await ascClient!.apps.findByBundleId(input.bundleIdentifier);
        if (existing) {
          ascAppId = existing.id;
          created.ascAppId = existing.id;
          warnings.push(
            `App Store Connect app record for ${input.bundleIdentifier} already existed and was reused.`
          );
          return;
        }
        const sku = input.sku ?? `${input.bundleIdentifier}.${Date.now()}`;
        const created_app = await ascClient!.apps.create({
          bundleIdentifier: input.bundleIdentifier,
          bundleIdId: restBundleId!,
          appName: input.appName,
          sku,
          primaryLocale: input.primaryLocale,
        });
        ascAppId = created_app.id;
        created.ascAppId = created_app.id;
      } catch (err) {
        // Non-fatal: credential is still usable for builds without ASC
        // record; the archive will succeed, only upload will fail.
        // Surface as a warning so the wizard can show a next-step message.
        warnings.push(
          `Could not create App Store Connect app record: ${(err as Error).message}. ` +
            `Create it manually at https://appstoreconnect.apple.com/apps → New App ` +
            `with bundle id ${input.bundleIdentifier} before uploading to TestFlight.`
        );
      }
    });
  }

  return {
    team_id: input.teamId,
    bundle_identifier: input.bundleIdentifier,
    name: `${input.appName} — Distribution`,
    dist_cert_base64: distP12Base64,
    private_key_base64: distPrivateKeyBase64,
    dist_cert_serial: distCertSerial,
    dist_cert_expires_at: distCertExpiresAt,
    cert_password: certPassword,
    provisioning_profile_base64: profile.content.toString("base64"),
    profile_name: profileMeta.name ?? profileName,
    asc_key_id: ascKeyId,
    asc_issuer_id: ascIssuerId,
    asc_api_key_base64: ascP8Base64,
    asc_app_id: ascAppId,
    additional_certs: additionalCerts,
    created,
    warnings,
  };
}
