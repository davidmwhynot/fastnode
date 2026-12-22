import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, chmodSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import type { StorageBackend, StorageParams } from "./index.js";

export class GitStorage implements StorageBackend {
  workingDirectory: string;
  private gitUrl: string;
  private branch: string;
  private privateKeyPath?: string;
  private privateKeyContent?: string;
  private basicAuth?: { user: string; pass: string };
  private bearerToken?: string;
  private userName?: string;
  private userEmail?: string;
  private shallowClone: boolean;
  /** Temp path written from `gitPrivateKeyContent`. Cleaned up on `cleanup`. */
  private tempKeyPath?: string;

  constructor(params: StorageParams) {
    this.gitUrl = params.gitUrl ?? "";
    this.branch = params.gitBranch ?? "master";
    this.privateKeyPath = params.gitPrivateKey;
    this.privateKeyContent = params.gitPrivateKeyContent;
    this.basicAuth = params.gitBasicAuth;
    this.bearerToken = params.gitBearerToken;
    this.userName = params.gitUserName;
    this.userEmail = params.gitUserEmail;
    this.shallowClone = params.shallowClone ?? true;
    this.workingDirectory = "";
  }

  async download(): Promise<string> {
    this.workingDirectory = mkdtempSync(join(tmpdir(), "fastnode-match-"));

    // Materialise inline private key content to a temp file with 0600 perms.
    if (this.privateKeyContent && !this.privateKeyPath) {
      this.tempKeyPath = join(
        mkdtempSync(join(tmpdir(), "fastnode-match-key-")),
        "id_rsa"
      );
      writeFileSync(this.tempKeyPath, this.privateKeyContent);
      chmodSync(this.tempKeyPath, 0o600);
    }

    const env = this.buildEnv();
    const extraArgs = this.buildHttpAuthArgs();
    const cloneBase = ["-c", "http.extraheader=", ...extraArgs]; // placeholder removed below
    // Rebuild cleanly: only include extraArgs (each is a pair of -c flag)
    const configArgs = extraArgs.flatMap((entry) => ["-c", entry]);

    const baseArgs = this.shallowClone ? ["--depth", "1"] : [];
    const branchArgs = ["-b", this.branch, "--single-branch"];

    try {
      execFileSync(
        "git",
        [
          ...configArgs,
          "clone",
          ...baseArgs,
          ...branchArgs,
          this.gitUrl,
          this.workingDirectory,
        ],
        { env, stdio: "pipe" }
      );
    } catch {
      // Branch may not exist — clone without branch and create it
      execFileSync(
        "git",
        [
          ...configArgs,
          "clone",
          ...baseArgs,
          this.gitUrl,
          this.workingDirectory,
        ],
        { env, stdio: "pipe" }
      );
      try {
        execFileSync("git", ["checkout", this.branch], {
          cwd: this.workingDirectory,
          env,
          stdio: "pipe",
        });
      } catch {
        execFileSync("git", ["checkout", "--orphan", this.branch], {
          cwd: this.workingDirectory,
          env,
          stdio: "pipe",
        });
      }
    }

    // Set commit author locally when provided (don't touch global config).
    if (this.userName) {
      execFileSync("git", ["config", "user.name", this.userName], {
        cwd: this.workingDirectory,
        env,
        stdio: "pipe",
      });
    }
    if (this.userEmail) {
      execFileSync("git", ["config", "user.email", this.userEmail], {
        cwd: this.workingDirectory,
        env,
        stdio: "pipe",
      });
    }

    return this.workingDirectory;
  }

  async saveChanges(files: string[], message: string): Promise<void> {
    const env = this.buildEnv();
    const extraArgs = this.buildHttpAuthArgs();
    const configArgs = extraArgs.flatMap((entry) => ["-c", entry]);
    const opts = {
      cwd: this.workingDirectory,
      env,
      stdio: "pipe" as const,
    };

    for (const file of files) {
      execFileSync("git", ["add", file], opts);
    }

    try {
      execFileSync("git", ["commit", "-m", message], opts);
      execFileSync(
        "git",
        [...configArgs, "push", "origin", this.branch],
        opts
      );
    } catch {
      // Nothing to commit or push failed
    }
  }

  async cleanup(): Promise<void> {
    if (this.workingDirectory) {
      rmSync(this.workingDirectory, { recursive: true, force: true });
    }
    if (this.tempKeyPath) {
      rmSync(this.tempKeyPath, { force: true });
      rmSync(join(this.tempKeyPath, ".."), { recursive: true, force: true });
    }
  }

  private buildHttpAuthArgs(): string[] {
    // Returns an array of `http.extraheader=...` values (for use with -c).
    // Mirrors Fastlane's match `GitStorage#setup_auth` which uses
    // `http.extraheader` to inject Basic/Bearer credentials.
    const args: string[] = [];
    if (this.basicAuth) {
      const encoded = Buffer.from(
        `${this.basicAuth.user}:${this.basicAuth.pass}`
      ).toString("base64");
      args.push(`http.extraheader=Authorization: Basic ${encoded}`);
    } else if (this.bearerToken) {
      args.push(`http.extraheader=Authorization: Bearer ${this.bearerToken}`);
    }
    return args;
  }

  private buildEnv(): NodeJS.ProcessEnv {
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      GIT_TERMINAL_PROMPT: "0",
    };
    const keyPath = this.privateKeyPath ?? this.tempKeyPath;
    if (keyPath) {
      env.GIT_SSH_COMMAND = `ssh -i ${keyPath} -o StrictHostKeyChecking=no -o IdentitiesOnly=yes`;
    }
    return env;
  }
}
