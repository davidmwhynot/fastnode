/**
 * Shared plumbing for the Google Play Developer API: service-account auth,
 * the error type, and the edit lifecycle every write goes through.
 */

import { SignJWT, importPKCS8 } from "jose";

// ── Constants ──────────────────────────────────────────────────────────────

const ANDROIDPUBLISHER_SCOPE =
  "https://www.googleapis.com/auth/androidpublisher";
const OAUTH_TOKEN_URL = "https://oauth2.googleapis.com/token";
export const API_BASE = "https://androidpublisher.googleapis.com/androidpublisher/v3";

export const UPLOAD_BASE = "https://androidpublisher.googleapis.com/upload/androidpublisher/v3";

export type PlayTrack = "internal" | "alpha" | "beta" | "production";

export interface ServiceAccount {
  client_email: string;
  private_key: string;
}

/**
 * Error thrown for any Play upload failure, carrying the HTTP status (if any)
 * so callers/`classifyPlayError` can decide whether to retry.
 */
export class PlayApiError extends Error {
  readonly status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = "PlayApiError";
    this.status = status;
  }
}

// ── Auth ─────────────────────────────────────────────────────────────────────

/**
 * Mint an OAuth2 access token from a service account, same flow as the FCM
 * client: jose SignJWT (RS256) → POST oauth2.googleapis.com/token.
 */
export async function getAccessToken(account: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const privateKey = await importPKCS8(account.private_key, "RS256");

  const assertion = await new SignJWT({ scope: ANDROIDPUBLISHER_SCOPE })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(account.client_email)
    .setAudience(OAUTH_TOKEN_URL)
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(privateKey);

  const response = await fetch(OAUTH_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });

  if (!response.ok) {
    const err = await response.text().catch(() => "");
    throw new PlayApiError(
      `OAuth token request failed: ${response.status} - ${err}`,
      response.status,
    );
  }

  const data = (await response.json()) as { access_token: string };
  return data.access_token;
}

// ── HTTP helpers ─────────────────────────────────────────────────────────────

export async function readErrorBody(response: Response): Promise<string> {
  const text = await response.text().catch(() => "");
  return text;
}

/** `{"error":{"message":"…"}}` → the message; anything else as it came. */
export function googleErrorMessage(body: string): string {
  try {
    const parsed = JSON.parse(body) as { error?: { message?: string } };
    if (parsed.error?.message) return parsed.error.message;
  } catch {
    // not JSON
  }
  return body.slice(0, 500);
}


/** Parse a service-account JSON string, or throw a PlayApiError saying what's wrong. */
export function parseServiceAccount(json: string): ServiceAccount {
  let account: ServiceAccount;
  try {
    account = JSON.parse(json) as ServiceAccount;
  } catch {
    throw new PlayApiError("Invalid service account JSON");
  }
  if (!account.client_email || !account.private_key) {
    throw new PlayApiError("Service account JSON missing client_email or private_key");
  }
  return account;
}
