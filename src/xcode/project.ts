import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile, writeFile } from "node:fs/promises";
import { requireMacOS } from "./platform.js";

const execFileAsync = promisify(execFile);

export async function updateSigningSettings(options: {
  projectPath: string;
  teamId: string;
  bundleIdentifier: string;
  codeSignIdentity: string;
  targets?: string[];
  profileName?: string;
  profileUuid?: string;
  automaticSigning?: boolean;
}): Promise<void> {
  const pbxprojPath = `${options.projectPath}/project.pbxproj`;
  let content = await readFile(pbxprojPath, "utf-8");

  const style = options.automaticSigning ? "Automatic" : "Manual";

  // Replace build settings across the file
  content = replaceBuildSetting(content, "CODE_SIGN_STYLE", style);
  content = replaceBuildSetting(content, "DEVELOPMENT_TEAM", options.teamId);
  content = replaceBuildSetting(content, "CODE_SIGN_IDENTITY", options.codeSignIdentity);

  if (options.profileName) {
    content = replaceBuildSetting(content, "PROVISIONING_PROFILE_SPECIFIER", options.profileName);
  }
  if (options.profileUuid) {
    content = replaceBuildSetting(content, "PROVISIONING_PROFILE", options.profileUuid);
  }

  await writeFile(pbxprojPath, content);
}

export async function setBuildNumber(
  projectPath: string,
  buildNumber: string
): Promise<void> {
  const pbxprojPath = `${projectPath}/project.pbxproj`;
  let content = await readFile(pbxprojPath, "utf-8");
  content = replaceBuildSetting(content, "CURRENT_PROJECT_VERSION", buildNumber);
  await writeFile(pbxprojPath, content);
}

export async function setVersionNumber(
  projectPath: string,
  version: string
): Promise<void> {
  const pbxprojPath = `${projectPath}/project.pbxproj`;
  let content = await readFile(pbxprojPath, "utf-8");
  content = replaceBuildSetting(content, "MARKETING_VERSION", version);
  await writeFile(pbxprojPath, content);
}

export async function readBuildSettings(options: {
  projectPath?: string;
  workspacePath?: string;
  scheme: string;
  configuration?: string;
}): Promise<Record<string, string>> {
  requireMacOS("readBuildSettings");

  const args = ["-showBuildSettings"];
  if (options.workspacePath) args.push("-workspace", options.workspacePath);
  else if (options.projectPath) args.push("-project", options.projectPath);
  args.push("-scheme", options.scheme);
  if (options.configuration) args.push("-configuration", options.configuration);

  const { stdout } = await execFileAsync("xcodebuild", args);
  const settings: Record<string, string> = {};

  for (const line of stdout.split("\n")) {
    const match = line.match(/^\s+(\w+)\s*=\s*(.*)$/);
    if (match) {
      settings[match[1]] = match[2].trim();
    }
  }

  return settings;
}

function replaceBuildSetting(content: string, key: string, value: string): string {
  // Match: KEY = "value"; or KEY = value;
  // Use negative lookbehind to avoid partial matches (e.g., PROVISIONING_PROFILE vs _SPECIFIER)
  const regex = new RegExp(`(?<![A-Z_])(${key})\\s*=\\s*("[^"]*"|[^;]*);`, "g");
  // Quote value if it contains non-alphanumeric chars or if the original was quoted
  const needsQuotes = /[^A-Za-z0-9]/.test(value) || /\s/.test(value);
  const quoted = needsQuotes ? `"${value}"` : value;
  return content.replace(regex, `$1 = ${quoted};`);
}
