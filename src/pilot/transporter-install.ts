import { spawn } from "node:child_process";
import { existsSync } from "node:fs";

/**
 * Locate the iTMSTransporter binary on this host.
 *
 * Apple ships iTMSTransporter as a Java-based tool bundled with Xcode
 * on macOS, and as a standalone Linux distribution used by media
 * publishers for CI. Either works for uploading IPAs — same protocol,
 * same ASC API key format.
 *
 * Resolution order:
 *   1. ITMSTRANSPORTER_BIN env var (pinning for prod deployments)
 *   2. Well-known system paths for the host OS
 *   3. Throw with a clear install hint
 *
 * We deliberately do NOT auto-download Transporter. Apple's download
 * URL is not versioned and the license/redistribution story is fuzzy.
 * Prod hosts should install it once via apt/brew/manual, then pin via
 * env var so CI is reproducible.
 */
export async function resolveTransporter(): Promise<string> {
  // 1. Env override — the canonical path for prod
  const override = process.env.ITMSTRANSPORTER_BIN;
  if (override) {
    if (!existsSync(override)) {
      throw new Error(
        `ITMSTRANSPORTER_BIN is set to "${override}" but that path does not exist.`
      );
    }
    return override;
  }

  // 2. Well-known system paths, in preferred order per OS
  const candidates =
    process.platform === "darwin"
      ? [
          // Xcode 15+: Transporter.app bundled with Xcode
          "/Applications/Xcode.app/Contents/SharedFrameworks/ContentDeliveryServices.framework/Versions/A/itms/bin/iTMSTransporter",
          // Standalone Transporter.app from the Mac App Store
          "/Applications/Transporter.app/Contents/itms/bin/iTMSTransporter",
        ]
      : [
          "/usr/local/itms/bin/iTMSTransporter",
          "/opt/itms/bin/iTMSTransporter",
          "/usr/local/bin/iTMSTransporter",
        ];

  for (const path of candidates) {
    if (existsSync(path)) return path;
  }

  throw new Error(
    [
      "iTMSTransporter not found.",
      "",
      "Install options:",
      process.platform === "darwin"
        ? "  - Install Xcode (includes Transporter)"
        : "  - Download Apple's standalone iTMSTransporter package for Linux",
      "  - Or set ITMSTRANSPORTER_BIN to the absolute path of the binary",
      "",
      `Searched: ${candidates.join(", ")}`,
    ].join("\n")
  );
}

/**
 * Verify that Java is available on PATH. iTMSTransporter is a Java
 * application and won't run without a JRE.
 */
export async function verifyJava(): Promise<{ version: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn("java", ["-version"], { stdio: ["ignore", "pipe", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (d: Buffer) => {
      stderr += d.toString();
    });
    child.on("error", (err) => {
      reject(
        new Error(
          `java not found on PATH (${err.message}). Install Java 17 LTS and ensure it is on PATH.`
        )
      );
    });
    child.on("close", (code) => {
      if (code !== 0) {
        reject(new Error(`java -version exited ${code}: ${stderr}`));
        return;
      }
      // Output format: `openjdk version "17.0.8" 2023-07-18 ...`
      const match = stderr.match(/version "([^"]+)"/);
      resolve({ version: match?.[1] ?? "unknown" });
    });
  });
}
