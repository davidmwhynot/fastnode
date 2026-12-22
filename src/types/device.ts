import type { DeviceClass, DeviceStatus, Platform } from "./enums.js";

export interface Device {
  id: string;
  type: "devices";
  attributes: {
    deviceClass: DeviceClass;
    model: string | null;
    name: string;
    platform: Platform;
    status: DeviceStatus;
    udid: string;
    addedDate: string;
  };
}
