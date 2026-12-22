import { readFile } from "node:fs/promises";
import { AppStoreConnectClient } from "../client/index.js";
import type { AppStoreConnectConfig } from "../client/types.js";

export async function resolveClientFromEnv(): Promise<AppStoreConnectClient> {
  const keyId = process.env.APP_STORE_CONNECT_API_KEY_KEY_ID;
  const issuerId = process.env.APP_STORE_CONNECT_API_KEY_ISSUER_ID;
  const keyPath = process.env.APP_STORE_CONNECT_API_KEY_KEY_FILEPATH;
  const keyContent = process.env.APP_STORE_CONNECT_API_KEY_KEY;

  if (!keyId || !issuerId) {
    throw new Error(
      "Missing App Store Connect API credentials. Set these environment variables:\n" +
      "  APP_STORE_CONNECT_API_KEY_KEY_ID\n" +
      "  APP_STORE_CONNECT_API_KEY_ISSUER_ID\n" +
      "  APP_STORE_CONNECT_API_KEY_KEY_FILEPATH (or APP_STORE_CONNECT_API_KEY_KEY)"
    );
  }

  let privateKey: string;
  if (keyContent) {
    privateKey = keyContent;
  } else if (keyPath) {
    privateKey = await readFile(keyPath, "utf-8");
  } else {
    throw new Error(
      "Missing API private key. Set APP_STORE_CONNECT_API_KEY_KEY_FILEPATH or APP_STORE_CONNECT_API_KEY_KEY"
    );
  }

  const config: AppStoreConnectConfig = {
    keyId,
    issuerId,
    privateKey,
    enterprise: process.env.APP_STORE_CONNECT_API_KEY_IN_HOUSE === "true",
  };

  return new AppStoreConnectClient(config);
}

export function getAppIdentifier(): string {
  const id = process.env.APP_IDENTIFIER ?? process.env.FASTLANE_APP_IDENTIFIER;
  if (!id) throw new Error("Missing APP_IDENTIFIER environment variable");
  return id;
}
