/**
 * App Store Connect "providers": the teams an Apple ID belongs to, as App
 * Store Connect sees them. A web session works inside one provider at a time
 * — whichever the person used last — and everything iris creates (API keys,
 * app records) lands in that provider, not the developer-portal team the
 * portal calls were made for. Spaceship's `select_team` is the same switch.
 */
import type { AppleSession } from "./apple-session.js";

const OLYMPUS_SESSION = "https://appstoreconnect.apple.com/olympus/v1/session";

export interface AscProvider {
  providerId: number;
  name: string;
}

export function cookieHeader(session: AppleSession): string {
  return Object.entries(session.cookies).map(([k, v]) => `${k}=${v}`).join("; ");
}

export function absorbCookies(session: AppleSession, res: Response): void {
  for (const raw of res.headers.getSetCookie?.() ?? []) {
    const m = raw.match(/^([^=]+)=([^;]*)/);
    if (m) session.cookies[m[1]] = m[2];
  }
}

/** The provider the session is in now, and every provider it could switch to. */
export async function listProviders(session: AppleSession): Promise<{ current: AscProvider | null; providers: AscProvider[] }> {
  const res = await fetch(OLYMPUS_SESSION, { headers: { Cookie: cookieHeader(session), Accept: "application/json" } });
  absorbCookies(session, res);
  const info: any = await res.json().catch(() => null);
  const pick = (p: any): AscProvider | null =>
    p?.providerId != null ? { providerId: Number(p.providerId), name: String(p.name ?? p.providerId) } : null;
  const providers = ((info?.availableProviders ?? []) as any[]).map(pick).filter((p): p is AscProvider => !!p);
  return { current: pick(info?.provider), providers };
}

/** Move the session into another provider. True when Apple accepted it. */
export async function switchProvider(session: AppleSession, providerId: number): Promise<boolean> {
  const res = await fetch(OLYMPUS_SESSION, {
    method: "POST",
    headers: { Cookie: cookieHeader(session), "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ provider: { providerId } }),
  });
  absorbCookies(session, res);
  if (res.ok) session.teamId = String(providerId);
  return res.ok;
}
