import { existsSync } from "node:fs";
import { readFile, readdir, stat } from "node:fs/promises";
import { join, extname } from "node:path";
import { createHash } from "node:crypto";
import type { AppStoreConnectClient } from "../client/index.js";
import type { Platform, ReleaseType } from "../types/index.js";
import { loadMetadata } from "./metadata.js";
import { runUploadOperations, uploadAssetLibrary } from "./assets.js";

export { loadMetadata } from "./metadata.js";
export type { LocalizedMetadata, MetadataSet } from "./metadata.js";
export {
  ASSET_FOLDERS,
  uploadAssetLibrary,
  uploadLibraryAsset,
  resolveImageGroups,
  readImageSize,
  categoryFor,
} from "./assets.js";
export type { PlaceAssetsResult, UploadedAsset } from "./assets.js";

export interface DeliverOptions {
  client: AppStoreConnectClient;
  bundleIdentifier: string;
  appVersion?: string;
  platform?: Platform;
  ipaPath?: string;
  pkgPath?: string;
  metadataPath?: string;
  screenshotsPath?: string;
  submitForReview?: boolean;
  automaticRelease?: boolean;
  releaseType?: ReleaseType;
  skipBinaryUpload?: boolean;
  skipMetadata?: boolean;
  skipScreenshots?: boolean;
  /**
   * App Asset Library folder: `<locale>/{screenshots,previews,header,search_results}/…`.
   * Places screenshots, previews and creative assets (product page header,
   * search results) on the version. See ASSET_FOLDERS.
   */
  assetsPath?: string;
  /** Route `screenshotsPath` through the asset library instead of the deprecated screenshot sets. */
  useAssetLibrary?: boolean;
  /** Replace existing placements in each slot we upload into (fastlane's overwrite_screenshots). */
  overwriteAssets?: boolean;
  skipAssets?: boolean;
  force?: boolean;
  apiKeyId?: string;
  apiIssuerId?: string;
  apiPrivateKey?: string;
  copyright?: string;
  onOutput?: (chunk: string) => void;
}

export interface DeliverResult {
  appId: string;
  versionId: string;
  submitted: boolean;
}

export async function uploadToAppStore(options: DeliverOptions): Promise<DeliverResult> {
  const platform = options.platform ?? "IOS";

  // Find app
  const app = await options.client.apps.findByBundleId(options.bundleIdentifier);
  if (!app) throw new Error(`App not found: ${options.bundleIdentifier}`);

  // Find or create version
  const versions = await options.client.appStoreVersions.listForApp(app.id, {
    filter: { platform },
  });

  let version = versions.find(
    (v) =>
      v.attributes.appStoreState === "PREPARE_FOR_SUBMISSION" ||
      v.attributes.appStoreState === "DEVELOPER_REJECTED"
  );

  if (!version && options.appVersion) {
    version = await options.client.appStoreVersions.create({
      appId: app.id,
      versionString: options.appVersion,
      platform,
      releaseType: options.releaseType,
    });
  }

  if (!version) {
    throw new Error("No editable app store version found. Pass appVersion to create one.");
  }

  // Upload metadata
  if (!options.skipMetadata && options.metadataPath && existsSync(options.metadataPath)) {
    await uploadMetadata({
      client: options.client,
      appId: app.id,
      versionId: version.id,
      metadataPath: options.metadataPath,
    });
  }

  // Set copyright
  if (options.copyright) {
    await options.client.appStoreVersions.update(version.id, {
      copyright: options.copyright,
    });
  }

  const log = (line: string) => options.onOutput?.(`${line}\n`);

  // Upload screenshots
  if (!options.skipScreenshots && options.screenshotsPath && existsSync(options.screenshotsPath)) {
    if (options.useAssetLibrary) {
      await uploadAssetLibrary({
        client: options.client,
        appId: app.id,
        versionId: version.id,
        assetsPath: options.screenshotsPath,
        folders: {},
        rootPlacementType: "APP_SCREENSHOT",
        overwrite: options.overwriteAssets,
        log,
      });
    } else {
      await uploadScreenshots({
        client: options.client,
        versionId: version.id,
        screenshotsPath: options.screenshotsPath,
      });
    }
  }

  // Upload asset library media: screenshots, previews, header, search results
  if (!options.skipAssets && options.assetsPath && existsSync(options.assetsPath)) {
    await uploadAssetLibrary({
      client: options.client,
      appId: app.id,
      versionId: version.id,
      assetsPath: options.assetsPath,
      overwrite: options.overwriteAssets,
      log,
    });
  }

  // Upload binary
  if (!options.skipBinaryUpload) {
    const binaryPath = options.ipaPath ?? options.pkgPath;
    if (binaryPath && options.apiKeyId && options.apiIssuerId) {
      const { uploadWithAltool } = await import("../xcode/upload.js");
      await uploadWithAltool({
        filePath: binaryPath,
        apiKeyId: options.apiKeyId,
        apiIssuerId: options.apiIssuerId,
        apiPrivateKey: options.apiPrivateKey,
        onOutput: options.onOutput,
      });
    }
  }

  // Submit for review
  let submitted = false;
  if (options.submitForReview) {
    await submitForReview({
      client: options.client,
      appId: app.id,
      versionId: version.id,
    });
    submitted = true;
  }

  return { appId: app.id, versionId: version.id, submitted };
}

