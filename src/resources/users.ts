import type { RequestClient } from "../client/request.js";
import type { JsonApiResource, JsonApiResponse, ListParams } from "../client/types.js";

export interface UserAttributes {
  username?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  roles?: string[] | null;
  allAppsVisible?: boolean | null;
  provisioningAllowed?: boolean | null;
}

export type User = JsonApiResource<"users", UserAttributes>;

export class UsersResource {
  constructor(private http: RequestClient) {}

  async list(params?: {
    filter?: { username?: string; roles?: string | string[] };
    include?: string;
    limit?: number;
    sort?: string;
  }): Promise<User[]> {
    const listParams: ListParams = {
      filter: params?.filter as Record<string, string | string[]>,
      include: params?.include,
      limit: params?.limit ?? 200,
      sort: params?.sort,
    };
    return this.http.all<User>("/v1/users", listParams);
  }

  async get(id: string): Promise<User> {
    const response = await this.http.get<JsonApiResponse<User>>(`/v1/users/${id}`);
    return response.data;
  }

  async update(
    id: string,
    attributes: Partial<UserAttributes>,
    visibleAppIds?: string[]
  ): Promise<User> {
    const relationships = visibleAppIds
      ? {
          visibleApps: {
            data: visibleAppIds.map((id) => ({ type: "apps", id })),
          },
        }
      : undefined;
    const response = await this.http.patch<JsonApiResponse<User>>(
      `/v1/users/${id}`,
      {
        data: {
          type: "users",
          id,
          attributes,
          ...(relationships ? { relationships } : {}),
        },
      }
    );
    return response.data;
  }

  async delete(id: string): Promise<void> {
    await this.http.delete(`/v1/users/${id}`);
  }
}
