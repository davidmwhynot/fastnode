import { describe, it, expect, beforeEach } from "vitest";
import { DevicesResource } from "../../src/resources/devices.js";
import { createMockHttp } from "../helpers/mock-client.js";
import type { Device } from "../../src/types/device.js";

function makeDevice(overrides: Partial<Device> = {}): Device {
  return {
    id: "DEV_001",
    type: "devices",
    attributes: {
      deviceClass: "IPHONE",
      model: "iPhone 15 Pro",
      name: "Test iPhone",
      platform: "IOS",
      status: "ENABLED",
      udid: "00001111-000A1234A12345AA",
      addedDate: "2025-01-01T00:00:00.000+00:00",
    },
    ...overrides,
  };
}

describe("DevicesResource", () => {
  let http: ReturnType<typeof createMockHttp>;
  let devices: DevicesResource;

  beforeEach(() => {
    http = createMockHttp();
    devices = new DevicesResource(http);
  });

  describe("list", () => {
    it("calls http.all with correct path and default limit", async () => {
      const device = makeDevice();
      http.all.mockResolvedValue([device]);

      const result = await devices.list();

      expect(http.all).toHaveBeenCalledWith("/v1/devices", {
        filter: undefined,
        limit: 200,
        sort: undefined,
      });
      expect(result).toEqual([device]);
    });

    it("passes filter params", async () => {
      http.all.mockResolvedValue([]);

      await devices.list({
        filter: { platform: "IOS", status: "ENABLED" },
      });

      expect(http.all).toHaveBeenCalledWith("/v1/devices", {
        filter: { platform: "IOS", status: "ENABLED" },
        limit: 200,
        sort: undefined,
      });
    });

    it("passes array platform filter", async () => {
      http.all.mockResolvedValue([]);

      await devices.list({
        filter: { platform: ["IOS", "MAC_OS"] },
      });

      expect(http.all).toHaveBeenCalledWith("/v1/devices", {
        filter: { platform: ["IOS", "MAC_OS"] },
        limit: 200,
        sort: undefined,
      });
    });

    it("passes fields as joined string", async () => {
      http.all.mockResolvedValue([]);

      await devices.list({ fields: ["name", "udid", "platform"] });

      expect(http.all).toHaveBeenCalledWith("/v1/devices", {
        filter: undefined,
        fields: { devices: "name,udid,platform" },
        limit: 200,
        sort: undefined,
      });
    });

    it("passes custom limit and sort", async () => {
      http.all.mockResolvedValue([]);

      await devices.list({ limit: 25, sort: "name" });

      expect(http.all).toHaveBeenCalledWith("/v1/devices", {
        filter: undefined,
        limit: 25,
        sort: "name",
      });
    });

    it("returns empty array when no devices exist", async () => {
      http.all.mockResolvedValue([]);
      const result = await devices.list();
      expect(result).toEqual([]);
    });
  });

  describe("get", () => {
    it("calls http.get and unwraps data", async () => {
      const device = makeDevice({ id: "DEV_123" });
      http.get.mockResolvedValue({ data: device });

      const result = await devices.get("DEV_123");

      expect(http.get).toHaveBeenCalledWith("/v1/devices/DEV_123");
      expect(result).toEqual(device);
    });
  });

  describe("register", () => {
    it("sends correct JSON:API envelope", async () => {
      const device = makeDevice();
      http.post.mockResolvedValue({ data: device });

      const result = await devices.register({
        name: "Test iPhone",
        platform: "IOS",
        udid: "00001111-000A1234A12345AA",
      });

      expect(http.post).toHaveBeenCalledWith("/v1/devices", {
        data: {
          type: "devices",
          attributes: {
            name: "Test iPhone",
            platform: "IOS",
            udid: "00001111-000A1234A12345AA",
          },
        },
      });
      expect(result).toEqual(device);
    });
  });

  describe("update", () => {
    it("sends correct JSON:API envelope with name update", async () => {
      const device = makeDevice({ id: "DEV_123" });
      http.patch.mockResolvedValue({ data: device });

      const result = await devices.update("DEV_123", { name: "Renamed Device" });

      expect(http.patch).toHaveBeenCalledWith("/v1/devices/DEV_123", {
        data: {
          type: "devices",
          id: "DEV_123",
          attributes: { name: "Renamed Device" },
        },
      });
      expect(result).toEqual(device);
    });

    it("sends status update", async () => {
      const device = makeDevice({ id: "DEV_123" });
      http.patch.mockResolvedValue({ data: device });

      await devices.update("DEV_123", { status: "DISABLED" });

      expect(http.patch).toHaveBeenCalledWith("/v1/devices/DEV_123", {
        data: {
          type: "devices",
          id: "DEV_123",
          attributes: { status: "DISABLED" },
        },
      });
    });

    it("sends both name and status update", async () => {
      const device = makeDevice({ id: "DEV_123" });
      http.patch.mockResolvedValue({ data: device });

      await devices.update("DEV_123", { name: "New Name", status: "ENABLED" });

      expect(http.patch).toHaveBeenCalledWith("/v1/devices/DEV_123", {
        data: {
          type: "devices",
          id: "DEV_123",
          attributes: { name: "New Name", status: "ENABLED" },
        },
      });
    });
  });

  describe("findByUdid", () => {
    it("returns device matching the udid", async () => {
      const device = makeDevice();
      http.all.mockResolvedValue([device]);

      const result = await devices.findByUdid("00001111-000A1234A12345AA");

      expect(http.all).toHaveBeenCalledWith("/v1/devices", {
        filter: { udid: "00001111-000A1234A12345AA" },
        limit: 1,
        sort: undefined,
      });
      expect(result).toEqual(device);
    });

    it("returns null when no device matches", async () => {
      http.all.mockResolvedValue([]);

      const result = await devices.findByUdid("nonexistent-udid");

      expect(result).toBeNull();
    });
  });
});
