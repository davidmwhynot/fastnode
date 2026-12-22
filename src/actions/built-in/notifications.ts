import { registerAction } from "../index.js";

registerAction({
  name: "slack",
  description: "Send a message to Slack",
  async run(params) {
    const webhookUrl = (params.slack_url ?? params.webhook_url ?? process.env.SLACK_URL) as string;
    if (!webhookUrl) throw new Error("slack: webhook_url or SLACK_URL env var required");

    const payload: Record<string, unknown> = {};
    if (params.message) payload.text = params.message;
    if (params.channel) payload.channel = params.channel;
    if (params.username) payload.username = params.username;
    if (params.icon_url) payload.icon_url = params.icon_url;

    if (params.payload || params.attachment_properties) {
      payload.attachments = [
        {
          fallback: params.message,
          color: (params.success === false) ? "danger" : "good",
          fields: Object.entries(params.payload ?? params.attachment_properties ?? {}).map(
            ([title, value]) => ({ title, value: String(value), short: String(value).length < 40 })
          ),
        },
      ];
    }

    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (!res.ok) throw new Error(`Slack webhook failed: ${res.status}`);
    return { sent: true };
  },
});

registerAction({
  name: "notification",
  description: "Display a macOS notification",
  async run(params) {
    if (process.platform !== "darwin") return;
    const title = (params.title ?? "fastnode") as string;
    const message = (params.message ?? params.subtitle ?? "") as string;
    const { execFile } = await import("node:child_process");
    const { promisify } = await import("node:util");
    const exec = promisify(execFile);
    const script = `display notification "${message}" with title "${title}"`;
    await exec("osascript", ["-e", script]).catch(() => {});
    return { notified: true };
  },
});
