import { describe, it, expect, beforeAll } from "vitest";
import {
  registerAction,
  getAction,
  listActions,
  ensureActionsRegistered,
} from "../../src/actions/index.js";
import { LaneContext } from "../../src/lane/context.js";

describe("Action Registry", () => {
  it("registers and retrieves an action by name", () => {
    registerAction({
      name: "test_action_1",
      description: "A test action",
      async run() { return "ok"; },
    });

    const action = getAction("test_action_1");
    expect(action).toBeDefined();
    expect(action!.name).toBe("test_action_1");
    expect(action!.description).toBe("A test action");
  });

  it("registers and retrieves by alias", () => {
    registerAction({
      name: "test_action_2",
      aliases: ["alias_a", "alias_b"],
      description: "Aliased action",
      async run() { return "aliased"; },
    });

    expect(getAction("alias_a")).toBeDefined();
    expect(getAction("alias_b")).toBeDefined();
    expect(getAction("alias_a")!.name).toBe("test_action_2");
  });

  it("returns undefined for unknown actions", () => {
    expect(getAction("nonexistent_action_xyz")).toBeUndefined();
  });

  it("listActions deduplicates aliased actions", () => {
    const actions = listActions();
    const names = actions.map((a) => a.name);
    const unique = new Set(names);
    expect(names.length).toBe(unique.size);
  });

  it("runs an action with context", async () => {
    registerAction({
      name: "test_ctx_action",
      description: "Context test",
      async run(params, ctx) {
        ctx.set("result", params.value);
        return params.value;
      },
    });

    const action = getAction("test_ctx_action")!;
    const ctx = new LaneContext(null, "test");
    const result = await action.run({ value: 42 }, ctx);
    expect(result).toBe(42);
    expect(ctx.get("result")).toBe(42);
  });
});

describe("Built-in Actions", () => {
  beforeAll(async () => {
    await ensureActionsRegistered();
  });

  it("registers cert action", () => {
    expect(getAction("cert")).toBeDefined();
    expect(getAction("get_certificates")).toBeDefined(); // alias
  });

  it("registers sigh action", () => {
    expect(getAction("sigh")).toBeDefined();
    expect(getAction("get_provisioning_profile")).toBeDefined();
  });

  it("registers build_app action", () => {
    expect(getAction("build_app")).toBeDefined();
    expect(getAction("gym")).toBeDefined();
  });

  it("registers pilot actions", () => {
    expect(getAction("upload_to_testflight")).toBeDefined();
    expect(getAction("pilot")).toBeDefined();
  });

  it("registers deliver action", () => {
    expect(getAction("upload_to_app_store")).toBeDefined();
    expect(getAction("deliver")).toBeDefined();
  });

  it("registers git actions", () => {
    expect(getAction("add_git_tag")).toBeDefined();
    expect(getAction("commit_version_bump")).toBeDefined();
    expect(getAction("push_to_git_remote")).toBeDefined();
    expect(getAction("last_git_commit")).toBeDefined();
  });

  it("registers utility actions", () => {
    expect(getAction("sh")).toBeDefined();
    expect(getAction("puts")).toBeDefined();
    expect(getAction("is_ci")).toBeDefined();
    expect(getAction("ensure_env_vars")).toBeDefined();
  });

  it("registers versioning actions", () => {
    expect(getAction("increment_build_number")).toBeDefined();
    expect(getAction("increment_version_number")).toBeDefined();
    expect(getAction("get_build_number")).toBeDefined();
    expect(getAction("get_version_number")).toBeDefined();
  });

  it("registers 30+ built-in actions total", () => {
    const actions = listActions();
    expect(actions.length).toBeGreaterThanOrEqual(30);
  });
});
