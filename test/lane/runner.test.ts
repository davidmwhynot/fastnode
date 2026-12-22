import { describe, it, expect, beforeEach } from "vitest";
import { runLane, listAvailableLanes } from "../../src/lane/runner.js";
import {
  _registerLane,
  _getLanes,
  _getHooks,
  lane,
  privateLane,
  beforeAll as beforeAllHook,
  afterAll as afterAllHook,
  beforeEach as beforeEachHook,
  afterEach as afterEachHook,
} from "../../src/lane/index.js";

describe("runLane", () => {
  beforeEach(() => {
    _getLanes().clear();
    const hooks = _getHooks();
    hooks.beforeAll.length = 0;
    hooks.afterAll.length = 0;
    hooks.beforeEach.length = 0;
    hooks.afterEach.length = 0;
  });

  it("runs a registered lane", async () => {
    const def = lane(async (ctx) => {
      return "success";
    });
    _registerLane("test_run", def);

    const result = await runLane({ lane: "test_run" });
    expect(result.success).toBe(true);
    expect(result.result).toBe("success");
    expect(result.duration).toBeGreaterThanOrEqual(0);
  });

  it("runs a platform-specific lane", async () => {
    const def = lane("ios", async () => "ios result");
    _registerLane("build", def);

    const result = await runLane({ lane: "build", platform: "ios" });
    expect(result.success).toBe(true);
    expect(result.result).toBe("ios result");
  });

  it("falls back to platform-less lane when platform key not found", async () => {
    const def = lane(async () => "fallback");
    _registerLane("shared_lane", def);

    const result = await runLane({ lane: "shared_lane", platform: "ios" });
    expect(result.success).toBe(true);
    expect(result.result).toBe("fallback");
  });

  it("passes parameters to context", async () => {
    const def = lane(async (ctx) => {
      return ctx.get("myParam");
    });
    _registerLane("param_test", def);

    const result = await runLane({
      lane: "param_test",
      parameters: { myParam: "hello" },
    });
    expect(result.success).toBe(true);
    expect(result.result).toBe("hello");
  });

  it("handles lane errors gracefully", async () => {
    const def = lane(async () => {
      throw new Error("Lane failed!");
    });
    _registerLane("failing_lane", def);

    const result = await runLane({ lane: "failing_lane" });
    expect(result.success).toBe(false);
    expect(result.error).toBeDefined();
    expect(result.error!.message).toBe("Lane failed!");
  });

  it("wraps non-Error throws into Error", async () => {
    const def = lane(async () => {
      throw "string error";
    });
    _registerLane("str_fail", def);

    const result = await runLane({ lane: "str_fail" });
    expect(result.success).toBe(false);
    expect(result.error).toBeInstanceOf(Error);
    expect(result.error!.message).toBe("string error");
  });

  it("throws for unknown lane", async () => {
    await expect(runLane({ lane: "nonexistent" })).rejects.toThrow(
      "Lane 'nonexistent' not found"
    );
  });

  it("throws for unknown lane and shows available lanes", async () => {
    _registerLane("alpha", lane(async () => {}));
    _registerLane("bravo", lane(async () => {}));

    await expect(runLane({ lane: "missing" })).rejects.toThrow("alpha");
  });

  it("shows (none) when no lanes available", async () => {
    await expect(runLane({ lane: "missing" })).rejects.toThrow("(none)");
  });

  it("throws for private lane", async () => {
    const def = privateLane(async () => "private");
    _registerLane("secret", def);

    await expect(runLane({ lane: "secret" })).rejects.toThrow("private");
  });

  it("sets context platform and laneName correctly", async () => {
    let capturedPlatform: string | null = null;
    let capturedName = "";

    const def = lane("android", async (ctx) => {
      capturedPlatform = ctx.platform;
      capturedName = ctx.laneName;
    });
    _registerLane("deploy", def);

    await runLane({ lane: "deploy", platform: "android" });
    expect(capturedPlatform).toBe("android");
    expect(capturedName).toBe("deploy");
  });

  it("clears globalThis.__fastnodeLaneContext after success", async () => {
    const def = lane(async () => "done");
    _registerLane("ctx_test", def);

    await runLane({ lane: "ctx_test" });
    expect((globalThis as any).__fastnodeLaneContext).toBeUndefined();
  });

  it("clears globalThis.__fastnodeLaneContext after failure", async () => {
    const def = lane(async () => { throw new Error("fail"); });
    _registerLane("ctx_fail", def);

    await runLane({ lane: "ctx_fail" });
    expect((globalThis as any).__fastnodeLaneContext).toBeUndefined();
  });

  it("runs without parameters when none provided", async () => {
    const def = lane(async (ctx) => ctx.toRecord());
    _registerLane("no_params", def);

    const result = await runLane({ lane: "no_params" });
    expect(result.success).toBe(true);
    expect(result.result).toEqual({});
  });

  describe("hooks execution order", () => {
    it("runs hooks in correct order: beforeAll, beforeEach, lane, afterEach, afterAll", async () => {
      const order: string[] = [];

      beforeAllHook(async () => { order.push("beforeAll"); });
      beforeEachHook(async () => { order.push("beforeEach"); });
      afterEachHook(async () => { order.push("afterEach"); });
      afterAllHook(async () => { order.push("afterAll"); });

      const def = lane(async () => { order.push("lane"); return "ok"; });
      _registerLane("hook_order", def);

      await runLane({ lane: "hook_order" });

      expect(order).toEqual([
        "beforeAll",
        "beforeEach",
        "lane",
        "afterEach",
        "afterAll",
      ]);
    });

    it("runs multiple beforeAll hooks in registration order", async () => {
      const order: number[] = [];

      beforeAllHook(async () => { order.push(1); });
      beforeAllHook(async () => { order.push(2); });

      const def = lane(async () => {});
      _registerLane("multi_before", def);

      await runLane({ lane: "multi_before" });
      expect(order).toEqual([1, 2]);
    });

    it("does not run afterEach/afterAll when lane throws", async () => {
      const order: string[] = [];

      afterEachHook(async () => { order.push("afterEach"); });
      afterAllHook(async () => { order.push("afterAll"); });

      const def = lane(async () => { throw new Error("boom"); });
      _registerLane("fail_hooks", def);

      const result = await runLane({ lane: "fail_hooks" });
      expect(result.success).toBe(false);
      // afterEach and afterAll should NOT run when the lane itself throws
      expect(order).toEqual([]);
    });

    it("passes context to hook callbacks", async () => {
      let hookLaneName = "";

      beforeAllHook(async (ctx) => {
        hookLaneName = ctx.laneName;
      });

      const def = lane(async () => {});
      _registerLane("ctx_hook", def);

      await runLane({ lane: "ctx_hook" });
      expect(hookLaneName).toBe("ctx_hook");
    });
  });
});

