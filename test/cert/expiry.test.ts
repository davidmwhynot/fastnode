import { describe, it, expect } from "vitest";
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore — node-forge ships its own types but not ESM-friendly
import forge from "node-forge";
import { parseCertificateExpiry } from "../../src/cert/expiry";
import { bundleP12 } from "../../src/cert/p12";

/**
 * parseCertificateExpiry must read the notAfter out of the three shapes the
 * dashboard actually uploads (DER .cer, PEM, and password-protected .p12) with
 * no native tooling, and must fail soft (null) rather than throw.
 */

const NOT_AFTER = new Date("2027-04-12T00:00:00Z");

/** Build a self-signed cert + key pair with a fixed notAfter for assertions. */
function makeCert() {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = "0A1B2C3D";
  cert.validity.notBefore = new Date("2026-04-12T00:00:00Z");
  cert.validity.notAfter = NOT_AFTER;
  const attrs = [{ name: "commonName", value: "Apple Distribution: Test" }];
  cert.setSubject(attrs);
  cert.setIssuer(attrs);
  cert.sign(keys.privateKey, forge.md.sha256.create());
  return { cert, keys };
}

describe("parseCertificateExpiry", () => {
  it("reads notAfter + serial from a DER .cer (base64)", () => {
    const { cert } = makeCert();
    const der = forge.asn1.toDer(forge.pki.certificateToAsn1(cert)).getBytes();
    const base64 = Buffer.from(der, "binary").toString("base64");

    const info = parseCertificateExpiry(base64);
    expect(info?.notAfter).toBe(NOT_AFTER.toISOString());
    expect(info?.serialHex).toBe("A1B2C3D");
  });

  it("reads notAfter from a PEM cert (base64)", () => {
    const { cert } = makeCert();
    const pem = forge.pki.certificateToPem(cert);
    const base64 = Buffer.from(pem, "utf-8").toString("base64");

    expect(parseCertificateExpiry(base64)?.notAfter).toBe(NOT_AFTER.toISOString());
  });

  it("reads notAfter from a password-protected .p12", () => {
    const { cert, keys } = makeCert();
    const privateKeyPem = forge.pki.privateKeyToPem(keys.privateKey);
    const certPem = forge.pki.certificateToPem(cert);
    const p12 = bundleP12({ certificate: certPem, privateKeyPem, password: "hunter2" });
    const base64 = p12.toString("base64");

    expect(parseCertificateExpiry(base64, "hunter2")?.notAfter).toBe(NOT_AFTER.toISOString());
  });

  it("returns null (never throws) on garbage or empty input", () => {
    expect(parseCertificateExpiry("")).toBeNull();
    expect(parseCertificateExpiry("bm90LWEtY2VydA==")).toBeNull();
    expect(parseCertificateExpiry("!!! not base64 !!!")).toBeNull();
  });
});
