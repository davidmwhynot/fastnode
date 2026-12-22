import type { RequestClient } from "../client/request.js";
import type { JsonApiResource, JsonApiResponse } from "../client/types.js";

export interface AppStoreReviewDetailAttributes {
  contactFirstName?: string | null;
  contactLastName?: string | null;
  contactPhone?: string | null;
  contactEmail?: string | null;
  demoAccountName?: string | null;
  demoAccountPassword?: string | null;
  demoAccountRequired?: boolean | null;
  notes?: string | null;
}

export type AppStoreReviewDetail = JsonApiResource<
  "appStoreReviewDetails",
  AppStoreReviewDetailAttributes
>;

export class AppStoreReviewDetailsResource {
  constructor(private http: RequestClient) {}

  async getForAppStoreVersion(
    appStoreVersionId: string
  ): Promise<AppStoreReviewDetail> {
    const response = await this.http.get<
      JsonApiResponse<AppStoreReviewDetail>
    >(`/v1/appStoreVersions/${appStoreVersionId}/appStoreReviewDetail`);
    return response.data;
  }

  async get(id: string): Promise<AppStoreReviewDetail> {
    const response = await this.http.get<
      JsonApiResponse<AppStoreReviewDetail>
    >(`/v1/appStoreReviewDetails/${id}`);
    return response.data;
  }

  async create(params: {
    appStoreVersionId: string;
    attributes: AppStoreReviewDetailAttributes;
  }): Promise<AppStoreReviewDetail> {
    const response = await this.http.post<
      JsonApiResponse<AppStoreReviewDetail>
    >("/v1/appStoreReviewDetails", {
      data: {
        type: "appStoreReviewDetails",
        attributes: params.attributes,
        relationships: {
          appStoreVersion: {
            data: { type: "appStoreVersions", id: params.appStoreVersionId },
          },
        },
      },
    });
    return response.data;
  }

  async update(
    id: string,
    attributes: Partial<AppStoreReviewDetailAttributes>
  ): Promise<AppStoreReviewDetail> {
    const response = await this.http.patch<
      JsonApiResponse<AppStoreReviewDetail>
    >(`/v1/appStoreReviewDetails/${id}`, {
      data: { type: "appStoreReviewDetails", id, attributes },
    });
    return response.data;
  }
}
