import type { RequestClient } from "../client/request.js";
import type { JsonApiResponse } from "../client/types.js";

export interface ReviewSubmission {
  id: string;
  type: "reviewSubmissions";
  attributes: {
    state: string;
    submittedDate: string | null;
    platform: string;
  };
}

export interface AppStoreVersionSubmission {
  id: string;
  type: "appStoreVersionSubmissions";
}

export class ReviewSubmissionsResource {
  constructor(private http: RequestClient) {}

  async submitVersion(versionId: string): Promise<AppStoreVersionSubmission> {
    const response = await this.http.post<
      JsonApiResponse<AppStoreVersionSubmission>
    >("/v1/appStoreVersionSubmissions", {
      data: {
        type: "appStoreVersionSubmissions",
        relationships: {
          appStoreVersion: {
            data: { type: "appStoreVersions", id: versionId },
          },
        },
      },
    });
    return response.data;
  }

  async createReviewSubmission(params: {
    appId: string;
    platform: string;
  }): Promise<ReviewSubmission> {
    const response = await this.http.post<
      JsonApiResponse<ReviewSubmission>
    >("/v1/reviewSubmissions", {
      data: {
        type: "reviewSubmissions",
        attributes: {
          platform: params.platform,
        },
        relationships: {
          app: {
            data: { type: "apps", id: params.appId },
          },
        },
      },
    });
    return response.data;
  }

  async confirmReviewSubmission(submissionId: string): Promise<ReviewSubmission> {
    const response = await this.http.patch<
      JsonApiResponse<ReviewSubmission>
    >(`/v1/reviewSubmissions/${submissionId}`, {
      data: {
        type: "reviewSubmissions",
        id: submissionId,
        attributes: {
          submitted: true,
        },
      },
    });
    return response.data;
  }
}
