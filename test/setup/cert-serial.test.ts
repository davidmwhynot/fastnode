import { describe, it, expect } from "vitest";
import { sameCertSerial } from "../../src/setup/one-click";

describe("sameCertSerial", () => {
  it("matches the portal's serialNum against an X509 serial", () => {
    expect(sameCertSerial("501FF33EC285D8DD9CD0317E999042A1", "501FF33EC285D8DD9CD0317E999042A1")).toBe(true);
  });

  it("ignores case, separators and leading zeros", () => {
    expect(sameCertSerial("00501ff33ec285d8dd9cd0317e999042a1", "50:1F:F3:3E:C2:85:D8:DD:9C:D0:31:7E:99:90:42:A1")).toBe(true);
  });

  it("never matches a missing serial", () => {
    expect(sameCertSerial(undefined, "501FF33E")).toBe(false);
    expect(sameCertSerial("", "")).toBe(false);
    expect(sameCertSerial("501FF33E", "501FF33F")).toBe(false);
  });
});
