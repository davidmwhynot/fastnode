import type { BundleIdPlatform } from "./enums.js";

export interface BundleId {
  id: string;
  type: "bundleIds";
  attributes: {
    identifier: string;
    name: string;
    seedId: string;
    platform: BundleIdPlatform;
  };
  relationships?: {
    bundleIdCapabilities?: {
      data: Array<{ type: "bundleIdCapabilities"; id: string }>;
    };
    profiles?: {
      data: Array<{ type: "profiles"; id: string }>;
    };
  };
}
