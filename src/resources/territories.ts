import type { RequestClient } from "../client/request.js";
import type { JsonApiResource, JsonApiResponse, ListParams } from "../client/types.js";

export interface TerritoryAttributes {
  currency?: string | null;
}

export type Territory = JsonApiResource<"territories", TerritoryAttributes>;

export class TerritoriesResource {
  constructor(private http: RequestClient) {}

  async list(params?: { limit?: number }): Promise<Territory[]> {
    const listParams: ListParams = {
      limit: params?.limit ?? 200,
    };
    return this.http.all<Territory>("/v1/territories", listParams);
  }

  async get(id: string): Promise<Territory> {
    const response = await this.http.get<JsonApiResponse<Territory>>(
      `/v1/territories/${id}`
    );
    return response.data;
  }
}
