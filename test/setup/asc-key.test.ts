import { describe, it, expect } from "vitest";
import { createTeamAscKey, type AscKeyDeps } from "../../src/setup/asc-key.js";

const HYPERLINK = { providerId: 1, name: "Example Labs" };
const ECLOSET = { providerId: 2, name: "E Closet Inc" };
const BUNDLE = "com.napworks.eclosetapp";

/** An Apple ID in two teams; only `owner` registered the bundle id. */
function apple(opts: { current: typeof HYPERLINK | null; owner: number; providers?: Array<typeof HYPERLINK> }) {
  let provider = opts.current?.providerId ?? null;
  let n = 0;
  const keys = new Map<string, number | null>(); // key id -> provider it was made in
  const deleted: string[] = [];
  const deps: AscKeyDeps = {
    listProviders: async () => ({ current: opts.current, providers: opts.providers ?? [HYPERLINK, ECLOSET] }),
    switchProvider: async (id) => {
      provider = id;
      return true;
    },
    createKey: async () => {
      const id = `key-${++n}`;
      keys.set(id, provider);
      return { id, kid: `KID${n}` };
    },
    download: async (id) => ({ pem: `pem-${id}`, issuerId: `issuer-${keys.get(id)}` }),
    canSeeBundle: async (key) => keys.get(key.id) === opts.owner,
    deleteKey: async (id) => {
      deleted.push(id);
    },
  };
  return { deps, deleted };
}

describe("createTeamAscKey", () => {
  it("keeps the first key when the session is already in the right team", async () => {
    const { deps, deleted } = apple({ current: ECLOSET, owner: 2 });
    const r = await createTeamAscKey(deps, BUNDLE);
    expect(r.key).toMatchObject({ kid: "KID1", issuerId: "issuer-2" });
    expect(deleted).toEqual([]);
  });

  it("revokes a key made in the other team and makes one in the team that owns the bundle (E-Closet, 2026-10-08)", async () => {
    const { deps, deleted } = apple({ current: HYPERLINK, owner: 2 });
    const r = await createTeamAscKey(deps, BUNDLE);
    expect(r.key).toMatchObject({ kid: "KID2", issuerId: "issuer-2" });
    expect(r.revoked).toEqual(["KID1"]);
    expect(deleted).toEqual(["key-1"]);
    if (r.key) expect(r.provider).toEqual(ECLOSET);
  });

  it("saves nothing, and says so, when no team can see the bundle id", async () => {
    const { deps, deleted } = apple({ current: HYPERLINK, owner: 99 });
    const r = await createTeamAscKey(deps, BUNDLE);
    expect(r.key).toBeNull();
    expect(deleted).toEqual(["key-1", "key-2"]);
    if (!r.key) expect(r.reason).toContain("no API key was saved");
  });

  it("works with a single-team Apple ID whose session reports no provider", async () => {
    const { deps } = apple({ current: null, owner: Number.NaN, providers: [] });
    deps.canSeeBundle = async () => true;
    const r = await createTeamAscKey(deps, BUNDLE);
    expect(r.key?.kid).toBe("KID1");
  });

  it("revokes a key Apple gave no issuer for instead of stranding it", async () => {
    const { deps, deleted } = apple({ current: ECLOSET, owner: 2 });
    deps.download = async () => ({ pem: "pem" });
    await expect(createTeamAscKey(deps, BUNDLE)).rejects.toThrow(/revoked/);
    expect(deleted).toEqual(["key-1"]);
  });
});
