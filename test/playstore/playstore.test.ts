import { execFileSync } from "node:child_process";
import { generateKeyPairSync } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import { checkPlayAccess, generateUploadKeystore } from "../../src/playstore/index.js";

function keytoolPath(): string | null {
  for (const candidate of [process.env.JAVA_HOME && join(process.env.JAVA_HOME, "bin/keytool"), "keytool"]) {
    if (!candidate) continue;
    try {
      execFileSync(candidate, ["-help"], { stdio: "ignore" });
      return candidate;
    } catch {
      // try the next
    }
  }
  return null;
}

describe("generateUploadKeystore", () => {
  it("makes a keystore with one key under the alias, and its fingerprint", () => {
    const ks = generateUploadKeystore({ commonName: "Acme", alias: "upload" });
    expect(ks.alias).toBe("upload");
    expect(ks.password.length).toBeGreaterThanOrEqual(24);
    expect(ks.sha256).toMatch(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
    expect(ks.keystore.length).toBeGreaterThan(1000);
  });

  // The proof that Gradle can sign with it: the JDK reads it back.
  it.skipIf(!keytoolPath())("is read by keytool, which reports the same fingerprint", () => {
    const ks = generateUploadKeystore({ commonName: "Acme" });
    const file = join(mkdtempSync(join(tmpdir(), "fastnode-ks-")), "upload.jks");
    writeFileSync(file, ks.keystore);
    const out = execFileSync(keytoolPath()!, ["-list", "-v", "-keystore", file, "-storepass", ks.password, "-alias", "upload"], {
      encoding: "utf-8",
    });
    expect(out).toContain("PrivateKeyEntry");
    expect(out).toContain(ks.sha256);
  });
});

describe("checkPlayAccess", () => {
  const { privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
    publicKeyEncoding: { type: "spki", format: "pem" },
  });
  const serviceAccountJson = JSON.stringify({ client_email: "builds@sitepong-play.iam.gserviceaccount.com", private_key: privateKey });

  afterEach(() => vi.unstubAllGlobals());

  function stubEdits(status: number, body: unknown) {
    const calls: { url: string; method: string }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, method: init?.method ?? "GET" });
      if (url.includes("oauth2")) return new Response(JSON.stringify({ access_token: "t" }), { status: 200 });
      if (init?.method === "POST") return new Response(JSON.stringify(body), { status });
      if (url.endsWith("/bundles")) return new Response(JSON.stringify({ bundles: [] }), { status: 200 });
      return new Response("", { status: 204 });
    }));
    return calls;
  }

  it("opens an edit and throws it away when the account can release the app", async () => {
    const calls = stubEdits(200, { id: "e1" });
    const result = await checkPlayAccess({ packageName: "com.acme.app", serviceAccountJson });
    expect(result).toEqual({ status: "ok", clientEmail: "builds@sitepong-play.iam.gserviceaccount.com", bundleSha256s: [] });
    expect(calls.map((c) => c.method)).toEqual(["POST", "POST", "GET", "DELETE"]);
    expect(calls[2].url).toContain("/applications/com.acme.app/edits/e1/bundles");
    expect(calls[3].url).toContain("/applications/com.acme.app/edits/e1");
  });

  it("says no_permission when Google refuses the account", async () => {
    stubEdits(403, { error: { message: "The caller does not have permission" } });
    const result = await checkPlayAccess({ packageName: "com.acme.app", serviceAccountJson });
    expect(result.status).toBe("no_permission");
    expect(result.detail).toBe("The caller does not have permission");
  });

  it("says not_found for an app Play doesn't know (or that never had a build)", async () => {
    stubEdits(404, { error: { message: "Package not found: com.acme.app." } });
    expect((await checkPlayAccess({ packageName: "com.acme.app", serviceAccountJson })).status).toBe("not_found");
  });

  it("says error for a key that isn't a service account", async () => {
    expect((await checkPlayAccess({ packageName: "com.acme.app", serviceAccountJson: "{}" })).status).toBe("error");
  });
});
