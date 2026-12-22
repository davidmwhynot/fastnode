import { describe, it, expect } from "vitest";
import {
  classifyUploadError,
  isTransientUploadError,
} from "../../src/pilot/classify.js";

describe("classifyUploadError", () => {
  it("classifies CHANGE UPLOAD STATE TO COMPLETE 500 as finalize_failed", () => {
    const output =
      "CHANGE UPLOAD STATE TO COMPLETE (UPLOADING ASSET DESCRIPTION): received status code 500; internal server error. (T5NY4XCVK77LTEEGU4UQWZKURA) (500)";
    expect(classifyUploadError(output)).toBe("finalize_failed");
  });

  it("classifies generic 5xx as apple_5xx", () => {
    expect(classifyUploadError("got status code 503 from server")).toBe("apple_5xx");
    expect(classifyUploadError("internal server error occurred")).toBe("apple_5xx");
    expect(classifyUploadError("502 Bad Gateway")).toBe("apple_5xx");
  });

  it("classifies connection resets", () => {
    expect(classifyUploadError("java.net.SocketException: Connection reset")).toBe(
      "connection_reset"
    );
    expect(classifyUploadError("Broken pipe during upload")).toBe("connection_reset");
  });

  it("classifies timeouts", () => {
    expect(classifyUploadError("Read timed out after 30000ms")).toBe("network_timeout");
    expect(classifyUploadError("SocketTimeoutException: Read timed out")).toBe(
      "network_timeout"
    );
  });

  it("classifies JVM errors", () => {
    expect(classifyUploadError("java.lang.OutOfMemoryError: Java heap space")).toBe(
      "transporter_jvm_error"
    );
    expect(classifyUploadError("EOFException in iTMSTransporter")).toBe(
      "transporter_jvm_error"
    );
  });

  it("returns null for non-transient errors", () => {
    expect(classifyUploadError("Invalid binary: missing entitlements")).toBeNull();
    expect(classifyUploadError("ITMS-90000: bundle ID mismatch")).toBeNull();
    expect(classifyUploadError("Authentication failed: invalid API key")).toBeNull();
    expect(classifyUploadError("duplicate build number 42")).toBeNull();
  });

  it("returns null for empty output", () => {
    expect(classifyUploadError("")).toBeNull();
  });

  it("is case-insensitive", () => {
    expect(classifyUploadError("change upload state to complete")).toBe("finalize_failed");
    expect(classifyUploadError("STATUS CODE 504")).toBe("apple_5xx");
  });
});

describe("isTransientUploadError", () => {
  it("returns true for transient errors", () => {
    expect(isTransientUploadError("status code 500")).toBe(true);
    expect(isTransientUploadError("Connection reset")).toBe(true);
  });

  it("returns false for non-transient errors", () => {
    expect(isTransientUploadError("Invalid binary")).toBe(false);
    expect(isTransientUploadError("")).toBe(false);
  });
});
