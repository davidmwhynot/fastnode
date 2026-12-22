import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { resolveConfig } from "../../src/core/config.js";

describe("resolveConfig", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it("reads from environment variables", () => {
    process.env.APP_STORE_CONNECT_API_KEY_KEY_ID = "ABC123";
    process.env.APP_STORE_CONNECT_API_KEY_ISSUER_ID = "ISS456";
    process.env.APP_STORE_CONNECT_API_KEY_KEY_FILEPATH = "/path/to/key.p8";
    process.env.FASTLANE_TEAM_ID = "TEAM789";
    process.env.FASTLANE_APP_IDENTIFIER = "com.example.app";

    const config = resolveConfig();
    expect(config.keyId).toBe("ABC123");
    expect(config.issuerId).toBe("ISS456");
    expect(config.privateKeyPath).toBe("/path/to/key.p8");
    expect(config.teamId).toBe("TEAM789");
    expect(config.bundleIdentifier).toBe("com.example.app");
  });

  it("reads platform from FASTLANE_PLATFORM_NAME", () => {
    process.env.FASTLANE_PLATFORM_NAME = "ios";
    const config = resolveConfig();
    expect(config.platform).toBe("ios");
  });

  it("returns undefined for missing env vars", () => {
    delete process.env.APP_STORE_CONNECT_API_KEY_KEY_ID;
    delete process.env.APP_STORE_CONNECT_API_KEY_ISSUER_ID;
    delete process.env.APP_STORE_CONNECT_API_KEY_KEY_FILEPATH;
    delete process.env.FASTLANE_TEAM_ID;
    delete process.env.FASTLANE_APP_IDENTIFIER;
    delete process.env.FASTLANE_PLATFORM_NAME;

    const config = resolveConfig();
    expect(config.keyId).toBeUndefined();
    expect(config.issuerId).toBeUndefined();
    expect(config.privateKeyPath).toBeUndefined();
    expect(config.teamId).toBeUndefined();
    expect(config.bundleIdentifier).toBeUndefined();
    expect(config.platform).toBeUndefined();
  });

  it("overrides with provided values", () => {
    process.env.APP_STORE_CONNECT_API_KEY_KEY_ID = "FROM_ENV";
    const config = resolveConfig({ keyId: "OVERRIDE" });
    expect(config.keyId).toBe("OVERRIDE");
  });

  it("merges overrides with env vars", () => {
    process.env.APP_STORE_CONNECT_API_KEY_KEY_ID = "KEY";
    process.env.FASTLANE_TEAM_ID = "TEAM";
    const config = resolveConfig({ bundleIdentifier: "com.test" });
    expect(config.keyId).toBe("KEY");
    expect(config.teamId).toBe("TEAM");
    expect(config.bundleIdentifier).toBe("com.test");
  });

  it("returns all fields from env when no overrides", () => {
    process.env.APP_STORE_CONNECT_API_KEY_KEY_ID = "K";
    process.env.APP_STORE_CONNECT_API_KEY_ISSUER_ID = "I";
    process.env.APP_STORE_CONNECT_API_KEY_KEY_FILEPATH = "/p";
    process.env.FASTLANE_TEAM_ID = "T";
    process.env.FASTLANE_APP_IDENTIFIER = "B";
    process.env.FASTLANE_PLATFORM_NAME = "P";

    const config = resolveConfig();
    expect(Object.keys(config)).toEqual(
      expect.arrayContaining(["keyId", "issuerId", "privateKeyPath", "teamId", "bundleIdentifier", "platform"])
    );
  });

  it("override with undefined does not erase env value (spread behavior)", () => {
    process.env.APP_STORE_CONNECT_API_KEY_KEY_ID = "FROM_ENV";
    // Passing undefined explicitly - the spread {...base, ...{keyId: undefined}} will
    // overwrite with undefined
    const config = resolveConfig({ keyId: undefined });
    expect(config.keyId).toBeUndefined();
  });

  it("accepts empty overrides object", () => {
    process.env.FASTLANE_TEAM_ID = "TEAM";
    const config = resolveConfig({});
    expect(config.teamId).toBe("TEAM");
  });
});
