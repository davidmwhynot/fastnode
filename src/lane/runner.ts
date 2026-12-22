import { LaneContext } from "./context.js";
import type { LaneDefinition, LaneCallback } from "./index.js";
import { _getLanes, _getHooks } from "./index.js";
import { ensureActionsRegistered } from "../actions/index.js";

export interface RunLaneOptions {
  lane: string;
  platform?: string;
  parameters?: Record<string, unknown>;
}

export interface RunResult {
  success: boolean;
  result: unknown;
  duration: number;
  error?: Error;
}

export async function runLane(options: RunLaneOptions): Promise<RunResult> {
  await ensureActionsRegistered();

  const lanes = _getLanes();
  const hooks = _getHooks();

  // Find the lane
  const key = options.platform
    ? `${options.platform}:${options.lane}`
    : options.lane;

  let definition = lanes.get(key);
  if (!definition && options.platform) {
    // Try without platform prefix
    definition = lanes.get(options.lane);
  }

  if (!definition) {
    const available = Array.from(lanes.keys()).join(", ");
    throw new Error(
      `Lane '${key}' not found. Available lanes: ${available || "(none)"}`
    );
  }

  if (definition.isPrivate) {
    throw new Error(`Lane '${definition.name}' is private and cannot be called directly.`);
  }

  const ctx = new LaneContext(definition.platform, definition.name);

  // Inject parameters into context
  if (options.parameters) {
    for (const [k, v] of Object.entries(options.parameters)) {
      ctx.set(k, v);
    }
  }

  // Set global context for action proxy
  (globalThis as any).__fastnodeLaneContext = ctx;

  const startTime = Date.now();

  try {
    // Run beforeAll hooks
    for (const hook of hooks.beforeAll) {
      await hook(ctx);
    }

    // Run beforeEach hooks
    for (const hook of hooks.beforeEach) {
      await hook(ctx);
    }

    // Execute the lane
    const result = await definition.callback(ctx);

    // Run afterEach hooks
    for (const hook of hooks.afterEach) {
      await hook(ctx);
    }

    // Run afterAll hooks
    for (const hook of hooks.afterAll) {
      await hook(ctx);
    }

    const duration = Date.now() - startTime;
    return { success: true, result, duration };
  } catch (error) {
    const duration = Date.now() - startTime;
    return {
      success: false,
      result: null,
      duration,
      error: error instanceof Error ? error : new Error(String(error)),
    };
  } finally {
    (globalThis as any).__fastnodeLaneContext = undefined;
  }
}

export function listAvailableLanes(): Array<{
  name: string;
  platform: string | null;
  isPrivate: boolean;
  description?: string;
}> {
  const lanes = _getLanes();
  return Array.from(lanes.values()).map((def) => ({
    name: def.name,
    platform: def.platform,
    isPrivate: def.isPrivate,
    description: def.description,
  }));
}
