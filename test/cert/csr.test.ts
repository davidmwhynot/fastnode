import { describe, it, expect } from "vitest";
import { generateCSR } from "../../src/cert/csr.js";

describe("generateCSR", () => {
  it("generates a valid PEM-encoded CSR", async () => {
    const { csr, privateKey } = await generateCSR();

    // CSR should be PEM-encoded
    expect(csr).toContain("-----BEGIN CERTIFICATE REQUEST-----");
    expect(csr).toContain("-----END CERTIFICATE REQUEST-----");

    // Private key should be PEM-encoded PKCS#8
    expect(privateKey).toContain("-----BEGIN PRIVATE KEY-----");
    expect(privateKey).toContain("-----END PRIVATE KEY-----");
  });

  it("generates unique key pairs each time", async () => {
    const result1 = await generateCSR();
    const result2 = await generateCSR();

    // Private keys should be different
    expect(result1.privateKey).not.toBe(result2.privateKey);
    // CSRs should also be different (different keys = different CSRs)
    expect(result1.csr).not.toBe(result2.csr);
  });

  it("generates an EC P-256 key", async () => {
    const { privateKey } = await generateCSR();

    // Import the key to verify it's EC P-256
    const { webcrypto } = await import("node:crypto");
    const keyData = Buffer.from(
      privateKey
        .replace("-----BEGIN PRIVATE KEY-----", "")
        .replace("-----END PRIVATE KEY-----", "")
        .replace(/\s/g, ""),
      "base64"
    );
    const imported = await webcrypto.subtle.importKey(
      "pkcs8",
      keyData,
      { name: "ECDSA", namedCurve: "P-256" },
      true,
      ["sign"]
    );
    expect(imported.algorithm).toMatchObject({ name: "ECDSA", namedCurve: "P-256" });
  });
});
