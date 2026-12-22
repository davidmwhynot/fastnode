import type { RequestClient } from "../client/request.js";
import type { JsonApiResource, JsonApiResponse, ListParams } from "../client/types.js";

export interface ReviewSubmissionItemAttributes {
  state?: string | null;
  removed?: boolean | null;
  ready?: boolean | null;
}

export type ReviewSubmissionItem = JsonApiResource<
  "reviewSubmissionItems",
  ReviewSubmissionItemAttributes
>;

// create() param → [relationship name, resource type]
const ITEM_RELATIONSHIPS: Record<string, [string, string]> = {
  appStoreVersionId: ["appStoreVersion", "appStoreVersions"],
  appCustomProductPageVersionId: ["appCustomProductPageVersion", "appCustomProductPageVersions"],
  appStoreVersionExperimentId: ["appStoreVersionExperiment", "appStoreVersionExperiments"],
  appStoreVersionExperimentV2Id: ["appStoreVersionExperimentV2", "appStoreVersionExperiments"],
  appEventId: ["appEvent", "appEvents"],
  appAssetLibraryImageId: ["appAssetLibraryImage", "appAssetLibraryImages"],
  appAssetLibraryVideoId: ["appAssetLibraryVideo", "appAssetLibraryVideos"],
  backgroundAssetVersionId: ["backgroundAssetVersion", "backgroundAssetVersions"],
  inAppPurchaseVersionId: ["inAppPurchaseVersion", "inAppPurchaseVersions"],
  subscriptionVersionId: ["subscriptionVersion", "subscriptionVersions"],
  subscriptionGroupVersionId: ["subscriptionGroupVersion", "subscriptionGroupVersions"],
};

export class ReviewSubmissionItemsResource {
  constructor(private http: RequestClient) {}

  async listForSubmission(
    reviewSubmissionId: string,
    params?: { include?: string; limit?: number }
  ): Promise<ReviewSubmissionItem[]> {
    const listParams: ListParams = {
      include: params?.include,
      limit: params?.limit ?? 200,
    };
    return this.http.all<ReviewSubmissionItem>(
      `/v1/reviewSubmissions/${reviewSubmissionId}/items`,
      listParams
    );
  }

  async get(id: string): Promise<ReviewSubmissionItem> {
    const response = await this.http.get<JsonApiResponse<ReviewSubmissionItem>>(
      `/v1/reviewSubmissionItems/${id}`
    );
    return response.data;
  }

  /**
   * Add one item to a review submission. Besides versions, asset library
   * images and videos can be submitted on their own (ASC API 4.5.1) so
   * creative assets are approved ahead of a campaign.
   */
  async create(params: {
    reviewSubmissionId: string;
    appStoreVersionId?: string;
    appCustomProductPageVersionId?: string;
    appStoreVersionExperimentId?: string;
    appStoreVersionExperimentV2Id?: string;
    appEventId?: string;
    appAssetLibraryImageId?: string;
    appAssetLibraryVideoId?: string;
    backgroundAssetVersionId?: string;
    inAppPurchaseVersionId?: string;
    subscriptionVersionId?: string;
    subscriptionGroupVersionId?: string;
  }): Promise<ReviewSubmissionItem> {
    const relationships: Record<string, { data: { type: string; id: string } }> = {
      reviewSubmission: {
        data: { type: "reviewSubmissions", id: params.reviewSubmissionId },
      },
    };
    for (const [param, [relationship, type]] of Object.entries(ITEM_RELATIONSHIPS)) {
      const id = params[param as keyof typeof params];
      if (id) relationships[relationship] = { data: { type, id } };
    }
    const response = await this.http.post<JsonApiResponse<ReviewSubmissionItem>>(
      "/v1/reviewSubmissionItems",
      {
        data: {
          type: "reviewSubmissionItems",
          relationships,
        },
      }
    );
    return response.data;
  }

  async update(
    id: string,
    attributes: { removed?: boolean }
  ): Promise<ReviewSubmissionItem> {
    const response = await this.http.patch<JsonApiResponse<ReviewSubmissionItem>>(
      `/v1/reviewSubmissionItems/${id}`,
      { data: { type: "reviewSubmissionItems", id, attributes } }
    );
    return response.data;
  }

  async delete(id: string): Promise<void> {
    await this.http.delete(`/v1/reviewSubmissionItems/${id}`);
  }
}
