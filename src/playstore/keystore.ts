/**
 * Upload keystore generation — what `keytool -genkeypair` does, without a JDK.
 *
 * With Play App Signing, Google holds the key users' devices see; this is
 * only the *upload* key, which Play pins on the first upload and then checks
 * every later upload against (a lost one is reset in Play Console). The file
 * is PKCS#12, the default keystore type since JDK 9, so Gradle's signing
 * config loads it as-is, whatever the file is called.
 */

import { generateKeyPairSync, randomBytes } from "node:crypto";

// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore — node-forge ships its own types but not ESM-friendly
import forge from "node-forge";

export interface GenerateUploadKeystoreOptions {
  /** Alias of the key entry (what Gradle's `keyAlias` names). Default "upload". */
  alias?: string;
  /** Common name on the certificate, e.g. the app or company name. */
  commonName: string;
  /** Validity in years. Play requires a key valid until at least 2033; default 30. */
  validityYears?: number;
}

export interface UploadKeystore {
  /** The PKCS#12 keystore bytes. */
  keystore: Buffer;
  alias: string;
  /** PKCS#12 has one password for the store and the key, so both fields carry it. */
  password: string;
  /** SHA-256 of the certificate, colon-separated hex — what Play Console shows for the upload key. */
  sha256: string;
}

/** A password Gradle and keytool both take without quoting. */
function randomPassword(): string {
  return randomBytes(24).toString("base64url");
}

export function certificateSha256(certDer: Buffer): string {
  const md = forge.md.sha256.create();
  md.update(certDer.toString("binary"));
  return md.digest().toHex().toUpperCase().match(/../g)!.join(":");
}

export function generateUploadKeystore(options: GenerateUploadKeystoreOptions): UploadKeystore {
  const alias = options.alias ?? "upload";
  const password = randomPassword();

  // node's RSA keygen is native; forge's is pure JS and takes seconds.
  const { privateKey: keyPem } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
    publicKeyEncoding: { type: "spki", format: "pem" },
  });
  const privateKey = forge.pki.privateKeyFromPem(keyPem);
  const publicKey = forge.pki.setRsaPublicKey(privateKey.n, privateKey.e);

  const cert = forge.pki.createCertificate();
  cert.publicKey = publicKey;
  // Positive, non-zero serial (a leading 0x00 byte keeps the high bit clear).
  cert.serialNumber = "00" + randomBytes(16).toString("hex");
  const now = new Date();
  cert.validity.notBefore = now;
  cert.validity.notAfter = new Date(now);
  cert.validity.notAfter.setFullYear(now.getFullYear() + (options.validityYears ?? 30));
  const subject = [{ name: "commonName", value: options.commonName.slice(0, 64) || "Upload key" }];
  cert.setSubject(subject);
  cert.setIssuer(subject);
  cert.sign(privateKey, forge.md.sha256.create());

  const p12Asn1 = forge.pkcs12.toPkcs12Asn1(privateKey, [cert], password, {
    friendlyName: alias,
    generateLocalKeyId: true,
    algorithm: "3des",
  });
  const keystore = Buffer.from(forge.asn1.toDer(p12Asn1).getBytes(), "binary");
  const certDer = Buffer.from(forge.asn1.toDer(forge.pki.certificateToAsn1(cert)).getBytes(), "binary");

  return { keystore, alias, password, sha256: certificateSha256(certDer) };
}
