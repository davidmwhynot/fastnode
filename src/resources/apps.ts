import type { RequestClient } from "../client/request.js";
import type { JsonApiResponse, ListParams } from "../client/types.js";
import type { App } from "../types/app.js";

export class AppsResource {
  constructor(private http: RequestClient) {}

  async list(params?: {
    filter?: {
      bundleId?: string;
      name?: string;
      sku?: string;
      id?: string | string[];
    };
    include?: string;
    fields?: { apps?: string[] };
    limit?: number;
    sort?: string;
  }): Promise<App[]> {
    const listParams: ListParams = {
      filter: params?.filter as Record<string, string | string[]>,
      include: params?.include,
      limit: params?.limit ?? 200,
      sort: params?.sort,
    };
    if (params?.fields) {
      listParams.fields = {};
      for (const [key, value] of Object.entries(params.fields)) {
        if (value) listParams.fields[key] = value.join(",");
      }
    }
    return this.http.all<App>("/v1/apps", listParams);
  }

  async get(id: string, params?: { include?: string }): Promise<App> {
    const queryParams: Record<string, string | undefined> = {};
    if (params?.include) queryParams["include"] = params.include;
    const response = await this.http.get<JsonApiResponse<App>>(
      `/v1/apps/${id}`,
      queryParams
    );
    return response.data;
  }

  async findByBundleId(bundleId: string): Promise<App | null> {
    const results = await this.list({
      filter: { bundleId },
      limit: 1,
    });
    return results[0] ?? null;
  }

  /**
   * Create an App Store Connect **app record** (the thing that shows up
   * under "My Apps" and that TestFlight / App Store uploads require).
   *
   * This is distinct from registering an App ID in the Developer Portal —
   * you need BOTH. The Developer Portal App ID unlocks provisioning
   * profiles and entitlements; the App Store Connect app record unlocks
   * uploads. `upload_to_testflight` fails with "Couldn't find app
   * 'com.foo.bar' on the account…" when this record is missing.
   *
   * `bundleIdId` is the REST API primary key of the bundle id resource
   * (not the identifier string) — fetch it via `bundleIds.find(identifier)`
   * or from the response of `bundleIds.create()`.
   *
   * `sku` is an arbitrary unique string Apple uses to identify the app in
   * their internal records. If you don't have a meaningful one, pass the
   * bundle identifier itself or append a timestamp for uniqueness.
   */
  async create(params: {
    bundleIdentifier: string;
    bundleIdId: string;
    appName: string;
    sku: string;
    primaryLocale?: string;
  }): Promise<App> {
    const response = await this.http.post<JsonApiResponse<App>>("/v1/apps", {
      data: {
        type: "apps",
        attributes: {
          bundleId: params.bundleIdentifier,
          name: params.appName,
          sku: params.sku,
          primaryLocale: params.primaryLocale ?? "en-US",
        },
        relationships: {
          bundleId: {
            data: { type: "bundleIds", id: params.bundleIdId },
          },
        },
      },
    });
    return response.data;
  }
}
