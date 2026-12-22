import type { RequestClient } from "../client/request.js";
import type { JsonApiResource, JsonApiResponse, ListParams } from "../client/types.js";

export interface AppEncryptionDeclarationAttributes {
  appEncryptionDeclarationState?: string | null;
  createdDate?: string | null;
  codeValue?: string | null;
  usesEncryption?: boolean | null;
  exempt?: boolean | null;
  containsProprietaryCryptography?: boolean | null;
  containsThirdPartyCryptography?: boolean | null;
  availableOnFrenchStore?: boolean | null;
  platform?: string | null;
  uploadedDate?: string | null;
  documentUrl?: string | null;
  documentName?: string | null;
  documentType?: string | null;
}

export type AppEncryptionDeclaration = JsonApiResource<
  "appEncryptionDeclarations",
  AppEncryptionDeclarationAttributes
>;

export class AppEncryptionDeclarationsResource {
  constructor(private http: RequestClient) {}

  async list(params?: {
    filter?: { app?: string; platform?: string };
    limit?: number;
  }): Promise<AppEncryptionDeclaration[]> {
    const listParams: ListParams = {
      filter: params?.filter as Record<string, string | string[]>,
      limit: params?.limit ?? 200,
    };
    return this.http.all<AppEncryptionDeclaration>(
      "/v1/appEncryptionDeclarations",
      listParams
    );
  }

  async get(id: string): Promise<AppEncryptionDeclaration> {
    const response = await this.http.get<
      JsonApiResponse<AppEncryptionDeclaration>
    >(`/v1/appEncryptionDeclarations/${id}`);
    return response.data;
  }

  async assignToBuild(params: {
    declarationId: string;
    buildIds: string[];
  }): Promise<void> {
    await this.http.post(
      `/v1/appEncryptionDeclarations/${params.declarationId}/relationships/builds`,
      { data: params.buildIds.map((id) => ({ type: "builds", id })) }
    );
  }
}
