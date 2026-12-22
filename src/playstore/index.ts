/**
 * Google Play Developer API v3 uploader — the Android-side equivalent of
 * `pilot` (TestFlight). Uses a service-account JSON to mint an OAuth2 access
 * token (scope androidpublisher), then drives the Edits → upload → track →
 * commit flow against the Android Publisher REST API.
 */

import { readFile } from "node:fs/promises";
import { basename } from "node:path";

import {
  API_BASE,
  PlayApiError,
  getAccessToken,
  googleErrorMessage,
  readErrorBody,
  type PlayTrack,
  type ServiceAccount,
} from "./client.js";

export { PlayApiError, type PlayTrack } from "./client.js";
export * from "./listing.js";

export {
  generateUploadKeystore,
  certificateSha256,
  type GenerateUploadKeystoreOptions,
  type UploadKeystore,
} from "./keystore.js";

// ── Types ──────────────────────────────────────────────────────────────────


export interface PlayUploadOptions {
  packageName: string;
  /** Raw service-account JSON string (with client_email + private_key). */
  serviceAccountJson: string;
  /** Path to the .aab or .apk artifact to upload. */
  artifactPath: string;
  track: PlayTrack;
  releaseNotes?: string;
  releaseName?: string;
  onProgress?: (msg: string) => void;
}

export interface PlayUploadResult {
  success: true;
  versionCode: number;
  track: PlayTrack;
}

// ── Main entry point ─────────────────────────────────────────────────────────

/**
 * Upload an artifact (.aab or .apk) to a Google Play track and roll it out.
 *
 * Flow:
 *  1. Create an edit.
 *  2. Upload the bundle/apk bytes, capturing the returned versionCode.
 *  3. Assign that versionCode to the requested track (status "completed").
 *  4. Commit the edit.
 *  5. On any failure, delete the edit (best effort) and throw.
 */
export async function uploadToPlay(
  options: PlayUploadOptions,
): Promise<PlayUploadResult> {
  const progress = (msg: string) => options.onProgress?.(msg);

  let account: ServiceAccount;
  try {
    account = JSON.parse(options.serviceAccountJson) as ServiceAccount;
  } catch {
    throw new PlayApiError("Invalid service account JSON");
  }
  if (!account.client_email || !account.private_key) {
    throw new PlayApiError(
      "Service account JSON missing client_email or private_key",
    );
  }

  const isAab = options.artifactPath.toLowerCase().endsWith(".aab");
  const isApk = options.artifactPath.toLowerCase().endsWith(".apk");
  if (!isAab && !isApk) {
    throw new PlayApiError(
      `Unsupported artifact extension: ${basename(options.artifactPath)} ` +
        `(expected .aab or .apk)`,
    );
  }

  progress("Reading artifact…");
  const artifact = await readFile(options.artifactPath);

  progress("Authenticating with Google…");
  const accessToken = await getAccessToken(account);

  const authHeader = { Authorization: `Bearer ${accessToken}` };
  const editsBase = `${API_BASE}/applications/${encodeURIComponent(
    options.packageName,
  )}/edits`;

  // ── 1. Create edit ────────────────────────────────────────────────────
  progress("Creating edit…");
  const createRes = await fetch(editsBase, {
    method: "POST",
    headers: { ...authHeader, "Content-Type": "application/json" },
    body: "{}",
  });
  if (!createRes.ok) {
    throw new PlayApiError(
      `Failed to create edit: ${createRes.status} - ${await readErrorBody(
        createRes,
      )}`,
      createRes.status,
    );
  }
  const edit = (await createRes.json()) as { id: string };
  const editId = edit.id;

  const deleteEdit = async () => {
    await fetch(`${editsBase}/${editId}`, {
      method: "DELETE",
      headers: authHeader,
    }).catch(() => {});
  };

  try {
    // ── 2. Upload artifact ──────────────────────────────────────────────
    const uploadKind = isAab ? "bundles" : "apks";
    progress(`Uploading ${isAab ? "bundle" : "apk"}…`);
    const uploadUrl = `https://androidpublisher.googleapis.com/upload/androidpublisher/v3/applications/${encodeURIComponent(
      options.packageName,
    )}/edits/${editId}/${uploadKind}?uploadType=media`;

    const uploadRes = await fetch(uploadUrl, {
      method: "POST",
      headers: {
        ...authHeader,
        "Content-Type": "application/octet-stream",
      },
      body: artifact,
    });
    if (!uploadRes.ok) {
      throw new PlayApiError(
        `Failed to upload artifact: ${uploadRes.status} - ${await readErrorBody(
          uploadRes,
        )}`,
        uploadRes.status,
      );
    }
    const uploaded = (await uploadRes.json()) as { versionCode: number };
    const versionCode = uploaded.versionCode;
    progress(`Uploaded versionCode ${versionCode}`);

    // ── 3. Assign to track ──────────────────────────────────────────────
    progress(`Assigning to ${options.track} track…`);
    const release: Record<string, unknown> = {
      versionCodes: [versionCode],
      status: "completed",
    };
    if (options.releaseNotes) {
      release.releaseNotes = [
        { language: "en-US", text: options.releaseNotes },
      ];
    }
    if (options.releaseName) {
      release.name = options.releaseName;
    }

    const trackRes = await fetch(
      `${editsBase}/${editId}/tracks/${options.track}`,
      {
        method: "PUT",
        headers: { ...authHeader, "Content-Type": "application/json" },
        body: JSON.stringify({
          track: options.track,
          releases: [release],
        }),
      },
    );
    if (!trackRes.ok) {
      throw new PlayApiError(
        `Failed to update track: ${trackRes.status} - ${await readErrorBody(
          trackRes,
        )}`,
        trackRes.status,
      );
    }

    // ── 4. Commit edit ──────────────────────────────────────────────────
    progress("Committing edit…");
    const commitRes = await fetch(`${editsBase}/${editId}:commit`, {
      method: "POST",
      headers: authHeader,
    });
    if (!commitRes.ok) {
      throw new PlayApiError(
        `Failed to commit edit: ${commitRes.status} - ${await readErrorBody(
          commitRes,
        )}`,
        commitRes.status,
      );
    }

    progress("Done.");
    return { success: true, versionCode, track: options.track };
  } catch (err) {
    // Best-effort cleanup so a half-finished edit doesn't linger.
    await deleteEdit();
    throw err;
  }
}

