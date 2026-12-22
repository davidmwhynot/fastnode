import type { RequestClient } from "../client/request.js";
import type { JsonApiResource, JsonApiResponse, ListParams } from "../client/types.js";

/**
 * App Info is the metadata container that holds an app's categories, age
 * ratings, and localisations for a single submission cycle. Ported from
 * `spaceship/connect_api/models/app_info.rb`.
 */
export interface AppInfoAttributes {
  appStoreState?: string | null;
  state?: string | null;
  appStoreAgeRating?: string | null;
  brazilAgeRating?: string | null;
  kidsAgeBand?: string | null;
}

export type AppInfo = JsonApiResource<"appInfos", AppInfoAttributes>;

export class AppInfosResource {
  constructor(private http: RequestClient) {}

  async listForApp(appId: string, params?: {
    include?: string;
    limit?: number;
  }): Promise<AppInfo[]> {
    const listParams: ListParams = {
      limit: params?.limit ?? 200,
      include: params?.include,
    };
    return this.http.all<AppInfo>(`/v1/apps/${appId}/appInfos`, listParams);
  }

  async get(id: string, params?: { include?: string }): Promise<AppInfo> {
    const queryParams: Record<string, string | undefined> = {};
    if (params?.include) queryParams["include"] = params.include;
    const response = await this.http.get<JsonApiResponse<AppInfo>>(
      `/v1/appInfos/${id}`,
      queryParams
    );
    return response.data;
  }

  async update(
    id: string,
    relationships?: Record<string, { type: string; id: string } | null>
  ): Promise<AppInfo> {
    const response = await this.http.patch<JsonApiResponse<AppInfo>>(
      `/v1/appInfos/${id}`,
      {
        data: {
          type: "appInfos",
          id,
          ...(relationships
            ? {
                relationships: Object.fromEntries(
                  Object.entries(relationships).map(([k, v]) => [k, { data: v }])
                ),
              }
            : {}),
        },
      }
    );
    return response.data;
  }

  async delete(id: string): Promise<void> {
    await this.http.delete(`/v1/appInfos/${id}`);
  }
}
