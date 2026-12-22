import type { RequestClient } from "../client/request.js";
import type { JsonApiResource, JsonApiResponse } from "../client/types.js";

export type InvitationType = "EMAIL" | "PUBLIC_LINK";

export interface BetaTesterInvitationAttributes {
  // Write-only resource: no stored attributes, just a creation side-effect.
  [key: string]: unknown;
}

export type BetaTesterInvitation = JsonApiResource<
  "betaTesterInvitations",
  BetaTesterInvitationAttributes
>;

export class BetaInvitationsResource {
  constructor(private http: RequestClient) {}

  /** Send a TestFlight invitation email for an existing tester + app. */
  async send(params: {
    appId: string;
    betaTesterId: string;
  }): Promise<BetaTesterInvitation> {
    const response = await this.http.post<JsonApiResponse<BetaTesterInvitation>>(
      "/v1/betaTesterInvitations",
      {
        data: {
          type: "betaTesterInvitations",
          relationships: {
            app: { data: { type: "apps", id: params.appId } },
            betaTester: { data: { type: "betaTesters", id: params.betaTesterId } },
          },
        },
      }
    );
    return response.data;
  }
}
