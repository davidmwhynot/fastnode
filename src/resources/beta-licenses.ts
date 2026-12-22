import type { RequestClient } from "../client/request.js";
import type { JsonApiResource, JsonApiResponse, ListParams } from "../client/types.js";

export interface BetaLicenseAgreementAttributes {
  agreementText?: string | null;
}

export type BetaLicenseAgreement = JsonApiResource<
  "betaLicenseAgreements",
  BetaLicenseAgreementAttributes
>;

export class BetaLicensesResource {
  constructor(private http: RequestClient) {}

  async list(params?: { limit?: number }): Promise<BetaLicenseAgreement[]> {
    const listParams: ListParams = {
      limit: params?.limit ?? 200,
    };
    return this.http.all<BetaLicenseAgreement>(
      "/v1/betaLicenseAgreements",
      listParams
    );
  }

  async get(id: string): Promise<BetaLicenseAgreement> {
    const response = await this.http.get<JsonApiResponse<BetaLicenseAgreement>>(
      `/v1/betaLicenseAgreements/${id}`
    );
    return response.data;
  }

  async getForApp(appId: string): Promise<BetaLicenseAgreement> {
    const response = await this.http.get<JsonApiResponse<BetaLicenseAgreement>>(
      `/v1/apps/${appId}/betaLicenseAgreement`
    );
    return response.data;
  }

  async update(
    id: string,
    attributes: Partial<BetaLicenseAgreementAttributes>
  ): Promise<BetaLicenseAgreement> {
    const response = await this.http.patch<
      JsonApiResponse<BetaLicenseAgreement>
    >(`/v1/betaLicenseAgreements/${id}`, {
      data: { type: "betaLicenseAgreements", id, attributes },
    });
    return response.data;
  }
}
