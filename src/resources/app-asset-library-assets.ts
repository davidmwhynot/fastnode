import type { RequestClient } from "../client/request.js";
import type { JsonApiResource, JsonApiResponse, ListParams } from "../client/types.js";
import type { AppAssetLibraryAssetCategory, AppAssetLibraryAssetState } from "../types/enums.js";
import type { UploadOperation } from "./app-screenshots.js";
import type { AppAssetLibraryPlacement } from "./app-asset-library-placements.js";

interface AssetAttributes {
  category?: AppAssetLibraryAssetCategory;
  fileName?: string;
  fileSize?: number;
  referenceName?: string | null;
  specId?: string | null;
  state?: AppAssetLibraryAssetState;
  stateDetails?: Array<{ code?: string; message?: string }> | null;
  uploadOperations?: UploadOperation[] | null;
  createdDate?: string;
  lastModifiedDate?: string;
}

export interface AppAssetLibraryImageAttributes extends AssetAttributes {
  imageAsset?: { templateUrl: string; width: number; height: number } | null;
}

export interface AppAssetLibraryVideoAttributes extends AssetAttributes {
  previewFrameTimeCode?: string | null;
  videoAsset?: { url?: string; width?: number; height?: number; duration?: string } | null;
  previewFrameImage?: { templateUrl: string; width: number; height: number } | null;
}

export type AppAssetLibraryImage = JsonApiResource<"appAssetLibraryImages", AppAssetLibraryImageAttributes>;
export type AppAssetLibraryVideo = JsonApiResource<"appAssetLibraryVideos", AppAssetLibraryVideoAttributes>;

export interface CreateAssetParams {
  libraryId: string;
  fileName: string;
  fileSize: number;
  /** Fixed at upload. Headers, search results and event assets need CREATIVE_ASSETS. */
  category: AppAssetLibraryAssetCategory;
  referenceName?: string;
}

export interface UpdateAssetAttributes {
  /** Commit after every upload operation has succeeded. No checksum is sent. */
  uploaded?: boolean;
  referenceName?: string;
  /** Only an APPROVED asset can be archived (409 STATE_ERROR.INVALID_ASSET_STATE otherwise). */
  archived?: boolean;
}

/**
 * Images and videos in an app's asset library share one lifecycle:
 * reserve (POST) → run uploadOperations → PATCH uploaded:true → poll state.
 */
abstract class AssetLibraryMediaResource<
  T extends "appAssetLibraryImages" | "appAssetLibraryVideos",
  R extends JsonApiResource<T, AssetAttributes>,
> {
  protected abstract readonly type: T;

  constructor(protected http: RequestClient) {}

  async get(id: string): Promise<R> {
    const response = await this.http.get<JsonApiResponse<R>>(`/v1/${this.type}/${id}`);
    return response.data;
  }

  protected async reserve(params: CreateAssetParams, extra: Record<string, unknown> = {}): Promise<R> {
    const { libraryId, ...attributes } = params;
    const response = await this.http.post<JsonApiResponse<R>>(`/v1/${this.type}`, {
      data: {
        type: this.type,
        attributes: { ...attributes, ...extra },
        relationships: {
          assetLibrary: { data: { type: "appAssetLibraries", id: libraryId } },
        },
      },
    });
    return response.data;
  }

  protected async patch(id: string, attributes: Record<string, unknown>): Promise<R> {
    const response = await this.http.patch<JsonApiResponse<R>>(`/v1/${this.type}/${id}`, {
      data: { type: this.type, id, attributes },
    });
    return response.data;
  }

  /** Fails with 409 STATE_ERROR.ASSET_HAS_PLACEMENTS while the asset is still placed. */
  async delete(id: string): Promise<void> {
    await this.http.delete(`/v1/${this.type}/${id}`);
  }

  async listPlacements(id: string, params: ListParams = {}): Promise<AppAssetLibraryPlacement[]> {
    return this.http.all<AppAssetLibraryPlacement>(`/v1/${this.type}/${id}/placements`, params);
  }
}

export class AppAssetLibraryImagesResource extends AssetLibraryMediaResource<
  "appAssetLibraryImages",
  AppAssetLibraryImage
> {
  protected readonly type = "appAssetLibraryImages" as const;

  async create(params: CreateAssetParams): Promise<AppAssetLibraryImage> {
    return this.reserve(params);
  }

  async update(id: string, attributes: UpdateAssetAttributes): Promise<AppAssetLibraryImage> {
    return this.patch(id, { ...attributes });
  }
}

export class AppAssetLibraryVideosResource extends AssetLibraryMediaResource<
  "appAssetLibraryVideos",
  AppAssetLibraryVideo
> {
  protected readonly type = "appAssetLibraryVideos" as const;

  async create(params: CreateAssetParams & { previewFrameTimeCode?: string }): Promise<AppAssetLibraryVideo> {
    const { previewFrameTimeCode, ...rest } = params;
    return this.reserve(rest, previewFrameTimeCode ? { previewFrameTimeCode } : {});
  }

  async update(
    id: string,
    attributes: UpdateAssetAttributes & { previewFrameTimeCode?: string }
  ): Promise<AppAssetLibraryVideo> {
    return this.patch(id, { ...attributes });
  }
}
