import type { RequestClient } from "../client/request.js";
import type { JsonApiResource, JsonApiResponse, ListParams } from "../client/types.js";

export interface PreReleaseVersionAttributes {
  version?: string | null;
  platform?: string | null;
}

export type PreReleaseVersion = JsonApiResource<
  "preReleaseVersions",
  PreReleaseVersionAttributes
>;

export class PreReleaseVersionsResource {
  constructor(private http: RequestClient) {}

  async list(params?: {
    filter?: {
      app?: string;
      version?: string;
      platform?: string;
      "builds.expired"?: string;
      "builds.processingState"?: string;
      "builds.version"?: string;
    };
    include?: string;
    limit?: number;
    sort?: string;
  }): Promise<PreReleaseVersion[]> {
    const listParams: ListParams = {
      filter: params?.filter as Record<string, string | string[]>,
      include: params?.include,
      limit: params?.limit ?? 200,
      sort: params?.sort,
    };
    return this.http.all<PreReleaseVersion>(
      "/v1/preReleaseVersions",
      listParams
    );
  }

  async get(
    id: string,
    params?: { include?: string }
  ): Promise<PreReleaseVersion> {
    const queryParams: Record<string, string | undefined> = {};
    if (params?.include) queryParams["include"] = params.include;
    const response = await this.http.get<JsonApiResponse<PreReleaseVersion>>(
      `/v1/preReleaseVersions/${id}`,
      queryParams
    );
    return response.data;
  }

  async findByVersion(params: {
    appId: string;
    version: string;
    platform?: string;
  }): Promise<PreReleaseVersion | null> {
    const filter: Record<string, string> = {
      app: params.appId,
      version: params.version,
    };
    if (params.platform) filter.platform = params.platform;
    const results = await this.list({ filter, limit: 1 });
    return results[0] ?? null;
  }
}
