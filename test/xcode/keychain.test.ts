import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("node:child_process", () => ({
  execFile: vi.fn(),
}));

vi.mock("node:util", () => ({
  promisify: (fn: any) => fn,
}));

vi.mock("node:fs/promises", () => ({
  copyFile: vi.fn().mockResolvedValue(undefined),
  mkdir: vi.fn().mockResolvedValue(undefined),
  unlink: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("node:crypto", () => ({
  randomBytes: vi.fn(() => ({ toString: () => "abcdef1234567890" })),
}));

vi.mock("../../src/xcode/platform.js", () => ({
  requireMacOS: vi.fn(),
}));

import { execFile } from "node:child_process";
import { copyFile, mkdir } from "node:fs/promises";
import {
  createKeychain,
  importCertificate,
  installProfile,
  cleanupKeychain,
} from "../../src/xcode/keychain.js";

const mockExecFile = vi.mocked(execFile);

describe("createKeychain", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockExecFile.mockResolvedValue({ stdout: "", stderr: "" } as any);
  });

  it("creates a keychain with the given name", async () => {
    mockExecFile.mockImplementation(async (cmd: any, args: any) => {
      if (args && args[0] === "list-keychains" && args[1] === "-d" && args[2] === "user" && args.length === 3) {
        return { stdout: '"/Users/me/Library/Keychains/login.keychain-db"\n', stderr: "" } as any;
      }
      return { stdout: "", stderr: "" } as any;
    });

    const handle = await createKeychain({ name: "ci-build" });

    expect(handle.path).toContain("ci-build.keychain-db");
    expect(handle.password).toBeDefined();
    expect(typeof handle.cleanup).toBe("function");
  });

  it("uses provided password", async () => {
    mockExecFile.mockImplementation(async (cmd: any, args: any) => {
      if (args && args[0] === "list-keychains" && args.length === 3) {
        return { stdout: "", stderr: "" } as any;
      }
      return { stdout: "", stderr: "" } as any;
    });

    const handle = await createKeychain({ name: "test", password: "mypass" });
    expect(handle.password).toBe("mypass");
  });

  it("generates random password when not provided", async () => {
    mockExecFile.mockImplementation(async (cmd: any, args: any) => {
      if (args && args[0] === "list-keychains" && args.length === 3) {
        return { stdout: "", stderr: "" } as any;
      }
      return { stdout: "", stderr: "" } as any;
    });

    const handle = await createKeychain({ name: "test" });
    expect(handle.password).toBe("abcdef1234567890");
  });

  it("calls security create-keychain, set-keychain-settings, and unlock-keychain", async () => {
    mockExecFile.mockImplementation(async (cmd: any, args: any) => {
      if (args && args[0] === "list-keychains" && args.length === 3) {
        return { stdout: "", stderr: "" } as any;
      }
      return { stdout: "", stderr: "" } as any;
    });

    await createKeychain({ name: "ci", password: "pass" });

    const calls = mockExecFile.mock.calls.map((c) => [c[0], (c[1] as string[])?.[0]]);
    // Should call create-keychain, set-keychain-settings, unlock-keychain
    expect(calls).toContainEqual(["security", "create-keychain"]);
    expect(calls).toContainEqual(["security", "set-keychain-settings"]);
    expect(calls).toContainEqual(["security", "unlock-keychain"]);
  });

  it("adds keychain to search list", async () => {
    mockExecFile.mockImplementation(async (cmd: any, args: any) => {
      if (args && args[0] === "list-keychains" && args[1] === "-d" && args.length === 3) {
        return {
          stdout: '  "/Users/me/Library/Keychains/login.keychain-db"\n',
          stderr: "",
        } as any;
      }
      return { stdout: "", stderr: "" } as any;
    });

    await createKeychain({ name: "ci" });

    // Find the list-keychains -d user -s call
    const setCall = mockExecFile.mock.calls.find(
      (c) => (c[1] as string[])?.[0] === "list-keychains" && (c[1] as string[])?.includes("-s")
    );
    expect(setCall).toBeDefined();
    const args = setCall![1] as string[];
    // Should include the new keychain path and System.keychain
    expect(args.some((a: string) => a.includes("ci.keychain-db"))).toBe(true);
    expect(args).toContain("/Library/Keychains/System.keychain");
  });

  it("does not duplicate System.keychain in search list", async () => {
    mockExecFile.mockImplementation(async (cmd: any, args: any) => {
      if (args && args[0] === "list-keychains" && args[1] === "-d" && args.length === 3) {
        return {
          stdout: '  "/Library/Keychains/System.keychain"\n  "/Users/me/Library/Keychains/login.keychain-db"\n',
          stderr: "",
        } as any;
      }
      return { stdout: "", stderr: "" } as any;
    });

    await createKeychain({ name: "ci" });

    const setCall = mockExecFile.mock.calls.find(
      (c) => (c[1] as string[])?.[0] === "list-keychains" && (c[1] as string[])?.includes("-s")
    );
    const args = setCall![1] as string[];
    const sysCount = args.filter((a: string) => a === "/Library/Keychains/System.keychain").length;
    expect(sysCount).toBe(1);
  });

  it("handles WWDR cert download failure gracefully", async () => {
    let callCount = 0;
    mockExecFile.mockImplementation(async (cmd: any, args: any) => {
      if (cmd === "curl") {
        throw new Error("Network error");
      }
      if (args && args[0] === "list-keychains" && args.length === 3) {
        return { stdout: "", stderr: "" } as any;
      }
      return { stdout: "", stderr: "" } as any;
    });

    // Should not throw
    const handle = await createKeychain({ name: "ci" });
    expect(handle.path).toBeDefined();
  });
});

