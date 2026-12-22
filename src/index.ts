// ── Core Client ────────────────────────────────────────────────────────────
export {
  AppStoreConnectClient,
  TokenManager,
  RequestClient,
  AppStoreConnectError,
  RateLimitError,
} from "./client/index.js";
export type {
  AppStoreConnectConfig,
  TokenConfig,
  ListParams,
  RequestOptions,
  JsonApiResource,
  JsonApiResponse,
  JsonApiListResponse,
  JsonApiError,
} from "./client/index.js";

// ── Types ──────────────────────────────────────────────────────────────────
export type * from "./types/index.js";

// ── Resources ──────────────────────────────────────────────────────────────
export * from "./resources/index.js";

// ── High-Level Tools ───────────────────────────────────────────────────────
export * as cert from "./cert/index.js";
export * as sigh from "./sigh/index.js";
export * as match from "./match/index.js";
export * as produce from "./produce/index.js";
export * as pilot from "./pilot/index.js";
export * as deliver from "./deliver/index.js";
export * as pem from "./pem/index.js";
export * as gym from "./gym/index.js";
export * as gradle from "./gradle/index.js";
export * as playstore from "./playstore/index.js";
export * as scan from "./scan/index.js";
export * as snapshot from "./snapshot/index.js";
export * as trainer from "./trainer/index.js";
export * as precheck from "./precheck/index.js";
export * as privacy from "./privacy/index.js";
export * as review from "./review/index.js";
export * as frameit from "./frameit/index.js";
export * as xcode from "./xcode/index.js";
export * as core from "./core/index.js";

// ── Lane System ────────────────────────────────────────────────────────────
export { lane, privateLane, beforeAll, afterAll, beforeEach, afterEach } from "./lane/index.js";
export { runLane, listAvailableLanes, loadFastfile, generateFastfileTemplate } from "./lane/index.js";
export type { LaneDefinition, LaneCallback, RunLaneOptions, RunResult } from "./lane/index.js";
export { LaneContext } from "./lane/context.js";

// ── Actions ────────────────────────────────────────────────────────────────
export { action, registerAction, getAction, listActions, ensureActionsRegistered } from "./actions/index.js";
export type { ActionDefinition } from "./actions/index.js";

// ── One-click setup wizard ─────────────────────────────────────────────────
export { oneClickSetup, oneClickInventory, oneClickListTeams, ensureAppGroup } from "./setup/one-click.js";
export type {
  OneClickInput,
  OneClickResult,
  OneClickOptions,
  OneClickInventory,
  ProgressEvent,
  AdditionalCertResult,
  PortalTeam,
  EnsureAppGroupInput,
  EnsureAppGroupResult,
} from "./setup/one-click.js";

// ── Apple Pay Payment Processing Certificate (CSR → .cer for the PSP) ────────
export { generateApplePayCertificate } from "./setup/apple-pay-cert.js";
export type { ApplePayCertInput, ApplePayCertResult } from "./setup/apple-pay-cert.js";

// ── Certificate expiry parsing (tooling-free, runs on the Linux API host) ────
export { parseCertificateExpiry } from "./cert/expiry.js";
export type { CertExpiryInfo } from "./cert/expiry.js";

// ── Capability action registry (individually-callable provisioning steps) ───
export {
  CAPABILITY_ACTIONS,
  listCapabilityActions,
  runCapabilityAction,
  listCapabilityInventory,
} from "./setup/actions.js";
export type {
  CapabilityAction,
  ActionContext,
  ActionField,
  ActionResult,
  ProvisionArtifact,
  ArtifactKind,
  CapabilityInventory,
} from "./setup/actions.js";

// ── CLI ────────────────────────────────────────────────────────────────────
export { createCli } from "./cli/index.js";
