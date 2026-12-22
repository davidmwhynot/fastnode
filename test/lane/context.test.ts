import { describe, it, expect } from "vitest";
import { LaneContext } from "../../src/lane/context.js";

describe("LaneContext", () => {
  it("stores platform and lane name", () => {
    const ctx = new LaneContext("ios", "beta");
    expect(ctx.platform).toBe("ios");
    expect(ctx.laneName).toBe("beta");
  });

  it("allows null platform", () => {
    const ctx = new LaneContext(null, "test");
    expect(ctx.platform).toBeNull();
  });

  it("get/set values", () => {
    const ctx = new LaneContext(null, "test");
    ctx.set("key", "value");
    expect(ctx.get("key")).toBe("value");
  });

  it("get returns undefined for missing keys", () => {
    const ctx = new LaneContext(null, "test");
    expect(ctx.get("missing")).toBeUndefined();
  });

  it("has() checks existence", () => {
    const ctx = new LaneContext(null, "test");
    expect(ctx.has("key")).toBe(false);
    ctx.set("key", 42);
    expect(ctx.has("key")).toBe(true);
  });

  it("stores various types", () => {
    const ctx = new LaneContext(null, "test");
    ctx.set("string", "hello");
    ctx.set("number", 42);
    ctx.set("boolean", true);
    ctx.set("object", { a: 1 });
    ctx.set("array", [1, 2, 3]);
    ctx.set("null", null);

    expect(ctx.get("string")).toBe("hello");
    expect(ctx.get("number")).toBe(42);
    expect(ctx.get("boolean")).toBe(true);
    expect(ctx.get("object")).toEqual({ a: 1 });
    expect(ctx.get("array")).toEqual([1, 2, 3]);
    expect(ctx.get("null")).toBeNull();
  });

  it("toRecord() returns all values", () => {
    const ctx = new LaneContext(null, "test");
    ctx.set("a", 1);
    ctx.set("b", "two");
    const record = ctx.toRecord();
    expect(record).toEqual({ a: 1, b: "two" });
  });

  it("toRecord() returns empty object when no values set", () => {
    const ctx = new LaneContext(null, "test");
    expect(ctx.toRecord()).toEqual({});
  });

  it("provides access to process.env", () => {
    const ctx = new LaneContext(null, "test");
    expect(ctx.env).toBe(process.env);
    expect(typeof ctx.env.PATH).toBe("string");
  });

  it("overwrites existing values", () => {
    const ctx = new LaneContext(null, "test");
    ctx.set("key", "first");
    ctx.set("key", "second");
    expect(ctx.get("key")).toBe("second");
  });

  it("supports typed get", () => {
    const ctx = new LaneContext(null, "test");
    ctx.set("count", 42);
    const count = ctx.get<number>("count");
    expect(count).toBe(42);
  });
});
