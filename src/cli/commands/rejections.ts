import { Command } from "commander";
import { createInterface } from "node:readline";
import { Writable } from "node:stream";

/**
 * `fastnode rejections` — what App Review said, from the Resolution Center.
 * Spaceship's ResolutionCenterThread/Message/ReviewRejection, over an Apple ID
 * session (the public API has no Resolution Center). The session is saved, so
 * one sign-in covers every --app-id here and later runs on the same Apple ID.
 */
export function createRejectionsCommand(): Command {
  return new Command("rejections")
    .description("Show App Review's Resolution Center messages and rejection reasons")
    .requiredOption("--app-id <ids...>", "App Store Connect app id(s) (numeric Apple ID)")
    .option("-u, --username <email>", "Apple ID (defaults to the last one signed in)", process.env.FASTNODE_USER ?? process.env.FASTLANE_USER)
    .option("--fresh-login", "Ignore the saved Apple ID session and sign in again", false)
    .option("--all", "Include resolved submissions, not just ones awaiting you", false)
    .option("--json", "Print JSON instead of text", false)
    .action(async (opts) => {
      const { signInWithAppleId, saveAppleSession } = await import("../../client/session-store.js");
      const { getReviewFeedback } = await import("../../review/index.js");

      const session = await signInWithAppleId({
        email: opts.username,
        askEmail: () => ask("Apple ID: "),
        askPassword: async (email) =>
          process.env.FASTNODE_PASSWORD ?? process.env.FASTLANE_PASSWORD ?? (await ask(`Password for ${email}: `, true)),
        fresh: opts.freshLogin,
        onLog: (m) => console.error(m),
      });

      const all: Record<string, unknown> = {};
      for (const appId of opts.appId as string[]) {
        const feedback = await getReviewFeedback(session, appId, { onlyOpen: !opts.all, onLog: (m) => console.error(m) });
        all[appId] = feedback;
        if (opts.json) continue;
        console.log(`\n══ App ${appId} ══`);
        if (!feedback.length) console.log("No open App Review feedback.");
        for (const s of feedback) {
          console.log(`\nSubmission ${s.submissionId} — ${s.state} (submitted ${s.submittedDate ?? "?"})`);
          for (const t of s.threads) {
            console.log(`  Thread ${t.threadType ?? "?"} · ${t.state ?? "?"} · ${t.createdDate ?? ""}`);
            for (const m of t.messages) {
              console.log(`\n  ── ${m.from ?? "App Review"} · ${m.createdDate ?? ""}`);
              for (const r of m.reasons) console.log(`  ▸ ${[r.section, r.description].filter(Boolean).join(" — ")}${r.code ? ` [${r.code}]` : ""}`);
              console.log(m.body.split("\n").map((l) => `    ${l}`).join("\n"));
            }
          }
        }
      }
      saveAppleSession(session); // Apple refreshes cookies as we go; keep the newest
      if (opts.json) console.log(JSON.stringify(all, null, 2));
    });
}

function ask(question: string, secret = false): Promise<string> {
  let muted = false;
  const output = new Writable({ write(chunk, _enc, cb) { if (!muted) process.stdout.write(chunk); cb(); } });
  const rl = createInterface({ input: process.stdin, output, terminal: true });
  return new Promise((resolve) => {
    rl.question(question, (a) => { rl.close(); if (secret) process.stdout.write("\n"); resolve(a.trim()); });
    muted = secret;
  });
}
