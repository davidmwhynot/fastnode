/**
 * App Store Connect "iris" admin API client.
 *
 * The iris API lives at `https://appstoreconnect.apple.com/iris/v1/*` and
 * is what App Store Connect's own web UI uses for everything that doesn't
 * fit the public REST API (which requires JWT). Authentication is via the
 * Olympus session cookies we already obtain after SIRP + 2FA login.
 *
 * Notable iris endpoints (reverse-engineered from the App Store Connect
 * web app — Apple does not publish this API, so the shapes below are best
 * effort and may need iteration):
 *
 *   POST /iris/v1/apiKeys
 *     Body: { data: { type: "apiKeys", attributes: {
 *       nickname, allAppsVisible, roles: ["DEVELOPER" | "APP_MANAGER" | ...]
 *     }}}
 *     Response: { data: { id, attributes: { nickname, kid, privateKey?, ... }}}
 *
 *     `kid` is the key ID used in JWT auth (e.g. "2X9R4HXF34"). The
 *     `privateKey` field, when present, contains the PEM-encoded .p8
 *     content. Apple shows this exactly ONCE at creation time — if we
 *     don't capture it, the key is bricked and must be revoked.
 *
 *   GET  /iris/v1/apiKeys
 *     List existing keys. Used to find the issuer id.
 *
 * Roles the wizard uses: "APP_MANAGER" is the minimum needed for
 * TestFlight uploads via altool. Higher roles work too.
 *
 * Failure modes:
 *   • 403 → user lacks Account Holder / Admin role → fall back to manual
 *   • 4xx with `error.detail` → surface the message to the user
 *   • 200 but no `privateKey` in response → endpoint shape changed,
 *     surface so we can iterate
 */

import type { AppleSession } from "./apple-session.js";

const IRIS_BASE = "https://appstoreconnect.apple.com/iris/v1";

export type ApiKeyRole =
  | "ADMIN"
  | "FINANCE"
  | "ACCESS_TO_REPORTS"
  | "APP_MANAGER"
  | "DEVELOPER"
  | "MARKETING"
  | "SALES"
  | "CUSTOMER_SUPPORT";

export interface IrisApiKey {
  id: string;
  /** Key ID used for JWT auth (the short alphanumeric string) */
  kid: string;
  nickname: string;
  /** PEM-encoded .p8 private key — only present in create response, ONCE */
  privateKey?: string;
  /** Issuer id (UUID) — needed by altool/iTMSTransporter alongside the key id */
  issuerId?: string;
  roles: ApiKeyRole[];
  allAppsVisible: boolean;
}

export class IrisClient {
  private cookieStr: string;

  constructor(private session: AppleSession) {
    this.cookieStr = Object.entries(session.cookies).map(([k, v]) => `${k}=${v}`).join("; ");
  }

  private buildHeaders(): Record<string, string> {
    // Read the session's cookies every time: a provider (team) switch
    // replaces them, and a stale copy would keep working in the old team.
    this.cookieStr = Object.entries(this.session.cookies).map(([k, v]) => `${k}=${v}`).join("; ");
    return {
      Cookie: this.cookieStr,
      Accept: "application/vnd.api+json, application/json, text/plain, */*",
      "Content-Type": "application/vnd.api+json",
      "X-Requested-With": "XMLHttpRequest",
      // Mimic the App Store Connect web UI's user agent
      "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15",
    };
  }

