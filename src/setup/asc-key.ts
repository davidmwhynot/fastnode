/**
 * Create an App Store Connect API key that belongs to the right team.
 *
 * iris creates the key in whichever App Store Connect provider the session is
 * in, and an Apple ID in several teams signs in to the one it used last. So a
 * key can come back from a team other than the one being set up — signing and
 * profiles fine, but every App Store Connect call reaches the wrong account
 * ("no app found", TestFlight uploads refused). That happened to E-Closet:
 * team YW3ANX55KY got a key from the person's other team.
 *
 * The only reliable test is the key itself: a key is right when, through the
 * public API, it can see the bundle id the portal just registered for this
 * team. Try the session's provider first, then each other one; a key that
 * can't see the bundle id is revoked straight away, never saved.
 */
import type { AscProvider } from "../client/providers.js";

export interface AscKey {
  id: string;
  kid: string;
  issuerId: string;
  pem: string;
}

export interface AscKeyDeps {
  listProviders(): Promise<{ current: AscProvider | null; providers: AscProvider[] }>;
  switchProvider(providerId: number): Promise<boolean>;
  createKey(): Promise<{ id: string; kid: string }>;
  /** The .p8 and the issuer id, or null when Apple won't return them. */
  download(id: string): Promise<{ pem: string; issuerId?: string } | null>;
  /** Whether a key can see the bundle id. Throws when Apple couldn't answer. */
  canSeeBundle(key: AscKey): Promise<boolean>;
  deleteKey(id: string): Promise<void>;
  log?(message: string): void;
}

export type AscKeyResult =
  | { key: AscKey; provider: AscProvider | null; revoked: string[] }
  | { key: null; tried: string[]; revoked: string[]; reason: string };

export async function createTeamAscKey(deps: AscKeyDeps, bundleIdentifier: string): Promise<AscKeyResult> {
  const log = deps.log ?? (() => undefined);
  const { current, providers } = await deps.listProviders().catch(() => ({ current: null, providers: [] as AscProvider[] }));

  // The session's own provider first (no switch), then the rest.
  const candidates: Array<AscProvider | null> = [current, ...providers.filter((p) => p.providerId !== current?.providerId)];
  const tried: string[] = [];
  const revoked: string[] = [];

  for (const [i, provider] of candidates.entries()) {
    const label = provider?.name ?? "the session’s team";
    if (i > 0 && provider && !(await deps.switchProvider(provider.providerId).catch(() => false))) {
      tried.push(`${label} (couldn’t switch)`);
      continue;
    }

    const created = await deps.createKey();
    const downloaded = await deps.download(created.id);
    if (!downloaded?.issuerId) {
      // Without the .p8 or issuer the key is useless here; don't strand it.
      await deps.deleteKey(created.id).catch(() => undefined);
      revoked.push(created.kid);
      throw new Error(
        `Created key ${created.kid} in ${label} but Apple did not return its ${downloaded ? "issuer id" : ".p8"}; it was revoked.`,
      );
    }
    const key: AscKey = { id: created.id, kid: created.kid, issuerId: downloaded.issuerId, pem: downloaded.pem };

    let sees: boolean;
    try {
      sees = await deps.canSeeBundle(key);
    } catch (err) {
      // Apple didn't answer (a brand-new key can 401 for a moment). Ask once more.
      await new Promise((r) => setTimeout(r, 3000));
      sees = await deps.canSeeBundle(key).catch(() => {
        throw new Error(`Couldn’t check key ${key.kid} against ${bundleIdentifier}: ${(err as Error).message}`);
      });
    }

    if (sees) {
      log(`ASC API key ${key.kid} created in ${label}`);
      return { key, provider, revoked };
    }

    log(`Key ${key.kid} from ${label} can’t see ${bundleIdentifier} — wrong team, revoking it`);
    await deps.deleteKey(created.id).catch(() => undefined);
    revoked.push(key.kid);
    tried.push(label);
  }

  return {
    key: null,
    tried,
    revoked,
    reason:
      `None of this Apple ID’s App Store Connect teams (${tried.join(", ") || "none found"}) could see ${bundleIdentifier}, ` +
      `so no API key was saved. Create one in that team's App Store Connect (Users and Access → Integrations) and upload it.`,
  };
}
