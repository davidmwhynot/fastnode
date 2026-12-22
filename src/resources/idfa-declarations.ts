import type { RequestClient } from "../client/request.js";
import type { JsonApiResource, JsonApiResponse } from "../client/types.js";

export interface IdfaDeclarationAttributes {
  honorsLimitedAdTracking?: boolean | null;
  servesAds?: boolean | null;
  attributesActionWithPreviousAd?: boolean | null;
  attributesAppInstallationToPreviousAd?: boolean | null;
}

export type IdfaDeclaration = JsonApiResource<
  "idfaDeclarations",
  IdfaDeclarationAttributes
>;

export class IdfaDeclarationsResource {
  constructor(private http: RequestClient) {}

  async getForAppStoreVersion(
    appStoreVersionId: string
  ): Promise<IdfaDeclaration> {
    const response = await this.http.get<JsonApiResponse<IdfaDeclaration>>(
      `/v1/appStoreVersions/${appStoreVersionId}/idfaDeclaration`
    );
    return response.data;
  }

  async get(id: string): Promise<IdfaDeclaration> {
    const response = await this.http.get<JsonApiResponse<IdfaDeclaration>>(
      `/v1/idfaDeclarations/${id}`
    );
    return response.data;
  }

  async create(params: {
    appStoreVersionId: string;
    attributes: IdfaDeclarationAttributes;
  }): Promise<IdfaDeclaration> {
    const response = await this.http.post<JsonApiResponse<IdfaDeclaration>>(
      "/v1/idfaDeclarations",
      {
        data: {
          type: "idfaDeclarations",
          attributes: params.attributes,
          relationships: {
            appStoreVersion: {
              data: { type: "appStoreVersions", id: params.appStoreVersionId },
            },
          },
        },
      }
    );
    return response.data;
  }

  async update(
    id: string,
    attributes: Partial<IdfaDeclarationAttributes>
  ): Promise<IdfaDeclaration> {
    const response = await this.http.patch<JsonApiResponse<IdfaDeclaration>>(
      `/v1/idfaDeclarations/${id}`,
      { data: { type: "idfaDeclarations", id, attributes } }
    );
    return response.data;
  }

  async delete(id: string): Promise<void> {
    await this.http.delete(`/v1/idfaDeclarations/${id}`);
  }
}
