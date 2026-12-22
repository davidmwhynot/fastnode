import { afterEach, describe, expect, it, vi } from "vitest";
import { getReviewFeedback, htmlToText } from "../../src/review/index.js";
import type { AppleSession } from "../../src/client/apple-session.js";

const session = (): AppleSession => ({ cookies: { myacinfo: "x" }, sessionId: "", scnt: "", serviceKey: "", userEmail: "a@b.c", pendingAgreements: [] });
afterEach(() => vi.unstubAllGlobals());

describe("htmlToText", () => {
  it("keeps paragraphs and list items and drops the markup", () => {
    expect(htmlToText("<p>Guideline 2.1</p><ul><li>We could not sign in.</li></ul>&amp; more"))
      .toBe("Guideline 2.1\n- We could not sign in.\n& more");
  });
});

describe("getReviewFeedback", () => {
  it("walks submission → thread → messages and attaches each message's rejection reasons", async () => {
    const urls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      urls.push(url);
      const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });
      if (url.includes("/apps/42?")) return json({ data: { id: "42" } });
      if (url.includes("/apps/42/reviewSubmissions")) return json({ data: [
        { id: "s1", attributes: { state: "UNRESOLVED_ISSUES", submittedDate: "2026-09-25T15:19:54Z" } },
        { id: "s0", attributes: { state: "COMPLETE" } },
      ] });
      if (url.includes("/resolutionCenterThreads?filter[reviewSubmission]=s1")) return json({ data: [{ id: "t1", attributes: { threadType: "REJECTION_BINARY", state: "ACTIVE" } }] });
      if (url.includes("/resolutionCenterThreads/t1/resolutionCenterMessages")) return json({
        data: [{ id: "m1", attributes: { messageBody: "<p>Guideline 5.2.1 - Legal</p><p>Your app uses Tesla marks.</p>", createdDate: "2026-09-27T01:00:00Z" },
          relationships: { fromActor: { data: { type: "actors", id: "a1" } }, rejections: { data: [{ type: "reviewRejections", id: "r1" }] } } }],
        included: [
          { type: "actors", id: "a1", attributes: { actorType: "APPLE" } },
          { type: "reviewRejections", id: "r1", attributes: { reasons: [{ reasonSection: "5.2.1", reasonDescription: "Legal - Intellectual Property", reasonCode: "5.2.1" }] } },
        ],
      });
      return new Response("{}", { status: 404 });
    }));
    const out = await getReviewFeedback(session(), "42", { onlyOpen: true });
    expect(out).toHaveLength(1);
    expect(out[0].submissionId).toBe("s1");
    const m = out[0].threads[0].messages[0];
    expect(m.from).toBe("APPLE");
    expect(m.body).toBe("Guideline 5.2.1 - Legal\nYour app uses Tesla marks.");
    expect(m.reasons).toEqual([{ section: "5.2.1", description: "Legal - Intellectual Property", code: "5.2.1" }]);
    expect(urls.every((u) => u.startsWith("https://appstoreconnect.apple.com/iris/v1"))).toBe(true);
  });
});
