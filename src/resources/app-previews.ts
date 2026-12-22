import type { RequestClient } from "../client/request.js";
import type { JsonApiResource, JsonApiResponse } from "../client/types.js";

export interface AppPreviewAttributes {
  fileSize?: number | null;
  fileName?: string | null;
  sourceFileChecksum?: string | null;
  previewFrameTimeCode?: string | null;
  mimeType?: string | null;
  videoUrl?: string | null;
  previewImage?: { templateUrl?: string; width?: number; height?: number } | null;
  uploadOperations?: unknown[] | null;
  assetDeliveryState?: { state?: string } | null;
  uploaded?: boolean | null;
}

export type AppPreview = JsonApiResource<"appPreviews", AppPreviewAttributes>;

export class AppPreviewsResource {
  constructor(private http: RequestClient) {}

  async get(id: string): Promise<AppPreview> {
    const response = await this.http.get<JsonApiResponse<AppPreview>>(
      `/v1/appPreviews/${id}`
    );
    return response.data;
  }

  async create(params: {
    appPreviewSetId: string;
    fileSize: number;
    fileName: string;
    previewFrameTimeCode?: string;
    mimeType?: string;
  }): Promise<AppPreview> {
    const { appPreviewSetId, ...rest } = params;
    const response = await this.http.post<JsonApiResponse<AppPreview>>(
      "/v1/appPreviews",
      {
        data: {
          type: "appPreviews",
          attributes: rest,
          relationships: {
            appPreviewSet: {
              data: { type: "appPreviewSets", id: appPreviewSetId },
            },
          },
        },
      }
    );
    return response.data;
  }

  async update(
    id: string,
    attributes: { uploaded?: boolean; sourceFileChecksum?: string; previewFrameTimeCode?: string }
  ): Promise<AppPreview> {
    const response = await this.http.patch<JsonApiResponse<AppPreview>>(
      `/v1/appPreviews/${id}`,
      { data: { type: "appPreviews", id, attributes } }
    );
    return response.data;
  }

  async delete(id: string): Promise<void> {
    await this.http.delete(`/v1/appPreviews/${id}`);
  }
}