describe("importCertificate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockExecFile.mockResolvedValue({ stdout: "", stderr: "" } as any);
  });

  it("imports a .p12 file with password", async () => {
    await importCertificate("/path/to/keychain", "/certs/signing.p12", "certpass");

    expect(mockExecFile).toHaveBeenCalledWith("security", [
      "import",
      "/certs/signing.p12",
      "-k",
      "/path/to/keychain",
      "-P",
      "certpass",
      "-T",
      "/usr/bin/codesign",
      "-T",
      "/usr/bin/security",
    ]);
  });

  it("imports a .cer file without password", async () => {
    await importCertificate("/path/to/keychain", "/certs/dev.cer");

    expect(mockExecFile).toHaveBeenCalledWith("security", [
      "import",
      "/certs/dev.cer",
      "-k",
      "/path/to/keychain",
      "-T",
      "/usr/bin/codesign",
      "-T",
      "/usr/bin/security",
    ]);
  });

  it("imports a .pem file without password", async () => {
    await importCertificate("/path/to/keychain", "/certs/dev.pem");

    const args = mockExecFile.mock.calls[0][1] as string[];
    expect(args).not.toContain("-P");
  });

  it("uses empty string for p12 password when not provided", async () => {
    await importCertificate("/path/to/keychain", "/certs/signing.p12");

    expect(mockExecFile).toHaveBeenCalledWith("security", [
      "import",
      "/certs/signing.p12",
      "-k",
      "/path/to/keychain",
      "-P",
      "",
      "-T",
      "/usr/bin/codesign",
      "-T",
      "/usr/bin/security",
    ]);
  });

  it("ignores 'already exists' errors", async () => {
    mockExecFile.mockRejectedValue(new Error("The specified item already exists in the keychain."));

    await expect(
      importCertificate("/kc", "/cert.p12", "pass")
    ).resolves.toBeUndefined();
  });

  it("rethrows non-'already exists' errors", async () => {
    mockExecFile.mockRejectedValue(new Error("Security framework error"));

    await expect(
      importCertificate("/kc", "/cert.p12", "pass")
    ).rejects.toThrow("Security framework error");
  });

  it("handles non-Error throw values", async () => {
    mockExecFile.mockRejectedValue("string error");

    await expect(
      importCertificate("/kc", "/cert.p12", "pass")
    ).rejects.toBe("string error");
  });
});

describe("installProfile", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("copies profile to Provisioning Profiles directory", async () => {
    const dest = await installProfile("/path/to/profile.mobileprovision", "UUID-1234");

    expect(vi.mocked(mkdir)).toHaveBeenCalledWith(
      expect.stringContaining("Provisioning Profiles"),
      { recursive: true }
    );
    expect(vi.mocked(copyFile)).toHaveBeenCalledWith(
      "/path/to/profile.mobileprovision",
      expect.stringContaining("UUID-1234.mobileprovision")
    );
    expect(dest).toContain("UUID-1234.mobileprovision");
  });
});

describe("cleanupKeychain", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockExecFile.mockResolvedValue({ stdout: "", stderr: "" } as any);
  });

  it("calls security delete-keychain", async () => {
    await cleanupKeychain({
      path: "/path/to/ci.keychain-db",
      password: "pass",
      cleanup: async () => {},
    });

    expect(mockExecFile).toHaveBeenCalledWith("security", [
      "delete-keychain",
      "/path/to/ci.keychain-db",
    ]);
  });

  it("handles deletion errors gracefully", async () => {
    mockExecFile.mockRejectedValue(new Error("keychain not found"));

    await expect(
      cleanupKeychain({
        path: "/nonexistent.keychain-db",
        password: "pass",
        cleanup: async () => {},
      })
    ).resolves.toBeUndefined();
  });
});
