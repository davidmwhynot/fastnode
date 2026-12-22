import type { RequestClient } from "../client/request.js";
import type { JsonApiResource, JsonApiResponse, ListParams } from "../client/types.js";
import type {
  AppAssetLibraryAssetCategory,
  AppAssetLibraryFeature,
  AppAssetLibraryPlacementPlatform,
  AppAssetLibraryPlacementType,
} from "../types/enums.js";
import type { AppAssetLibraryImage, AppAssetLibraryVideo } from "./app-asset-library-assets.js";

/**
 * The App Asset Library (ASC API 4.5.1) — one per app. Images and videos are
 * uploaded into it once, then placed on any number of App Store surfaces
 * (version, custom product page, in-app event, product page test
 * localizations). Replaces the deprecated screenshot/preview sets.
 */
export type AppAssetLibrary = JsonApiResource<"appAssetLibraries", Record<string, never>>;

export interface AppAssetLibraryDimensions {
  minWidth: number;
  maxWidth: number;
  minHeight: number;
  maxHeight: number;
}

export interface AppAssetLibraryImageSpec {
  specId: string;
  shortName?: string;
  aspectRatio?: string;
  dimensions: AppAssetLibraryDimensions;
  compatiblePlacementTypes: AppAssetLibraryPlacementType[];
  alphaAllowed?: boolean;
  fileExtensions?: string[];
  mimeTypes?: string[];
  maxFileSize?: number;
  universalAsset?: boolean;
}

export interface AppAssetLibraryVideoSpec extends AppAssetLibraryImageSpec {
  audioRequired?: boolean;
  duration?: { min?: string; max?: string };
  frameRates?: Array<{ minFps?: number; maxFps?: number }>;
}

export interface AppAssetLibraryRefDatumAttributes {
  features?: Array<{
    featureId: AppAssetLibraryFeature;
    placementPolicies?: Array<{
      placementType: AppAssetLibraryPlacementType;
      groupLimits?: Array<{ groupIds: string[]; maxCount: number }>;
    }>;
  }>;
  placementProfileGroups?: Array<{
    placementProfileGroupId: string;
    platform?: AppAssetLibraryPlacementPlatform;
    displayClassId?: string;
  }>;
  imageSpecs?: AppAssetLibraryImageSpec[];
  videoSpecs?: AppAssetLibraryVideoSpec[];
  placementTypes?: Array<{
    placementTypeId: AppAssetLibraryPlacementType;
    acceptsAssetCategories?: AppAssetLibraryAssetCategory[];
    specMappings?: Array<{ placementGroupId: string; specs: string[] }>;
  }>;
  displayClasses?: Array<{
    displayClassId: string;
    deviceFamily?: string;
    screenDimensions?: string[];
  }>;
}

export type AppAssetLibraryRefDatum = JsonApiResource<
  "appAssetLibraryRefData",
  AppAssetLibraryRefDatumAttributes
>;

export class AppAssetLibrariesResource {
  constructor(private http: RequestClient) {}

  async getForApp(appId: string): Promise<AppAssetLibrary> {
    const response = await this.http.get<JsonApiResponse<AppAssetLibrary>>(
      `/v1/apps/${appId}/assetLibrary`
    );
    return response.data;
  }

  async listImages(libraryId: string, params: ListParams = {}): Promise<AppAssetLibraryImage[]> {
    return this.http.all<AppAssetLibraryImage>(`/v1/appAssetLibraries/${libraryId}/images`, params);
  }

  async listVideos(libraryId: string, params: ListParams = {}): Promise<AppAssetLibraryVideo[]> {
    return this.http.all<AppAssetLibraryVideo>(`/v1/appAssetLibraries/${libraryId}/videos`, params);
  }

  /**
   * Specs, placement groups and limits. Apple adds placement groups (new
   * devices) without an API version bump, so read them from here rather than
   * hard-coding display types.
   */
  async refData(params: {
    features?: AppAssetLibraryFeature[];
    placementTypes?: AppAssetLibraryPlacementType[];
    placementProfileGroups?: string[];
  } = {}): Promise<AppAssetLibraryRefDatumAttributes> {
    const filter: Record<string, string[]> = {};
    if (params.features?.length) filter.features = params.features;
    if (params.placementTypes?.length) filter.placementTypes = params.placementTypes;
    if (params.placementProfileGroups?.length) filter.placementProfileGroups = params.placementProfileGroups;
    const data = await this.http.all<AppAssetLibraryRefDatum>("/v1/appAssetLibraryRefData", { filter });
    return mergeRefData(data.map((d) => d.attributes));
  }
}

function mergeRefData(parts: AppAssetLibraryRefDatumAttributes[]): AppAssetLibraryRefDatumAttributes {
  const merged: Required<AppAssetLibraryRefDatumAttributes> = {
    features: [],
    placementProfileGroups: [],
    imageSpecs: [],
    videoSpecs: [],
    placementTypes: [],
    displayClasses: [],
  };
  for (const part of parts) {
    for (const key of Object.keys(merged) as Array<keyof typeof merged>) {
      (merged[key] as unknown[]).push(...((part[key] as unknown[] | undefined) ?? []));
    }
  }
  return merged;
}
