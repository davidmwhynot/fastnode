import { Command } from "commander";

export function createProduceCommand(): Command {
  return new Command("produce")
    .description("Register a new app on Apple Developer Portal")
    .requiredOption("-a, --app-identifier <id>", "Bundle identifier")
    .requiredOption("-n, --app-name <name>", "App name")
    .option("--sku <sku>", "App SKU")
    .option("--platform <platform>", "Platform (IOS, MAC_OS)", "IOS")
    .option("--primary-locale <locale>", "Primary locale", "en-US")
    .action(async (opts) => {
      const { resolveClientFromEnv } = await import("../options.js");
      const { createApp } = await import("../../produce/index.js");

      const client = await resolveClientFromEnv();
      const app = await createApp({
        client,
        bundleIdentifier: opts.appIdentifier,
        appName: opts.appName,
        sku: opts.sku,
        platform: opts.platform,
        primaryLocale: opts.primaryLocale,
      });

      console.log(`App created: ${app.attributes.name} (${app.id})`);
    });
}
