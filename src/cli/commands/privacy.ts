import { Command } from "commander";
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { Writable } from "node:stream";

/**
 * `fastnode privacy` — Fastlane's `upload_app_privacy_details_to_app_store`.
 *
 * Privacy details are not in the public App Store Connect API, so this signs
 * in with an Apple ID rather than an API key. Password + 2FA are typed here;
 * the resulting session (not the password) is kept in ~/.fastnode/sessions so
 * the next command reuses it. Same env vars as Fastlane: FASTLANE_USER / FASTLANE_PASSWORD.
 */
export function createPrivacyCommand(): Command {
  return new Command("privacy")
    .description("Upload App Privacy details (nutrition labels) to App Store Connect")
    .requiredOption("--app-id <id>", "App Store Connect app id (numeric Apple ID)")
    .requiredOption("-j, --json-path <path>", "Fastlane-format app_privacy_details.json")
    .option("-u, --username <email>", "Apple ID (defaults to the last one signed in)", process.env.FASTNODE_USER ?? process.env.FASTLANE_USER)
    .option("--fresh-login", "Ignore the saved Apple ID session and sign in again", false)
    .option("--skip-publish", "Save the answers without publishing them", false)
    .action(async (opts) => {
      const { signInWithAppleId, saveAppleSession } = await import("../../client/session-store.js");
      const { uploadAppPrivacyDetails, validateUsages } = await import("../../privacy/index.js");

      const usages = JSON.parse(readFileSync(opts.jsonPath, "utf8"));
      validateUsages(usages);

      const session = await signInWithAppleId({
        email: opts.username,
        askEmail: () => ask("Apple ID: "),
        askPassword: async (email) =>
          process.env.FASTNODE_PASSWORD ?? process.env.FASTLANE_PASSWORD ?? (await ask(`Password for ${email}: `, true)),
        fresh: opts.freshLogin,
        onLog: (m) => console.log(m),
      });

      const result = await uploadAppPrivacyDetails({
        session,
        appId: opts.appId,
        usages,
        skipPublish: opts.skipPublish,
        onLog: (m) => console.log(m),
      });
      saveAppleSession(session);
      console.log(`Done: ${result.created} answers${result.published ? ", published" : ""}.`);
    });
}

/** Read a line from the terminal; `secret` keeps it off the screen. */
function ask(question: string, secret = false): Promise<string> {
  let muted = false;
  const output = new Writable({
    write(chunk, _enc, cb) {
      if (!muted) process.stdout.write(chunk);
      cb();
    },
  });
  const rl = createInterface({ input: process.stdin, output, terminal: true });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      if (secret) process.stdout.write("\n");
      resolve(answer.trim());
    });
    muted = secret;
  });
}
