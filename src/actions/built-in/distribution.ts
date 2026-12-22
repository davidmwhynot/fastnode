import { registerAction } from "../index.js";
import type { AppStoreConnectClient } from "../../client/index.js";

registerAction({
  name: "upload_to_testflight",
  aliases: ["pilot", "testflight"],
  description: "Upload a build to TestFlight",
  async run(params, ctx) {
    const pilot = await import("../../pilot/index.js");

    // Upload if IPA provided
    const ipaPath = (params.ipa ?? ctx.get("IPA_OUTPUT_PATH")) as string | undefined;
    if (ipaPath && params.api_key_id) {
      const uploadResult = await pilot.uploadToTestFlight({
        ipaPath,
        apiKeyId: params.api_key_id as string,
        apiIssuerId: params.api_issuer_id as string,
        apiPrivateKey: params.api_private_key as string,
        onOutput: params.on_output as ((chunk: string) => void) | undefined,
      });
      if (!uploadResult.success) {
        throw new Error(`Upload failed: ${uploadResult.output.slice(-500)}`);
      }
    }

    // Wait for processing
    const client = params.client as AppStoreConnectClient ?? ctx.get<AppStoreConnectClient>("client");
    if (client && params.bundle_id && params.build_number) {
      const build = await pilot.waitForProcessing(client, {
        bundleId: params.bundle_id as string,
        buildNumber: String(params.build_number),
        appVersion: (params.app_version ?? "1.0") as string,
      });
      ctx.set("PILOT_BUILD_ID", build.id);

      // Distribute
      const groups = (params.groups ?? params.beta_groups) as string[] | undefined;
      if (groups && groups.length > 0) {
        await pilot.distributeToGroups({
          client,
          buildId: build.id,
          groupNames: groups,
          changelog: params.changelog as string | undefined,
        });
      }

      // Changelog
      if (params.changelog && !groups) {
        await pilot.setChangelog({
          client,
          buildId: build.id,
          changelog: params.changelog as string,
          locale: params.locale as string | undefined,
        });
      }

      return build;
    }

    return { uploaded: true };
  },
});

registerAction({
  name: "upload_to_app_store",
  aliases: ["deliver", "appstore"],
  description: "Upload metadata and binary to App Store Connect",
  async run(params, ctx) {
    const { uploadToAppStore } = await import("../../deliver/index.js");
    const client = params.client as AppStoreConnectClient ?? ctx.get<AppStoreConnectClient>("client");
    if (!client) throw new Error("deliver: client is required");
    return uploadToAppStore({
      client,
      bundleIdentifier: (params.app_identifier ?? ctx.get("APP_IDENTIFIER")) as string,
      appVersion: params.app_version as string | undefined,
      ipaPath: (params.ipa ?? ctx.get("IPA_OUTPUT_PATH")) as string | undefined,
      metadataPath: params.metadata_path as string | undefined,
      screenshotsPath: params.screenshots_path as string | undefined,
      submitForReview: params.submit_for_review as boolean | undefined,
      skipBinaryUpload: params.skip_binary_upload as boolean | undefined,
      skipMetadata: params.skip_metadata as boolean | undefined,
      skipScreenshots: params.skip_screenshots as boolean | undefined,
      force: params.force as boolean | undefined,
      apiKeyId: params.api_key_id as string | undefined,
      apiIssuerId: params.api_issuer_id as string | undefined,
      apiPrivateKey: params.api_private_key as string | undefined,
      onOutput: params.on_output as ((chunk: string) => void) | undefined,
    });
  },
});

registerAction({
  name: "produce",
  aliases: ["create_app_online"],
  description: "Register a new app on Apple Developer Portal and App Store Connect",
  async run(params, ctx) {
    const { createApp } = await import("../../produce/index.js");
    const client = params.client as AppStoreConnectClient ?? ctx.get<AppStoreConnectClient>("client");
    if (!client) throw new Error("produce: client is required");
    return createApp({
      client,
      bundleIdentifier: (params.app_identifier ?? ctx.get("APP_IDENTIFIER")) as string,
      appName: (params.app_name ?? params.name) as string,
      sku: params.sku as string | undefined,
      primaryLocale: params.primary_locale as string | undefined,
    });
  },
});
