/**
 * App Privacy details ("nutrition labels") for an app in App Store Connect.
 * 1:1 port of Fastlane's `upload_app_privacy_details_to_app_store` action and
 * Spaceship's AppDataUsage / AppDataUsagesPublishState models.
 *
 * The public App Store Connect API has no endpoint for privacy details — an
 * API key cannot set them. Fastlane goes through the iris API that App Store
 * Connect's own web UI uses, authenticated with an Apple ID session, and so
 * does this: pass the AppleSession from `loginWithAppleId` / the App Release
 * sign-in.
 *
 * Usages use Fastlane's JSON format, so an existing `app_privacy_details.json`
 * works unchanged:
 *
 *   [
 *     { "category": "EMAIL_ADDRESS", "purposes": ["APP_FUNCTIONALITY"], "data_protections": ["DATA_LINKED_TO_YOU"] },
 *     { "data_protections": ["DATA_NOT_COLLECTED"] }        // an app that collects nothing
 *   ]
 *
 * As in Fastlane, the upload REPLACES everything: existing usages are deleted
 * first, then the new ones are created, then the answers are published.
 */

import type { AppleSession } from "../client/apple-session.js";
import { absorbCookies, cookieHeader, listProviders, switchProvider } from "../client/providers.js";

const IRIS_BASE = "https://appstoreconnect.apple.com/iris/v1";

/** Every category App Store Connect accepts. Anything else is refused before existing answers are deleted. */
export const DATA_USAGE_CATEGORIES = [
  "PAYMENT_INFORMATION", "CREDIT_AND_FRAUD", "OTHER_FINANCIAL_INFO",
  "PRECISE_LOCATION", "COARSE_LOCATION", "SENSITIVE_INFO",
  "PHYSICAL_ADDRESS", "EMAIL_ADDRESS", "NAME", "PHONE_NUMBER", "OTHER_CONTACT_INFO",
  "CONTACTS", "EMAILS_OR_TEXT_MESSAGES", "PHOTOS_OR_VIDEOS", "AUDIO", "GAMEPLAY_CONTENT",
  "CUSTOMER_SUPPORT", "OTHER_USER_CONTENT", "BROWSING_HISTORY", "SEARCH_HISTORY",
  "USER_ID", "DEVICE_ID", "PURCHASE_HISTORY", "PRODUCT_INTERACTION", "ADVERTISING_DATA",
  "OTHER_USAGE_DATA", "CRASH_DATA", "PERFORMANCE_DATA", "OTHER_DIAGNOSTIC_DATA",
  "OTHER_DATA", "HEALTH", "FITNESS",
] as const;
export const DATA_USAGE_PURPOSES = [
  "THIRD_PARTY_ADVERTISING", "DEVELOPERS_ADVERTISING", "ANALYTICS",
  "PRODUCT_PERSONALIZATION", "APP_FUNCTIONALITY", "OTHER_PURPOSES",
] as const;
export const DATA_PROTECTIONS = [
  "DATA_USED_TO_TRACK_YOU", "DATA_LINKED_TO_YOU", "DATA_NOT_LINKED_TO_YOU", "DATA_NOT_COLLECTED",
] as const;

export type DataUsageCategory =
  | "PAYMENT_INFORMATION" | "CREDIT_AND_FRAUD" | "OTHER_FINANCIAL_INFO"
  | "PRECISE_LOCATION" | "COARSE_LOCATION" | "SENSITIVE_INFO"
  | "PHYSICAL_ADDRESS" | "EMAIL_ADDRESS" | "NAME" | "PHONE_NUMBER" | "OTHER_CONTACT_INFO"
  | "CONTACTS" | "EMAILS_OR_TEXT_MESSAGES" | "PHOTOS_OR_VIDEOS" | "AUDIO" | "GAMEPLAY_CONTENT"
  | "CUSTOMER_SUPPORT" | "OTHER_USER_CONTENT" | "BROWSING_HISTORY" | "SEARCH_HISTORY"
  | "USER_ID" | "DEVICE_ID" | "PURCHASE_HISTORY" | "PRODUCT_INTERACTION" | "ADVERTISING_DATA"
  | "OTHER_USAGE_DATA" | "CRASH_DATA" | "PERFORMANCE_DATA" | "OTHER_DIAGNOSTIC_DATA"
  | "OTHER_DATA" | "HEALTH" | "FITNESS";

