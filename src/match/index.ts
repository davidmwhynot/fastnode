import { join, extname } from "node:path";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import type { AppStoreConnectClient } from "../client/index.js";
import type { CertificateType, ProfileType } from "../types/index.js";
import type { CertResult } from "../cert/cert.js";
import type { SighResult } from "../sigh/index.js";
import { createStorage, type StorageMode } from "./storage/index.js";
import { decryptFiles, encryptFiles } from "./encryption.js";
export { encrypt, decrypt, encryptV2, decryptV2, decryptV1, encryptFiles, decryptFiles } from "./encryption.js";

export interface MatchOptions {
  client: AppStoreConnectClient;
  type: "development" | "appstore" | "adhoc" | "enterprise";
  appIdentifiers: string[];
  storageMode: StorageMode;
  gitUrl?: string;
  gitBranch?: string;
  /** Path to an SSH private key file. */
  gitPrivateKey?: string;
  /** Raw SSH private key content (alternative to `gitPrivateKey`). */
  gitPrivateKeyContent?: string;
  /** HTTP Basic auth credentials for the git remote. */
  gitBasicAuth?: { user: string; pass: string };
  /** HTTP Bearer token for the git remote. */
  gitBearerToken?: string;
  /** Override the commit author name. */
  gitUserName?: string;
  /** Override the commit author email. */
  gitUserEmail?: string;
  /** Disable the default `--depth 1` shallow clone. */
  shallowClone?: boolean;
  s3Bucket?: string;
  s3Region?: string;
  localPath?: string;
  password?: string;
  readonly?: boolean;
  force?: boolean;
  keychainName?: string;
  keychainPassword?: string;
  teamId?: string;
  platform?: "ios" | "macos" | "tvos" | "catalyst";
}

export interface MatchResult {
  certificates: CertResult[];
  profiles: SighResult[];
}

function profileTypeForMatch(
  type: MatchOptions["type"],
  platform: MatchOptions["platform"]
): ProfileType {
  const p = platform ?? "ios";
  switch (type) {
    case "development":
      if (p === "macos") return "MAC_APP_DEVELOPMENT";
      if (p === "tvos") return "TVOS_APP_DEVELOPMENT";
      if (p === "catalyst") return "MAC_CATALYST_APP_DEVELOPMENT";
      return "IOS_APP_DEVELOPMENT";
    case "adhoc":
      if (p === "tvos") return "TVOS_APP_ADHOC";
      return "IOS_APP_ADHOC";
    case "enterprise":
      if (p === "macos") return "MAC_APP_INHOUSE";
      if (p === "tvos") return "TVOS_APP_INHOUSE";
      if (p === "catalyst") return "MAC_CATALYST_APP_INHOUSE";
      return "IOS_APP_INHOUSE";
    default:
      if (p === "macos") return "MAC_APP_STORE";
      if (p === "tvos") return "TVOS_APP_STORE";
      if (p === "catalyst") return "MAC_CATALYST_APP_STORE";
      return "IOS_APP_STORE";
  }
}

function certTypeForMatch(
  type: MatchOptions["type"],
  platform: MatchOptions["platform"]
): CertificateType {
  const p = platform ?? "ios";
  if (type === "development") {
    return p === "macos" ? "MAC_APP_DEVELOPMENT" : "IOS_DEVELOPMENT";
  }
  return p === "macos" ? "MAC_APP_DISTRIBUTION" : "IOS_DISTRIBUTION";
}

function certSubdir(type: MatchOptions["type"]): string {
  return type === "development" ? "development" : "distribution";
}

function profileSubdir(type: MatchOptions["type"]): string {
  switch (type) {
    case "development": return "development";
    case "adhoc": return "adhoc";
    case "enterprise": return "enterprise";
    default: return "appstore";
  }
}

