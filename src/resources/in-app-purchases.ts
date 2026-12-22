import type { RequestClient } from "../client/request.js";
import type { JsonApiResource, JsonApiResponse, ListParams } from "../client/types.js";

export interface InAppPurchaseAttributes {
  name?: string | null;
  productId?: string | null;
  inAppPurchaseType?: string | null;
  state?: string | null;
  reviewNote?: string | null;
  familySharable?: boolean | null;
}

export type InAppPurchase = JsonApiResource<
  "inAppPurchases" | "inAppPurchasesV2",
  InAppPurchaseAttributes
>;

export class InAppPurchasesResource {
  constructor(private http: RequestClient) {}

  async listForApp(appId: string, params?: {
    filter?: { state?: string; inAppPurchaseType?: string };
    include?: string;
    limit?: number;
    sort?: string;
  }): Promise<InAppPurchase[]> {
    const listParams: ListParams = {
      filter: params?.filter as Record<string, string | string[]>,
      include: params?.include,
      limit: params?.limit ?? 200,
      sort: params?.sort,
    };
    return this.http.all<InAppPurchase>(
      `/v2/apps/${appId}/inAppPurchasesV2`,
      listParams
    );
  }

  async get(id: string, params?: { include?: string }): Promise<InAppPurchase> {
    const queryParams: Record<string, string | undefined> = {};
    if (params?.include) queryParams["include"] = params.include;
    const response = await this.http.get<JsonApiResponse<InAppPurchase>>(
      `/v2/inAppPurchases/${id}`,
      queryParams
    );
    return response.data;
  }
}
