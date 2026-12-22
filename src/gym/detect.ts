import { readdir } from "node:fs/promises";
import { join, resolve, basename } from "node:path";
import { spawn } from "node:child_process";

// ── Types ──────────────────────────────────────────────────────────────────

export interface DetectedValues {
  workspace: string | null;
  project: string | null;
  scheme: string;
  configuration: string;
  schemes: string[];
  configurations: string[];
  targets: string[];
}

export interface XcodeBuildListOutput {
  project?: {
    name: string;
    schemes: string[];
    configurations: string[];
    targets: string[];
  };
  workspace?: {
    name: string;
    schemes: string[];
  };
}

// ── Helpers ────────────────────────────────────────────────────────────────

/**
 * Find the first file in `dir` matching the given extension.
 */
async function findFirst(dir: string, ext: string): Promise<string | null> {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name.endsWith(ext) && !entry.name.startsWith(".")) {
      return join(dir, entry.name);
    }
  }
  return null;
}

/**
 * Run `xcodebuild -list -json` and return parsed JSON.
 */
async function xcodebuildList(args: string[]): Promise<XcodeBuildListOutput> {
  return new Promise<XcodeBuildListOutput>((res, rej) => {
    const proc = spawn("xcodebuild", ["-list", "-json", ...args], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    const chunks: Buffer[] = [];
    const errChunks: Buffer[] = [];
    proc.stdout.on("data", (d: Buffer) => chunks.push(d));
    proc.stderr.on("data", (d: Buffer) => errChunks.push(d));
    proc.on("error", rej);
    proc.on("close", (code) => {
      if (code !== 0) {
        const stderr = Buffer.concat(errChunks).toString("utf-8").trim();
        rej(new Error("xcodebuild -list failed (exit " + code + "):\n" + stderr));
        return;
      }
      const raw = Buffer.concat(chunks).toString("utf-8").trim();
      try {
        res(JSON.parse(raw) as XcodeBuildListOutput);
      } catch {
        rej(new Error("Failed to parse xcodebuild -list JSON:\n" + raw));
      }
    });
  });
}

// ── Public API ─────────────────────────────────────────────────────────────

/**
 * Auto-detect the Xcode workspace/project, scheme, and configuration.
 *
 * Workspace/project resolution:
 *  1. Explicit option
 *  2. First `.xcworkspace` in searchDir
 *  3. First `.xcodeproj` in searchDir
 *
 * Scheme resolution:
 *  1. Explicit option
 *  2. Sole scheme -> auto-select
 *  3. Scheme matching workspace/project name
 *  4. Error
 */
export async function detectValues(options: {
  workspace?: string;
  project?: string;
  scheme?: string;
  configuration?: string;
  searchDir?: string;
}): Promise<DetectedValues> {
  const searchDir = resolve(options.searchDir ?? process.cwd());

  // ── Resolve workspace / project ───────────────────────────────────────

  let workspace = options.workspace ?? null;
  let project = options.project ?? null;

  if (!workspace && !project) {
    workspace = await findFirst(searchDir, ".xcworkspace");
  }
  if (!workspace && !project) {
    project = await findFirst(searchDir, ".xcodeproj");
  }
  if (!workspace && !project) {
    throw new Error(
      "Could not find .xcworkspace or .xcodeproj in " + searchDir +
        ". Pass workspace or project explicitly.",
    );
  }

  // ── Run xcodebuild -list ──────────────────────────────────────────────

  const listArgs: string[] = [];
  if (workspace) listArgs.push("-workspace", workspace);
  else if (project) listArgs.push("-project", project);

  const listOutput = await xcodebuildList(listArgs);

  const schemes: string[] =
    listOutput.workspace?.schemes ?? listOutput.project?.schemes ?? [];
  const configurations: string[] =
    listOutput.project?.configurations ?? [];
  const targets: string[] = listOutput.project?.targets ?? [];

  // ── Resolve scheme ────────────────────────────────────────────────────

  let scheme = options.scheme ?? null;

  if (!scheme) {
    if (schemes.length === 1) {
      scheme = schemes[0];
    } else if (schemes.length > 1) {
      const refName =
        (workspace ? basename(workspace, ".xcworkspace") : null) ??
        (project ? basename(project, ".xcodeproj") : null);
      if (refName) {
        const m = schemes.find((s) => s === refName);
        if (m) scheme = m;
      }
      if (!scheme) {
        throw new Error(
          "Multiple schemes found: " + schemes.join(", ") +
            ". Pass scheme explicitly.",
        );
      }
    } else {
      throw new Error(
        "No schemes found in the Xcode project. Make sure the scheme is shared.",
      );
    }
  }

  const configuration = options.configuration ?? "Release";

  return {
    workspace,
    project,
    scheme,
    configuration,
    schemes,
    configurations,
    targets,
  };
}