// ── Access check ─────────────────────────────────────────────────────────────

export type PlayAccessStatus = "ok" | "no_permission" | "not_found" | "error";

export interface PlayAccessResult {
  status: PlayAccessStatus;
  /** The service account that was checked. */
  clientEmail?: string;
  /** Google's own words when it refused, for the dashboard to show. */
  detail?: string;
  /**
   * SHA-256 (hex) of every bundle Play holds for the app, when the check
   * passed. Matching one against a bundle we built proves the app is the
   * caller's: Play only accepts bundles signed with the app's upload key.
   */
  bundleSha256s?: string[];
}

/**
 * Can this service account release `packageName`? Opens an edit and throws
 * it away — read-only, nothing reaches the app. Google answers:
 *   403 → the account was never invited, or the invite doesn't cover this app
 *   404 → no such app, or one that has never had a build (the first upload
 *         of a new app can only be done in Play Console)
 */
export async function checkPlayAccess(options: {
  packageName: string;
  serviceAccountJson: string;
}): Promise<PlayAccessResult> {
  let account: ServiceAccount;
  try {
    account = JSON.parse(options.serviceAccountJson) as ServiceAccount;
  } catch {
    return { status: "error", detail: "Invalid service account JSON" };
  }
  if (!account.client_email || !account.private_key) {
    return { status: "error", detail: "Service account JSON missing client_email or private_key" };
  }
  const clientEmail = account.client_email;

  let accessToken: string;
  try {
    accessToken = await getAccessToken(account);
  } catch (err) {
    return { status: "error", clientEmail, detail: err instanceof Error ? err.message : String(err) };
  }

  const authHeader = { Authorization: `Bearer ${accessToken}` };
  const editsBase = `${API_BASE}/applications/${encodeURIComponent(options.packageName)}/edits`;
  const createRes = await fetch(editsBase, {
    method: "POST",
    headers: { ...authHeader, "Content-Type": "application/json" },
    body: "{}",
  });
  if (!createRes.ok) {
    const detail = googleErrorMessage(await readErrorBody(createRes));
    if (createRes.status === 401 || createRes.status === 403) return { status: "no_permission", clientEmail, detail };
    if (createRes.status === 404) return { status: "not_found", clientEmail, detail };
    return { status: "error", clientEmail, detail: `${createRes.status} - ${detail}` };
  }
  const edit = (await createRes.json()) as { id: string };
  let bundleSha256s: string[] = [];
  try {
    const bundlesRes = await fetch(`${editsBase}/${edit.id}/bundles`, { headers: authHeader });
    if (bundlesRes.ok) {
      const body = (await bundlesRes.json()) as { bundles?: { sha256?: string }[] };
      bundleSha256s = (body.bundles ?? []).map((b) => (b.sha256 ?? "").toLowerCase()).filter(Boolean);
    }
  } finally {
    await fetch(`${editsBase}/${edit.id}`, { method: "DELETE", headers: authHeader }).catch(() => {});
  }
  return { status: "ok", clientEmail, bundleSha256s };
}

// ── Error classification ─────────────────────────────────────────────────────

/**
 * Classify a Play upload failure into transient vs. fatal — mirrors
 * pilot/classify.ts. HTTP 429/5xx and network-level errors are transient
 * (safe to retry); 4xx (auth, invalid bundle, version conflict) are fatal.
 */
export function classifyPlayError(err: unknown): { transient: boolean } {
  if (err instanceof PlayApiError && typeof err.status === "number") {
    const status = err.status;
    if (status === 429 || status >= 500) return { transient: true };
    if (status >= 400) return { transient: false };
  }

  const message = err instanceof Error ? err.message : String(err);

  // Explicit HTTP status mentioned in the message (e.g. wrapped errors).
  if (/\b429\b/.test(message) || /status code 5\d\d/i.test(message)) {
    return { transient: true };
  }
  if (/\b4\d\d\b/.test(message)) {
    return { transient: false };
  }

  // Network-level failures from fetch/undici are transient.
  const networkPatterns = [
    /ECONNRESET/i,
    /ECONNREFUSED/i,
    /ETIMEDOUT/i,
    /EAI_AGAIN/i,
    /ENOTFOUND/i,
    /socket hang up/i,
    /network/i,
    /timed out/i,
    /fetch failed/i,
  ];
  if (networkPatterns.some((p) => p.test(message))) {
    return { transient: true };
  }

  // Default: treat unknown errors as fatal so we don't retry forever.
  return { transient: false };
}
