import { Command } from "commander";

export function createPilotCommand(): Command {
  const cmd = new Command("pilot")
    .description("Manage TestFlight builds and testers");

  cmd.command("upload")
    .description("Upload a build to TestFlight")
    .requiredOption("-i, --ipa <path>", "Path to IPA file")
    .option("--api-key-id <id>", "ASC API Key ID")
    .option("--api-issuer-id <id>", "ASC API Issuer ID")
    .option("--api-key <path>", "Path to .p8 API key file")
    .action(async (opts) => {
      const { uploadToTestFlight } = await import("../../pilot/index.js");
      const { readFile } = await import("node:fs/promises");

      let apiPrivateKey = "";
      if (opts.apiKey) {
        apiPrivateKey = await readFile(opts.apiKey, "utf-8");
      }

      console.log(`Uploading ${opts.ipa}...`);
      const result = await uploadToTestFlight({
        ipaPath: opts.ipa,
        apiKeyId: opts.apiKeyId ?? process.env.APP_STORE_CONNECT_API_KEY_KEY_ID ?? "",
        apiIssuerId: opts.apiIssuerId ?? process.env.APP_STORE_CONNECT_API_KEY_ISSUER_ID ?? "",
        apiPrivateKey,
        onOutput: (chunk) => process.stdout.write(chunk),
      });

      if (result.success) {
        console.log("\nUpload succeeded!");
      } else {
        console.error("\nUpload failed.");
        process.exit(1);
      }
    });

  cmd.command("distribute")
    .description("Distribute a build to beta groups")
    .requiredOption("-b, --build-id <id>", "ASC Build ID")
    .option("-g, --groups <groups...>", "Beta group names")
    .option("--changelog <text>", "What to Test notes")
    .action(async (opts) => {
      const { resolveClientFromEnv } = await import("../options.js");
      const { distributeToGroups } = await import("../../pilot/index.js");

      const client = await resolveClientFromEnv();
      const matched = await distributeToGroups({
        client,
        buildId: opts.buildId,
        groupNames: opts.groups ?? [],
        changelog: opts.changelog,
      });

      console.log(`Distributed to: ${matched.join(", ") || "(none)"}`);
    });

  return cmd;
}
