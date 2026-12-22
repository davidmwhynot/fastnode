import type { RequestClient } from "../client/request.js";
import type { JsonApiResource, JsonApiResponse } from "../client/types.js";

export interface BetaAppReviewDetailAttributes {
  contactFirstName?: string | null;
  contactLastName?: string | null;
  contactPhone?: string | null;
  contactEmail?: string | null;
  demoAccountName?: string | null;
  demoAccountPassword?: string | null;
  demoAccountRequired?: boolean | null;
  notes?: string | null;
}

export type BetaAppReviewDetail = JsonApiResource<
  "betaAppReviewDetails",
  BetaAppReviewDetailAttributes
>;

export class BetaAppReviewDetailsResource {
  constructor(private http: RequestClient) {}

  async getForApp(appId: string): Promise<BetaAppReviewDetail> {
    const response = await this.http.get<JsonApiResponse<BetaAppReviewDetail>>(
      `/v1/apps/${appId}/betaAppReviewDetail`
    );
    return response.data;
  }

  async get(id: string): Promise<BetaAppReviewDetail> {
    const response = await this.http.get<JsonApiResponse<BetaAppReviewDetail>>(
      `/v1/betaAppReviewDetails/${id}`
    );
    return response.data;
  }

  async update(
    id: string,
    attributes: Partial<BetaAppReviewDetailAttributes>
  ): Promise<BetaAppReviewDetail> {
    const response = await this.http.patch<JsonApiResponse<BetaAppReviewDetail>>(
      `/v1/betaAppReviewDetails/${id}`,
      { data: { type: "betaAppReviewDetails", id, attributes } }
    );
    return response.data;
  }
}
