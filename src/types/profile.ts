import type { Platform, ProfileState, ProfileType } from "./enums.js";

export interface Profile {
  id: string;
  type: "profiles";
  attributes: {
    name: string;
    platform: Platform | null;
    profileContent: string;
    uuid: string;
    createdDate: string;
    profileState: ProfileState;
    profileType: ProfileType;
    expirationDate: string;
  };
  relationships?: {
    bundleId?: { data: { type: "bundleIds"; id: string } };
    certificates?: { data: Array<{ type: "certificates"; id: string }> };
    devices?: { data: Array<{ type: "devices"; id: string }> };
  };
}
