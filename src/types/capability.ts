import type { CapabilityType } from "./enums.js";

export interface BundleIdCapability {
  id: string;
  type: "bundleIdCapabilities";
  attributes: {
    capabilityType: CapabilityType;
    settings: CapabilitySetting[] | null;
  };
}

/**
 * Input shape for setting a capability's settings on POST/PATCH
 * `/v1/bundleIdCapabilities`. Matches the payload Fastlane's
 * `Produce::Service#build_settings_for` emits (service.rb lines 81-88).
 */
export interface CapabilitySettingInput {
  key: string;
  options: Array<{ key: string }>;
}

export interface CapabilitySetting {
  key: string;
  name: string;
  description: string;
  enabledByDefault: boolean;
  visible: boolean;
  allowedInstances: string;
  minInstances: number;
  options: CapabilityOption[];
}

export interface CapabilityOption {
  key: string;
  name: string;
  description: string;
  enabledByDefault: boolean;
  enabled: boolean;
  supportsWildcard: boolean;
}
