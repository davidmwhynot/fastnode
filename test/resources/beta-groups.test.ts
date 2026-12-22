import { describe, it, expect, beforeEach } from "vitest";
import { BetaGroupsResource } from "../../src/resources/beta-groups.js";
import { createMockHttp } from "../helpers/mock-client.js";
import type { BetaGroup } from "../../src/types/build.js";

function makeBetaGroup(overrides: Partial<BetaGroup> = {}): BetaGroup {
  return {
    id: "BG_001",
    type: "betaGroups",
    attributes: {
      name: "External Testers",
      isInternalGroup: false,
      publicLinkEnabled: false,
      publicLinkId: null,
      publicLinkLimit: null,
      publicLink: null,
      feedbackEnabled: true,
      hasAccessToAllBuilds: false,
      iosBuildsAvailableForAppleSiliconMac: false,
    },
    ...overrides,
  };
}

describe("BetaGroupsResource", () => {
  let http: ReturnType<typeof createMockHttp>;
  let betaGroups: BetaGroupsResource;

  beforeEach(() => {
    http = createMockHttp();
    betaGroups = new BetaGroupsResource(http);
  });

  describe("list", () => {
    it("calls http.all with correct path and default limit", async () => {
      const group = makeBetaGroup();
      http.all.mockResolvedValue([group]);

      const result = await betaGroups.list();

      expect(http.all).toHaveBeenCalledWith("/v1/betaGroups", {
        filter: undefined,
        limit: 200,
        sort: undefined,
      });
      expect(result).toEqual([group]);
    });

    it("passes filter params", async () => {
      http.all.mockResolvedValue([]);

      await betaGroups.list({
        filter: { app: "APP_001", isInternalGroup: "true" },
      });

      expect(http.all).toHaveBeenCalledWith("/v1/betaGroups", {
        filter: { app: "APP_001", isInternalGroup: "true" },
        limit: 200,
        sort: undefined,
      });
    });

    it("passes fields as joined string", async () => {
      http.all.mockResolvedValue([]);

      await betaGroups.list({
        fields: ["name", "isInternalGroup"],
      });

      expect(http.all).toHaveBeenCalledWith("/v1/betaGroups", {
        filter: undefined,
        fields: { betaGroups: "name,isInternalGroup" },
        limit: 200,
        sort: undefined,
      });
    });

    it("passes custom limit and sort", async () => {
      http.all.mockResolvedValue([]);

      await betaGroups.list({ limit: 10, sort: "name" });

      expect(http.all).toHaveBeenCalledWith("/v1/betaGroups", {
        filter: undefined,
        limit: 10,
        sort: "name",
      });
    });

    it("returns empty array when no groups exist", async () => {
      http.all.mockResolvedValue([]);
      const result = await betaGroups.list();
      expect(result).toEqual([]);
    });
  });

  describe("get", () => {
    it("calls http.get and unwraps data", async () => {
      const group = makeBetaGroup({ id: "BG_123" });
      http.get.mockResolvedValue({ data: group });

      const result = await betaGroups.get("BG_123");

      expect(http.get).toHaveBeenCalledWith("/v1/betaGroups/BG_123");
      expect(result).toEqual(group);
    });
  });

  describe("listForApp", () => {
    it("calls http.all with app-specific path", async () => {
      const group = makeBetaGroup();
      http.all.mockResolvedValue([group]);

      const result = await betaGroups.listForApp("APP_001");

      expect(http.all).toHaveBeenCalledWith("/v1/apps/APP_001/betaGroups");
      expect(result).toEqual([group]);
    });

    it("returns empty array when app has no beta groups", async () => {
      http.all.mockResolvedValue([]);
      const result = await betaGroups.listForApp("APP_001");
      expect(result).toEqual([]);
    });
  });

  describe("addBuilds", () => {
    it("sends correct relationship linkage body", async () => {
      http.post.mockResolvedValue(undefined);

      await betaGroups.addBuilds("BG_123", ["BUILD_001", "BUILD_002"]);

      expect(http.post).toHaveBeenCalledWith(
        "/v1/betaGroups/BG_123/relationships/builds",
        {
          data: [
            { type: "builds", id: "BUILD_001" },
            { type: "builds", id: "BUILD_002" },
          ],
        }
      );
    });

    it("handles single build ID", async () => {
      http.post.mockResolvedValue(undefined);

      await betaGroups.addBuilds("BG_123", ["BUILD_001"]);

      expect(http.post).toHaveBeenCalledWith(
        "/v1/betaGroups/BG_123/relationships/builds",
        {
          data: [{ type: "builds", id: "BUILD_001" }],
        }
      );
    });

    it("handles empty build IDs array", async () => {
      http.post.mockResolvedValue(undefined);

      await betaGroups.addBuilds("BG_123", []);

      expect(http.post).toHaveBeenCalledWith(
        "/v1/betaGroups/BG_123/relationships/builds",
        { data: [] }
      );
    });
  });

  describe("removeBuilds", () => {
    it("sends DELETE with correct relationship linkage body", async () => {
      http.request.mockResolvedValue(undefined);

      await betaGroups.removeBuilds("BG_123", ["BUILD_001", "BUILD_002"]);

      expect(http.request).toHaveBeenCalledWith(
        "/v1/betaGroups/BG_123/relationships/builds",
        {
          method: "DELETE",
          body: {
            data: [
              { type: "builds", id: "BUILD_001" },
              { type: "builds", id: "BUILD_002" },
            ],
          },
        }
      );
    });

    it("handles empty build IDs array", async () => {
      http.request.mockResolvedValue(undefined);

      await betaGroups.removeBuilds("BG_123", []);

      expect(http.request).toHaveBeenCalledWith(
        "/v1/betaGroups/BG_123/relationships/builds",
        {
          method: "DELETE",
          body: { data: [] },
        }
      );
    });
  });

  describe("findByName", () => {
    it("returns the group matching the name", async () => {
      const group1 = makeBetaGroup({ id: "BG_1", attributes: { ...makeBetaGroup().attributes, name: "Internal" } });
      const group2 = makeBetaGroup({ id: "BG_2", attributes: { ...makeBetaGroup().attributes, name: "External Testers" } });
      http.all.mockResolvedValue([group1, group2]);

      const result = await betaGroups.findByName("APP_001", "External Testers");

      expect(http.all).toHaveBeenCalledWith("/v1/apps/APP_001/betaGroups");
      expect(result).toEqual(group2);
    });

    it("returns null when no group matches the name", async () => {
      const group = makeBetaGroup({ attributes: { ...makeBetaGroup().attributes, name: "Internal" } });
      http.all.mockResolvedValue([group]);

      const result = await betaGroups.findByName("APP_001", "NonExistent");

      expect(result).toBeNull();
    });

    it("returns null when app has no beta groups", async () => {
      http.all.mockResolvedValue([]);

      const result = await betaGroups.findByName("APP_001", "Anything");

      expect(result).toBeNull();
    });
  });
});
