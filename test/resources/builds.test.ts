import { describe, it, expect, beforeEach } from "vitest";
import { BuildsResource } from "../../src/resources/builds.js";
import { createMockHttp } from "../helpers/mock-client.js";
import type {
  Build,
  BetaBuildLocalization,
  BuildBetaDetail,
  PreReleaseVersion,
} from "../../src/types/build.js";

function makeBuild(overrides: Partial<Build> = {}): Build {
  return {
    id: "BUILD_001",
    type: "builds",
    attributes: {
      version: "42",
      uploadedDate: "2025-06-01T12:00:00.000+00:00",
      expirationDate: "2025-09-01T12:00:00.000+00:00",
      expired: false,
      minOsVersion: "17.0",
      iconAssetToken: null,
      processingState: "VALID",
      buildAudienceType: null,
      usesNonExemptEncryption: false,
      computedMinMacOsVersion: null,
    },
    ...overrides,
  };
}

function makeLocalization(
  overrides: Partial<BetaBuildLocalization> = {}
): BetaBuildLocalization {
  return {
    id: "LOC_001",
    type: "betaBuildLocalizations",
    attributes: {
      whatsNew: "Bug fixes and improvements",
      locale: "en-US",
    },
    ...overrides,
  };
}

function makeBetaDetail(
  overrides: Partial<BuildBetaDetail> = {}
): BuildBetaDetail {
  return {
    id: "DETAIL_001",
    type: "buildBetaDetails",
    attributes: {
      autoNotifyEnabled: true,
      internalBuildState: "IN_BETA_TESTING",
      externalBuildState: "READY_FOR_BETA_SUBMISSION",
    },
    ...overrides,
  };
}

function makePreRelease(
  overrides: Partial<PreReleaseVersion> = {}
): PreReleaseVersion {
  return {
    id: "PRV_001",
    type: "preReleaseVersions",
    attributes: {
      version: "1.2.3",
      platform: "IOS",
    },
    ...overrides,
  };
}

