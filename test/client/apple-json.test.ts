/**
 * Apple's answer as JSON, or a readable error.
 *
 * THE PROBLEM
 *
 * Apple's sign-in init answered with an HTML page. The client parsed it
 * blindly, and the person at the dashboard was told:
 * `Unexpected token '<', "<html> <he"... is not valid JSON`.
 */

import { describe, it, expect } from "vitest";
import { appleJson } from "../../src/client/apple-session.js";

const res = (body: string, status = 200, type = "application/json") =>
  new Response(body, { status, headers: { "content-type": type } });

describe("appleJson", () => {
  it("returns the JSON Apple sent", async () => {
    await expect(appleJson(res('{"authServiceKey":"k"}'), "service key request")).resolves.toEqual({ authServiceKey: "k" });
  });

  it("says what Apple actually sent when it is an HTML page", async () => {
    const html = "<html>\n<head><title>503 Service Temporarily Unavailable</title></head><body>nope</body></html>";
    await expect(appleJson(res(html, 503, "text/html"), "sign-in init")).rejects.toThrow(
      /Apple answered the sign-in init with an HTML page \(HTTP 503, "503 Service Temporarily Unavailable"\) instead of JSON/,
    );
  });

  it("never lets the parser's own message through", async () => {
    await expect(appleJson(res("<html> <head>", 403, "text/html"), "sign-in init")).rejects.not.toThrow(/Unexpected token/);
    await expect(appleJson(res("", 200, "text/plain"), "session lookup")).rejects.toThrow(/text\/plain response \(HTTP 200\)/);
  });
});

import { fetchServiceKey, serviceKeyFromLocation } from "../../src/client/apple-session.js";

describe("fetchServiceKey", () => {
  const KEY = "e0b80c3bf78523bfe80974d320935bfa30add02e1bff88ec2166c6bd5a706c42";

  it("reads the widget key off the sign-out redirect, the way fastlane does now", async () => {
    const calls: string[] = [];
    const fetchImpl = (async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? "GET"} ${url}`);
      return new Response(null, { status: 302, headers: { location: `https://idmsa.apple.com/appleauth/signout?widgetKey=${KEY}&asop=destroy-session&asoc=/&rv=3` } });
    }) as unknown as typeof fetch;
    await expect(fetchServiceKey(fetchImpl)).resolves.toBe(KEY);
    expect(calls).toEqual(["HEAD https://appstoreconnect.apple.com/logout"]);
  });

  it("falls back to the config endpoint, and says what Apple sent when that is a 404 page", async () => {
    const fetchImpl = (async (url: string) => {
      if (url.endsWith("/logout")) return new Response(null, { status: 302, headers: { location: "https://idmsa.apple.com/appleauth/signout?asop=destroy-session" } });
      return new Response("<html>\n<head>\n<title>Error 404 Not Found</title>\n</head></html>", { status: 404, headers: { "content-type": "text/html;charset=iso-8859-1" } });
    }) as unknown as typeof fetch;
    await expect(fetchServiceKey(fetchImpl)).rejects.toThrow(/service key request with an HTML page \(HTTP 404, "Error 404 Not Found"\)/);
  });

  it("ignores a redirect with no key or a malformed one", () => {
    expect(serviceKeyFromLocation(null)).toBeNull();
    expect(serviceKeyFromLocation("not a url")).toBeNull();
    expect(serviceKeyFromLocation("https://idmsa.apple.com/appleauth/signout?widgetKey=<html>")).toBeNull();
  });
});
