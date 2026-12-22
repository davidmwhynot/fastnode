import { mkdirSync } from "node:fs";
import type { StorageBackend, StorageParams } from "./index.js";

export class LocalStorage implements StorageBackend {
  workingDirectory: string;

  constructor(params: StorageParams) {
    this.workingDirectory = params.localPath ?? "";
  }

  async download(): Promise<string> {
    mkdirSync(this.workingDirectory, { recursive: true });
    return this.workingDirectory;
  }

  async saveChanges(_files: string[], _message: string): Promise<void> {
    // Files are already on disk — nothing to push
  }

  async cleanup(): Promise<void> {
    // Don't delete local storage
  }
}
