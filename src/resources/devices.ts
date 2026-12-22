import type { RequestClient } from "../client/request.js";
import type { JsonApiResponse, ListParams } from "../client/types.js";
import type { Device } from "../types/device.js";
import type { DeviceStatus, Platform } from "../types/enums.js";

export class DevicesResource {
  constructor(private http: RequestClient) {}

  async list(params?: {
    filter?: {
      name?: string;
      platform?: Platform | Platform[];
      status?: DeviceStatus;
      udid?: string;
      id?: string | string[];
    };
    fields?: string[];
    limit?: number;
    sort?: string;
  }): Promise<Device[]> {
    const listParams: ListParams = {
      filter: params?.filter as Record<string, string | string[]>,
      limit: params?.limit ?? 200,
      sort: params?.sort,
    };
    if (params?.fields) {
      listParams.fields = { devices: params.fields.join(",") };
    }
    return this.http.all<Device>("/v1/devices", listParams);
  }

  async get(id: string): Promise<Device> {
    const response = await this.http.get<JsonApiResponse<Device>>(
      `/v1/devices/${id}`
    );
    return response.data;
  }

  async register(params: {
    name: string;
    platform: Platform;
    udid: string;
  }): Promise<Device> {
    const response = await this.http.post<JsonApiResponse<Device>>(
      "/v1/devices",
      {
        data: {
          type: "devices",
          attributes: {
            name: params.name,
            platform: params.platform,
            udid: params.udid,
          },
        },
      }
    );
    return response.data;
  }

  async update(
    id: string,
    params: { name?: string; status?: DeviceStatus }
  ): Promise<Device> {
    const response = await this.http.patch<JsonApiResponse<Device>>(
      `/v1/devices/${id}`,
      {
        data: {
          type: "devices",
          id,
          attributes: params,
        },
      }
    );
    return response.data;
  }

  async findByUdid(udid: string): Promise<Device | null> {
    const results = await this.list({ filter: { udid }, limit: 1 });
    return results[0] ?? null;
  }
}
