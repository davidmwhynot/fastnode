import type { RequestClient } from "../client/request.js";
import type { JsonApiResource, JsonApiResponse, ListParams } from "../client/types.js";

export interface UserInvitationAttributes {
  email: string;
  firstName?: string | null;
  lastName?: string | null;
  expirationDate?: string | null;
  roles?: string[] | null;
  allAppsVisible?: boolean | null;
  provisioningAllowed?: boolean | null;
}

export type UserInvitation = JsonApiResource<
  "userInvitations",
  UserInvitationAttributes
>;

export class UserInvitationsResource {
  constructor(private http: RequestClient) {}

  async list(params?: {
    filter?: { email?: string; roles?: string | string[] };
    include?: string;
    limit?: number;
    sort?: string;
  }): Promise<UserInvitation[]> {
    const listParams: ListParams = {
      filter: params?.filter as Record<string, string | string[]>,
      include: params?.include,
      limit: params?.limit ?? 200,
      sort: params?.sort,
    };
    return this.http.all<UserInvitation>("/v1/userInvitations", listParams);
  }

  async get(id: string): Promise<UserInvitation> {
    const response = await this.http.get<JsonApiResponse<UserInvitation>>(
      `/v1/userInvitations/${id}`
    );
    return response.data;
  }

  async create(params: {
    attributes: UserInvitationAttributes;
    visibleAppIds?: string[];
  }): Promise<UserInvitation> {
    const relationships = params.visibleAppIds
      ? {
          visibleApps: {
            data: params.visibleAppIds.map((id) => ({ type: "apps", id })),
          },
        }
      : undefined;
    const response = await this.http.post<JsonApiResponse<UserInvitation>>(
      "/v1/userInvitations",
      {
        data: {
          type: "userInvitations",
          attributes: params.attributes,
          ...(relationships ? { relationships } : {}),
        },
      }
    );
    return response.data;
  }

  async delete(id: string): Promise<void> {
    await this.http.delete(`/v1/userInvitations/${id}`);
  }

  async findByEmail(email: string): Promise<UserInvitation | null> {
    const results = await this.list({ filter: { email }, limit: 1 });
    return results[0] ?? null;
  }
}
