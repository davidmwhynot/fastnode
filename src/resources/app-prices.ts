import type { RequestClient } from "../client/request.js";
import type { JsonApiResource, JsonApiResponse, ListParams } from "../client/types.js";

export interface AppPriceAttributes {
  startDate?: string | null;
}

export type AppPrice = JsonApiResource<"appPrices", AppPriceAttributes>;

export class AppPricesResource {
  constructor(private http: RequestClient) {}

  async listForApp(appId: string, params?: {
    include?: string;
    limit?: number;
  }): Promise<AppPrice[]> {
    const listParams: ListParams = {
      limit: params?.limit ?? 200,
      include: params?.include,
    };
    return this.http.all<AppPrice>(`/v1/apps/${appId}/prices`, listParams);
  }

  async get(id: string, params?: { include?: string }): Promise<AppPrice> {
    const queryParams: Record<string, string | undefined> = {};
    if (params?.include) queryParams["include"] = params.include;
    const response = await this.http.get<JsonApiResponse<AppPrice>>(
      `/v1/appPrices/${id}`,
      queryParams
    );
    return response.data;
  }
}
