export interface FastnodeConfig {
  keyId?: string;
  issuerId?: string;
  privateKeyPath?: string;
  teamId?: string;
  bundleIdentifier?: string;
  platform?: string;
}

export function resolveConfig(_overrides?: Partial<FastnodeConfig>): FastnodeConfig {
  return {
    keyId: process.env.APP_STORE_CONNECT_API_KEY_KEY_ID,
    issuerId: process.env.APP_STORE_CONNECT_API_KEY_ISSUER_ID,
    privateKeyPath: process.env.APP_STORE_CONNECT_API_KEY_KEY_FILEPATH,
    teamId: process.env.FASTLANE_TEAM_ID,
    bundleIdentifier: process.env.FASTLANE_APP_IDENTIFIER,
    platform: process.env.FASTLANE_PLATFORM_NAME,
    ..._overrides,
  };
}