export async function submitForReview(options: {
  client: AppStoreConnectClient;
  appId: string;
  versionId: string;
}): Promise<void> {
  await options.client.reviewSubmissions.submitVersion(options.versionId);
}

export async function uploadMetadata(options: {
  client: AppStoreConnectClient;
  appId: string;
  versionId: string;
  metadataPath: string;
}): Promise<void> {
  const metadata = await loadMetadata(options.metadataPath);

  // Get existing localizations
  const existingLocs = await options.client.appStoreVersions.getLocalizations(options.versionId);

  for (const loc of metadata.localizations) {
    const existing = existingLocs.find((e) => e.attributes.locale === loc.locale);
    const attrs: Record<string, string | undefined> = {};
    if (loc.description) attrs.description = loc.description;
    if (loc.keywords) attrs.keywords = loc.keywords;
    if (loc.releaseNotes) attrs.whatsNew = loc.releaseNotes;
    if (loc.supportUrl) attrs.supportUrl = loc.supportUrl;
    if (loc.marketingUrl) attrs.marketingUrl = loc.marketingUrl;
    if (loc.promotionalText) attrs.promotionalText = loc.promotionalText;

    if (existing) {
      await options.client.appStoreVersions.updateLocalization(existing.id, attrs);
    } else {
      await options.client.appStoreVersions.createLocalization({
        versionId: options.versionId,
        locale: loc.locale,
        ...attrs,
      });
    }
  }

  // Update copyright
  if (metadata.copyright) {
    await options.client.appStoreVersions.update(options.versionId, {
      copyright: metadata.copyright,
    });
  }
}

/**
 * Legacy screenshot-set upload. Apple deprecated screenshot sets in ASC API
 * 4.5.1 — prefer `uploadAssetLibrary` (or `useAssetLibrary: true`).
 */
export async function uploadScreenshots(options: {
  client: AppStoreConnectClient;
  versionId: string;
  screenshotsPath: string;
}): Promise<void> {
  const localizations = await options.client.appStoreVersions.getLocalizations(options.versionId);

  for (const loc of localizations) {
    const localeDir = join(options.screenshotsPath, loc.attributes.locale);
    if (!existsSync(localeDir)) continue;

    const sets = await options.client.appScreenshots.listSetsForLocalization(loc.id);
    const files = (await readdir(localeDir)).filter((f) =>
      [".png", ".jpg", ".jpeg"].includes(extname(f).toLowerCase())
    );

    for (const file of files) {
      const filePath = join(localeDir, file);
      const fileData = await readFile(filePath);
      const checksum = createHash("md5").update(fileData).digest("hex");

      // Determine display type from filename convention
      const displayType = detectDisplayType(file);
      if (!displayType) continue;

      // Find or create screenshot set
      let set = sets.find((s) => s.attributes.screenshotDisplayType === displayType);
      if (!set) {
        set = await options.client.appScreenshots.createSet({
          localizationId: loc.id,
          screenshotDisplayType: displayType,
        });
      }

      // Reserve, upload, commit
      const reserved = await options.client.appScreenshots.reserveScreenshot({
        setId: set.id,
        fileName: file,
        fileSize: fileData.length,
      });

      await runUploadOperations(reserved.attributes.uploadOperations ?? [], fileData);

      await options.client.appScreenshots.commitScreenshot(reserved.id, {
        sourceFileChecksum: checksum,
        uploaded: true,
      });
    }
  }
}

function detectDisplayType(filename: string): string | null {
  const lower = filename.toLowerCase();
  if (lower.includes("6.7") || lower.includes("iphone_67")) return "APP_IPHONE_67";
  if (lower.includes("6.5") || lower.includes("iphone_65")) return "APP_IPHONE_65";
  if (lower.includes("5.5") || lower.includes("iphone_55")) return "APP_IPHONE_55";
  if (lower.includes("ipad_pro_3gen") || lower.includes("12.9")) return "APP_IPAD_PRO_3GEN_129";
  if (lower.includes("ipad_pro") || lower.includes("ipad")) return "APP_IPAD_PRO_129";
  return null;
}
