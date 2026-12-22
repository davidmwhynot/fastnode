import type { RequestClient } from "../client/request.js";
import type { JsonApiResource, JsonApiResponse } from "../client/types.js";

export interface GameCenterDetailAttributes {
  arcadeEnabled?: boolean | null;
  challengeEnabled?: boolean | null;
}

export type GameCenterDetail = JsonApiResource<
  "gameCenterDetails",
  GameCenterDetailAttributes
>;

export class GameCenterDetailResource {
  constructor(private http: RequestClient) {}

  async getForApp(appId: string): Promise<GameCenterDetail> {
    const response = await this.http.get<JsonApiResponse<GameCenterDetail>>(
      `/v1/apps/${appId}/gameCenterDetail`
    );
    return response.data;
  }

  async get(id: string): Promise<GameCenterDetail> {
    const response = await this.http.get<JsonApiResponse<GameCenterDetail>>(
      `/v1/gameCenterDetails/${id}`
    );
    return response.data;
  }

  async update(
    id: string,
    attributes: Partial<GameCenterDetailAttributes>
  ): Promise<GameCenterDetail> {
    const response = await this.http.patch<JsonApiResponse<GameCenterDetail>>(
      `/v1/gameCenterDetails/${id}`,
      { data: { type: "gameCenterDetails", id, attributes } }
    );
    return response.data;
  }
}
