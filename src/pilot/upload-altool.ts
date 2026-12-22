import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { writeFile, unlink, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import type { PilotUploadOptions, UploadResult } from "./types.js";

/**
 * Upload a build to TestFlight via Apple's `altool` (macOS only).
 *
 * altool ships with Xcode command-line tools. It provides richer error
 * output than iTMSTransporter but is only available on macOS.
 */
export async function uploadWithAltool(
  options: PilotUploadOptions
): Promise<UploadResult> {
  if (!existsSync(options.ipaPath)) {
    throw new Error(`File not found: ${options.ipaPath}`);
  }

  const platform = options.platform ?? "ios";
  const timeout = options.timeout ?? 1_800_000; // 30 min

  // Write temp .p8 key file — altool reads from API_PRIVATE_KEYS_DIR
  const keyDir = await mkdtemp(join(tmpdir(), "fastnode-altool-"));
  const keyPath = join(keyDir, `AuthKey_${options.apiKeyId}.p8`);
  await writeFile(keyPath, options.apiPrivateKey);

  return new Promise<UploadResult>((resolve) => {
    const args = [
      "altool",
      "--upload-app",
      "-f",
      options.ipaPath,
      "-t",
      platform,
      "--apiKey",
      options.apiKeyId,
      "--apiIssuer",
      options.apiIssuerId,
    ];

    const child = spawn("xcrun", args, {
      env: { ...process.env, API_PRIVATE_KEYS_DIR: keyDir },
      stdio: ["ignore", "pipe", "pipe"],
    });

    let output = "";
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
    }, timeout);

    const onData = (data: Buffer) => {
      const chunk = data.toString();
      output += chunk;
      options.onOutput?.(chunk);
    };

    child.stdout.on("data", onData);
    child.stderr.on("data", onData);

    child.on("close", async (code) => {
      clearTimeout(timer);
      await unlink(keyPath).catch(() => {});
      await rm(keyDir, { recursive: true, force: true }).catch(() => {});
      resolve({ success: code === 0, output, backend: "altool" });
    });
  });
}
