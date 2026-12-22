/**
 * Classify upload failures into transient vs. permanent buckets.
 *
 * Apple's App Store Connect / iTMSTransporter backend is flaky:
 * the finalize step ("CHANGE UPLOAD STATE TO COMPLETE") periodically
 * returns 500, and the Java transporter surfaces various connection
 * errors during long uploads. These are all safe to retry — the IPA
 * is deterministic and Apple deduplicates on build number.
 *
 * Non-transient errors (invalid binary, duplicate build number, auth
 * failure) should NOT be retried — they will never succeed without
 * the caller taking some action.
 */

export type TransientUploadError =
  | "apple_5xx"
  | "finalize_failed"
  | "network_timeout"
  | "connection_reset"
  | "transporter_jvm_error";

interface ClassifierRule {
  pattern: RegExp;
  kind: TransientUploadError;
}

const RULES: ClassifierRule[] = [
  // Apple's finalize-upload call returning 5xx — the most common transient
  // failure we see in practice. Example:
  //   "CHANGE UPLOAD STATE TO COMPLETE (UPLOADING ASSET DESCRIPTION):
  //    received status code 500; internal server error."
  { pattern: /CHANGE UPLOAD STATE TO COMPLETE/i, kind: "finalize_failed" },

  // Generic 5xx from ASC backend services
  { pattern: /status code 5\d\d/i, kind: "apple_5xx" },
  { pattern: /internal server error/i, kind: "apple_5xx" },
  { pattern: /Service Unavailable/i, kind: "apple_5xx" },
  { pattern: /Bad Gateway/i, kind: "apple_5xx" },

  // Network-level interruptions during the upload body transfer
  { pattern: /Connection reset/i, kind: "connection_reset" },
  { pattern: /SocketException/i, kind: "connection_reset" },
  { pattern: /Broken pipe/i, kind: "connection_reset" },

  // Timeouts — distinct from resets because the other side may have
  // actually processed the request, so dedupe logic may matter.
  { pattern: /Read timed out/i, kind: "network_timeout" },
  { pattern: /SocketTimeoutException/i, kind: "network_timeout" },
  { pattern: /Operation timed out/i, kind: "network_timeout" },

  // JVM-internal errors from iTMSTransporter (OOM, thread interruption, etc.)
  { pattern: /java\.lang\.OutOfMemoryError/i, kind: "transporter_jvm_error" },
  { pattern: /EOFException/i, kind: "transporter_jvm_error" },
];

/**
 * Returns the transient-error kind if the output matches any known
 * retry-worthy pattern, or `null` if the error is non-transient.
 */
export function classifyUploadError(output: string): TransientUploadError | null {
  for (const { pattern, kind } of RULES) {
    if (pattern.test(output)) return kind;
  }
  return null;
}

/**
 * Convenience: `true` if the upload should be retried.
 */
export function isTransientUploadError(output: string): boolean {
  return classifyUploadError(output) !== null;
}
