import { spawn } from "node:child_process";
import { requireMacOS } from "../xcode/platform.js";

export class ItunesTransporter {
  async upload(options: {
    packagePath: string;
    apiKeyId?: string;
    apiIssuerId?: string;
    onOutput?: (chunk: string) => void;
  }): Promise<{ success: boolean; output: string }> {
    requireMacOS("iTunes Transporter");

    const args = ["altool", "--upload-app", "-f", options.packagePath, "-t", "ios"];
    if (options.apiKeyId) args.push("--apiKey", options.apiKeyId);
    if (options.apiIssuerId) args.push("--apiIssuer", options.apiIssuerId);

    return this.run(args, options.onOutput);
  }

  async verify(options: {
    packagePath: string;
    apiKeyId?: string;
    apiIssuerId?: string;
  }): Promise<{ success: boolean; output: string }> {
    requireMacOS("iTunes Transporter");

    const args = ["altool", "--validate-app", "-f", options.packagePath, "-t", "ios"];
    if (options.apiKeyId) args.push("--apiKey", options.apiKeyId);
    if (options.apiIssuerId) args.push("--apiIssuer", options.apiIssuerId);

    return this.run(args);
  }

  private run(args: string[], onOutput?: (chunk: string) => void): Promise<{ success: boolean; output: string }> {
    return new Promise((resolve) => {
      const child = spawn("xcrun", args, { stdio: ["ignore", "pipe", "pipe"] });
      let output = "";

      child.stdout.on("data", (data: Buffer) => {
        const chunk = data.toString();
        output += chunk;
        onOutput?.(chunk);
      });
      child.stderr.on("data", (data: Buffer) => {
        const chunk = data.toString();
        output += chunk;
        onOutput?.(chunk);
      });
      child.on("close", (code) => resolve({ success: code === 0, output }));
    });
  }
}