describe("listAvailableLanes", () => {
  beforeEach(() => {
    _getLanes().clear();
  });

  it("returns empty array when no lanes registered", () => {
    expect(listAvailableLanes()).toHaveLength(0);
  });

  it("lists registered lanes", () => {
    _registerLane("alpha", lane("ios", async () => {}));
    _registerLane("bravo", lane(async () => {}));

    const lanes = listAvailableLanes();
    expect(lanes).toHaveLength(2);
    expect(lanes.map((l) => l.name)).toContain("alpha");
    expect(lanes.map((l) => l.name)).toContain("bravo");
  });

  it("includes platform and privacy info", () => {
    _registerLane("pub", lane("ios", async () => {}));
    _registerLane("priv", privateLane(async () => {}));

    const lanes = listAvailableLanes();
    const pub = lanes.find((l) => l.name === "pub");
    const priv = lanes.find((l) => l.name === "priv");
    expect(pub?.platform).toBe("ios");
    expect(pub?.isPrivate).toBe(false);
    expect(priv?.isPrivate).toBe(true);
  });

  it("includes description when set", () => {
    const def = lane(async () => {});
    def.description = "Deploy to TestFlight";
    _registerLane("deploy", def);

    const lanes = listAvailableLanes();
    const deploy = lanes.find((l) => l.name === "deploy");
    expect(deploy?.description).toBe("Deploy to TestFlight");
  });
});
