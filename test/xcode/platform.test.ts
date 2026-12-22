import { describe, it, expect, vi, afterEach } from "vitest";
import { requireMacOS, isMacOS } from "../../src/xcode/platform.js";

const originalPlatform = process.platform;

afterEach(() => {
  Object.defineProperty(process, "platform", { value: originalPlatform });
});

describe("isMacOS", () => {
  it("returns true on darwin", () => {
    Object.defineProperty(process, "platform", { value: "darwin" });
    expect(isMacOS()).toBe(true);
  });

  it("returns false on linux", () => {
    Object.defineProperty(process, "platform", { value: "linux" });
    expect(isMacOS()).toBe(false);
  });

  it("returns false on win32", () => {
    Object.defineProperty(process, "platform", { value: "win32" });
    expect(isMacOS()).toBe(false);
  });
});

describe("requireMacOS", () => {
  it("does not throw on darwin", () => {
    Object.defineProperty(process, "platform", { value: "darwin" });
    expect(() => requireMacOS("test feature")).not.toThrow();
  });

  it("throws with feature name on linux", () => {
    Object.defineProperty(process, "platform", { value: "linux" });
    expect(() => requireMacOS("test feature")).toThrow("test feature requires macOS");
  });

  it("throws with platform name in message", () => {
    Object.defineProperty(process, "platform", { value: "win32" });
    expect(() => requireMacOS("signing")).toThrow("not available on win32");
  });

  it("mentions Xcode command-line tools in error", () => {
    Object.defineProperty(process, "platform", { value: "linux" });
    expect(() => requireMacOS("build")).toThrow("Xcode command-line tools");
  });
});
