import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { createHash } from "node:crypto";
import type { AppStoreConnectClient } from "../client/index.js";
import type { Certificate, CertificateType } from "../types/index.js";
import { generateCSR } from "./csr.js";

const execFileAsync = promisify(execFile);

export interface CertOptions {
  client: AppStoreConnectClient;
  type?: CertificateType;
  development?: boolean;
  force?: boolean;
  outputDir?: string;
  keychainPath?: string;
  keychainPassword?: string;
  platform?: "ios" | "macos";
}

export interface CertResult {
  certificate: Certificate;
  privateKey: string;
  certificateContent: Buffer;
  certPath?: string;
  p12Path?: string;
}

function resolveCertificateTypes(options: CertOptions): CertificateType[] {
  if (options.type) return [options.type];

  const platform = options.platform ?? "ios";
  if (options.development) {
    return platform === "macos" ? ["MAC_APP_DEVELOPMENT"] : ["IOS_DEVELOPMENT"];
  }
  return platform === "macos"
    ? ["MAC_APP_DISTRIBUTION"]
    : ["IOS_DISTRIBUTION"];
}

export async function findValidCertificates(
  options: Omit<CertOptions, "force">
): Promise<Certificate[]> {
  const types = resolveCertificateTypes(options as CertOptions);
  const certs = await options.client.certificates.list({
    filter: { certificateType: types },
    limit: 200,
  });

  const now = new Date();
  return certs.filter(
    (c) => new Date(c.attributes.expirationDate) > now
  );
}

export async function createCertificate(
  options: CertOptions
): Promise<CertResult> {
  // Check for existing valid certs unless force
  if (!options.force) {
    const existing = await findValidCertificates(options);
    if (existing.length > 0) {
      const cert = existing[0];
      const content = Buffer.from(cert.attributes.certificateContent, "base64");
      const result: CertResult = {
        certificate: cert,
        privateKey: "",
        certificateContent: content,
      };

      if (options.outputDir) {
        await mkdir(options.outputDir, { recursive: true });
        const certPath = join(options.outputDir, `${cert.id}.cer`);
        await writeFile(certPath, content);
        result.certPath = certPath;
      }

      return result;
    }
  }

  // Generate CSR and create new certificate
  const types = resolveCertificateTypes(options);
  const { csr, privateKey } = await generateCSR();

  const cert = await options.client.certificates.create({
    certificateType: types[0],
    csrContent: csr,
  });

  const content = Buffer.from(cert.attributes.certificateContent, "base64");

  const result: CertResult = {
    certificate: cert,
    privateKey,
    certificateContent: content,
  };

  // Write files if outputDir provided
  if (options.outputDir) {
    await mkdir(options.outputDir, { recursive: true });

    const certPath = join(options.outputDir, `${cert.id}.cer`);
    await writeFile(certPath, content);
    result.certPath = certPath;

    const keyPath = join(options.outputDir, `${cert.id}.p12`);
    await writeFile(keyPath, privateKey);
    result.p12Path = keyPath;
  }

  // Import to keychain if on macOS
  if (options.keychainPath && process.platform === "darwin") {
    await importToKeychain(
      content,
      options.keychainPath,
      options.keychainPassword
    );
  }

  return result;
}

export async function revokeCertificate(
  client: AppStoreConnectClient,
  id: string
): Promise<void> {
  await client.certificates.revoke(id);
}

export async function downloadCertificate(
  client: AppStoreConnectClient,
  id: string
): Promise<Buffer> {
  const cert = await client.certificates.get(id);
  return Buffer.from(cert.attributes.certificateContent, "base64");
}

export async function revokeExpiredCertificates(
  options: CertOptions
): Promise<number> {
  const types = resolveCertificateTypes(options);
  const certs = await options.client.certificates.list({
    filter: { certificateType: types },
  });

  const now = new Date();
  let count = 0;
  for (const cert of certs) {
    if (new Date(cert.attributes.expirationDate) <= now) {
      try {
        await options.client.certificates.revoke(cert.id);
        count++;
      } catch {
        // Ignore revocation failures for already-revoked certs
      }
    }
  }
  return count;
}

async function importToKeychain(
  certData: Buffer,
  keychainPath: string,
  keychainPassword?: string
): Promise<void> {
  const { tmpdir } = await import("node:os");
  const tempCertPath = join(tmpdir(), `fastnode-cert-${Date.now()}.cer`);
  await writeFile(tempCertPath, certData);

  try {
    const args = [
      "import",
      tempCertPath,
      "-k",
      keychainPath,
      "-T",
      "/usr/bin/codesign",
      "-T",
      "/usr/bin/security",
    ];

    await execFileAsync("security", args);

    // Set partition list if keychain password provided
    if (keychainPassword) {
      await execFileAsync("security", [
        "set-key-partition-list",
        "-S",
        "apple-tool:,apple:,codesign:",
        "-s",
        "-k",
        keychainPassword,
        keychainPath,
      ]);
    }
  } finally {
    const { unlink } = await import("node:fs/promises");
    await unlink(tempCertPath).catch(() => {});
  }
}
