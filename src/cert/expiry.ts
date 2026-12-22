/**
 * Certificate expiry extraction — reads the notAfter date (and serial) out of
 * an uploaded signing certificate WITHOUT any native tooling, so it runs the
 * same on a Linux API host as on a macOS build runner.
 *
 * Accepts the three shapes users actually upload for a distribution identity:
 *   - a PKCS#12 (.p12) bundle (cert + key), which needs the export password
 *   - a DER-encoded X.509 certificate (.cer)
 *   - a PEM-encoded certificate
 * plus the base64-of-any-of-those that the dashboard sends over the wire.
 *
 * Everything is best-effort: a parse failure returns null so a bad/omitted
 * password never blocks saving a credential — we simply don't learn the date.
 */

// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore — node-forge ships its own types but not ESM-friendly
import forge from "node-forge";

export interface CertExpiryInfo {
  /** ISO-8601 notAfter (expiry) instant. */
  notAfter: string;
  /** Uppercase hex serial number, or null when unavailable. */
  serialHex: string | null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function fromForgeCert(cert: any): CertExpiryInfo {
  const serial: string | undefined = cert?.serialNumber;
  return {
    notAfter: new Date(cert.validity.notAfter).toISOString(),
    serialHex: serial ? serial.replace(/^0+/, "").toUpperCase() || serial.toUpperCase() : null,
  };
}

/**
 * Parse a certificate's expiry from base64 material. `password` is only used
 * (and only needed) when the material is a .p12. Returns null when nothing
 * parseable is found.
 */
export function parseCertificateExpiry(
  base64: string,
  password?: string | null,
): CertExpiryInfo | null {
  if (!base64) return null;
  try {
    const clean = base64.replace(/\s+/g, "");
    const decoded = Buffer.from(clean, "base64");

    // The uploaded bytes might themselves be PEM text (a .cer/.pem opened as
    // text and re-encoded) — cheapest to detect, no ASN.1 needed.
    const asText = decoded.toString("utf-8");
    if (asText.includes("BEGIN CERTIFICATE")) {
      return fromForgeCert(forge.pki.certificateFromPem(asText));
    }

    const binary = decoded.toString("binary");

    // Try PKCS#12 first (the common "export identity from Keychain" case).
    try {
      const p12Asn1 = forge.asn1.fromDer(binary);
      const p12 = forge.pkcs12.pkcs12FromAsn1(p12Asn1, false, password ?? "");
      const bags = p12.getBags({ bagType: forge.pki.oids.certBag });
      const certBags = bags[forge.pki.oids.certBag] ?? [];
      // Prefer the leaf (latest notBefore) so we don't report an intermediate.
      let leaf: any = null; // eslint-disable-line @typescript-eslint/no-explicit-any
      for (const b of certBags) {
        if (!b.cert) continue;
        if (!leaf || new Date(b.cert.validity.notBefore) > new Date(leaf.validity.notBefore)) {
          leaf = b.cert;
        }
      }
      if (leaf) return fromForgeCert(leaf);
    } catch {
      /* not a p12, or wrong/absent password — fall through */
    }

    // Fall back to a bare DER X.509 certificate (.cer).
    try {
      const certAsn1 = forge.asn1.fromDer(binary);
      return fromForgeCert(forge.pki.certificateFromAsn1(certAsn1));
    } catch {
      /* not a bare cert either */
    }

    return null;
  } catch {
    return null;
  }
}
