import { registerAction } from "../index.js";
import type { AppStoreConnectClient } from "../../client/index.js";
import type { CertificateType, ProfileType } from "../../types/index.js";

registerAction({
  name: "cert",
  aliases: ["get_certificates", "create_certificate"],
  description: "Create or fetch code signing certificates",
  async run(params, ctx) {
    const { createCertificate } = await import("../../cert/cert.js");
    const client = params.client as AppStoreConnectClient ?? ctx.get<AppStoreConnectClient>("client");
    if (!client) throw new Error("cert: client is required (pass as param or set in context)");
    const result = await createCertificate({
      client,
      type: params.type as CertificateType | undefined,
      development: params.development as boolean | undefined,
      force: params.force as boolean | undefined,
      outputDir: params.output_path as string | undefined,
      keychainPath: params.keychain_path as string | undefined,
      keychainPassword: params.keychain_password as string | undefined,
      platform: params.platform as "ios" | "macos" | undefined,
    });
    ctx.set("CER_CERTIFICATE_ID", result.certificate.id);
    ctx.set("CER_FILE_PATH", result.certPath);
    return result;
  },
});

registerAction({
  name: "sigh",
  aliases: ["get_provisioning_profile", "get_profiles"],
  description: "Create or fetch provisioning profiles",
  async run(params, ctx) {
    const { createProfile } = await import("../../sigh/index.js");
    const client = params.client as AppStoreConnectClient ?? ctx.get<AppStoreConnectClient>("client");
    if (!client) throw new Error("sigh: client is required");
    const result = await createProfile({
      client,
      bundleIdentifier: (params.app_identifier ?? params.bundle_identifier ?? ctx.get("APP_IDENTIFIER")) as string,
      profileType: params.profile_type as ProfileType | undefined,
      profileName: params.provisioning_name as string | undefined,
      force: params.force as boolean | undefined,
      outputDir: params.output_path as string | undefined,
      platform: params.platform as any,
      development: params.development as boolean | undefined,
      adhoc: params.adhoc as boolean | undefined,
    });
    ctx.set("SIGH_PROFILE_PATH", result.filePath);
    ctx.set("SIGH_PROFILE_TYPE", result.profile.attributes.profileType);
    ctx.set("SIGH_UUID", result.uuid);
    ctx.set("SIGH_NAME", result.name);
    return result;
  },
});

registerAction({
  name: "match",
  aliases: ["sync_code_signing"],
  description: "Sync certificates and profiles using match",
  async run(params, ctx) {
    const { syncSigningAssets } = await import("../../match/index.js");
    const client = params.client as AppStoreConnectClient ?? ctx.get<AppStoreConnectClient>("client");
    if (!client) throw new Error("match: client is required");
    return syncSigningAssets({
      client,
      type: (params.type ?? "appstore") as any,
      appIdentifiers: (params.app_identifier ? [params.app_identifier] : params.app_identifiers ?? []) as string[],
      storageMode: (params.storage_mode ?? "git") as any,
      gitUrl: params.git_url as string | undefined,
      gitBranch: params.git_branch as string | undefined,
      password: params.password as string | undefined,
      readonly: params.readonly as boolean | undefined,
      force: params.force as boolean | undefined,
      platform: params.platform as any,
    });
  },
});

registerAction({
  name: "pem",
  aliases: ["get_push_certificate"],
  description: "Create push notification certificates",
  async run(params, ctx) {
    const { createPushCertificate } = await import("../../pem/index.js");
    const client = params.client as AppStoreConnectClient ?? ctx.get<AppStoreConnectClient>("client");
    if (!client) throw new Error("pem: client is required");
    return createPushCertificate({
      client,
      bundleIdentifier: (params.app_identifier ?? ctx.get("APP_IDENTIFIER")) as string,
      development: params.development as boolean | undefined,
      outputDir: params.output_path as string | undefined,
      p12Password: params.p12_password as string | undefined,
      force: params.force as boolean | undefined,
    });
  },
});
