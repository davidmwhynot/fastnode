import { registerAction } from "../index.js";

registerAction({
  name: "increment_build_number",
  description: "Increment the build number in Xcode project",
  async run(params, ctx) {
    const { readBuildSettings, setBuildNumber } = await import("../../xcode/project.js");
    const projectPath = (params.xcodeproj ?? params.project_path) as string;

    let buildNumber: string;
    if (params.build_number) {
      buildNumber = String(params.build_number);
    } else {
      // Read current and increment
      const settings = await readBuildSettings({
        projectPath,
        scheme: (params.scheme ?? ctx.get("SCHEME") ?? "") as string,
      });
      const current = parseInt(settings.CURRENT_PROJECT_VERSION ?? "0", 10);
      buildNumber = String(current + 1);
    }

    await setBuildNumber(projectPath, buildNumber);
    ctx.set("BUILD_NUMBER", buildNumber);
    return buildNumber;
  },
});

registerAction({
  name: "increment_version_number",
  description: "Increment the version number in Xcode project",
  async run(params, ctx) {
    const { setVersionNumber, readBuildSettings } = await import("../../xcode/project.js");
    const projectPath = (params.xcodeproj ?? params.project_path) as string;

    let version: string;
    if (params.version_number) {
      version = String(params.version_number);
    } else {
      const settings = await readBuildSettings({
        projectPath,
        scheme: (params.scheme ?? ctx.get("SCHEME") ?? "") as string,
      });
      const current = settings.MARKETING_VERSION ?? "1.0.0";
      const parts = current.split(".").map(Number);
      const bump = (params.bump_type ?? "patch") as string;
      if (bump === "major") { parts[0]++; parts[1] = 0; parts[2] = 0; }
      else if (bump === "minor") { parts[1] = (parts[1] ?? 0) + 1; parts[2] = 0; }
      else { parts[2] = (parts[2] ?? 0) + 1; }
      version = parts.join(".");
    }

    await setVersionNumber(projectPath, version);
    ctx.set("VERSION_NUMBER", version);
    return version;
  },
});

registerAction({
  name: "get_build_number",
  description: "Get the current build number from Xcode project",
  async run(params, ctx) {
    const { readBuildSettings } = await import("../../xcode/project.js");
    const settings = await readBuildSettings({
      projectPath: (params.xcodeproj ?? params.project_path) as string | undefined,
      workspacePath: params.workspace as string | undefined,
      scheme: (params.scheme ?? ctx.get("SCHEME") ?? "") as string,
    });
    return settings.CURRENT_PROJECT_VERSION ?? "1";
  },
});

registerAction({
  name: "get_version_number",
  description: "Get the current version number from Xcode project",
  async run(params, ctx) {
    const { readBuildSettings } = await import("../../xcode/project.js");
    const settings = await readBuildSettings({
      projectPath: (params.xcodeproj ?? params.project_path) as string | undefined,
      workspacePath: params.workspace as string | undefined,
      scheme: (params.scheme ?? ctx.get("SCHEME") ?? "") as string,
    });
    return settings.MARKETING_VERSION ?? "1.0.0";
  },
});
