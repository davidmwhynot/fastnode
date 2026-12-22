import { Command } from "commander";

export function createMatchCommand(): Command {
  return new Command("match")
    .description("Sync code signing assets")
    .argument("[type]", "Signing type (development, appstore, adhoc, enterprise)", "appstore")
    .option("-a, --app-identifier <ids...>", "Bundle identifiers")
    .option("--git-url <url>", "Git URL for cert/profile repo")
    .option("--git-branch <branch>", "Git branch", "master")
    .option("--storage-mode <mode>", "Storage mode (git, s3, local)", "git")
    .option("--readonly", "Only fetch, don't create new certs/profiles")
    .option("--force", "Force recreate all assets")
    .option("--platform <platform>", "Platform", "ios")
    .action(async (type, opts) => {
      const { resolveClientFromEnv } = await import("../options.js");
      const { syncSigningAssets } = await import("../../match/index.js");

      const client = await resolveClientFromEnv();
      const appIds = opts.appIdentifier ?? [process.env.APP_IDENTIFIER].filter(Boolean);
      if (appIds.length === 0) { console.error("--app-identifier is required"); process.exit(1); }

      const result = await syncSigningAssets({
        client,
        type,
        appIdentifiers: appIds,
        storageMode: opts.storageMode,
        gitUrl: opts.gitUrl,
        gitBranch: opts.gitBranch,
        readonly: opts.readonly,
        force: opts.force,
        platform: opts.platform,
      });

      console.log(`Synced ${result.certificates.length} certificate(s), ${result.profiles.length} profile(s)`);
    });
}