export async function syncSigningAssets(
  options: MatchOptions
): Promise<MatchResult> {
  const password = options.password ?? process.env.MATCH_PASSWORD ?? "";
  if (!password) {
    throw new Error("Match password is required. Set MATCH_PASSWORD or pass password option.");
  }

  // Initialize storage
  const storage = await createStorage({
    mode: options.storageMode,
    gitUrl: options.gitUrl,
    gitBranch: options.gitBranch,
    gitPrivateKey: options.gitPrivateKey,
    gitPrivateKeyContent: options.gitPrivateKeyContent,
    gitBasicAuth: options.gitBasicAuth,
    gitBearerToken: options.gitBearerToken,
    gitUserName: options.gitUserName,
    gitUserEmail: options.gitUserEmail,
    shallowClone: options.shallowClone,
    s3Bucket: options.s3Bucket,
    s3Region: options.s3Region,
    localPath: options.localPath,
    teamId: options.teamId,
  });

  const workDir = await storage.download();

  // Decrypt files
  await decryptFiles(workDir, password);

  const certificates: CertResult[] = [];
  const profiles: SighResult[] = [];
  const filesToCommit: string[] = [];

  const certDir = join(workDir, "certs", certSubdir(options.type));
  const profileDir = join(workDir, "profiles", profileSubdir(options.type));

  for (const appId of options.appIdentifiers) {
    // Check for existing certificate
    let certResult: CertResult | null = null;
    const certFiles = existsSync(certDir) ? await findFilesWithExt(certDir, ".cer") : [];

    if (certFiles.length > 0 && !options.force) {
      // Use existing cert from storage
      const certContent = await readFile(certFiles[0]);
      certResult = {
        certificate: null as any, // Stored cert doesn't have full API object
        privateKey: "",
        certificateContent: certContent,
        certPath: certFiles[0],
      };
    } else if (!options.readonly) {
      // Generate new cert
      const { createCertificate } = await import("../cert/cert.js");
      certResult = await createCertificate({
        client: options.client,
        type: certTypeForMatch(options.type, options.platform),
        outputDir: certDir,
        keychainPath: options.keychainName,
        keychainPassword: options.keychainPassword,
      });
      if (certResult.certPath) filesToCommit.push(certResult.certPath);
      if (certResult.p12Path) filesToCommit.push(certResult.p12Path);
    }

    if (certResult) certificates.push(certResult);

    // Check for existing profile
    const profileFiles = existsSync(profileDir) ? await findFilesWithExt(profileDir, ".mobileprovision") : [];
    const matchingProfile = profileFiles.find((f) => f.includes(appId));

    if (matchingProfile && !options.force) {
      const profileContent = await readFile(matchingProfile);
      profiles.push({
        profile: null as any,
        profileContent,
        uuid: "",
        name: "",
        filePath: matchingProfile,
      });
    } else if (!options.readonly) {
      // Generate new profile
      const { createProfile } = await import("../sigh/index.js");
      const profileType = profileTypeForMatch(options.type, options.platform);
      const sighResult = await createProfile({
        client: options.client,
        bundleIdentifier: appId,
        profileType,
        outputDir: profileDir,
        skipInstall: false,
      });
      if (sighResult.filePath) filesToCommit.push(sighResult.filePath);
      profiles.push(sighResult);
    }
  }

  // Encrypt and save changes
  if (filesToCommit.length > 0 && !options.readonly) {
    await encryptFiles(workDir, password);
    // Mirror Fastlane's match commit message: `[fastlane-match] Updated
    // {type} and profile for {appId}` — adapted for fastnode and multiple
    // app identifiers.
    const appList = options.appIdentifiers.join(", ");
    const message = `[fastlane-match] Updated ${options.type} and profile for ${appList}`;
    await storage.saveChanges(filesToCommit, message);
  }

  await storage.cleanup();

  return { certificates, profiles };
}

async function findFilesWithExt(dir: string, ext: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const results: string[] = [];
  for (const entry of entries) {
    const fullPath = join(dir, entry.name);
    if (!entry.isDirectory() && extname(entry.name) === ext) {
      results.push(fullPath);
    }
  }
  return results;
}
