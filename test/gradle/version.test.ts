import { describe, it, expect } from "vitest";
import { stampAndroidVersion } from "../../src/gradle/index.js";

const groovy = `android {
    defaultConfig {
        applicationId 'com.playspina.com'
        minSdkVersion rootProject.ext.minSdkVersion
        versionCode 1
        versionName "1.0.0"
    }
}`;

const kotlin = `android {
    defaultConfig {
        applicationId = "com.example"
        versionCode = 12
        versionName = "2.1"
    }
}`;

describe("stampAndroidVersion", () => {
  it("rewrites a Groovy defaultConfig", () => {
    const r = stampAndroidVersion(groovy, 42, "2026.09.24");
    expect(r.versionCode).toBe(true);
    expect(r.versionName).toBe(true);
    expect(r.source).toContain("        versionCode 42\n");
    expect(r.source).toContain('        versionName "2026.09.24"\n');
    expect(r.source).toContain("applicationId 'com.playspina.com'");
  });

  it("rewrites a Kotlin DSL defaultConfig", () => {
    const r = stampAndroidVersion(kotlin, 13, "2.2");
    expect(r.source).toContain("versionCode = 13\n");
    expect(r.source).toContain('versionName = "2.2"\n');
  });

  it("leaves versionName alone when none is given", () => {
    const r = stampAndroidVersion(groovy, 7);
    expect(r.versionName).toBe(false);
    expect(r.source).toContain('versionName "1.0.0"');
    expect(r.source).toContain("versionCode 7");
  });

  it("reports a file with no versionCode", () => {
    const r = stampAndroidVersion("android {}", 3, "1.0");
    expect(r.versionCode).toBe(false);
    expect(r.versionName).toBe(false);
    expect(r.source).toBe("android {}");
  });

  it("does not touch a versionCode inside a comment on another line's value", () => {
    const src = `    // versionCode 1 is set below\n    versionCode 1\n`;
    const r = stampAndroidVersion(src, 5);
    expect(r.source).toBe(`    // versionCode 1 is set below\n    versionCode 5\n`);
  });
});
