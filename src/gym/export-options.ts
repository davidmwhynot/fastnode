import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import plist from "plist";
import type { ExportMethod } from "../types/index.js";

// ── Types ──────────────────────────────────────────────────────────────────

export interface ExportOptionsPlistConfig {
  /** The export method: app-store, ad-hoc, development, enterprise, etc. */
  exportMethod: ExportMethod;
  /** Apple Developer team ID */
  teamId?: string;
  /**
   * Map of bundle identifier to provisioning profile name.
   * e.g. { "com.example.app": "MyApp Distribution" }
   */
  provisioningProfiles?: Record<string, string>;
  /** Whether to include bitcode (deprecated in Xcode 14+, defaults to false) */
  includeBitcode?: boolean;
  /** Whether to include symbols in the export (defaults to true) */
  includeSymbols?: boolean;
  /** Code signing identity, e.g. "Apple Distribution: Company (TEAM_ID)" */
  signingCertificate?: string;
  /** Signing style: "manual" or "automatic" */
  signingStyle?: "manual" | "automatic";
  /** Destination for export: "export" or "upload" */
  destination?: "export" | "upload";
  /** Whether to generate an app thinning report */
  thinning?: string;
  /** Catalyst platform: "macos" or "ios" */
  catalystPlatform?: string;
  /** Additional arbitrary keys to merge into the plist */
  additionalOptions?: Record<string, unknown>;
}

// ── Signing Style Inference ────────────────────────────────────────────────

function inferSigningStyle(
  config: ExportOptionsPlistConfig,
): "manual" | "automatic" {
  if (config.signingStyle) return config.signingStyle;
  // If provisioning profiles are specified, use manual signing
  if (
    config.provisioningProfiles &&
    Object.keys(config.provisioningProfiles).length > 0
  ) {
    return "manual";
  }
  return "automatic";
}

// ── Public API ─────────────────────────────────────────────────────────────

/**
 * Build the exportOptions plist dictionary. Returns a plain object that can be
 * serialized to XML plist via the `plist` package.
 */
export function buildExportOptions(
  config: ExportOptionsPlistConfig,
): Record<string, unknown> {
  const opts: Record<string, unknown> = {
    method: config.exportMethod,
  };

  const signingStyle = inferSigningStyle(config);
  opts.signingStyle = signingStyle;

  if (config.teamId) {
    opts.teamID = config.teamId;
  }

  if (signingStyle === "manual" && config.provisioningProfiles) {
    opts.provisioningProfiles = config.provisioningProfiles;
  }

  if (config.signingCertificate) {
    opts.signingCertificate = config.signingCertificate;
  }

  // Bitcode (default false for modern Xcode)
  opts.uploadBitcode = config.includeBitcode ?? false;
  opts.compileBitcode = config.includeBitcode ?? false;

  // Symbols (default true)
  opts.uploadSymbols = config.includeSymbols ?? true;

  if (config.destination) {
    opts.destination = config.destination;
  }

  if (config.thinning) {
    opts.thinning = config.thinning;
  }

  if (config.catalystPlatform) {
    // Apple expects "macos" or "ios"
    opts.distributionBundleIdentifier = undefined;
  }

  // Merge additional options last so they can override anything
  if (config.additionalOptions) {
    Object.assign(opts, config.additionalOptions);
  }

  return opts;
}

/**
 * Generate an exportOptions plist XML string from the given config.
 */
export function generateExportOptionsPlistXml(
  config: ExportOptionsPlistConfig,
): string {
  const opts = buildExportOptions(config);
  return plist.build(opts as plist.PlistObject);
}

/**
 * Write an exportOptions.plist file to disk and return its path.
 *
 * @param dir   - Directory to write the file into
 * @param config - Export options configuration
 * @returns The absolute path to the written plist file
 */
export async function writeExportOptionsPlist(
  dir: string,
  config: ExportOptionsPlistConfig,
): Promise<string> {
  const xml = generateExportOptionsPlistXml(config);
  const plistPath = join(dir, "exportOptions.plist");
  await writeFile(plistPath, xml, "utf-8");
  return plistPath;
}
