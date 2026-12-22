import type { RequestClient } from "../client/request.js";
import type { JsonApiResponse, ListParams } from "../client/types.js";
import type { AppStoreVersionState, Platform, ReleaseType } from "../types/enums.js";

export interface AppStoreVersion {
  id: string;
  type: "appStoreVersions";
  attributes: {
    platform: Platform;
    versionString: string;
    appStoreState: AppStoreVersionState;
    copyright: string | null;
    releaseType: ReleaseType | null;
    earliestReleaseDate: string | null;
    downloadable: boolean;
    createdDate: string;
  };
  relationships?: {
    app?: { data: { type: "apps"; id: string } };
    build?: { data: { type: "builds"; id: string } | null };
    appStoreVersionLocalizations?: {
      data: Array<{ type: "appStoreVersionLocalizations"; id: string }>;
    };
  };
}

export interface AppStoreVersionLocalization {
  id: string;
  type: "appStoreVersionLocalizations";
  attributes: {
    description: string | null;
    locale: string;
    keywords: string | null;
    marketingUrl: string | null;
    promotionalText: string | null;
    supportUrl: string | null;
    whatsNew: string | null;
  };
}

export class AppStoreVersionsResource {
  constructor(private http: RequestClient) {}

  async listForApp(
    appId: string,
    params?: {
      filter?: { appStoreState?: AppStoreVersionState | AppStoreVersionState[]; platform?: Platform };
      include?: string;
      limit?: number;
    }
  ): Promise<AppStoreVersion[]> {
    const listParams: ListParams = {
      filter: params?.filter as Record<string, string | string[]>,
      include: params?.include,
      limit: params?.limit ?? 200,
    };
    return this.http.all<AppStoreVersion>(
      `/v1/apps/${appId}/appStoreVersions`,
      listParams
    );
  }

  async get(id: string, params?: { include?: string }): Promise<AppStoreVersion> {
    const queryParams: Record<string, string | undefined> = {};
    if (params?.include) queryParams["include"] = params.include;
    const response = await this.http.get<JsonApiResponse<AppStoreVersion>>(
      `/v1/appStoreVersions/${id}`,
      queryParams
    );
    return response.data;
  }

  async create(params: {
    appId: string;
    versionString: string;
    platform: Platform;
    releaseType?: ReleaseType;
    earliestReleaseDate?: string;
    copyright?: string;
  }): Promise<AppStoreVersion> {
    const attributes: Record<string, unknown> = {
      versionString: params.versionString,
      platform: params.platform,
    };
    if (params.releaseType) attributes.releaseType = params.releaseType;
    if (params.earliestReleaseDate) attributes.earliestReleaseDate = params.earliestReleaseDate;
    if (params.copyright) attributes.copyright = params.copyright;

    const response = await this.http.post<JsonApiResponse<AppStoreVersion>>(
      "/v1/appStoreVersions",
      {
        data: {
          type: "appStoreVersions",
          attributes,
          relationships: {
            app: {
              data: { type: "apps", id: params.appId },
            },
          },
        },
      }
    );
    return response.data;
  }

  async update(
    id: string,
    params: {
      versionString?: string;
      copyright?: string;
      releaseType?: ReleaseType;
      earliestReleaseDate?: string | null;
    }
  ): Promise<AppStoreVersion> {
    const response = await this.http.patch<JsonApiResponse<AppStoreVersion>>(
      `/v1/appStoreVersions/${id}`,
      {
        data: {
          type: "appStoreVersions",
          id,
          attributes: params,
        },
      }
    );
    return response.data;
  }

  async setBuild(versionId: string, buildId: string): Promise<void> {
    await this.http.patch(`/v1/appStoreVersions/${versionId}/relationships/build`, {
      data: { type: "builds", id: buildId },
    });
  }

  async getLocalizations(versionId: string): Promise<AppStoreVersionLocalization[]> {
    return this.http.all<AppStoreVersionLocalization>(
      `/v1/appStoreVersions/${versionId}/appStoreVersionLocalizations`
    );
  }

  async createLocalization(params: {
    versionId: string;
    locale: string;
    description?: string;
    keywords?: string;
    marketingUrl?: string;
    promotionalText?: string;
    supportUrl?: string;
    whatsNew?: string;
  }): Promise<AppStoreVersionLocalization> {
    const { versionId, ...attributes } = params;
    const response = await this.http.post<
      JsonApiResponse<AppStoreVersionLocalization>
    >("/v1/appStoreVersionLocalizations", {
      data: {
        type: "appStoreVersionLocalizations",
        attributes,
        relationships: {
          appStoreVersion: {
            data: { type: "appStoreVersions", id: versionId },
          },
        },
      },
    });
    return response.data;
  }

  async updateLocalization(
    localizationId: string,
    params: {
      description?: string;
      keywords?: string;
      marketingUrl?: string;
      promotionalText?: string;
      supportUrl?: string;
      whatsNew?: string;
    }
  ): Promise<AppStoreVersionLocalization> {
    const response = await this.http.patch<
      JsonApiResponse<AppStoreVersionLocalization>
    >(`/v1/appStoreVersionLocalizations/${localizationId}`, {
      data: {
        type: "appStoreVersionLocalizations",
        id: localizationId,
        attributes: params,
      },
    });
    return response.data;
  }
}
