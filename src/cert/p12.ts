/**
 * PKCS#12 (.p12) packaging — bundles a certificate + private key into an
 * encrypted .p12 file, which is the format Apple's codesign, xcodebuild,
 * and Fastlane's cert action all expect for distribution signing.
 *
 * Uses node-forge's pkcs12.toPkcs12Asn1 which emits the legacy-compatible
 * format (3DES + RC2) that Keychain Access, iTMSTransporter, and older
 * Apple tooling accept. OpenSSL 3's default format requires the -legacy
 * flag and is not portable; node-forge sidesteps that entirely.
 */

// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore — node-forge ships its own types but not ESM-friendly
import forge from "node-forge";

export interface BundleP12Options {
  /** Certificate: PEM string, or raw DER Buffer as returned by PortalClient.downloadCertificate */
  certificate: Buffer | string;
  /** PEM-encoded RSA private key (as produced by generateRSACSR) */
  privateKeyPem: string;
  /** Password used to encrypt the .p12 */
  password: string;
  /** Friendly name embedded in the bag (shown in Keychain Access) */
  friendlyName?: string;
}

function derBufferToPem(der: Buffer): string {
  const b64 = der.toString("base64");
  const lines: string[] = [];
  for (let i = 0; i < b64.length; i += 64) lines.push(b64.slice(i, i + 64));
  return `-----BEGIN CERTIFICATE-----\n${lines.join("\n")}\n-----END CERTIFICATE-----\n`;
}

function normalizeCertPem(input: Buffer | string): string {
  if (typeof input === "string") {
    if (input.includes("BEGIN CERTIFICATE")) return input;
    // Raw base64 string without headers
    const b64 = input.replace(/\s+/g, "");
    return derBufferToPem(Buffer.from(b64, "base64"));
  }
  return derBufferToPem(input);
}

/**
 * Create a PKCS#12 buffer containing the given cert + private key,
 * encrypted with `password`. Returns a Buffer suitable for writing to
 * disk or uploading as a form field.
 */
export function bundleP12(options: BundleP12Options): Buffer {
  const certPem = normalizeCertPem(options.certificate);
  const cert = forge.pki.certificateFromPem(certPem);
  const privateKey = forge.pki.privateKeyFromPem(options.privateKeyPem);

  const friendlyName = options.friendlyName ?? "fastnode signing identity";

  // node-forge picks 3DES for keys and RC2 for certs by default, which is
  // exactly what legacy Apple tooling expects. We pass friendlyName via the
  // bag attributes so Keychain Access shows a readable name.
  const p12Asn1 = forge.pkcs12.toPkcs12Asn1(
    privateKey,
    [cert],
    options.password,
    {
      friendlyName,
      generateLocalKeyId: true,
      algorithm: "3des",
    }
  );
  const der = forge.asn1.toDer(p12Asn1).getBytes();
  return Buffer.from(der, "binary");
}
