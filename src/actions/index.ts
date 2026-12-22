import type { LaneContext } from "../lane/context.js";

export interface ActionDefinition {
  name: string;
  aliases?: string[];
  description: string;
  run(params: Record<string, unknown>, context: LaneContext): Promise<unknown>;
}

const actionRegistry = new Map<string, ActionDefinition>();

export function registerAction(definition: ActionDefinition): void {
  actionRegistry.set(definition.name, definition);
  if (definition.aliases) {
    for (const alias of definition.aliases) {
      actionRegistry.set(alias, definition);
    }
  }
}

export function getAction(name: string): ActionDefinition | undefined {
  return actionRegistry.get(name);
}

export function listActions(): ActionDefinition[] {
  const seen = new Set<ActionDefinition>();
  const result: ActionDefinition[] = [];
  for (const def of actionRegistry.values()) {
    if (!seen.has(def)) {
      seen.add(def);
      result.push(def);
    }
  }
  return result;
}

// Auto-register all built-in actions on first import
let _registered = false;
export async function ensureActionsRegistered(): Promise<void> {
  if (_registered) return;
  _registered = true;
  await import("./built-in/signing.js");
  await import("./built-in/building.js");
  await import("./built-in/distribution.js");
  await import("./built-in/testing.js");
  await import("./built-in/versioning.js");
  await import("./built-in/git.js");
  await import("./built-in/notifications.js");
  await import("./built-in/plist.js");
  await import("./built-in/utilities.js");
}

export const action = new Proxy(
  {} as Record<string, (params?: Record<string, unknown>) => Promise<unknown>>,
  {
    get(_target, prop: string) {
      return async (params: Record<string, unknown> = {}) => {
        const def = actionRegistry.get(prop);
        if (!def) {
          throw new Error(`Unknown action: ${prop}. Run 'fastnode actions' to see available actions.`);
        }
        // Context will be injected by the lane runner
        const context = (globalThis as any).__fastnodeLaneContext as LaneContext | undefined;
        if (!context) {
          throw new Error(`Action '${prop}' must be called within a lane context.`);
        }
        return def.run(params, context);
      };
    },
  }
);
