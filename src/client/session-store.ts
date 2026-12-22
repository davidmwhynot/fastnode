/**
 * Keeps an Apple ID session between runs, like Spaceship's cookie in
 * ~/.fastlane/spaceship/<user>/cookie — one password + 2FA covers every
 * command (and every app on that Apple ID) until Apple expires the session.
 *
 * Files live in ~/.fastnode/sessions (or FASTNODE_SESSION_DIR), one per
 * Apple ID, directory 0700 and files 0600: they are as good as a signed-in
 * App Store Connect browser. A cached session is checked against olympus
 * before use, so an expired one just falls through to a fresh sign-in.
 */

import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { AppleSession } from "./apple-session.js";
import { loginWithAppleId } from "./apple-session.js";

const OLYMPUS_SESSION = "https://appstoreconnect.apple.com/olympus/v1/session";

interface StoredSession {
  email: string;
  savedAt: string;
  session: AppleSession;
}

export function sessionDir(): string {
  return process.env.FASTNODE_SESSION_DIR || join(homedir(), ".fastnode", "sessions");
}

function fileFor(email: string): string {
  const key = createHash("sha256").update(email.trim().toLowerCase()).digest("hex").slice(0, 16);
  return join(sessionDir(), `${key}.json`);
}

function ensureDir(): void {
  const dir = sessionDir();
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true, mode: 0o700 });
  chmodSync(dir, 0o700);
}

export function saveAppleSession(session: AppleSession): void {
  ensureDir();
  const stored: StoredSession = { email: session.userEmail, savedAt: new Date().toISOString(), session };
  const path = fileFor(session.userEmail);
  writeFileSync(path, JSON.stringify(stored), { mode: 0o600 });
  chmodSync(path, 0o600);
  writeFileSync(join(sessionDir(), "last-apple-id"), session.userEmail, { mode: 0o600 });
}

export function clearAppleSession(email: string): void {
  const path = fileFor(email);
  if (existsSync(path)) unlinkSync(path);
}

/** The Apple ID the last session was saved for, so a re-run needs no prompt at all. */
export function lastAppleId(): string | null {
  try {
    return readFileSync(join(sessionDir(), "last-apple-id"), "utf8").trim() || null;
  } catch {
    return null;
  }
}

/** A saved session for this Apple ID that Apple still accepts, or null. */
export async function loadAppleSession(
  email: string,
  fetchImpl: typeof fetch = fetch
): Promise<AppleSession | null> {
  const path = fileFor(email);
  if (!existsSync(path)) return null;
  let stored: StoredSession;
  try {
    stored = JSON.parse(readFileSync(path, "utf8")) as StoredSession;
  } catch {
    return null;
  }
  const cookie = Object.entries(stored.session.cookies).map(([k, v]) => `${k}=${v}`).join("; ");
  try {
    const res = await fetchImpl(OLYMPUS_SESSION, { headers: { Cookie: cookie, Accept: "application/json" } });
    if (!res.ok) {
      clearAppleSession(email);
      return null;
    }
  } catch {
    // Offline or Apple unreachable: let the caller sign in (which will say why).
    return null;
  }
  return stored.session;
}

/**
 * Reuse the saved session for this Apple ID, or sign in (password + 2FA) and
 * save the new one. The password is only asked for when a sign-in is needed.
 */
export async function signInWithAppleId(options: {
  email?: string | null;
  askEmail: () => Promise<string>;
  askPassword: (email: string) => Promise<string>;
  /** Ignore any saved session and sign in again. */
  fresh?: boolean;
  onLog?: (msg: string) => void;
}): Promise<AppleSession> {
  const email = options.email || lastAppleId() || (await options.askEmail());
  if (!options.fresh) {
    const saved = await loadAppleSession(email);
    if (saved) {
      options.onLog?.(`Using saved Apple ID session for ${email}`);
      return saved;
    }
  }
  const password = await options.askPassword(email);
  const session = await loginWithAppleId({ email, password, onLog: options.onLog });
  saveAppleSession(session);
  return session;
}
