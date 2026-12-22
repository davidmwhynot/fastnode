import type { RequestClient } from "../client/request.js";
import type { JsonApiResponse, ListParams } from "../client/types.js";
import type { BundleId } from "../types/bundle-id.js";
import type { BundleIdCapability } from "../types/capability.js";
import type { BundleIdPlatform } from "../types/enums.js";

export class BundleIdsResource {
  constructor(private http: RequestClient) {}

  async list(params?: {
    filter?: {
      identifier?: string;
      name?: string;
      platform?: BundleIdPlatform;
      seedId?: string;
      id?: string | string[];
    };
    include?: string;
    fields?: { bundleIds?: string[]; bundleIdCapabilities?: string[] };
    limit?: number;
    sort?: string;
  }): Promise<BundleId[]> {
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
    return this.http.all<BundleId>("/v1/bundleIds", listParams);
  }

  async get(id: string, params?: { include?: string }): Promise<BundleId> {
    const queryParams: Record<string, string | undefined> = {};
    if (params?.include) queryParams["include"] = params.include;
    const response = await this.http.get<JsonApiResponse<BundleId>>(
      `/v1/bundleIds/${id}`,
      queryParams
    );
    return response.data;
  }

  async create(params: {
    identifier: string;
    name: string;
    platform: BundleIdPlatform;
    seedId?: string;
  }): Promise<BundleId> {
    const attributes: Record<string, unknown> = {
      identifier: params.identifier,
      name: params.name,
      platform: params.platform,
    };
    if (params.seedId) attributes.seedId = params.seedId;

    const response = await this.http.post<JsonApiResponse<BundleId>>(
      "/v1/bundleIds",
      {
        data: {
          type: "bundleIds",
          attributes,
        },
      }
    );
    return response.data;
  }

  /**
   * The bundle ID whose identifier is exactly `identifier`. Apple's
   * filter[identifier] is not an exact match: "com.app" also returns
   * "com.app.MessagesExtension", in no promised order, so the results are
   * checked here rather than trusting the first one.
   */
  async find(identifier: string): Promise<BundleId | null> {
    const results = await this.list({ filter: { identifier } });
    return results.find((b) => b.attributes?.identifier === identifier) ?? null;
  }

  async getCapabilities(bundleIdId: string): Promise<BundleIdCapability[]> {
    return this.http.all<BundleIdCapability>(
      `/v1/bundleIds/${bundleIdId}/bundleIdCapabilities`
    );
  }
}