  /**
   * Issue a request and absorb any new cookies (Apple rotates session
   * cookies on a lot of iris calls).
   */
  private async request(
    method: "GET" | "POST" | "DELETE",
    path: string,
    body?: unknown
  ): Promise<{ status: number; body: any; rawText: string }> {
    const headers = this.buildHeaders();
    if (process.env.FASTNODE_DEBUG) {
      console.log(`[iris] ${method} ${path}${body ? ` body=${JSON.stringify(body).slice(0, 200)}` : ""}`);
    }
    const res = await fetch(`${IRIS_BASE}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });

    // Absorb new cookies
    for (const raw of res.headers.getSetCookie?.() ?? []) {
      const m = raw.match(/^([^=]+)=([^;]*)/);
      if (m) {
        this.session.cookies[m[1]] = m[2];
      }
    }
    this.cookieStr = Object.entries(this.session.cookies)
      .map(([k, v]) => `${k}=${v}`)
      .join("; ");

    const text = await res.text();
    let parsed: any = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      // not JSON
    }
    if (process.env.FASTNODE_DEBUG) {
      console.log(`[iris] → ${res.status} ${text.slice(0, 300)}`);
    }
    return { status: res.status, body: parsed, rawText: text };
  }

  /**
   * List existing API keys. Used both as a sanity check (the user has
   * permission) and to discover the team's issuer id (which is the same
   * for every key in the team and is needed by altool).
   *
   * Important: Apple's iris endpoint rejects most query parameters with
   * `PARAMETER_ERROR.INVALID`. Call with no params and let the API return
   * its default page.
   */
  async listApiKeys(): Promise<{ keys: IrisApiKey[]; issuerId?: string }> {
    const { status, body, rawText } = await this.request("GET", "/apiKeys");
    if (status === 403) {
      throw new IrisAuthError(
        "You don't have permission to manage App Store Connect API keys (this requires the Account Holder or Admin role)."
      );
    }
    if (status >= 400 || !body) {
      throw new Error(`iris listApiKeys failed (${status}): ${rawText.slice(0, 200)}`);
    }

    const issuerId = body?.meta?.issuerId ?? body?.data?.[0]?.attributes?.issuerId;
    const keys: IrisApiKey[] = (body.data ?? []).map((d: any) => ({
      id: d.id,
      kid: d.attributes?.kid ?? d.id,
      nickname: d.attributes?.nickname ?? "",
      issuerId: d.attributes?.issuerId ?? issuerId,
      roles: d.attributes?.roles ?? [],
      allAppsVisible: d.attributes?.allAppsVisible ?? true,
    }));
    return { keys, issuerId };
  }

  /**
   * Create a new API key. Apple returns the .p8 PEM exactly once in the
   * create response — capture it immediately or the key is dead weight.
   *
   * `keyType` is required by Apple's iris API:
   *   • PUBLIC_API     — the standard team-wide API key (what TestFlight uploads need)
   *   • MARKETING_API  — for App Analytics access only
   */
  async createApiKey(input: {
    nickname: string;
    roles?: ApiKeyRole[];
    allAppsVisible?: boolean;
    keyType?: "PUBLIC_API" | "MARKETING_API";
  }): Promise<IrisApiKey> {
    const requestBody = {
      data: {
        type: "apiKeys",
        attributes: {
          nickname: input.nickname,
          roles: input.roles ?? ["APP_MANAGER"],
          allAppsVisible: input.allAppsVisible ?? true,
          keyType: input.keyType ?? "PUBLIC_API",
        },
      },
    };

    // Always log this — it's the trickiest call in the whole orchestrator
    // and we need full visibility while the iris API is being shaken out.
    console.log("[iris] createApiKey request:", JSON.stringify(requestBody));
    const { status, body, rawText } = await this.request("POST", "/apiKeys", requestBody);
    console.log(`[iris] createApiKey response: ${status} ${rawText.slice(0, 800)}`);

    if (status === 403) {
      throw new IrisAuthError(
        "You don't have permission to create App Store Connect API keys (this requires the Account Holder or Admin role)."
      );
    }
    if (status >= 400 || !body) {
      const msg =
        body?.errors?.[0]?.detail ??
        body?.errors?.[0]?.title ??
        rawText.slice(0, 300) ??
        `iris createApiKey failed (${status})`;
      throw new Error(msg);
    }

    const data = body.data ?? body;
    if (!data?.id) {
      throw new Error(`iris createApiKey returned no key id. Raw response: ${rawText.slice(0, 400)}`);
    }

    const key: IrisApiKey = {
      id: data.id,
      kid: data.attributes?.kid ?? data.id,
      nickname: data.attributes?.nickname ?? input.nickname,
      privateKey: data.attributes?.privateKey,
      issuerId: data.attributes?.issuerId,
      roles: data.attributes?.roles ?? input.roles ?? ["APP_MANAGER"],
      allAppsVisible: data.attributes?.allAppsVisible ?? true,
    };
    return key;
  }

  /**
   * Fetch the .p8 PEM AND the team's issuer id for a previously-created
   * ASC API key. Both come back in a single request via:
   *
   *   GET /iris/v1/apiKeys/{id}?fields[apiKeys]=privateKey&include=provider
   *
   * Sparse fieldset requesting ONLY `privateKey` is the magic that makes
   * Apple actually include the (base64-encoded) PEM in the response —
   * the default view returns `privateKey: null`. The `include=provider`
   * pulls the team's contentProvider record into `included[]`, and its
   * `id` field IS the issuer id altool needs (a UUID like
   * `cfadaf94-44ca-4c2c-8fa6-ecc28d3c7d0d`).
   *
   * Reverse-engineered from @expo/apple-utils v2.1.21 (the package that
   * powers EAS CLI), specifically the `ApiKey.downloadAsync` method
   * combined with `ApiKey.infoAsync` reading `provider?.id`.
   *
   * Returns `{ pem, issuerId }`, or `null` if Apple won't return the
   * private key (typically because the key was already downloaded once).
   */
  async fetchApiKeyPrivateKey(keyId: string): Promise<{ pem: string; issuerId?: string } | null> {
    try {
      const url = `${IRIS_BASE}/apiKeys/${keyId}?fields%5BapiKeys%5D=privateKey&include=provider`;
      const res = await fetch(url, {
        headers: {
          ...this.buildHeaders(),
          Accept: "application/vnd.api+json, application/json, text/plain, */*",
        },
      });
      const text = await res.text();
      console.log(`[iris] fetchApiKeyPrivateKey → ${res.status} (${text.length} bytes)`);
      if (res.status !== 200) {
        console.log(`[iris]   err: ${text.slice(0, 300)}`);
        return null;
      }
      const body = JSON.parse(text);
      const encoded = body?.data?.attributes?.privateKey;
      if (typeof encoded !== "string" || encoded.length === 0) {
        console.log(`[iris]   no privateKey in response`);
        return null;
      }
      const pem = Buffer.from(encoded, "base64").toString("utf-8");
      if (!pem.includes("BEGIN PRIVATE KEY")) {
        console.log(`[iris]   decoded body didn't contain PEM marker`);
        return null;
      }
      // Issuer id is the contentProvider in the included array
      const provider = (body?.included ?? []).find((i: any) => i.type === "contentProviders");
      const issuerId = provider?.id;
      console.log(`[iris] ✓ PEM ${pem.length} bytes, issuerId=${issuerId ?? "(missing)"}`);
      return { pem, issuerId };
    } catch (err) {
      console.log(`[iris] fetchApiKeyPrivateKey error: ${(err as Error).message}`);
      return null;
    }
  }

  /**
   * @deprecated Kept as a fallback probe for debugging. The real path
   * is the sparse fieldset above — everything in this brute-force list
   * returned 404 during testing. Left here so we can re-verify if Apple
   * changes anything.
   */
  async fetchApiKeyPrivateKeyBruteForce(keyId: string): Promise<string | null> {
    type Attempt =
      | { kind: "GET"; path: string; accept?: string }
      | { kind: "POST"; path: string; body?: unknown }
      | { kind: "ABSOLUTE"; url: string };

    const attempts: Attempt[] = [
      // Sparse fieldsets — JSON-API spec lets us request specific attributes.
      // Apple may exclude privateKey by default and return it only when asked.
      { kind: "GET", path: `/apiKeys/${keyId}?fields[apiKeys]=privateKey,kid,issuerId,nickname,roles` },
      { kind: "GET", path: `/apiKeys/${keyId}?include=privateKey` },
      { kind: "GET", path: `/apiKeys/${keyId}?fields[apiKeys]=privateKey` },
      // Custom Accept headers — maybe Apple negotiates content type
      { kind: "GET", path: `/apiKeys/${keyId}`, accept: "application/x-pem-file" },
      { kind: "GET", path: `/apiKeys/${keyId}`, accept: "application/octet-stream" },
      { kind: "GET", path: `/apiKeys/${keyId}/p8`, accept: "application/x-pem-file" },
      // POST variants — Apple sometimes uses POST to mint a download token
      { kind: "POST", path: `/apiKeys/${keyId}/secrets`, body: {} },
      { kind: "POST", path: `/apiKeys/${keyId}/regenerate`, body: {} },
      { kind: "POST", path: `/apiKeys/${keyId}/p8`, body: {} },
      // Bare GET (last) — confirms canonical fields, in case my parser missed any
      { kind: "GET", path: `/apiKeys/${keyId}` },
      // Different host — the legacy developer.apple.com user-and-access namespace
      { kind: "ABSOLUTE", url: `https://appstoreconnect.apple.com/api/v1/apiKeys/${keyId}/p8` },
      { kind: "ABSOLUTE", url: `https://appstoreconnect.apple.com/access/api/keys/${keyId}/download` },
    ];

    for (const attempt of attempts) {
      try {
        let result: { status: number; body: any; rawText: string };
        if (attempt.kind === "GET") {
          // Custom request that allows overriding Accept header.
          result = await this.requestWithHeaders("GET", attempt.path, undefined, {
            ...(attempt.accept ? { Accept: attempt.accept } : {}),
          });
          console.log(`[iris] fetchApiKeyPrivateKey GET ${attempt.path}${attempt.accept ? ` accept=${attempt.accept}` : ""} → ${result.status} (${result.rawText.length} bytes)`);
        } else if (attempt.kind === "POST") {
          result = await this.request("POST", attempt.path, attempt.body);
          console.log(`[iris] fetchApiKeyPrivateKey POST ${attempt.path} → ${result.status} (${result.rawText.length} bytes)`);
        } else {
          result = await this.requestAbsolute("GET", attempt.url);
          console.log(`[iris] fetchApiKeyPrivateKey GET ${attempt.url} → ${result.status} (${result.rawText.length} bytes)`);
        }

        // For 200 responses, log the full body so we can see what Apple is returning.
        if (result.status === 200) {
          console.log(`[iris]   body: ${result.rawText.slice(0, 1500)}`);
        }
        if (result.status !== 200) continue;

        // Plain PEM body
        if (result.rawText && result.rawText.includes("BEGIN PRIVATE KEY")) {
          console.log(`[iris] ✓ found PEM (plain text response)`);
          return result.rawText;
        }
        // JSON wrapper that might contain the PEM under various attribute names
        if (result.body) {
          const candidates = [
            result.body?.data?.attributes?.privateKey,
            result.body?.data?.attributes?.p8,
            result.body?.data?.attributes?.privateKeyContent,
            result.body?.data?.attributes?.kpem,
            result.body?.data?.attributes?.secret,
            result.body?.data?.attributes?.keyContent,
            result.body?.privateKey,
            result.body?.p8,
            result.body?.value,
            result.body?.secret,
          ];
          for (const c of candidates) {
            if (typeof c === "string" && c.includes("BEGIN PRIVATE KEY")) {
              console.log(`[iris] ✓ found PEM in JSON response`);
              return c;
            }
          }
        }
      } catch (err) {
        console.log(`[iris] fetchApiKeyPrivateKey attempt failed: ${(err as Error).message}`);
      }
    }
    console.log(`[iris] fetchApiKeyPrivateKey: no working download path for key ${keyId}`);
    return null;
  }

  /** Internal: like request() but lets us override headers. */
  private async requestWithHeaders(
    method: "GET" | "POST" | "DELETE",
    path: string,
    body?: unknown,
    extraHeaders: Record<string, string> = {}
  ): Promise<{ status: number; body: any; rawText: string }> {
    const headers = { ...this.buildHeaders(), ...extraHeaders };
    const res = await fetch(`${IRIS_BASE}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    for (const raw of res.headers.getSetCookie?.() ?? []) {
      const m = raw.match(/^([^=]+)=([^;]*)/);
      if (m) this.session.cookies[m[1]] = m[2];
    }
    this.cookieStr = Object.entries(this.session.cookies).map(([k, v]) => `${k}=${v}`).join("; ");
    const text = await res.text();
    let parsed: any = null;
    try { parsed = text ? JSON.parse(text) : null; } catch {}
    return { status: res.status, body: parsed, rawText: text };
  }

  /** Internal: fetch an absolute URL with the session cookies. */
  private async requestAbsolute(
    method: "GET" | "POST" | "DELETE",
    url: string
  ): Promise<{ status: number; body: any; rawText: string }> {
    const headers = this.buildHeaders();
    const res = await fetch(url, { method, headers });
    const text = await res.text();
    let parsed: any = null;
    try { parsed = text ? JSON.parse(text) : null; } catch {}
    return { status: res.status, body: parsed, rawText: text };
  }

  async deleteApiKey(keyId: string): Promise<void> {
    await this.request("DELETE", `/apiKeys/${keyId}`);
  }
}

/** Thrown when the user doesn't have permission to use the iris admin API. */
export class IrisAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "IrisAuthError";
  }
}
