import { spawn } from "node:child_process";
import { mkdir, readdir, rm, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";

import { requireMacOS } from "../xcode/platform.js";
import { detectValues } from "./detect.js";
import { writeExportOptionsPlist } from "./export-options.js";
import type { ExportMethod } from "../types/index.js";

// ── Re-exports ─────────────────────────────────────────────────────────────

export { detectValues } from "./detect.js";
export type { DetectedValues, XcodeBuildListOutput } from "./detect.js";
export {
  buildExportOptions,
  generateExportOptionsPlistXml,
  writeExportOptionsPlist,
} from "./export-options.js";
export type { ExportOptionsPlistConfig } from "./export-options.js";

// ── Types ──────────────────────────────────────────────────────────────────

export interface GymOptions {
  scheme: string;
  workspace?: string;
  project?: string;
  configuration?: string;
  exportMethod: ExportMethod;
  teamId?: string;
  provisioningProfiles?: Record<string, string>;
  codeSignIdentity?: string;
  outputDirectory?: string;
  outputName?: string;
  clean?: boolean;
  archivePath?: string;
  derivedDataPath?: string;
  xcargs?: string;
  buildPath?: string;
  includeBitcode?: boolean;
  includeSymbols?: boolean;
  exportOptions?: Record<string, unknown>;
  sdk?: string;
  destination?: string;
  catalystPlatform?: string;
  disableXcpretty?: boolean;
  onOutput?: (chunk: string) => void;
}

export interface GymResult {
  success: boolean;
  exitCode: number;
  ipaPath: string | null;
  pkgPath: string | null;
  dsymPath: string | null;
  archivePath: string;
  output: string;
}

// ── Internal helpers ───────────────────────────────────────────────────────

/**
 * Spawn xcodebuild with the given args, streaming stdout/stderr to the
 * optional `onOutput` callback and collecting full output.
 */
function runXcodebuild(
  args: string[],
  onOutput?: (chunk: string) => void,
): Promise<{ exitCode: number; output: string }> {
  return new Promise((res, rej) => {
    const proc = spawn("xcodebuild", args, {
      stdio: ["ignore", "pipe", "pipe"],
    });

    const chunks: string[] = [];

    const handleData = (data: Buffer) => {
      const text = data.toString("utf-8");
      chunks.push(text);
      if (onOutput) onOutput(text);
    };

    proc.stdout.on("data", handleData);
    proc.stderr.on("data", handleData);
    proc.on("error", rej);
    proc.on("close", (code) => {
      res({ exitCode: code ?? 1, output: chunks.join("") });
    });
  });
}

/**
 * Recursively find the first file matching `ext` inside `dir`.
 */
async function findFileWithExtension(
  dir: string,
  ext: string,
): Promise<string | null> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return null;
  }
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.name.endsWith(ext) && !entry.isDirectory()) {
      return full;
    }
    if (entry.isDirectory()) {
      const found = await findFileWithExtension(full, ext);
      if (found) return found;
    }
  }
  return null;
}

/**
 * Compress a directory to a .tar.gz file and return its path.
 */
