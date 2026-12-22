import emojiRegex from "emoji-regex";
import type { AppStoreConnectClient } from "../client/index.js";
import { AppStoreConnectError } from "../client/request.js";
import type { Build } from "../types/index.js";
import type {
  PilotUploadOptions,
  UploadBackend,
  UploadResult,
} from "./types.js";
import { uploadWithAltool } from "./upload-altool.js";
import { uploadWithTransporter } from "./upload-transporter.js";

export type { PilotUploadOptions, UploadBackend, UploadResult } from "./types.js";
export { uploadWithAltool } from "./upload-altool.js";
export { uploadWithTransporter } from "./upload-transporter.js";
export {
  classifyUploadError,
  isTransientUploadError,
} from "./classify.js";
export type { TransientUploadError } from "./classify.js";
export { resolveTransporter, verifyJava } from "./transporter-install.js";

export interface PilotDistributeOptions {
  client: AppStoreConnectClient;
  buildId: string;
  groupNames?: string[];
  changelog?: string;
  locale?: string;
  expirePreviousBuilds?: boolean;
  submitForReview?: boolean;
}

// ── Upload ─────────────────────────────────────────────────────────────────

/**
 * Upload a build to TestFlight.
 *
 * Selects the upload backend based on the host OS:
 *   - macOS → altool (ships with Xcode CLI)
 *   - Linux → iTMSTransporter (standalone Java tool from Apple)
 *
 * Pass `backend` to force a specific path, e.g. for testing the
 * Linux path on a mac dev machine.
 */
export async function uploadToTestFlight(
  options: PilotUploadOptions
): Promise<UploadResult> {
  const backend = selectBackend(options.backend ?? "auto");
  if (backend === "altool") {
    return uploadWithAltool(options);
  }
  return uploadWithTransporter(options);
}

function selectBackend(pref: UploadBackend | "auto"): UploadBackend {
  if (pref !== "auto") return pref;
  return process.platform === "darwin" ? "altool" : "transporter";
}

// ── Wait for Processing ────────────────────────────────────────────────────

export async function waitForProcessing(
  client: AppStoreConnectClient,
  params: {
    bundleId: string;
    buildNumber: string;
    appVersion: string;
    timeout?: number;
    pollInterval?: number;
  }
): Promise<Build> {
  const timeout = params.timeout ?? 1_800_000; // 30 min
  const pollInterval = params.pollInterval ?? 30_000; // 30s
  const deadline = Date.now() + timeout;

  // Find app
  const app = await client.apps.findByBundleId(params.bundleId);
  if (!app) throw new Error(`App not found for bundle ID: ${params.bundleId}`);

  while (Date.now() < deadline) {
    const builds = await client.builds.list({
      filter: {
        app: app.id,
        version: params.buildNumber,
        "preReleaseVersion.version": params.appVersion,
      },
      limit: 1,
    });

    if (builds.length > 0) {
      const build = builds[0];
      const state = build.attributes.processingState;

      if (state === "VALID") return build;
      if (state === "FAILED" || state === "INVALID") {
        throw new Error(`Build processing ${state}: ${params.buildNumber}`);
      }
    }

    await sleep(pollInterval);
  }

  throw new Error(
    `Timeout waiting for build ${params.buildNumber} after ${timeout / 1000}s`
  );
}

// ── Distribute ─────────────────────────────────────────────────────────────

export async function distributeToGroups(
  options: PilotDistributeOptions
): Promise<string[]> {
  const groupNames = options.groupNames ?? [];
  if (groupNames.length === 0) return [];

  // Get the build's app
  const build = await options.client.builds.get(options.buildId, {
    include: "app",
  });
  const appId =
    build.relationships?.app?.data?.id;
  if (!appId) throw new Error("Could not determine app for build");

  // Set changelog if provided
  if (options.changelog) {
    await setChangelog({
      client: options.client,
      buildId: options.buildId,
      changelog: options.changelog,
      locale: options.locale,
    });
  }

  // Expire previous builds if requested
  if (options.expirePreviousBuilds) {
    const allBuilds = await options.client.builds.list({
      filter: { app: appId, expired: "false" },
      limit: 50,
    });
    for (const b of allBuilds) {
      if (b.id !== options.buildId) {
        await options.client.builds.expireBuild(b.id).catch(() => {});
      }
    }
  }

  // Find and add to groups
  const allGroups = await options.client.betaGroups.listForApp(appId);
  const matched: string[] = [];

  for (const name of groupNames) {
    const group = allGroups.find((g) => g.attributes.name === name);
    if (!group) continue;

    try {
      await options.client.betaGroups.addBuilds(group.id, [options.buildId]);
      matched.push(name);
    } catch (err) {
      // 409 = already added, that's fine
      if (err instanceof AppStoreConnectError && err.status === 409) {
        matched.push(name);
      }
    }
  }

  // Submit for beta review if requested
  if (options.submitForReview) {
    try {
      await options.client.builds.submitForBetaReview(options.buildId);
    } catch {
      // May already be submitted
    }
  }

  return matched;
}

// ── Changelog ──────────────────────────────────────────────────────────────

export async function setChangelog(options: {
  client: AppStoreConnectClient;
  buildId: string;
  changelog: string;
  locale?: string;
}): Promise<void> {
  const locale = options.locale ?? "en-US";
  const sanitized = sanitizeChangelog(options.changelog);

  const localizations = await options.client.builds.getLocalizations(
    options.buildId
  );
  const existing = localizations.find(
    (l) => l.attributes.locale === locale
  );

  if (existing) {
    await options.client.builds.updateLocalization(existing.id, {
      whatsNew: sanitized,
    });
  } else {
    await options.client.builds.createLocalization({
      buildId: options.buildId,
      locale,
      whatsNew: sanitized,
    });
  }
}

// ── Expire ─────────────────────────────────────────────────────────────────

export async function expireBuild(
  client: AppStoreConnectClient,
  buildId: string
): Promise<void> {
  await client.builds.expireBuild(buildId);
}

// ── Helpers ────────────────────────────────────────────────────────────────

function sanitizeChangelog(text: string): string {
  // Strip RGI-standard emojis using the `emoji-regex` package — same
  // approach as Fastlane's pilot (gem `emoji_regex`), which tracks the
  // Unicode "Recommended for General Interchange" spec so new emoji
  // sequences are covered without hand-maintaining ranges.
  let sanitized = text.replace(emojiRegex(), "");

  // Strip < characters (not allowed by Apple)
  sanitized = sanitized.replace(/</g, "");

  // Truncate to 4000 bytes
  const encoder = new TextEncoder();
  const encoded = encoder.encode(sanitized);
  if (encoded.length > 4000) {
    const decoder = new TextDecoder();
    sanitized = decoder.decode(encoded.slice(0, 3997)) + "...";
  }

  return sanitized;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
