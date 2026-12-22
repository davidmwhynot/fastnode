import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { requireMacOS } from "../xcode/platform.js";

const execFileAsync = promisify(execFile);

export interface Simulator {
  udid: string;
  name: string;
  deviceType: string;
  runtime: string;
  state: "Booted" | "Shutdown";
}

export class SimulatorManager {
  async list(): Promise<Simulator[]> {
    requireMacOS("simulator");
    const { stdout } = await execFileAsync("xcrun", ["simctl", "list", "devices", "-j"]);
    const data = JSON.parse(stdout);
    const simulators: Simulator[] = [];

    for (const [runtime, devices] of Object.entries(data.devices ?? {})) {
      for (const device of devices as any[]) {
        if (device.isAvailable) {
          simulators.push({
            udid: device.udid,
            name: device.name,
            deviceType: device.deviceTypeIdentifier ?? "",
            runtime,
            state: device.state === "Booted" ? "Booted" : "Shutdown",
          });
        }
      }
    }

    return simulators;
  }

  async boot(udid: string): Promise<void> {
    requireMacOS("simulator");
    try {
      await execFileAsync("xcrun", ["simctl", "boot", udid]);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "";
      if (!msg.includes("current state: Booted")) throw err;
    }
  }

  async shutdown(udid: string): Promise<void> {
    requireMacOS("simulator");
    try {
      await execFileAsync("xcrun", ["simctl", "shutdown", udid]);
    } catch {
      // May already be shut down
    }
  }

  async reset(udid: string): Promise<void> {
    requireMacOS("simulator");
    await this.shutdown(udid);
    await execFileAsync("xcrun", ["simctl", "erase", udid]);
  }

  async install(udid: string, appPath: string): Promise<void> {
    requireMacOS("simulator");
    await execFileAsync("xcrun", ["simctl", "install", udid, appPath]);
  }

  async findBestMatch(deviceName: string, runtime?: string): Promise<Simulator | null> {
    const all = await this.list();
    const matching = all.filter((s) =>
      s.name.toLowerCase().includes(deviceName.toLowerCase()) &&
      (!runtime || s.runtime.includes(runtime))
    );

    if (matching.length === 0) return null;
    // Prefer latest runtime
    matching.sort((a, b) => b.runtime.localeCompare(a.runtime));
    return matching[0];
  }
}
