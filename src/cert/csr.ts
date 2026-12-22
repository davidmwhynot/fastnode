import * as x509 from "@peculiar/x509";
import { webcrypto, generateKeyPairSync } from "node:crypto";
import { execSync } from "node:child_process";
import { writeFileSync, readFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

// Register the Node.js crypto provider.
x509.cryptoProvider.set(webcrypto as unknown as Parameters<typeof x509.cryptoProvider.set>[0]);

function toPem(header: string, der: Buffer): string {
  const b64 = der.toString("base64");
  const lines: string[] = [];
  for (let i = 0; i < b64.length; i += 64) lines.push(b64.slice(i, i + 64));
  return `-----BEGIN ${header}-----\n${lines.join("\n")}\n-----END ${header}-----`;
}

/**
 * Generate EC P-256 CSR — used by App Store Connect API (JWT auth).
 */
export async function generateCSR(): Promise<{ csr: string; privateKey: string }> {
  const algorithm = { name: "ECDSA", namedCurve: "P-256" } as const;
  const keyPair = await webcrypto.subtle.generateKey(algorithm, true, ["sign", "verify"]);

  const csr = await x509.Pkcs10CertificateRequestGenerator.create({
    name: "CN=PEM",
    keys: keyPair,
    signingAlgorithm: { name: "ECDSA", hash: "SHA-256" },
  });

  const pkcs8 = await webcrypto.subtle.exportKey("pkcs8", keyPair.privateKey);
  return {
    csr: csr.toString("pem"),
    privateKey: toPem("PRIVATE KEY", Buffer.from(pkcs8)),
  };
}

/**
 * Generate RSA 2048 CSR — required by Apple Developer Portal (session auth).
 * Matches Fastlane's create_certificate_signing_request which uses RSA 2048.
 */
export function generateRSACSR(): { csr: string; privateKey: string } {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
    publicKeyEncoding: { type: "spki", format: "pem" },
  });

  // Generate CSR using openssl (Node crypto doesn't have native CSR generation for RSA)
  const keyPath = join(tmpdir(), `fastnode-rsa-${Date.now()}.pem`);
  const csrPath = join(tmpdir(), `fastnode-rsa-${Date.now()}.csr`);

  try {
    writeFileSync(keyPath, privateKey);
    execSync(`openssl req -new -key "${keyPath}" -out "${csrPath}" -subj "/CN=PEM" 2>/dev/null`);
    const csr = readFileSync(csrPath, "utf-8");
    return { csr, privateKey };
  } finally {
    try { unlinkSync(keyPath); } catch {}
    try { unlinkSync(csrPath); } catch {}
  }
}
