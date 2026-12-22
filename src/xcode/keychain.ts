import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { copyFile, mkdir, unlink } from "node:fs/promises";
import { join } from "node:path";
import { homedir } from "node:os";
import { randomBytes } from "node:crypto";
import { requireMacOS } from "./platform.js";

const execFileAsync = promisify(execFile);

export interface KeychainHandle {
  path: string;
  password: string;
  cleanup(): Promise<void>;
}

export async function createKeychain(options: {
  name: string;
  password?: string;
}): Promise<KeychainHandle> {
  requireMacOS("keychain");

  const password = options.password ?? randomBytes(16).toString("hex");
  const keychainName = `${options.name}.keychain-db`;
  const keychainPath = join(homedir(), "Library", "Keychains", keychainName);

  await execFileAsync("security", ["create-keychain", "-p", password, keychainPath]);
  // No flags: clears both the sleep lock and the idle timeout.
  //
  // "-lut 21600" locks the keychain when the system sleeps, which on a laptop
  // build host means any sleep part way through a build makes every codesign
  // after it fail with errSecInternalComponent — a failure that reads as a
  // certificate problem and is not one. A keychain created per build and torn
  // down after has nothing to gain from locking while that build still runs.
  // servers/build/src/keychain.ts carried the same line; this is the same fix.
  await execFileAsync("security", ["set-keychain-settings", keychainPath]);
  await execFileAsync("security", ["unlock-keychain", "-p", password, keychainPath]);

  // Add to search list
  const { stdout: currentList } = await execFileAsync("security", ["list-keychains", "-d", "user"]);
  const keychains = currentList.split("\n").map((k) => k.trim().replace(/"/g, "")).filter(Boolean);
  const searchList = [keychainPath, ...keychains];
  if (!searchList.includes("/Library/Keychains/System.keychain")) {
    searchList.push("/Library/Keychains/System.keychain");
  }
  await execFileAsync("security", ["list-keychains", "-d", "user", "-s", ...searchList]);

  // Download and import WWDR cert
  try {
    const wwdrPath = "/tmp/AppleWWDRCAG3.cer";
    await execFileAsync("curl", ["-sfo", wwdrPath, "https://www.apple.com/certificateauthority/AppleWWDRCAG3.cer"]);
    await execFileAsync("security", ["import", wwdrPath, "-k", keychainPath, "-T", "/usr/bin/codesign"]);
  } catch {
    // Non-fatal
  }

  return {
    path: keychainPath,
    password,
    cleanup: () => cleanupKeychain({ path: keychainPath, password, cleanup: async () => {} }),
  };
}

export async function importCertificate(
  keychainPath: string,
  certPath: string,
  password?: string
): Promise<void> {
  requireMacOS("keychain");

  const isCer = certPath.endsWith(".cer") || certPath.endsWith(".pem");
  const args = isCer
    ? ["import", certPath, "-k", keychainPath, "-T", "/usr/bin/codesign", "-T", "/usr/bin/security"]
    : ["import", certPath, "-k", keychainPath, "-P", password ?? "", "-T", "/usr/bin/codesign", "-T", "/usr/bin/security"];

  try {
    await execFileAsync("security", args);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    if (!msg.includes("already exists")) throw err;
  }
}

export async function installProfile(
  profilePath: string,
  uuid: string
): Promise<string> {
  const profilesDir = join(homedir(), "Library", "MobileDevice", "Provisioning Profiles");
  await mkdir(profilesDir, { recursive: true });
  const dest = join(profilesDir, `${uuid}.mobileprovision`);
  await copyFile(profilePath, dest);
  return dest;
}

export async function cleanupKeychain(handle: KeychainHandle): Promise<void> {
  try {
    await execFileAsync("security", ["delete-keychain", handle.path]);
  } catch {
    // Keychain may already be deleted
  }
}
