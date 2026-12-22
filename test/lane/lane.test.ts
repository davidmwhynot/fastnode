import { describe, it, expect, beforeEach } from "vitest";
import {
  lane,
  privateLane,
  beforeAll,
  afterAll,
  beforeEach as beforeEachHook,
  afterEach as afterEachHook,
  _registerLane,
  _getLanes,
  _getHooks,
} from "../../src/lane/index.js";

describe("lane DSL", () => {
  it("creates a lane definition with platform", () => {
    const def = lane("ios", async () => {});
    expect(def.platform).toBe("ios");
    expect(def.isPrivate).toBe(false);
    expect(typeof def.callback).toBe("function");
    expect(def.name).toBe(""); // Name set on registration
  });

  it("creates a lane definition without platform", () => {
    const def = lane(async () => {});
    expect(def.platform).toBeNull();
    expect(def.isPrivate).toBe(false);
  });

  it("creates a private lane", () => {
    const def = privateLane("ios", async () => {});
    expect(def.isPrivate).toBe(true);
    expect(def.platform).toBe("ios");
  });

  it("creates a private lane without platform", () => {
    const def = privateLane(async () => {});
    expect(def.isPrivate).toBe(true);
    expect(def.platform).toBeNull();
  });
});

describe("lane registration", () => {
  it("registers a lane with name", () => {
    const def = lane("ios", async () => "result");
    _registerLane("beta", def);
    expect(def.name).toBe("beta");

    const lanes = _getLanes();
    expect(lanes.has("ios:beta")).toBe(true);
  });

  it("registers a platform-less lane", () => {
    const def = lane(async () => "result");
    _registerLane("test_lane", def);

    const lanes = _getLanes();
    expect(lanes.has("test_lane")).toBe(true);
  });
});

describe("hooks", () => {
  it("registers beforeAll hook", () => {
    const hooks = _getHooks();
    const initialCount = hooks.beforeAll.length;
    beforeAll(async () => {});
    expect(hooks.beforeAll.length).toBe(initialCount + 1);
  });

  it("registers afterAll hook", () => {
    const hooks = _getHooks();
    const initialCount = hooks.afterAll.length;
    afterAll(async () => {});
    expect(hooks.afterAll.length).toBe(initialCount + 1);
  });

  it("registers beforeEach hook", () => {
    const hooks = _getHooks();
    const initialCount = hooks.beforeEach.length;
    beforeEachHook(async () => {});
    expect(hooks.beforeEach.length).toBe(initialCount + 1);
  });

  it("registers afterEach hook", () => {
    const hooks = _getHooks();
    const initialCount = hooks.afterEach.length;
    afterEachHook(async () => {});
    expect(hooks.afterEach.length).toBe(initialCount + 1);
  });
});
