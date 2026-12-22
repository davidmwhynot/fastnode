import type { RequestClient } from "../client/request.js";
import type { JsonApiResponse, ListParams } from "../client/types.js";
import type { BetaGroup } from "../types/build.js";

export class BetaGroupsResource {
  constructor(private http: RequestClient) {}

  async list(params?: {
    filter?: {
      app?: string;
      name?: string;
      isInternalGroup?: string;
      id?: string | string[];
    };
    fields?: string[];
    limit?: number;
    sort?: string;
  }): Promise<BetaGroup[]> {
    const listParams: ListParams = {
      filter: params?.filter as Record<string, string | string[]>,
      limit: params?.limit ?? 200,
      sort: params?.sort,
    };
    if (params?.fields) {
      listParams.fields = { betaGroups: params.fields.join(",") };
    }
    return this.http.all<BetaGroup>("/v1/betaGroups", listParams);
  }

  async get(id: string): Promise<BetaGroup> {
    const response = await this.http.get<JsonApiResponse<BetaGroup>>(
      `/v1/betaGroups/${id}`
    );
    return response.data;
  }

  async listForApp(appId: string): Promise<BetaGroup[]> {
    return this.http.all<BetaGroup>(`/v1/apps/${appId}/betaGroups`);
  }

  async addBuilds(groupId: string, buildIds: string[]): Promise<void> {
    await this.http.post(`/v1/betaGroups/${groupId}/relationships/builds`, {
      data: buildIds.map((id) => ({ type: "builds", id })),
    });
  }

  async removeBuilds(groupId: string, buildIds: string[]): Promise<void> {
    await this.http.request(
      `/v1/betaGroups/${groupId}/relationships/builds`,
      {
        method: "DELETE",
        body: {
          data: buildIds.map((id) => ({ type: "builds", id })),
        },
      }
    );
  }

  async findByName(appId: string, name: string): Promise<BetaGroup | null> {
    const groups = await this.listForApp(appId);
    return groups.find((g) => g.attributes.name === name) ?? null;
  }
}