async function compressDsyms(
  dsymDir: string,
  outputPath: string,
): Promise<string> {
  return new Promise((res, rej) => {
    const proc = spawn("tar", ["-czf", outputPath, "-C", dsymDir, "."], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    proc.on("error", rej);
    proc.on("close", (code) => {
      if (code !== 0) rej(new Error("tar failed with exit code " + code));
      else res(outputPath);
    });
  });
}

// ── Main entry point ───────────────────────────────────────────────────────

/**
 * Build an iOS/macOS app using xcodebuild archive + exportArchive.
 * This is the TypeScript equivalent of Fastlane's `gym` (alias `build_app`).
 *
 * Steps:
 *  1. requireMacOS("gym")
 *  2. Detect values (workspace/project/scheme/config)
 *  3. Clean if requested
 *  4. Archive via `xcodebuild archive`
 *  5. Generate exportOptionsPlist
 *  6. Export via `xcodebuild -exportArchive`
 *  7. Find IPA/PKG, compress dSYMs
 *  8. Return GymResult
 */
export async function buildApp(options: GymOptions): Promise<GymResult> {
  requireMacOS("gym");

  // ── 1. Detect values ──────────────────────────────────────────────────

  const detected = await detectValues({
    workspace: options.workspace,
    project: options.project,
    scheme: options.scheme,
    configuration: options.configuration,
  });

  const { workspace, project, scheme, configuration } = detected;

  // ── 2. Prepare paths ─────────────────────────────────────────────────

  const outputDir = resolve(
    options.outputDirectory ?? join(process.cwd(), "output"),
  );
  await mkdir(outputDir, { recursive: true });

  const archiveName = options.outputName ?? scheme;
  const archivePath =
    options.archivePath ?? join(outputDir, archiveName + ".xcarchive");
  const exportPath = join(outputDir, "export");
  await mkdir(exportPath, { recursive: true });

  // Temp directory for the export options plist
  const tmpDir = join(tmpdir(), "fastnode-gym-" + randomUUID());
  await mkdir(tmpDir, { recursive: true });

  const fullOutput: string[] = [];
  const onOutput = (chunk: string) => {
    fullOutput.push(chunk);
    if (options.onOutput) options.onOutput(chunk);
  };

  try {
    // ── 3. Clean if requested ─────────────────────────────────────────

    if (options.clean) {
      const cleanArgs = ["clean"];
      if (workspace) cleanArgs.push("-workspace", workspace);
      else if (project) cleanArgs.push("-project", project);
      cleanArgs.push("-scheme", scheme, "-configuration", configuration);
      if (options.xcargs) cleanArgs.push(...options.xcargs.split(/\s+/));

      const cleanResult = await runXcodebuild(cleanArgs, onOutput);
      if (cleanResult.exitCode !== 0) {
        return {
          success: false,
          exitCode: cleanResult.exitCode,
          ipaPath: null,
          pkgPath: null,
          dsymPath: null,
          archivePath,
          output: fullOutput.join(""),
        };
      }
    }

    // ── 4. Archive ────────────────────────────────────────────────────

    const archiveArgs: string[] = ["archive"];

    if (workspace) archiveArgs.push("-workspace", workspace);
    else if (project) archiveArgs.push("-project", project);

    archiveArgs.push("-scheme", scheme);
    archiveArgs.push("-archivePath", archivePath);
    archiveArgs.push("-configuration", configuration);

    if (options.sdk) {
      archiveArgs.push("-sdk", options.sdk);
    }
    if (options.destination) {
      archiveArgs.push("-destination", options.destination);
    }
    if (options.derivedDataPath) {
      archiveArgs.push("-derivedDataPath", options.derivedDataPath);
    }
    if (options.xcargs) {
      archiveArgs.push(...options.xcargs.split(/\s+/));
    }

    const archiveResult = await runXcodebuild(archiveArgs, onOutput);
    if (archiveResult.exitCode !== 0) {
      return {
        success: false,
        exitCode: archiveResult.exitCode,
        ipaPath: null,
        pkgPath: null,
        dsymPath: null,
        archivePath,
        output: fullOutput.join(""),
      };
    }

    // ── 5. Generate exportOptionsPlist ────────────────────────────────

    const exportOptionsPlistPath = await writeExportOptionsPlist(tmpDir, {
      exportMethod: options.exportMethod,
      teamId: options.teamId,
      provisioningProfiles: options.provisioningProfiles,
      signingCertificate: options.codeSignIdentity,
      includeBitcode: options.includeBitcode,
      includeSymbols: options.includeSymbols,
      additionalOptions: options.exportOptions,
    });

    // ── 6. Export archive ─────────────────────────────────────────────

    const exportArgs: string[] = [
      "-exportArchive",
      "-archivePath",
      archivePath,
      "-exportOptionsPlist",
      exportOptionsPlistPath,
      "-exportPath",
      exportPath,
    ];

    if (options.xcargs) {
      exportArgs.push(...options.xcargs.split(/\s+/));
    }

    const exportResult = await runXcodebuild(exportArgs, onOutput);
    if (exportResult.exitCode !== 0) {
      return {
        success: false,
        exitCode: exportResult.exitCode,
        ipaPath: null,
        pkgPath: null,
        dsymPath: null,
        archivePath,
        output: fullOutput.join(""),
      };
    }

    // ── 7. Find outputs ───────────────────────────────────────────────

    // Find IPA
    let ipaPath = await findFileWithExtension(exportPath, ".ipa");

    // Find PKG (macOS installer)
    let pkgPath = await findFileWithExtension(exportPath, ".pkg");

    // Compress dSYMs
    let dsymPath: string | null = null;
    const dsymsDir = join(archivePath, "dSYMs");
    try {
      const dsymStat = await stat(dsymsDir);
      if (dsymStat.isDirectory()) {
        const dsymEntries = await readdir(dsymsDir);
        if (dsymEntries.length > 0) {
          dsymPath = join(outputDir, archiveName + ".app.dSYM.zip");
          await compressDsyms(dsymsDir, dsymPath);
        }
      }
    } catch {
      // No dSYMs directory — that's OK
    }

    return {
      success: true,
      exitCode: 0,
      ipaPath,
      pkgPath,
      dsymPath,
      archivePath,
      output: fullOutput.join(""),
    };
  } finally {
    // Clean up temp directory
    await rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}
