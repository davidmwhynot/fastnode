import { describe, it, expect, beforeEach } from "vitest";
import { CapabilitiesResource } from "../../src/resources/capabilities.js";
import { createMockHttp } from "../helpers/mock-client.js";
import type { BundleIdCapability, CapabilitySetting } from "../../src/types/capability.js";

function makeCapability(
  overrides: Partial<BundleIdCapability> = {}
): BundleIdCapability {
  return {
    id: "CAP_001",
    type: "bundleIdCapabilities",
    attributes: {
      capabilityType: "PUSH_NOTIFICATIONS",
      settings: null,
    },
    ...overrides,
  };
}

function makeSetting(overrides: Partial<CapabilitySetting> = {}): CapabilitySetting {
  return {
    key: "ICLOUD_VERSION",
    name: "iCloud Version",
    description: "The version of iCloud to use",
    enabledByDefault: false,
    visible: true,
    allowedInstances: "ENTRY",
    minInstances: 0,
    options: [
      {
        key: "XCODE_5",
        name: "Compatible with Xcode 5",
        description: "Use CloudKit with Xcode 5",
        enabledByDefault: false,
        enabled: false,
        supportsWildcard: false,
      },
    ],
    ...overrides,
  };
}

describe("CapabilitiesResource", () => {
  let http: ReturnType<typeof createMockHttp>;
  let capabilities: CapabilitiesResource;

  beforeEach(() => {
    http = createMockHttp();
    capabilities = new CapabilitiesResource(http);
  });

  describe("listForBundleId", () => {
    it("calls http.all with correct path", async () => {
      const cap = makeCapability();
      http.all.mockResolvedValue([cap]);

      const result = await capabilities.listForBundleId("BUNDLE_123");

      expect(http.all).toHaveBeenCalledWith(
        "/v1/bundleIds/BUNDLE_123/bundleIdCapabilities"
      );
      expect(result).toEqual([cap]);
    });

    it("returns empty array when no capabilities exist", async () => {
      http.all.mockResolvedValue([]);
      const result = await capabilities.listForBundleId("BUNDLE_123");
      expect(result).toEqual([]);
    });

    it("returns multiple capabilities", async () => {
      const cap1 = makeCapability({ id: "CAP_1", attributes: { capabilityType: "PUSH_NOTIFICATIONS", settings: null } });
      const cap2 = makeCapability({ id: "CAP_2", attributes: { capabilityType: "GAME_CENTER", settings: null } });
      http.all.mockResolvedValue([cap1, cap2]);

      const result = await capabilities.listForBundleId("BUNDLE_123");

      expect(result).toHaveLength(2);
      expect(result[0].id).toBe("CAP_1");
      expect(result[1].id).toBe("CAP_2");
    });
  });

  describe("enable", () => {
    it("sends correct JSON:API envelope with relationship", async () => {
      const cap = makeCapability();
      http.post.mockResolvedValue({ data: cap });

      const result = await capabilities.enable({
        bundleIdId: "BUNDLE_123",
        capabilityType: "PUSH_NOTIFICATIONS",
      });

      expect(http.post).toHaveBeenCalledWith("/v1/bundleIdCapabilities", {
        data: {
          type: "bundleIdCapabilities",
          attributes: {
            capabilityType: "PUSH_NOTIFICATIONS",
          },
          relationships: {
            bundleId: {
              data: { type: "bundleIds", id: "BUNDLE_123" },
            },
          },
        },
      });
      expect(result).toEqual(cap);
    });

    it("includes settings when provided", async () => {
      const setting = makeSetting();
      const cap = makeCapability({
        attributes: { capabilityType: "ICLOUD", settings: [setting] },
      });
      http.post.mockResolvedValue({ data: cap });

      await capabilities.enable({
        bundleIdId: "BUNDLE_123",
        capabilityType: "ICLOUD",
        settings: [setting],
      });

      const body = http.post.mock.calls[0][1];
      expect(body.data.attributes.settings).toEqual([setting]);
    });

    it("omits settings when not provided", async () => {
      const cap = makeCapability();
      http.post.mockResolvedValue({ data: cap });

      await capabilities.enable({
        bundleIdId: "BUNDLE_123",
        capabilityType: "PUSH_NOTIFICATIONS",
      });

      const body = http.post.mock.calls[0][1];
      expect(body.data.attributes.settings).toBeUndefined();
    });
  });

  describe("update", () => {
    it("sends correct JSON:API envelope with id", async () => {
      const cap = makeCapability({ id: "CAP_123" });
      http.patch.mockResolvedValue({ data: cap });

      const result = await capabilities.update("CAP_123", {
        capabilityType: "PUSH_NOTIFICATIONS",
      });

      expect(http.patch).toHaveBeenCalledWith(
        "/v1/bundleIdCapabilities/CAP_123",
        {
          data: {
            type: "bundleIdCapabilities",
            id: "CAP_123",
            attributes: {
              capabilityType: "PUSH_NOTIFICATIONS",
            },
          },
        }
      );
      expect(result).toEqual(cap);
    });

    it("includes settings when provided", async () => {
      const setting = makeSetting();
      const cap = makeCapability({
        id: "CAP_123",
        attributes: { capabilityType: "ICLOUD", settings: [setting] },
      });
      http.patch.mockResolvedValue({ data: cap });

      await capabilities.update("CAP_123", {
        capabilityType: "ICLOUD",
        settings: [setting],
      });

      const body = http.patch.mock.calls[0][1];
      expect(body.data.attributes.settings).toEqual([setting]);
    });

    it("omits settings when not provided", async () => {
      const cap = makeCapability({ id: "CAP_123" });
      http.patch.mockResolvedValue({ data: cap });

      await capabilities.update("CAP_123", {
        capabilityType: "PUSH_NOTIFICATIONS",
      });

      const body = http.patch.mock.calls[0][1];
      expect(body.data.attributes.settings).toBeUndefined();
    });
  });

  describe("disable", () => {
    it("calls http.delete with correct path", async () => {
      http.delete.mockResolvedValue(undefined);

      await capabilities.disable("CAP_123");

      expect(http.delete).toHaveBeenCalledWith(
        "/v1/bundleIdCapabilities/CAP_123"
      );
    });
  });
});
