import type { RequestClient } from "../client/request.js";
import type { JsonApiResponse } from "../client/types.js";
import type {
  BundleIdCapability,
  CapabilitySettingInput,
} from "../types/capability.js";
import type { CapabilityType } from "../types/enums.js";

export class CapabilitiesResource {
  constructor(private http: RequestClient) {}

  async listForBundleId(bundleIdId: string): Promise<BundleIdCapability[]> {
    return this.http.all<BundleIdCapability>(
      `/v1/bundleIds/${bundleIdId}/bundleIdCapabilities`
    );
  }

  async enable(params: {
    bundleIdId: string;
    capabilityType: CapabilityType;
    settings?: CapabilitySettingInput[];
  }): Promise<BundleIdCapability> {
    const attributes: Record<string, unknown> = {
      capabilityType: params.capabilityType,
    };
    if (params.settings) {
      attributes.settings = params.settings;
    }

    const response = await this.http.post<
      JsonApiResponse<BundleIdCapability>
    >("/v1/bundleIdCapabilities", {
      data: {
        type: "bundleIdCapabilities",
        attributes,
        relationships: {
          bundleId: {
            data: { type: "bundleIds", id: params.bundleIdId },
          },
        },
      },
    });
    return response.data;
  }

  async update(
    capabilityId: string,
    params: {
      capabilityType: CapabilityType;
      settings?: CapabilitySettingInput[];
    }
  ): Promise<BundleIdCapability> {
    const attributes: Record<string, unknown> = {
      capabilityType: params.capabilityType,
    };
    if (params.settings) {
      attributes.settings = params.settings;
    }

    const response = await this.http.patch<
      JsonApiResponse<BundleIdCapability>
    >(`/v1/bundleIdCapabilities/${capabilityId}`, {
      data: {
        type: "bundleIdCapabilities",
        id: capabilityId,
        attributes,
      },
    });
    return response.data;
  }

  async disable(capabilityId: string): Promise<void> {
    await this.http.delete(`/v1/bundleIdCapabilities/${capabilityId}`);
  }
}
