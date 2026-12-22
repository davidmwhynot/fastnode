import type { RequestClient } from "../client/request.js";
import type { JsonApiResponse } from "../client/types.js";

export interface AppScreenshotSet {
  id: string;
  type: "appScreenshotSets";
  attributes: {
    screenshotDisplayType: string;
  };
}

export interface AppScreenshot {
  id: string;
  type: "appScreenshots";
  attributes: {
    fileSize: number;
    fileName: string;
    sourceFileChecksum: string | null;
    imageAsset: {
      templateUrl: string;
      width: number;
      height: number;
    } | null;
    assetToken: string | null;
    assetType: string | null;
    uploadOperations: UploadOperation[] | null;
    assetDeliveryState: {
      state: string;
      errors: unknown[];
    } | null;
  };
}

export interface UploadOperation {
  method: string;
  url: string;
  length: number;
  offset: number;
  requestHeaders: Array<{ name: string; value: string }>;
}

export class AppScreenshotsResource {
  constructor(private http: RequestClient) {}

  async listSetsForLocalization(
    localizationId: string
  ): Promise<AppScreenshotSet[]> {
    return this.http.all<AppScreenshotSet>(
      `/v1/appStoreVersionLocalizations/${localizationId}/appScreenshotSets`
    );
  }

  async createSet(params: {
    localizationId: string;
    screenshotDisplayType: string;
  }): Promise<AppScreenshotSet> {
    const response = await this.http.post<
      JsonApiResponse<AppScreenshotSet>
    >("/v1/appScreenshotSets", {
      data: {
        type: "appScreenshotSets",
        attributes: {
          screenshotDisplayType: params.screenshotDisplayType,
        },
        relationships: {
          appStoreVersionLocalization: {
            data: {
              type: "appStoreVersionLocalizations",
              id: params.localizationId,
            },
          },
        },
      },
    });
    return response.data;
  }

  async listScreenshots(setId: string): Promise<AppScreenshot[]> {
    return this.http.all<AppScreenshot>(
      `/v1/appScreenshotSets/${setId}/appScreenshots`
    );
  }

  async reserveScreenshot(params: {
    setId: string;
    fileName: string;
    fileSize: number;
  }): Promise<AppScreenshot> {
    const response = await this.http.post<
      JsonApiResponse<AppScreenshot>
    >("/v1/appScreenshots", {
      data: {
        type: "appScreenshots",
        attributes: {
          fileName: params.fileName,
          fileSize: params.fileSize,
        },
        relationships: {
          appScreenshotSet: {
            data: { type: "appScreenshotSets", id: params.setId },
          },
        },
      },
    });
    return response.data;
  }

  async commitScreenshot(
    screenshotId: string,
    params: { sourceFileChecksum: string; uploaded: boolean }
  ): Promise<AppScreenshot> {
    const response = await this.http.patch<
      JsonApiResponse<AppScreenshot>
    >(`/v1/appScreenshots/${screenshotId}`, {
      data: {
        type: "appScreenshots",
        id: screenshotId,
        attributes: {
          sourceFileChecksum: params.sourceFileChecksum,
          uploaded: params.uploaded,
        },
      },
    });
    return response.data;
  }

  async deleteScreenshot(screenshotId: string): Promise<void> {
    await this.http.delete(`/v1/appScreenshots/${screenshotId}`);
  }

  async deleteSet(setId: string): Promise<void> {
    await this.http.delete(`/v1/appScreenshotSets/${setId}`);
  }
}
