/**
 * Shared types for the pilot module's upload backends.
 */

export type UploadBackend = "altool" | "transporter";

export interface PilotUploadOptions {
  ipaPath: string;
  apiKeyId: string;
  apiIssuerId: string;
  apiPrivateKey: string;
  /** Apple target platform. Defaults to "ios". */
  platform?: "ios" | "osx" | "appletvos";
  /** Upload timeout in ms. Defaults to 30 min. */
  timeout?: number;
  /** Stream callback for upload progress / log lines. */
  onOutput?: (chunk: string) => void;
  /**
   * Absolute path to an AppStoreInfo.plist ("asset description"). iTMSTransporter
   * cannot run its software-analysis phase on Linux, so the descriptor must be
   * generated on macOS (via xcodebuild's generateAppStoreInformation export
   * option) and passed here via -assetDescription. Ignored by the altool backend
   * (macOS analyzes the binary natively).
   */
  assetDescriptionPath?: string;
  /**
   * Which backend to use. Defaults to "auto":
   *   - altool on macOS (requires Xcode CLI)
   *   - transporter on Linux (requires Java + iTMSTransporter)
   */
  backend?: UploadBackend | "auto";
}

export interface UploadResult {
  success: boolean;
  output: string;
  /** Which backend actually ran. Useful for logs/metrics. */
  backend: UploadBackend;
}