describe("BuildsResource", () => {
  let http: ReturnType<typeof createMockHttp>;
  let builds: BuildsResource;

  beforeEach(() => {
    http = createMockHttp();
    builds = new BuildsResource(http);
  });

  describe("list", () => {
    it("calls http.all with correct path and default limit", async () => {
      const build = makeBuild();
      http.all.mockResolvedValue([build]);

      const result = await builds.list();

      expect(http.all).toHaveBeenCalledWith("/v1/builds", {
        filter: undefined,
        include: undefined,
        limit: 200,
        sort: undefined,
      });
      expect(result).toEqual([build]);
    });

    it("passes filter params", async () => {
      http.all.mockResolvedValue([]);

      await builds.list({
        filter: { app: "APP_001", processingState: "VALID" },
      });

      expect(http.all).toHaveBeenCalledWith("/v1/builds", {
        filter: { app: "APP_001", processingState: "VALID" },
        include: undefined,
        limit: 200,
        sort: undefined,
      });
    });

    it("passes include param", async () => {
      http.all.mockResolvedValue([]);

      await builds.list({ include: "preReleaseVersion,buildBetaDetail" });

      expect(http.all).toHaveBeenCalledWith("/v1/builds", {
        filter: undefined,
        include: "preReleaseVersion,buildBetaDetail",
        limit: 200,
        sort: undefined,
      });
    });

    it("passes fields as joined strings", async () => {
      http.all.mockResolvedValue([]);

      await builds.list({
        fields: { builds: ["version", "processingState"] },
      });

      expect(http.all).toHaveBeenCalledWith("/v1/builds", {
        filter: undefined,
        include: undefined,
        fields: { builds: "version,processingState" },
        limit: 200,
        sort: undefined,
      });
    });

    it("passes custom limit and sort", async () => {
      http.all.mockResolvedValue([]);

      await builds.list({ limit: 5, sort: "-uploadedDate" });

      expect(http.all).toHaveBeenCalledWith("/v1/builds", {
        filter: undefined,
        include: undefined,
        limit: 5,
        sort: "-uploadedDate",
      });
    });

    it("returns empty array when no builds exist", async () => {
      http.all.mockResolvedValue([]);
      const result = await builds.list();
      expect(result).toEqual([]);
    });
  });

  describe("get", () => {
    it("calls http.get and unwraps data", async () => {
      const build = makeBuild({ id: "BUILD_123" });
      http.get.mockResolvedValue({ data: build });

      const result = await builds.get("BUILD_123");

      expect(http.get).toHaveBeenCalledWith("/v1/builds/BUILD_123", {});
      expect(result).toEqual(build);
    });

    it("passes include param", async () => {
      const build = makeBuild({ id: "BUILD_123" });
      http.get.mockResolvedValue({ data: build });

      await builds.get("BUILD_123", { include: "preReleaseVersion" });

      expect(http.get).toHaveBeenCalledWith("/v1/builds/BUILD_123", {
        include: "preReleaseVersion",
      });
    });
  });

  describe("getBetaDetail", () => {
    it("calls http.get and unwraps data", async () => {
      const detail = makeBetaDetail();
      http.get.mockResolvedValue({ data: detail });

      const result = await builds.getBetaDetail("BUILD_123");

      expect(http.get).toHaveBeenCalledWith(
        "/v1/builds/BUILD_123/buildBetaDetail"
      );
      expect(result).toEqual(detail);
    });
  });

  describe("getLocalizations", () => {
    it("calls http.all for build localizations", async () => {
      const loc = makeLocalization();
      http.all.mockResolvedValue([loc]);

      const result = await builds.getLocalizations("BUILD_123");

      expect(http.all).toHaveBeenCalledWith(
        "/v1/builds/BUILD_123/betaBuildLocalizations"
      );
      expect(result).toEqual([loc]);
    });

    it("returns empty array when no localizations exist", async () => {
      http.all.mockResolvedValue([]);
      const result = await builds.getLocalizations("BUILD_123");
      expect(result).toEqual([]);
    });
  });

  describe("createLocalization", () => {
    it("sends correct JSON:API envelope with build relationship", async () => {
      const loc = makeLocalization();
      http.post.mockResolvedValue({ data: loc });

      const result = await builds.createLocalization({
        buildId: "BUILD_123",
        locale: "en-US",
        whatsNew: "Bug fixes and improvements",
      });

      expect(http.post).toHaveBeenCalledWith("/v1/betaBuildLocalizations", {
        data: {
          type: "betaBuildLocalizations",
          attributes: {
            locale: "en-US",
            whatsNew: "Bug fixes and improvements",
          },
          relationships: {
            build: {
              data: { type: "builds", id: "BUILD_123" },
            },
          },
        },
      });
      expect(result).toEqual(loc);
    });
  });

  describe("updateLocalization", () => {
    it("sends correct JSON:API envelope with id", async () => {
      const loc = makeLocalization({ id: "LOC_123" });
      http.patch.mockResolvedValue({ data: loc });

      const result = await builds.updateLocalization("LOC_123", {
        whatsNew: "Updated release notes",
      });

      expect(http.patch).toHaveBeenCalledWith(
        "/v1/betaBuildLocalizations/LOC_123",
        {
          data: {
            type: "betaBuildLocalizations",
            id: "LOC_123",
            attributes: {
              whatsNew: "Updated release notes",
            },
          },
        }
      );
      expect(result).toEqual(loc);
    });
  });

  describe("getPreReleaseVersion", () => {
    it("returns the pre-release version data", async () => {
      const prv = makePreRelease();
      http.get.mockResolvedValue({ data: prv });

      const result = await builds.getPreReleaseVersion("BUILD_123");

      expect(http.get).toHaveBeenCalledWith(
        "/v1/builds/BUILD_123/preReleaseVersion"
      );
      expect(result).toEqual(prv);
    });

    it("returns null when API call throws (no pre-release version)", async () => {
      http.get.mockRejectedValue(new Error("Not found"));

      const result = await builds.getPreReleaseVersion("BUILD_123");

      expect(result).toBeNull();
    });
  });

  describe("submitForBetaReview", () => {
    it("sends correct JSON:API envelope", async () => {
      http.post.mockResolvedValue({ data: {} });

      await builds.submitForBetaReview("BUILD_123");

      expect(http.post).toHaveBeenCalledWith(
        "/v1/betaAppReviewSubmissions",
        {
          data: {
            type: "betaAppReviewSubmissions",
            relationships: {
              build: {
                data: { type: "builds", id: "BUILD_123" },
              },
            },
          },
        }
      );
    });
  });

  describe("expireBuild", () => {
    it("sends correct JSON:API envelope with expired attribute", async () => {
      http.patch.mockResolvedValue({ data: {} });

      await builds.expireBuild("BUILD_123");

      expect(http.patch).toHaveBeenCalledWith("/v1/builds/BUILD_123", {
        data: {
          type: "builds",
          id: "BUILD_123",
          attributes: {
            expired: true,
          },
        },
      });
    });
  });
});
