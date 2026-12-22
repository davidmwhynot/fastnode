import type { RequestClient } from "../client/request.js";
import type { JsonApiResource, JsonApiResponse, ListParams } from "../client/types.js";

export interface AppInfoLocalizationAttributes {
  locale: string;
  name?: string | null;
  subtitle?: string | null;
  privacyPolicyUrl?: string | null;
  privacyChoicesUrl?: string | null;
  privacyPolicyText?: string | null;
}

export type AppInfoLocalization = JsonApiResource<
  "appInfoLocalizations",
  AppInfoLocalizationAttributes
>;

export class AppInfoLocalizationsResource {
  constructor(private http: RequestClient) {}

  async listForAppInfo(appInfoId: string, params?: {
    limit?: number;
  }): Promise<AppInfoLocalization[]> {
    const listParams: ListParams = {
      limit: params?.limit ?? 200,
    };
    return this.http.all<AppInfoLocalization>(
      `/v1/appInfos/${appInfoId}/appInfoLocalizations`,
      listParams
    );
  }

  async get(id: string): Promise<AppInfoLocalization> {
    const response = await this.http.get<JsonApiResponse<AppInfoLocalization>>(
      `/v1/appInfoLocalizations/${id}`
    );
    return response.data;
  }

  async create(params: {
    appInfoId: string;
    attributes: AppInfoLocalizationAttributes;
  }): Promise<AppInfoLocalization> {
    const response = await this.http.post<JsonApiResponse<AppInfoLocalization>>(
      "/v1/appInfoLocalizations",
      {
        data: {
          type: "appInfoLocalizations",
          attributes: params.attributes,
          relationships: {
            appInfo: { data: { type: "appInfos", id: params.appInfoId } },
          },
        },
      }
    );
    return response.data;
  }

  async update(
    id: string,
    attributes: Partial<AppInfoLocalizationAttributes>
  ): Promise<AppInfoLocalization> {
    const response = await this.http.patch<JsonApiResponse<AppInfoLocalization>>(
      `/v1/appInfoLocalizations/${id}`,
      { data: { type: "appInfoLocalizations", id, attributes } }
    );
    return response.data;
  }

  async delete(id: string): Promise<void> {
    await this.http.delete(`/v1/appInfoLocalizations/${id}`);
  }
}
