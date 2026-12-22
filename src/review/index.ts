/**
 * App Review rejections: what App Review said, from the Resolution Center.
 * Port of Spaceship's ResolutionCenterThread / ResolutionCenterMessage /
 * ReviewRejection models (connect_api/tunes).
 *
 * Like App Privacy, this is not in the public App Store Connect API — with an
 * API key, /v1/resolutionCenterThreads answers "resource does not exist".
 * Spaceship reaches it through its Tunes client, whose host is
 * appstoreconnect.apple.com/iris/, i.e. an Apple ID session. So does this.
 */

import type { AppleSession } from "../client/apple-session.js";
import { selectProviderForApp } from "../privacy/index.js";

const IRIS_BASE = "https://appstoreconnect.apple.com/iris/v1";

export interface RejectionReason {
  section?: string;
  description?: string;
  code?: string;
}

export interface ResolutionMessage {
  id: string;
  createdDate: string | null;
  from: string | null;
  /** The message as App Review wrote it, HTML reduced to text. */
  body: string;
  reasons: RejectionReason[];
}

export interface ResolutionThread {
  id: string;
  threadType: string | null;
  state: string | null;
  createdDate: string | null;
  messages: ResolutionMessage[];
}

export interface SubmissionReview {
  submissionId: string;
  state: string;
  submittedDate: string | null;
  threads: ResolutionThread[];
}

async function iris(session: AppleSession, path: string): Promise<any> {
  const res = await fetch(`${IRIS_BASE}${path}`, {
    headers: {
      Cookie: Object.entries(session.cookies).map(([k, v]) => `${k}=${v}`).join("; "),
      Accept: "application/vnd.api+json, application/json",
      "X-Requested-With": "XMLHttpRequest",
    },
  });
  for (const raw of res.headers.getSetCookie?.() ?? []) {
    const m = raw.match(/^([^=]+)=([^;]*)/);
    if (m) session.cookies[m[1]] = m[2];
  }
  const text = await res.text();
  let body: any = null;
  try { body = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
  if (!res.ok) {
    const detail = body?.errors?.map((e: any) => e.detail ?? e.title).join("; ") || text.slice(0, 300);
    throw new Error(`GET ${path} failed (HTTP ${res.status}): ${detail}`);
  }
  return body;
}

/** App Review writes HTML; keep paragraphs and list items, drop the markup. */
export function htmlToText(html: string | null | undefined): string {
  if (!html) return "";
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h\d)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "- ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function reasonsFrom(rejection: any): RejectionReason[] {
  const reasons = rejection?.attributes?.reasons ?? [];
  return (Array.isArray(reasons) ? reasons : []).map((r: any) => ({
    section: r.reasonSection ?? r.section,
    description: r.reasonDescription ?? r.description,
    code: r.reasonCode ?? r.code,
  }));
}

/** The messages in one thread, each with the guideline reasons App Review attached. */
export async function getThreadMessages(session: AppleSession, threadId: string): Promise<ResolutionMessage[]> {
  const body = await iris(session, `/resolutionCenterThreads/${threadId}/resolutionCenterMessages?include=fromActor,rejections`);
  const included = new Map<string, any>((body?.included ?? []).map((i: any) => [`${i.type}:${i.id}`, i]));
  return (body?.data ?? []).map((m: any) => {
    const actor = m.relationships?.fromActor?.data;
    const actorRow = actor ? included.get(`${actor.type}:${actor.id}`) : null;
    const rejections = (m.relationships?.rejections?.data ?? []).map((r: any) => included.get(`${r.type}:${r.id}`)).filter(Boolean);
    return {
      id: m.id,
      createdDate: m.attributes?.createdDate ?? null,
      from: actorRow?.attributes?.actorType ?? actorRow?.attributes?.userFirstName ?? null,
      body: htmlToText(m.attributes?.messageBody),
      reasons: rejections.flatMap(reasonsFrom),
    };
  });
}

/**
 * Every review submission for the app that App Review has answered, with its
 * Resolution Center threads and messages. `onlyOpen` keeps the ones still
 * waiting on the developer (UNRESOLVED_ISSUES).
 */
export async function getReviewFeedback(
  session: AppleSession,
  appId: string,
  opts: { onlyOpen?: boolean; onLog?: (m: string) => void } = {},
): Promise<SubmissionReview[]> {
  await selectProviderForApp(session, appId, opts.onLog);
  const subs = await iris(session, `/apps/${appId}/reviewSubmissions?limit=10`);
  const out: SubmissionReview[] = [];
  for (const s of subs?.data ?? []) {
    const state = s.attributes?.state ?? "";
    if (opts.onlyOpen && state !== "UNRESOLVED_ISSUES") continue;
    const threadsBody = await iris(session, `/resolutionCenterThreads?filter[reviewSubmission]=${s.id}&include=reviewSubmission`);
    const threads: ResolutionThread[] = [];
    for (const t of threadsBody?.data ?? []) {
      threads.push({
        id: t.id,
        threadType: t.attributes?.threadType ?? null,
        state: t.attributes?.state ?? null,
        createdDate: t.attributes?.createdDate ?? null,
        messages: await getThreadMessages(session, t.id),
      });
    }
    if (threads.length || !opts.onlyOpen) {
      out.push({ submissionId: s.id, state, submittedDate: s.attributes?.submittedDate ?? null, threads });
    }
  }
  return out;
}