export type DataUsagePurpose =
  | "THIRD_PARTY_ADVERTISING" | "DEVELOPERS_ADVERTISING" | "ANALYTICS"
  | "PRODUCT_PERSONALIZATION" | "APP_FUNCTIONALITY" | "OTHER_PURPOSES";

export type DataProtection =
  | "DATA_USED_TO_TRACK_YOU" | "DATA_LINKED_TO_YOU" | "DATA_NOT_LINKED_TO_YOU" | "DATA_NOT_COLLECTED";

/** One entry of Fastlane's app_privacy_details.json. */
export interface AppPrivacyUsage {
  category?: DataUsageCategory;
  purposes?: DataUsagePurpose[];
  data_protections: DataProtection[];
}

export interface UploadAppPrivacyOptions {
  session: AppleSession;
  /** App Store Connect app id (the numeric Apple ID). */
  appId: string;
  usages: AppPrivacyUsage[];
  /** Leave the answers saved but unpublished (Fastlane's skip_publish). */
  skipPublish?: boolean;
  onLog?: (msg: string) => void;
}

export interface UploadAppPrivacyResult {
  deleted: number;
  created: number;
  published: boolean;
}

interface IrisResponse { status: number; body: any; text: string }

async function iris(session: AppleSession, method: string, path: string, body?: unknown): Promise<IrisResponse> {
  const res = await fetch(path.startsWith("http") ? path : `${IRIS_BASE}${path}`, {
    method,
    headers: {
      Cookie: cookieHeader(session),
      Accept: "application/vnd.api+json, application/json",
      "Content-Type": "application/vnd.api+json",
      "X-Requested-With": "XMLHttpRequest",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  absorbCookies(session, res);
  const text = await res.text();
  let parsed: any = null;
  try { parsed = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
  return { status: res.status, body: parsed, text };
}


function fail(what: string, r: IrisResponse): never {
  const detail = r.body?.errors?.map((e: any) => e.detail ?? e.title).join("; ") || r.text.slice(0, 300);
  throw new Error(`${what} failed (HTTP ${r.status}): ${detail}`);
}

/**
 * Point the session at the App Store Connect provider (team) that owns the app.
 *
 * An Apple ID in several teams signs in to whichever one it used last, and
 * iris answers 404 for another team's app. Spaceship's `select_team` does the
 * same switch: POST the provider id to the olympus session.
 */
export async function selectProviderForApp(session: AppleSession, appId: string, onLog?: (m: string) => void): Promise<void> {
  const owns = async () => (await iris(session, "GET", `/apps/${appId}?fields[apps]=name`)).status === 200;
  if (await owns()) return;

  const { providers } = await listProviders(session);
  for (const p of providers) {
    if ((await switchProvider(session, p.providerId)) && (await owns())) {
      onLog?.(`Switched to team "${p.name}"`);
      return;
    }
  }
  throw new Error(`None of this Apple ID's ${providers.length} teams can see app ${appId}.`);
}

/** Existing privacy answers for an app. */
export async function listAppDataUsages(session: AppleSession, appId: string): Promise<Array<{ id: string }>> {
  const all: Array<{ id: string }> = [];
  let next: string | null = `/apps/${appId}/dataUsages?include=category,grouping,purpose,dataProtection&limit=500`;
  while (next) {
    const r = await iris(session, "GET", next);
    if (r.status !== 200) fail("List app data usages", r);
    all.push(...(r.body?.data ?? []).map((d: any) => ({ id: d.id })));
    next = r.body?.links?.next ?? null;
  }
  return all;
}

/** Spaceship AppDataUsage.create — relationships are sent only when given. */
export async function createAppDataUsage(
  session: AppleSession,
  input: { appId: string; category?: string | null; purpose?: string | null; dataProtection: string },
): Promise<string> {
  const relationships: Record<string, unknown> = { app: { data: { type: "apps", id: input.appId } } };
  if (input.category) relationships.category = { data: { type: "appDataUsageCategories", id: input.category } };
  if (input.purpose) relationships.purpose = { data: { type: "appDataUsagePurposes", id: input.purpose } };
  relationships.dataProtection = { data: { type: "appDataUsageDataProtections", id: input.dataProtection } };
  const r = await iris(session, "POST", "/appDataUsages", { data: { type: "appDataUsages", relationships } });
  if (r.status !== 201 && r.status !== 200) fail(`Create ${input.category ?? ""} ${input.purpose ?? ""} ${input.dataProtection}`.replace(/\s+/g, " "), r);
  return r.body?.data?.id;
}

export async function deleteAppDataUsage(session: AppleSession, id: string): Promise<void> {
  const r = await iris(session, "DELETE", `/appDataUsages/${id}`);
  if (r.status !== 204 && r.status !== 200) fail(`Delete app data usage ${id}`, r);
}

export async function getAppDataUsagesPublishState(session: AppleSession, appId: string): Promise<{ id: string; published: boolean }> {
  const r = await iris(session, "GET", `/apps/${appId}/dataUsagePublishState`);
  if (r.status !== 200) fail("Read privacy publish state", r);
  return { id: r.body.data.id, published: Boolean(r.body.data.attributes?.published) };
}

export async function publishAppDataUsages(session: AppleSession, publishStateId: string): Promise<void> {
  const r = await iris(session, "PATCH", `/appDataUsagesPublishState/${publishStateId}`, {
    data: { type: "appDataUsagesPublishState", id: publishStateId, attributes: { published: true } },
  });
  if (r.status !== 200) fail("Publish privacy details", r);
}

/** Fastlane's `upload_app_privacy_details_to_app_store`. Replaces all answers, then publishes. */
export async function uploadAppPrivacyDetails(opts: UploadAppPrivacyOptions): Promise<UploadAppPrivacyResult> {
  const { session, appId, usages, skipPublish, onLog = () => {} } = opts;
  validateUsages(usages);
  await selectProviderForApp(session, appId, onLog);

  const existing = await listAppDataUsages(session, appId);
  onLog(`Deleting ${existing.length} existing answer${existing.length === 1 ? "" : "s"}`);
  for (const u of existing) await deleteAppDataUsage(session, u.id);

  let created = 0;
  for (const usage of usages) {
    // "Not collected" has no purposes but still needs one AppDataUsage, so
    // iterate over [null] — the same trick Fastlane uses.
    const purposes: Array<string | null> = usage.purposes?.length ? usage.purposes : [null];
    for (const purpose of purposes) {
      for (const protection of usage.data_protections) {
        onLog(protection === "DATA_NOT_COLLECTED"
          ? `Setting ${protection}`
          : `Setting ${usage.category} and ${purpose} to ${protection}`);
        await createAppDataUsage(session, { appId, category: usage.category ?? null, purpose, dataProtection: protection });
        created++;
      }
    }
  }

  if (skipPublish) {
    onLog("Skipping publish");
    return { deleted: existing.length, created, published: false };
  }
  const state = await getAppDataUsagesPublishState(session, appId);
  await publishAppDataUsages(session, state.id);
  onLog("Published");
  return { deleted: existing.length, created, published: true };
}

/** Catch the answers App Store Connect would refuse, before deleting what is there. */
export function validateUsages(usages: AppPrivacyUsage[]): void {
  if (!Array.isArray(usages) || usages.length === 0) throw new Error("No privacy usages given.");
  const notCollected = usages.some((u) => u.data_protections?.includes("DATA_NOT_COLLECTED"));
  if (notCollected && usages.length > 1) {
    throw new Error("DATA_NOT_COLLECTED must be the only entry: an app cannot both collect nothing and collect something.");
  }
  const known = (list: readonly string[], v: string, what: string) => {
    if (!list.includes(v)) throw new Error(`"${v}" is not an App Store Connect ${what}. Use one of: ${list.join(", ")}.`);
  };
  for (const u of usages) {
    if (!u.data_protections?.length) throw new Error(`${u.category ?? "An entry"} has no data_protections.`);
    // Checked here, before anything is deleted: App Store Connect refuses an
    // unknown id only when that one answer is created, halfway through.
    if (u.category) known(DATA_USAGE_CATEGORIES, u.category, "data category");
    for (const p of u.purposes ?? []) known(DATA_USAGE_PURPOSES, p, "purpose");
    for (const d of u.data_protections) known(DATA_PROTECTIONS, d, "data protection");
    if (u.data_protections.includes("DATA_NOT_COLLECTED")) continue;
    if (!u.category) throw new Error("Every collected entry needs a category.");
    if (!u.purposes?.length) throw new Error(`${u.category} needs at least one purpose.`);
    const linked = u.data_protections.includes("DATA_LINKED_TO_YOU");
    const unlinked = u.data_protections.includes("DATA_NOT_LINKED_TO_YOU");
    if (linked && unlinked) throw new Error(`${u.category} cannot be both linked and not linked to the user.`);
  }
}
