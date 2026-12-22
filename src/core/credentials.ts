import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export class CredentialManager {
  private serviceName: string;

  constructor(serviceName = "fastnode") {
    this.serviceName = serviceName;
  }

  async get(service: string, account: string): Promise<string | null> {
    // Check env vars first
    const envKey = `${service.toUpperCase()}_${account.toUpperCase()}`.replace(/[^A-Z0-9]/g, "_");
    if (process.env[envKey]) return process.env[envKey]!;

    // Try macOS keychain
    if (process.platform === "darwin") {
      try {
        const { stdout } = await execFileAsync("security", [
          "find-generic-password",
          "-s", service,
          "-a", account,
          "-w",
        ]);
        return stdout.trim();
      } catch {
        return null;
      }
    }

    return null;
  }

  async set(service: string, account: string, password: string): Promise<void> {
    if (process.platform === "darwin") {
      await execFileAsync("security", [
        "add-generic-password",
        "-U",
        "-s", service,
        "-a", account,
        "-w", password,
      ]);
    }
  }

  async delete(service: string, account: string): Promise<void> {
    if (process.platform === "darwin") {
      try {
        await execFileAsync("security", [
          "delete-generic-password",
          "-s", service,
          "-a", account,
        ]);
      } catch {
        // May not exist
      }
    }
  }
}
