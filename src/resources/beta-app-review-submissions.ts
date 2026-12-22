import type { RequestClient } from "../client/request.js";
import type { JsonApiResource, JsonApiResponse, ListParams } from "../client/types.js";

export interface BetaAppReviewSubmissionAttributes {
  betaReviewState?: string | null;
  submittedDate?: string | null;
}

export type BetaAppReviewSubmission = JsonApiResource<
  "betaAppReviewSubmissions",
  BetaAppReviewSubmissionAttributes
>;

export class BetaAppReviewSubmissionsResource {
  constructor(private http: RequestClient) {}

  async list(params?: {
    filter?: { build?: string | string[]; betaReviewState?: string };
    limit?: number;
  }): Promise<BetaAppReviewSubmission[]> {
    const listParams: ListParams = {
      filter: params?.filter as Record<string, string | string[]>,
      limit: params?.limit ?? 200,
    };
    return this.http.all<BetaAppReviewSubmission>(
      "/v1/betaAppReviewSubmissions",
      listParams
    );
  }

  async get(id: string): Promise<BetaAppReviewSubmission> {
    const response = await this.http.get<JsonApiResponse<BetaAppReviewSubmission>>(
      `/v1/betaAppReviewSubmissions/${id}`
    );
    return response.data;
  }

  async create(buildId: string): Promise<BetaAppReviewSubmission> {
    const response = await this.http.post<JsonApiResponse<BetaAppReviewSubmission>>(
      "/v1/betaAppReviewSubmissions",
      {
        data: {
          type: "betaAppReviewSubmissions",
          relationships: {
            build: { data: { type: "builds", id: buildId } },
          },
        },
      }
    );
    return response.data;
  }
}
