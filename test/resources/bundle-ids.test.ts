import { describe, it, expect, beforeEach } from "vitest";
import { BundleIdsResource } from "../../src/resources/bundle-ids.js";
import { createMockHttp } from "../helpers/mock-client.js";
import type { BundleId } from "../../src/types/bundle-id.js";
import type { BundleIdCapability } from "../../src/types/capability.js";

function makeBundleId(overrides: Partial<BundleId> = {}): BundleId {
  return {
    id: "BUNDLE_001",
    type: "bundleIds",
    attributes: {
      identifier: "com.example.app",
      name: "Example App",
      seedId: "TEAM123456",
      platform: "IOS",
    },
    ...overrides,
  };
}

describe("BundleIdsResource", () => {
  let http: ReturnType<typeof createMockHttp>;
  let bundleIds: BundleIdsResource;

  beforeEach(() => {
    http = createMockHttp();
    bundleIds = new BundleIdsResource(http);
  });

  describe("list", () => {
    it("calls http.all with correct path and default limit", async () => {
      const bid = makeBundleId();
      http.all.mockResolvedValue([bid]);

      const result = await bundleIds.list();

      expect(http.all).toHaveBeenCalledWith("/v1/bundleIds", {
        filter: undefined,
        include: undefined,
        limit: 200,
        sort: undefined,
      });
      expect(result).toEqual([bid]);
    });

    it("passes filter params", async () => {
      http.all.mockResolvedValue([]);

      await bundleIds.list({
        filter: { identifier: "com.example.*", platform: "IOS" },
      });

      expect(http.all).toHaveBeenCalledWith("/v1/bundleIds", {
        filter: { identifier: "com.example.*", platform: "IOS" },
        include: undefined,
        limit: 200,
        sort: undefined,
      });
    });

    it("passes include param", async () => {
      http.all.mockResolvedValue([]);

      await bundleIds.list({ include: "bundleIdCapabilities" });

      expect(http.all).toHaveBeenCalledWith("/v1/bundleIds", {
        filter: undefined,
        include: "bundleIdCapabilities",
        limit: 200,
        sort: undefined,
      });
    });

    it("passes fields as joined strings", async () => {
      http.all.mockResolvedValue([]);

      await bundleIds.list({
        fields: {
          bundleIds: ["identifier", "name"],
          bundleIdCapabilities: ["capabilityType"],
        },
      });

      expect(http.all).toHaveBeenCalledWith("/v1/bundleIds", {
        filter: undefined,
        include: undefined,
        fields: {
          bundleIds: "identifier,name",
          bundleIdCapabilities: "capabilityType",
        },
        limit: 200,
        sort: undefined,
      });
    });

    it("passes custom limit and sort", async () => {
      http.all.mockResolvedValue([]);

      await bundleIds.list({ limit: 5, sort: "identifier" });

      expect(http.all).toHaveBeenCalledWith("/v1/bundleIds", {
        filter: undefined,
        include: undefined,
        limit: 5,
        sort: "identifier",
      });
    });

    it("returns empty array when no bundle IDs exist", async () => {
      http.all.mockResolvedValue([]);
      const result = await bundleIds.list();
      expect(result).toEqual([]);
    });
  });

  describe("get", () => {
    it("calls http.get and unwraps data", async () => {
      const bid = makeBundleId({ id: "BUNDLE_123" });
      http.get.mockResolvedValue({ data: bid });

      const result = await bundleIds.get("BUNDLE_123");

      expect(http.get).toHaveBeenCalledWith("/v1/bundleIds/BUNDLE_123", {});
      expect(result).toEqual(bid);
    });

    it("passes include param", async () => {
      const bid = makeBundleId({ id: "BUNDLE_123" });
      http.get.mockResolvedValue({ data: bid });

      await bundleIds.get("BUNDLE_123", { include: "bundleIdCapabilities" });

      expect(http.get).toHaveBeenCalledWith("/v1/bundleIds/BUNDLE_123", {
        include: "bundleIdCapabilities",
      });
    });
  });

  describe("create", () => {
    it("sends correct JSON:API envelope", async () => {
      const bid = makeBundleId();
      http.post.mockResolvedValue({ data: bid });

      const result = await bundleIds.create({
        identifier: "com.example.app",
        name: "Example App",
        platform: "IOS",
      });

      expect(http.post).toHaveBeenCalledWith("/v1/bundleIds", {
        data: {
          type: "bundleIds",
          attributes: {
            identifier: "com.example.app",
            name: "Example App",
            platform: "IOS",
          },
        },
      });
      expect(result).toEqual(bid);
    });

    it("includes seedId when provided", async () => {
      const bid = makeBundleId();
      http.post.mockResolvedValue({ data: bid });

      await bundleIds.create({
        identifier: "com.example.app",
        name: "Example App",
        platform: "IOS",
        seedId: "TEAM123456",
      });

      const body = http.post.mock.calls[0][1];
      expect(body.data.attributes.seedId).toBe("TEAM123456");
    });

    it("omits seedId when not provided", async () => {
      const bid = makeBundleId();
      http.post.mockResolvedValue({ data: bid });

      await bundleIds.create({
        identifier: "com.example.app",
        name: "Example App",
        platform: "IOS",
      });

      const body = http.post.mock.calls[0][1];
      expect(body.data.attributes.seedId).toBeUndefined();
    });
  });

  describe("find", () => {
    it("returns the bundle ID whose identifier matches exactly", async () => {
      const bid = makeBundleId({ id: "BUNDLE_FOUND" });
      http.all.mockResolvedValue([bid]);

      const result = await bundleIds.find(bid.attributes.identifier);

      expect(http.all).toHaveBeenCalledWith("/v1/bundleIds", {
        filter: { identifier: bid.attributes.identifier },
        include: undefined,
        limit: 200,
        sort: undefined,
      });
      expect(result).toEqual(bid);
    });

    it("skips an extension Apple's identifier filter also returns", async () => {
      // Seen on Spina: filter[identifier]=com.playspina.com came back with
      // com.playspina.com.MessagesExtension first.
      const ext = makeBundleId({ id: "EXT", attributes: { ...makeBundleId().attributes, identifier: "com.playspina.com.MessagesExtension" } });
      const app = makeBundleId({ id: "APP", attributes: { ...makeBundleId().attributes, identifier: "com.playspina.com" } });
      http.all.mockResolvedValue([ext, app]);

      expect((await bundleIds.find("com.playspina.com"))?.id).toBe("APP");
    });

    it("returns null when only a longer identifier comes back", async () => {
      const ext = makeBundleId({ id: "EXT", attributes: { ...makeBundleId().attributes, identifier: "com.example.app.Widget" } });
      http.all.mockResolvedValue([ext]);

      expect(await bundleIds.find("com.example.app")).toBeNull();
    });

    it("returns null when no matching bundle ID exists", async () => {
      http.all.mockResolvedValue([]);

      const result = await bundleIds.find("com.nonexistent.app");

      expect(result).toBeNull();
    });
  });

  describe("getCapabilities", () => {
    it("calls http.all for bundle ID capabilities", async () => {
      const cap: BundleIdCapability = {
        id: "CAP_001",
        type: "bundleIdCapabilities",
        attributes: {
          capabilityType: "PUSH_NOTIFICATIONS",
          settings: null,
        },
      };
      http.all.mockResolvedValue([cap]);

      const result = await bundleIds.getCapabilities("BUNDLE_123");

      expect(http.all).toHaveBeenCalledWith(
        "/v1/bundleIds/BUNDLE_123/bundleIdCapabilities"
      );
      expect(result).toEqual([cap]);
    });

    it("returns empty array when no capabilities exist", async () => {
      http.all.mockResolvedValue([]);
      const result = await bundleIds.getCapabilities("BUNDLE_123");
      expect(result).toEqual([]);
    });
  });
});
