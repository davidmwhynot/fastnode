import { describe, it, expect, beforeEach } from "vitest";
import { AppsResource } from "../../src/resources/apps.js";
import { createMockHttp } from "../helpers/mock-client.js";
import type { App } from "../../src/types/app.js";

function makeApp(overrides: Partial<App> = {}): App {
  return {
    id: "APP_001",
    type: "apps",
    attributes: {
      name: "Example App",
      bundleId: "com.example.app",
      sku: "EXAMPLE_SKU",
      primaryLocale: "en-US",
      removed: false,
      isAAG: false,
      availableInNewTerritories: true,
      contentRightsDeclaration: null,
    },
    ...overrides,
  };
}

describe("AppsResource", () => {
  let http: ReturnType<typeof createMockHttp>;
  let apps: AppsResource;

  beforeEach(() => {
    http = createMockHttp();
    apps = new AppsResource(http);
  });

  describe("list", () => {
    it("calls http.all with correct path and default limit", async () => {
      const app = makeApp();
      http.all.mockResolvedValue([app]);

      const result = await apps.list();

      expect(http.all).toHaveBeenCalledWith("/v1/apps", {
        filter: undefined,
        include: undefined,
        limit: 200,
        sort: undefined,
      });
      expect(result).toEqual([app]);
    });

    it("passes filter params", async () => {
      http.all.mockResolvedValue([]);

      await apps.list({
        filter: { bundleId: "com.example.app", name: "Example" },
      });

      expect(http.all).toHaveBeenCalledWith("/v1/apps", {
        filter: { bundleId: "com.example.app", name: "Example" },
        include: undefined,
        limit: 200,
        sort: undefined,
      });
    });

    it("passes include param", async () => {
      http.all.mockResolvedValue([]);

      await apps.list({ include: "appStoreVersions" });

      expect(http.all).toHaveBeenCalledWith("/v1/apps", {
        filter: undefined,
        include: "appStoreVersions",
        limit: 200,
        sort: undefined,
      });
    });

    it("passes fields as joined strings", async () => {
      http.all.mockResolvedValue([]);

      await apps.list({
        fields: { apps: ["name", "bundleId"] },
      });

      expect(http.all).toHaveBeenCalledWith("/v1/apps", {
        filter: undefined,
        include: undefined,
        fields: { apps: "name,bundleId" },
        limit: 200,
        sort: undefined,
      });
    });

    it("passes custom limit and sort", async () => {
      http.all.mockResolvedValue([]);

      await apps.list({ limit: 10, sort: "name" });

      expect(http.all).toHaveBeenCalledWith("/v1/apps", {
        filter: undefined,
        include: undefined,
        limit: 10,
        sort: "name",
      });
    });

    it("returns empty array when no apps exist", async () => {
      http.all.mockResolvedValue([]);
      const result = await apps.list();
      expect(result).toEqual([]);
    });
  });

  describe("get", () => {
    it("calls http.get and unwraps data", async () => {
      const app = makeApp({ id: "APP_123" });
      http.get.mockResolvedValue({ data: app });

      const result = await apps.get("APP_123");

      expect(http.get).toHaveBeenCalledWith("/v1/apps/APP_123", {});
      expect(result).toEqual(app);
    });

    it("passes include param", async () => {
      const app = makeApp({ id: "APP_123" });
      http.get.mockResolvedValue({ data: app });

      await apps.get("APP_123", { include: "betaGroups" });

      expect(http.get).toHaveBeenCalledWith("/v1/apps/APP_123", {
        include: "betaGroups",
      });
    });

    it("does not set include when not provided", async () => {
      const app = makeApp({ id: "APP_123" });
      http.get.mockResolvedValue({ data: app });

      await apps.get("APP_123");

      expect(http.get).toHaveBeenCalledWith("/v1/apps/APP_123", {});
    });
  });

  describe("findByBundleId", () => {
    it("returns the app matching the bundle ID", async () => {
      const app = makeApp();
      http.all.mockResolvedValue([app]);

      const result = await apps.findByBundleId("com.example.app");

      expect(http.all).toHaveBeenCalledWith("/v1/apps", {
        filter: { bundleId: "com.example.app" },
        include: undefined,
        limit: 1,
        sort: undefined,
      });
      expect(result).toEqual(app);
    });

    it("returns null when no app matches", async () => {
      http.all.mockResolvedValue([]);

      const result = await apps.findByBundleId("com.nonexistent.app");

      expect(result).toBeNull();
    });
  });
});
