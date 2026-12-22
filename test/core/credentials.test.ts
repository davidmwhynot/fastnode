import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("node:child_process", () => ({
  execFile: vi.fn(),
}));

vi.mock("node:util", () => ({
  promisify: (fn: any) => fn,
}));

import { execFile } from "node:child_process";
import { CredentialManager } from "../../src/core/credentials.js";

const mockExecFile = vi.mocked(execFile);

describe("CredentialManager", () => {
  let manager: CredentialManager;
  const originalEnv = process.env;
  const originalPlatform = process.platform;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv };
    manager = new CredentialManager("fastnode-test");
  });

  afterEach(() => {
    process.env = originalEnv;
    Object.defineProperty(process, "platform", { value: originalPlatform });
  });

  describe("get", () => {
    it("returns value from env var when set", async () => {
      process.env.MYSERVICE_MYACCOUNT = "env-secret";

      const result = await manager.get("myservice", "myaccount");
      expect(result).toBe("env-secret");
    });

    it("converts service/account to uppercase env key", async () => {
      process.env.APP_STORE_API_KEY = "key123";

      const result = await manager.get("app-store", "api-key");
      expect(result).toBe("key123");
    });

    it("replaces non-alphanumeric characters with underscores", async () => {
      process.env.MY_SERVICE_MY_ACCOUNT = "value";

      const result = await manager.get("my.service", "my.account");
      expect(result).toBe("value");
    });

    it("falls back to macOS keychain on darwin", async () => {
      // Remove env var match
      delete process.env.TESTSERVICE_TESTACCOUNT;
      Object.defineProperty(process, "platform", { value: "darwin" });

      mockExecFile.mockResolvedValue({ stdout: "keychain-secret\n", stderr: "" } as any);

      const result = await manager.get("testservice", "testaccount");
      expect(result).toBe("keychain-secret");

      expect(mockExecFile).toHaveBeenCalledWith("security", [
        "find-generic-password",
        "-s",
        "testservice",
        "-a",
        "testaccount",
        "-w",
      ]);
    });

    it("returns null when keychain lookup fails on darwin", async () => {
      delete process.env.SVC_ACC;
      Object.defineProperty(process, "platform", { value: "darwin" });

      mockExecFile.mockRejectedValue(new Error("could not find"));

      const result = await manager.get("svc", "acc");
      expect(result).toBeNull();
    });

    it("returns null on non-darwin when no env var", async () => {
      delete process.env.SVC_ACC;
      Object.defineProperty(process, "platform", { value: "linux" });

      const result = await manager.get("svc", "acc");
      expect(result).toBeNull();
      expect(mockExecFile).not.toHaveBeenCalled();
    });

    it("prefers env var over keychain", async () => {
      process.env.SVC_ACC = "from-env";
      Object.defineProperty(process, "platform", { value: "darwin" });

      const result = await manager.get("svc", "acc");
      expect(result).toBe("from-env");
      // Should not hit keychain
      expect(mockExecFile).not.toHaveBeenCalled();
    });
  });

  describe("set", () => {
    it("calls security add-generic-password on darwin", async () => {
      Object.defineProperty(process, "platform", { value: "darwin" });
      mockExecFile.mockResolvedValue({ stdout: "", stderr: "" } as any);

      await manager.set("myservice", "myaccount", "mysecret");

      expect(mockExecFile).toHaveBeenCalledWith("security", [
        "add-generic-password",
        "-U",
        "-s",
        "myservice",
        "-a",
        "myaccount",
        "-w",
        "mysecret",
      ]);
    });

    it("does nothing on non-darwin", async () => {
      Object.defineProperty(process, "platform", { value: "linux" });

      await manager.set("svc", "acc", "pass");
      expect(mockExecFile).not.toHaveBeenCalled();
    });
  });

  describe("delete", () => {
    it("calls security delete-generic-password on darwin", async () => {
      Object.defineProperty(process, "platform", { value: "darwin" });
      mockExecFile.mockResolvedValue({ stdout: "", stderr: "" } as any);

      await manager.delete("myservice", "myaccount");

      expect(mockExecFile).toHaveBeenCalledWith("security", [
        "delete-generic-password",
        "-s",
        "myservice",
        "-a",
        "myaccount",
      ]);
    });

    it("handles deletion errors gracefully on darwin", async () => {
      Object.defineProperty(process, "platform", { value: "darwin" });
      mockExecFile.mockRejectedValue(new Error("not found"));

      await expect(manager.delete("svc", "acc")).resolves.toBeUndefined();
    });

    it("does nothing on non-darwin", async () => {
      Object.defineProperty(process, "platform", { value: "linux" });

      await manager.delete("svc", "acc");
      expect(mockExecFile).not.toHaveBeenCalled();
    });
  });

  describe("constructor", () => {
    it("uses default service name", () => {
      const m = new CredentialManager();
      expect(m).toBeInstanceOf(CredentialManager);
    });

    it("accepts custom service name", () => {
      const m = new CredentialManager("custom");
      expect(m).toBeInstanceOf(CredentialManager);
    });
  });
});
