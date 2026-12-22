import type { LaneContext } from "./context.js";

export type LaneCallback = (ctx: LaneContext) => Promise<unknown>;

export interface LaneDefinition {
  name: string;
  platform: string | null;
  callback: LaneCallback;
  isPrivate: boolean;
  description?: string;
}

const lanes = new Map<string, LaneDefinition>();
const hooks: {
  beforeAll: LaneCallback[];
  afterAll: LaneCallback[];
  beforeEach: LaneCallback[];
  afterEach: LaneCallback[];
} = {
  beforeAll: [],
  afterAll: [],
  beforeEach: [],
  afterEach: [],
};

export function lane(
  platformOrCallback: string | LaneCallback,
  callbackOrUndefined?: LaneCallback
): LaneDefinition {
  let platform: string | null = null;
  let callback: LaneCallback;

  if (typeof platformOrCallback === "function") {
    callback = platformOrCallback;
  } else {
    platform = platformOrCallback;
    callback = callbackOrUndefined!;
  }

  // The name gets set when the Fastfile.ts is loaded (from the export name)
  const definition: LaneDefinition = {
    name: "",
    platform,
    callback,
    isPrivate: false,
  };
  return definition;
}

export function privateLane(
  platformOrCallback: string | LaneCallback,
  callbackOrUndefined?: LaneCallback
): LaneDefinition {
  const definition = lane(platformOrCallback, callbackOrUndefined);
  definition.isPrivate = true;
  return definition;
}

export function beforeAll(callback: LaneCallback): void {
  hooks.beforeAll.push(callback);
}

export function afterAll(callback: LaneCallback): void {
  hooks.afterAll.push(callback);
}

export function beforeEach(callback: LaneCallback): void {
  hooks.beforeEach.push(callback);
}

export function afterEach(callback: LaneCallback): void {
  hooks.afterEach.push(callback);
}

export function _getLanes(): Map<string, LaneDefinition> {
  return lanes;
}

export function _getHooks() {
  return hooks;
}

export function _registerLane(name: string, definition: LaneDefinition): void {
  definition.name = name;
  const key = definition.platform ? `${definition.platform}:${name}` : name;
  lanes.set(key, definition);
}

export { LaneContext } from "./context.js";
export { runLane, listAvailableLanes } from "./runner.js";
export type { RunLaneOptions, RunResult } from "./runner.js";
export { loadFastfile, generateFastfileTemplate } from "./fastfile.js";
