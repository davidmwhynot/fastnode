import type { RequestClient } from "../client/request.js";
import type { JsonApiResource, JsonApiResponse, ListParams } from "../client/types.js";

export interface AppPreviewSetAttributes {
  previewType?: string | null;
}

export type AppPreviewSet = JsonApiResource<
  "appPreviewSets",
  AppPreviewSetAttributes
>;

export class AppPreviewSetsResource {
  constructor(private http: RequestClient) {}

  async listForLocalization(
    localizationId: string,
    params?: { limit?: number; include?: string }
  ): Promise<AppPreviewSet[]> {
    const listParams: ListParams = {
      limit: params?.limit ?? 200,
      include: params?.include,
    };
    return this.http.all<AppPreviewSet>(
      `/v1/appStoreVersionLocalizations/${localizationId}/appPreviewSets`,
      listParams
    );
  }

  async get(id: string, params?: { include?: string }): Promise<AppPreviewSet> {
    const queryParams: Record<string, string | undefined> = {};
    if (params?.include) queryParams["include"] = params.include;
    const response = await this.http.get<JsonApiResponse<AppPreviewSet>>(
      `/v1/appPreviewSets/${id}`,
      queryParams
    );
    return response.data;
  }

  async create(params: {
    appStoreVersionLocalizationId: string;
    previewType: string;
  }): Promise<AppPreviewSet> {
    const response = await this.http.post<JsonApiResponse<AppPreviewSet>>(
      "/v1/appPreviewSets",
      {
        data: {
          type: "appPreviewSets",
          attributes: { previewType: params.previewType },
          relationships: {
            appStoreVersionLocalization: {
              data: {
                type: "appStoreVersionLocalizations",
                id: params.appStoreVersionLocalizationId,
              },
            },
          },
        },
      }
    );
    return response.data;
  }

  async delete(id: string): Promise<void> {
    await this.http.delete(`/v1/appPreviewSets/${id}`);
  }
}
