import type { RequestClient } from "../client/request.js";
import type { JsonApiResource, JsonApiResponse, ListParams } from "../client/types.js";
import type {
  AppAssetLibraryMediaType,
  AppAssetLibraryPlacementState,
  AppAssetLibraryPlacementType,
} from "../types/enums.js";

export interface AppAssetLibraryPlacementAttributes {
  mediaType?: AppAssetLibraryMediaType;
  placementType?: AppAssetLibraryPlacementType;
  placementGroup?: string;
  state?: AppAssetLibraryPlacementState;
  stateDetails?: Array<{ code?: string; message?: string }> | null;
  createdDate?: string;
  lastModifiedDate?: string;
}

export type AppAssetLibraryPlacement = JsonApiResource<
  "appAssetLibraryPlacements",
  AppAssetLibraryPlacementAttributes
>;

/** The localization a placement puts an asset on. */
export type PlacementTargetKind =
  | "appStoreVersionLocalization"
  | "appCustomProductPageLocalization"
  | "appEventLocalization"
  | "appStoreVersionExperimentTreatmentLocalization";

export interface PlacementTarget {
  kind: PlacementTargetKind;
  id: string;
}

const TARGET_TYPES: Record<PlacementTargetKind, string> = {
  appStoreVersionLocalization: "appStoreVersionLocalizations",
  appCustomProductPageLocalization: "appCustomProductPageLocalizations",
  appEventLocalization: "appEventLocalizations",
  appStoreVersionExperimentTreatmentLocalization: "appStoreVersionExperimentTreatmentLocalizations",
};

function targetRelationship(target: PlacementTarget) {
  return { [target.kind]: { data: { type: TARGET_TYPES[target.kind], id: target.id } } };
}

export class AppAssetLibraryPlacementsResource {
  constructor(private http: RequestClient) {}

  /**
   * Place an image or video on one localization. Placements cannot be edited —
   * delete and recreate. The parent version/page must be editable.
   */
  async create(params: {
    placementType: AppAssetLibraryPlacementType;
    placementGroup: string;
    imageId?: string;
    videoId?: string;
    target: PlacementTarget;
  }): Promise<AppAssetLibraryPlacement> {
    if (!params.imageId === !params.videoId) {
      throw new Error("A placement needs exactly one of imageId or videoId");
    }
    const media = params.imageId
      ? { image: { data: { type: "appAssetLibraryImages", id: params.imageId } } }
      : { video: { data: { type: "appAssetLibraryVideos", id: params.videoId! } } };
    const response = await this.http.post<JsonApiResponse<AppAssetLibraryPlacement>>(
      "/v1/appAssetLibraryPlacements",
      {
        data: {
          type: "appAssetLibraryPlacements",
          attributes: { placementType: params.placementType, placementGroup: params.placementGroup },
          relationships: { ...media, ...targetRelationship(params.target) },
        },
      }
    );
    return response.data;
  }

  async get(id: string, params: { include?: string } = {}): Promise<AppAssetLibraryPlacement> {
    const response = await this.http.get<JsonApiResponse<AppAssetLibraryPlacement>>(
      `/v1/appAssetLibraryPlacements/${id}`,
      params.include ? { include: params.include } : undefined
    );
    return response.data;
  }

  async delete(id: string): Promise<void> {
    await this.http.delete(`/v1/appAssetLibraryPlacements/${id}`);
  }

  /** Placements on one localization, in display order by default. */
  async listForTarget(
    target: PlacementTarget,
    params: {
      placementType?: AppAssetLibraryPlacementType;
      placementGroup?: string;
      include?: string;
    } = {}
  ): Promise<AppAssetLibraryPlacement[]> {
    const filter: Record<string, string> = {};
    if (params.placementType) filter.placementType = params.placementType;
    if (params.placementGroup) filter.placementGroup = params.placementGroup;
    const listParams: ListParams = { filter, include: params.include, sort: "placementGroupPosition" };
    return this.http.all<AppAssetLibraryPlacement>(
      `/v1/${TARGET_TYPES[target.kind]}/${target.id}/placements`,
      listParams
    );
  }

  /** Set the display order of a placement group. In-app event localizations cannot be ordered. */
  async order(params: {
    placementGroup: string;
    placementIds: string[];
    target: PlacementTarget;
  }): Promise<void> {
    if (params.target.kind === "appEventLocalization") {
      throw new Error("In-app event placements cannot be ordered");
    }
    await this.http.post("/v1/appAssetLibraryPlacementOrderingRequests", {
      data: {
        type: "appAssetLibraryPlacementOrderingRequests",
        attributes: { placementGroup: params.placementGroup },
        relationships: {
          orderedPlacements: {
            data: params.placementIds.map((id) => ({ type: "appAssetLibraryPlacements", id })),
          },
          ...targetRelationship(params.target),
        },
      },
    });
  }
}
