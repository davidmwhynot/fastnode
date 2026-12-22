import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { mkdtempSync, rmSync, statSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

vi.mock("../../src/client/apple-session.js", () => ({
  loginWithAppleId: vi.fn(async ({ email }: { email: string }) => ({
    cookies: { myacinfo: "fresh" },
    sessionId: "s",
    scnt: "c",
    serviceKey: "k",
    userEmail: email,
    pendingAgreements: [],
  })),
}));

import { loginWithAppleId } from "../../src/client/apple-session.js";
import {
  saveAppleSession,
  loadAppleSession,
  signInWithAppleId,
  lastAppleId,
  sessionDir,
} from "../../src/client/session-store.js";

const session = (email: string, cookie = "saved") => ({
  cookies: { myacinfo: cookie },
  sessionId: "s",
  scnt: "c",
  serviceKey: "k",
  userEmail: email,
  pendingAgreements: [],
});

describe("Apple ID session store", () => {
  let dir: string;
  const fetchMock = vi.fn();

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "fastnode-sessions-"));
    process.env.FASTNODE_SESSION_DIR = join(dir, "sessions");
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    vi.mocked(loginWithAppleId).mockClear();
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
    delete process.env.FASTNODE_SESSION_DIR;
    vi.unstubAllGlobals();
  });

  it("saves owner-only files and remembers the Apple ID", () => {
    saveAppleSession(session("dev@example.com"));
    expect(statSync(sessionDir()).mode & 0o777).toBe(0o700);
    const file = readdirSync(sessionDir()).find((f) => f.endsWith(".json"))!;
    expect(statSync(join(sessionDir(), file)).mode & 0o777).toBe(0o600);
    expect(lastAppleId()).toBe("dev@example.com");
  });

  it("reuses a saved session Apple still accepts, without asking for a password", async () => {
    saveAppleSession(session("dev@example.com"));
    fetchMock.mockResolvedValue({ ok: true });
    const askPassword = vi.fn();
    const s = await signInWithAppleId({ askEmail: vi.fn(), askPassword });
    expect(s.cookies.myacinfo).toBe("saved");
    expect(askPassword).not.toHaveBeenCalled();
    expect(loginWithAppleId).not.toHaveBeenCalled();
    expect(fetchMock.mock.calls[0][1].headers.Cookie).toBe("myacinfo=saved");
  });

  it("drops an expired session and signs in again, saving the new one", async () => {
    saveAppleSession(session("dev@example.com"));
    fetchMock.mockResolvedValue({ ok: false, status: 401 });
    const s = await signInWithAppleId({ email: "dev@example.com", askEmail: vi.fn(), askPassword: async () => "pw" });
    expect(s.cookies.myacinfo).toBe("fresh");
    expect(loginWithAppleId).toHaveBeenCalledWith(expect.objectContaining({ email: "dev@example.com", password: "pw" }));
    fetchMock.mockResolvedValue({ ok: true });
    expect((await loadAppleSession("dev@example.com"))?.cookies.myacinfo).toBe("fresh");
  });

  it("signs in again when asked to, even with a valid saved session", async () => {
    saveAppleSession(session("dev@example.com"));
    fetchMock.mockResolvedValue({ ok: true });
    await signInWithAppleId({ email: "dev@example.com", fresh: true, askEmail: vi.fn(), askPassword: async () => "pw" });
    expect(loginWithAppleId).toHaveBeenCalled();
  });
});
