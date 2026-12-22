import { Command } from "commander";

export function createSighCommand(): Command {
  return new Command("sigh")
    .description("Create or fetch provisioning profiles")
    .requiredOption("-a, --app-identifier <id>", "Bundle identifier")
    .option("--development", "Create a development profile")
    .option("--adhoc", "Create an ad-hoc profile")
    .option("--force", "Force recreate the profile")
    .option("--platform <platform>", "Platform", "ios")
    .option("--output-path <path>", "Output directory")
    .option("--skip-install", "Skip installing the profile")
    .action(async (opts) => {
      const { resolveClientFromEnv } = await import("../options.js");
      const { createProfile } = await import("../../sigh/index.js");

      const client = await resolveClientFromEnv();
      const result = await createProfile({
        client,
        bundleIdentifier: opts.appIdentifier,
        development: opts.development,
        adhoc: opts.adhoc,
        force: opts.force,
        platform: opts.platform,
        outputDir: opts.outputPath,
        skipInstall: opts.skipInstall,
      });

      console.log(`Profile: ${result.name}`);
      console.log(`  UUID: ${result.uuid}`);
      console.log(`  Type: ${result.profile.attributes.profileType}`);
      if (result.filePath) console.log(`  Saved to: ${result.filePath}`);
    });
}
