import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { PortalClient } from "../../src/client/portal";
import type { AppleSession } from "../../src/client/apple-session";

/**
 * Locks the Apple Pay merchant (OMC) endpoint strings + params against Spaceship's
 * portal_client.rb. These are transcription-error-prone (a stray "s" in
 * assignOMCToAppId once shipped "Service mapping to the requested URL is not
 * available"), so we assert the exact URL + form body per call.
 */

const TEAM = "ABCDE12345";
const BASE = "https://developer.apple.com/services-account/QH65B2";

function fakeSession(): AppleSession {
  return { cookies: { myacinfo: "x" } } as unknown as AppleSession;
}

/** Parse the URLSearchParams body of the Nth fetch call into a plain object
 *  (arrays for repeated keys, like omcIds). */
function bodyOf(call: any): Record<string, string | string[]> {
  const p = new URLSearchParams(call[1].body as string);
  const out: Record<string, string | string[]> = {};
  for (const key of new Set(p.keys())) {
    const all = p.getAll(key);
    out[key] = all.length > 1 ? all : all[0];
  }
  return out;
}

function jsonResponse(obj: unknown) {
  return {
    headers: { get: () => null, getSetCookie: () => [] },
    text: async () => JSON.stringify(obj),
  } as unknown as Response;
}

describe("PortalClient — Apple Pay merchant endpoints", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("listMerchants → listOMCs.action with paging params", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ identifierList: [{ omcId: "A", identifier: "merchant.com.x" }] }));
    const portal = new PortalClient(fakeSession(), TEAM);
    const out = await portal.listMerchants();

    expect(out).toEqual([{ omcId: "A", identifier: "merchant.com.x" }]);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${BASE}/account/ios/identifiers/listOMCs.action`);
    expect(init.method).toBe("POST");
    expect(bodyOf(fetchMock.mock.calls[0])).toEqual({
      teamId: TEAM, pageNumber: "1", pageSize: "500", sort: "name=asc",
    });
  });

  it("createMerchant reuses an existing merchant by identifier (no addOMC call)", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ identifierList: [{ omcId: "EXISTING", identifier: "merchant.com.teslafleet.driver" }] })
    );
    const portal = new PortalClient(fakeSession(), TEAM);
    const id = await portal.createMerchant({ identifier: "merchant.com.teslafleet.driver", name: "TeslaFleet" });

    expect(id).toBe("EXISTING");
    expect(fetchMock).toHaveBeenCalledTimes(1); // list only, no create
  });

  it("createMerchant registers a new merchant → addOMC.action, returns omcId", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ identifierList: [] }))
      .mockResolvedValueOnce(jsonResponse({ omcId: "NEWID123" }));
    const portal = new PortalClient(fakeSession(), TEAM);
    const id = await portal.createMerchant({ identifier: "merchant.com.teslafleet.driver", name: "TeslaFleet" });

    expect(id).toBe("NEWID123");
    const create = fetchMock.mock.calls[1];
    expect(create[0]).toBe(`${BASE}/account/ios/identifiers/addOMC.action`);
    expect(bodyOf(create)).toEqual({
      teamId: TEAM, identifier: "merchant.com.teslafleet.driver", name: "TeslaFleet",
    });
  });

  it("createMerchant unwraps a nested addOMC record", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ identifierList: [] }))
      .mockResolvedValueOnce(jsonResponse({ omcId: { omcId: "NESTED9", identifier: "merchant.com.x" } }));
    const portal = new PortalClient(fakeSession(), TEAM);
    expect(await portal.createMerchant({ identifier: "merchant.com.x", name: "X" })).toBe("NESTED9");
  });

  it("enableApplePay → updateService.action with OM633U5T5G", async () => {
    fetchMock.mockResolvedValue(jsonResponse({}));
    const portal = new PortalClient(fakeSession(), TEAM);
    await portal.enableApplePay("APPID1");

    const [url] = fetchMock.mock.calls[0];
    expect(url).toBe(`${BASE}/account/ios/identifiers/updateService.action`);
    expect(bodyOf(fetchMock.mock.calls[0])).toEqual({
      teamId: TEAM, displayId: "APPID1", featureType: "OM633U5T5G", featureValue: "true",
    });
  });

  it("assignMerchants → assignOMCToAppId.action (singular), no displayId", async () => {
    fetchMock.mockResolvedValue(jsonResponse({}));
    const portal = new PortalClient(fakeSession(), TEAM);
    await portal.assignMerchants({ appIdId: "APPID1", omcIds: ["A", "B"] });

    const [url] = fetchMock.mock.calls[0];
    expect(url).toBe(`${BASE}/account/ios/identifiers/assignOMCToAppId.action`);
    const body = bodyOf(fetchMock.mock.calls[0]);
    expect(body).toEqual({ teamId: TEAM, appIdId: "APPID1", omcIds: ["A", "B"] });
    expect(body).not.toHaveProperty("displayId");
    // Guard the exact bug we shipped: NOT the plural "OMCs" spelling.
    expect(url).not.toContain("assignOMCsToAppId");
  });

  it("createApplePayCertificate → submitCertificateRequest.action, omcId in appIdId + specialIdentifierDisplayId", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ certRequest: { certificateId: "CERT9", certRequestId: "CERT9" } }));
    const portal = new PortalClient(fakeSession(), TEAM);
    const out = await portal.createApplePayCertificate({ omcId: "OMC7", csrContent: "-----BEGIN CERTIFICATE REQUEST-----\nabc\n-----END CERTIFICATE REQUEST-----" });

    expect(out).toEqual({ certificateId: "CERT9", certRequestId: "CERT9" });
    const [url] = fetchMock.mock.calls[0];
    expect(url).toBe(`${BASE}/account/ios/certificate/submitCertificateRequest.action`);
    const body = bodyOf(fetchMock.mock.calls[0]);
    // APPLE_PAY payment-processing cert type; omcId feeds BOTH id params (Spaceship 1:1).
    expect(body).toEqual({
      teamId: TEAM,
      type: "4APLUP237T",
      csrContent: "-----BEGIN CERTIFICATE REQUEST-----\nabc\n-----END CERTIFICATE REQUEST-----",
      appIdId: "OMC7",
      specialIdentifierDisplayId: "OMC7",
    });
  });

  it("downloadApplePayCertificate → downloadCertificateContent.action pinned to APPLE_PAY type", async () => {
    fetchMock.mockResolvedValue({
      headers: { get: () => null, getSetCookie: () => [] },
      arrayBuffer: async () => new TextEncoder().encode("Apple Inc DER bytes").buffer,
    } as unknown as Response);
    const portal = new PortalClient(fakeSession(), TEAM);
    const buf = await portal.downloadApplePayCertificate("CERT9");

    expect(buf.toString()).toBe("Apple Inc DER bytes");
    const [url] = fetchMock.mock.calls[0];
    expect(url).toContain("/account/ios/certificate/downloadCertificateContent.action");
    expect(url).toContain("certificateId=CERT9");
    expect(url).toContain("type=4APLUP237T");
  });
});
