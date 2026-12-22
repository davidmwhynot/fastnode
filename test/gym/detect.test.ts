import { describe, it, expect, vi, beforeEach } from "vitest";
import { EventEmitter } from "node:events";

// Mock fs/promises
vi.mock("node:fs/promises", () => ({
  readdir: vi.fn(),
}));

// Factory for mock spawn processes
function createMockProcess(exitCode: number, stdoutData?: string, stderrData?: string) {
  const proc = new EventEmitter() as any;
  proc.stdout = new EventEmitter();
  proc.stderr = new EventEmitter();

  process.nextTick(() => {
    if (stdoutData) proc.stdout.emit("data", Buffer.from(stdoutData));
    if (stderrData) proc.stderr.emit("data", Buffer.from(stderrData));
    proc.emit("close", exitCode);
  });

  return proc;
}

let spawnMock: ReturnType<typeof vi.fn>;

vi.mock("node:child_process", () => ({
  spawn: (...args: any[]) => spawnMock(...args),
}));

import { readdir } from "node:fs/promises";
import { detectValues } from "../../src/gym/detect.js";

const mockReaddir = vi.mocked(readdir);

describe("detectValues", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    spawnMock = vi.fn();
  });

  it("finds workspace and auto-detects single scheme", async () => {
    mockReaddir.mockResolvedValue([
      { name: "MyApp.xcworkspace", isFile: () => false, isDirectory: () => true },
      { name: "Podfile", isFile: () => true, isDirectory: () => false },
    ] as any);

    spawnMock.mockReturnValue(
      createMockProcess(
        0,
        JSON.stringify({
          workspace: {
            name: "MyApp",
            schemes: ["MyApp"],
          },
        })
      )
    );

    const result = await detectValues({ searchDir: "/project" });

    expect(result.workspace).toContain("MyApp.xcworkspace");
    expect(result.scheme).toBe("MyApp");
    expect(result.configuration).toBe("Release");
  });

  it("uses explicit workspace when provided", async () => {
    spawnMock.mockReturnValue(
      createMockProcess(
        0,
        JSON.stringify({
          workspace: { name: "Custom", schemes: ["CustomScheme"] },
        })
      )
    );

    const result = await detectValues({
      workspace: "/path/Custom.xcworkspace",
    });

    expect(result.workspace).toBe("/path/Custom.xcworkspace");
    expect(result.scheme).toBe("CustomScheme");
  });

  it("uses explicit project when provided", async () => {
    spawnMock.mockReturnValue(
      createMockProcess(
        0,
        JSON.stringify({
          project: {
            name: "MyProj",
            schemes: ["MyProj"],
            configurations: ["Debug", "Release"],
            targets: ["MyProj", "MyProjTests"],
          },
        })
      )
    );

    const result = await detectValues({
      project: "/path/MyProj.xcodeproj",
    });

    expect(result.project).toBe("/path/MyProj.xcodeproj");
    expect(result.scheme).toBe("MyProj");
    expect(result.configurations).toEqual(["Debug", "Release"]);
    expect(result.targets).toEqual(["MyProj", "MyProjTests"]);
  });

  it("falls back to .xcodeproj when no .xcworkspace found", async () => {
    let callNum = 0;
    mockReaddir.mockImplementation(async () => {
      callNum++;
      if (callNum === 1) {
        // First call: no workspace
        return [
          { name: "Podfile", isFile: () => true, isDirectory: () => false },
        ] as any;
      }
      // We won't get a second readdir call for workspace; readdir is called once
      // Actually findFirst is called twice: once for .xcworkspace, once for .xcodeproj
      return [
        { name: "MyApp.xcodeproj", isFile: () => false, isDirectory: () => true },
      ] as any;
    });

    spawnMock.mockReturnValue(
      createMockProcess(
        0,
        JSON.stringify({
          project: {
            name: "MyApp",
            schemes: ["MyApp"],
            configurations: ["Debug"],
            targets: ["MyApp"],
          },
        })
      )
    );

    const result = await detectValues({ searchDir: "/project" });
    expect(result.project).toContain("MyApp.xcodeproj");
    expect(result.workspace).toBeNull();
  });

  it("throws when no workspace or project found", async () => {
    mockReaddir.mockResolvedValue([
      { name: "README.md", isFile: () => true, isDirectory: () => false },
    ] as any);

    await expect(detectValues({ searchDir: "/empty" })).rejects.toThrow(
      "Could not find .xcworkspace or .xcodeproj"
    );
  });

  it("uses explicit scheme when provided", async () => {
    spawnMock.mockReturnValue(
      createMockProcess(
        0,
        JSON.stringify({
          workspace: { name: "App", schemes: ["App", "AppTests", "AppUI"] },
        })
      )
    );

    const result = await detectValues({
      workspace: "/App.xcworkspace",
      scheme: "AppUI",
    });

    expect(result.scheme).toBe("AppUI");
  });

  it("auto-selects scheme matching workspace name when multiple exist", async () => {
    spawnMock.mockReturnValue(
      createMockProcess(
        0,
        JSON.stringify({
          workspace: {
            name: "MyApp",
            schemes: ["MyApp", "MyAppTests", "Pods-MyApp"],
          },
        })
      )
    );

    const result = await detectValues({
      workspace: "/path/MyApp.xcworkspace",
    });

    expect(result.scheme).toBe("MyApp");
  });

  it("auto-selects scheme matching project name when multiple exist", async () => {
    spawnMock.mockReturnValue(
      createMockProcess(
        0,
        JSON.stringify({
          project: {
            name: "MyProj",
            schemes: ["MyProj", "MyProjTests"],
            configurations: [],
            targets: [],
          },
        })
      )
    );

    const result = await detectValues({
      project: "/path/MyProj.xcodeproj",
    });

    expect(result.scheme).toBe("MyProj");
  });

  it("throws when multiple schemes and none matches workspace name", async () => {
    spawnMock.mockReturnValue(
      createMockProcess(
        0,
        JSON.stringify({
          workspace: {
            name: "MyApp",
            schemes: ["Scheme1", "Scheme2"],
          },
        })
      )
    );

    await expect(
      detectValues({ workspace: "/path/MyApp.xcworkspace" })
    ).rejects.toThrow("Multiple schemes found");
  });

  it("throws when no schemes found", async () => {
    spawnMock.mockReturnValue(
      createMockProcess(
        0,
        JSON.stringify({
          workspace: { name: "Empty", schemes: [] },
        })
      )
    );

    await expect(
      detectValues({ workspace: "/path/Empty.xcworkspace" })
    ).rejects.toThrow("No schemes found");
  });

  it("uses provided configuration instead of default", async () => {
    spawnMock.mockReturnValue(
      createMockProcess(
        0,
        JSON.stringify({
          workspace: { name: "App", schemes: ["App"] },
        })
      )
    );

    const result = await detectValues({
      workspace: "/App.xcworkspace",
      configuration: "Debug",
    });

    expect(result.configuration).toBe("Debug");
  });

  it("defaults configuration to Release", async () => {
    spawnMock.mockReturnValue(
      createMockProcess(
        0,
        JSON.stringify({
          workspace: { name: "App", schemes: ["App"] },
        })
      )
    );

    const result = await detectValues({ workspace: "/App.xcworkspace" });
    expect(result.configuration).toBe("Release");
  });

  it("throws when xcodebuild -list fails", async () => {
    const proc = new EventEmitter() as any;
    proc.stdout = new EventEmitter();
    proc.stderr = new EventEmitter();

    process.nextTick(() => {
      proc.stderr.emit("data", Buffer.from("xcodebuild error"));
      proc.emit("close", 1);
    });

    spawnMock.mockReturnValue(proc);

    await expect(
      detectValues({ workspace: "/App.xcworkspace" })
    ).rejects.toThrow("xcodebuild -list failed");
  });

  it("throws when xcodebuild -list returns invalid JSON", async () => {
    spawnMock.mockReturnValue(createMockProcess(0, "not-json"));

    await expect(
      detectValues({ workspace: "/App.xcworkspace" })
    ).rejects.toThrow("Failed to parse xcodebuild -list JSON");
  });

  it("returns all schemes, configurations, and targets", async () => {
    spawnMock.mockReturnValue(
      createMockProcess(
        0,
        JSON.stringify({
          project: {
            name: "Multi",
            schemes: ["Multi", "MultiTests"],
            configurations: ["Debug", "Release", "Staging"],
            targets: ["Multi", "MultiTests", "MultiUI"],
          },
        })
      )
    );

    const result = await detectValues({
      project: "/Multi.xcodeproj",
      scheme: "Multi",
    });

    expect(result.schemes).toEqual(["Multi", "MultiTests"]);
    expect(result.configurations).toEqual(["Debug", "Release", "Staging"]);
    expect(result.targets).toEqual(["Multi", "MultiTests", "MultiUI"]);
  });

  it("skips hidden files when finding workspace/project", async () => {
    mockReaddir.mockResolvedValue([
      { name: ".hidden.xcworkspace", isFile: () => false, isDirectory: () => true },
      { name: "App.xcworkspace", isFile: () => false, isDirectory: () => true },
    ] as any);

    spawnMock.mockReturnValue(
      createMockProcess(
        0,
        JSON.stringify({
          workspace: { name: "App", schemes: ["App"] },
        })
      )
    );

    const result = await detectValues({ searchDir: "/proj" });
    expect(result.workspace).toContain("App.xcworkspace");
    expect(result.workspace).not.toContain(".hidden");
  });

  it("handles spawn error event", async () => {
    const proc = new EventEmitter() as any;
    proc.stdout = new EventEmitter();
    proc.stderr = new EventEmitter();

    process.nextTick(() => {
      proc.emit("error", new Error("spawn failed"));
    });

    spawnMock.mockReturnValue(proc);

    await expect(
      detectValues({ workspace: "/App.xcworkspace" })
    ).rejects.toThrow("spawn failed");
  });
});
