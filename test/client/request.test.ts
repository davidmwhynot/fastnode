import { describe, it, expect, vi, beforeEach } from "vitest";
import { RequestClient } from "../../src/client/request.js";
import { TokenManager } from "../../src/client/auth.js";

// Mock TokenManager
function createMockTokenManager(): TokenManager {
  return {
    getToken: vi.fn().mockResolvedValue("mock-token"),
    refresh: vi.fn().mockResolvedValue("refreshed-token"),
    invalidate: vi.fn(),
  } as unknown as TokenManager;
}

describe("RequestClient", () => {
  let tokenManager: TokenManager;
  let client: RequestClient;

  beforeEach(() => {
    tokenManager = createMockTokenManager();
    client = new RequestClient(tokenManager);
  });

  describe("buildListParams", () => {
    it("builds filter params", () => {
      const params = client.buildListParams({
        filter: { certificateType: "IOS_DISTRIBUTION", name: "test" },
      });
      expect(params["filter[certificateType]"]).toBe("IOS_DISTRIBUTION");
      expect(params["filter[name]"]).toBe("test");
    });

    it("joins array filter values", () => {
      const params = client.buildListParams({
        filter: { certificateType: ["IOS_DISTRIBUTION", "IOS_DEVELOPMENT"] },
      });
      expect(params["filter[certificateType]"]).toBe("IOS_DISTRIBUTION,IOS_DEVELOPMENT");
    });

    it("builds include param", () => {
      const params = client.buildListParams({ include: "bundleId,certificates" });
      expect(params["include"]).toBe("bundleId,certificates");
    });

    it("builds fields params", () => {
      const params = client.buildListParams({
        fields: { certificates: "name,certificateType", profiles: "name" },
      });
      expect(params["fields[certificates]"]).toBe("name,certificateType");
      expect(params["fields[profiles]"]).toBe("name");
    });

    it("builds limit and sort", () => {
      const params = client.buildListParams({ limit: 50, sort: "-createdDate" });
      expect(params["limit"]).toBe("50");
      expect(params["sort"]).toBe("-createdDate");
    });

    it("builds cursor for pagination", () => {
      const params = client.buildListParams({ cursor: "abc123" });
      expect(params["page[after]"]).toBe("abc123");
    });

    it("omits undefined values", () => {
      const params = client.buildListParams({});
      expect(Object.keys(params)).toHaveLength(0);
    });
  });

  describe("request with mock fetch", () => {
    it("includes Authorization header", async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ data: [] }),
      });
      vi.stubGlobal("fetch", mockFetch);

      await client.get("/v1/apps");

      expect(mockFetch).toHaveBeenCalledOnce();
      const [url, opts] = mockFetch.mock.calls[0];
      expect(url).toBe("https://api.appstoreconnect.apple.com/v1/apps");
      expect(opts.headers.Authorization).toBe("Bearer mock-token");

      vi.unstubAllGlobals();
    });

    it("uses enterprise base URL", async () => {
      const enterpriseClient = new RequestClient(tokenManager, true);
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ data: [] }),
      });
      vi.stubGlobal("fetch", mockFetch);

      await enterpriseClient.get("/v1/apps");

      const [url] = mockFetch.mock.calls[0];
      expect(url).toBe("https://api.enterprise.developer.apple.com/v1/apps");

      vi.unstubAllGlobals();
    });

    it("returns undefined for 204 No Content", async () => {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
        ok: true,
        status: 204,
      }));

      const result = await client.request("/v1/something", { method: "DELETE" });
      expect(result).toBeUndefined();

      vi.unstubAllGlobals();
    });

    it("throws ProgramLicenseAgreementError on 403 FORBIDDEN.REQUIRED_AGREEMENTS_MISSING_OR_EXPIRED", async () => {
      const { ProgramLicenseAgreementError } = await import(
        "../../src/client/apple-session.js"
      );
      const jsonBody = {
        errors: [
          {
            code: "FORBIDDEN.REQUIRED_AGREEMENTS_MISSING_OR_EXPIRED",
            status: "403",
            title: "Forbidden",
            detail: "You need to accept the updated agreement",
          },
        ],
      };
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue({
          ok: false,
          status: 403,
          headers: new Headers(),
          json: () => Promise.resolve(jsonBody),
        })
      );

      await expect(client.get("/v1/apps")).rejects.toBeInstanceOf(
        ProgramLicenseAgreementError
      );

      vi.unstubAllGlobals();
    });

    it("retries 502 'Could not process this request' errors", async () => {
      const body = { message: "Could not process this request" };
      const mockFetch = vi
        .fn()
        .mockResolvedValueOnce({
          ok: false,
          status: 502,
          headers: new Headers(),
          json: () => Promise.resolve(body),
        })
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          headers: new Headers(),
          json: () => Promise.resolve({ data: [] }),
        });
      vi.stubGlobal("fetch", mockFetch);

      const result = await client.get("/v1/apps");
      expect(result).toEqual({ data: [] });
      expect(mockFetch).toHaveBeenCalledTimes(2);

      vi.unstubAllGlobals();
    });

    it("doubles backoff on consecutive 429 responses", async () => {
      const sleeps: number[] = [];
      const originalSetTimeout = globalThis.setTimeout;
      (globalThis as any).setTimeout = ((fn: () => void, ms: number) => {
        sleeps.push(ms);
        // Execute immediately so the test doesn't wait real seconds.
        return originalSetTimeout(fn, 0);
      }) as typeof setTimeout;

      const mockFetch = vi
        .fn()
        .mockResolvedValueOnce({
          ok: false,
          status: 429,
          headers: new Headers(),
          json: () => Promise.resolve({}),
        })
        .mockResolvedValueOnce({
          ok: false,
          status: 429,
          headers: new Headers(),
          json: () => Promise.resolve({}),
        })
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          headers: new Headers(),
          json: () => Promise.resolve({ data: [] }),
        });
      vi.stubGlobal("fetch", mockFetch);

      try {
        await client.get("/v1/apps");
        expect(sleeps[0]).toBe(1000);
        expect(sleeps[1]).toBe(2000);
      } finally {
        (globalThis as any).setTimeout = originalSetTimeout;
        vi.unstubAllGlobals();
      }
    });
  });
});
