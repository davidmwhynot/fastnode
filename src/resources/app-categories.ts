import type { RequestClient } from "../client/request.js";
import type { JsonApiResource, JsonApiResponse, ListParams } from "../client/types.js";

export interface AppCategoryAttributes {
  platforms?: string[] | null;
}

export type AppCategory = JsonApiResource<"appCategories", AppCategoryAttributes>;

export class AppCategoriesResource {
  constructor(private http: RequestClient) {}

  async list(params?: {
    filter?: { platforms?: string };
    include?: string;
    limit?: number;
  }): Promise<AppCategory[]> {
    const listParams: ListParams = {
      filter: params?.filter as Record<string, string | string[]>,
      include: params?.include,
      limit: params?.limit ?? 200,
    };
    return this.http.all<AppCategory>("/v1/appCategories", listParams);
  }

  async get(id: string, params?: { include?: string }): Promise<AppCategory> {
    const queryParams: Record<string, string | undefined> = {};
    if (params?.include) queryParams["include"] = params.include;
    const response = await this.http.get<JsonApiResponse<AppCategory>>(
      `/v1/appCategories/${id}`,
      queryParams
    );
    return response.data;
  }
}
