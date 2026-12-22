import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import * as plist from "plist";

const execFileAsync = promisify(execFile);

export interface IpaInfo {
  bundleIdentifier: string;
  bundleVersion: string;
  bundleShortVersion: string;
  appName: string;
  minimumOSVersion: string;
}

export async function analyzeIpa(ipaPath: string): Promise<IpaInfo> {
  const tmpDir = await mkdtemp(join(tmpdir(), "fastnode-ipa-"));

  try {
    // Unzip every Info.plist under Payload/. Modern IPAs ship the main app
    // alongside WatchKit apps, app extensions, intents, widgets, and more —
    // we need enough to identify the main one and skip the rest.
    await execFileAsync("unzip", ["-o", ipaPath, "Payload/**/Info.plist", "-d", tmpDir]);

    const { stdout } = await execFileAsync("find", [
      tmpDir,
      "-name",
      "Info.plist",
      "-path",
      "*/Payload/*",
    ]);
    const allPlistPaths = stdout
      .trim()
      .split("\n")
      .filter((p) => p.length > 0);
    if (allPlistPaths.length === 0) {
      throw new Error("Info.plist not found in IPA");
    }

    // Pick the main app's Info.plist. Fastlane's approach is to prefer the
    // plist with the shortest path (main app lives at the top of Payload/,
    // extensions/watch apps live nested underneath). We also skip any plist
    // whose `WKWatchKitApp=true` to positively exclude WatchKit embeds.
    const candidates = [...allPlistPaths].sort(
      (a, b) => a.length - b.length
    );

    let plistPath: string | null = null;
    let parsed: Record<string, any> | null = null;

    for (const candidate of candidates) {
      try {
        await execFileAsync("plutil", ["-convert", "xml1", candidate]);
      } catch {
        // May already be XML
      }
      const content = await readFile(candidate, "utf-8");
      const data = plist.parse(content) as Record<string, any>;
      if (data.WKWatchKitApp === true) continue; // skip WatchKit embed
      plistPath = candidate;
      parsed = data;
      break;
    }

    if (!parsed) {
      // Every candidate was a WatchKit embed — fall back to the shortest path.
      plistPath = candidates[0];
      const content = await readFile(plistPath, "utf-8");
      parsed = plist.parse(content) as Record<string, any>;
    }

    return {
      bundleIdentifier: parsed.CFBundleIdentifier ?? "",
      bundleVersion: String(parsed.CFBundleVersion ?? ""),
      bundleShortVersion: parsed.CFBundleShortVersionString ?? "",
      appName: parsed.CFBundleName ?? parsed.CFBundleDisplayName ?? "",
      minimumOSVersion: parsed.MinimumOSVersion ?? "",
    };
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
}
