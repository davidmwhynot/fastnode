# @sitepong/fastnode

A Node.js/TypeScript toolkit for iOS & Android build automation, code signing,
and App Store / TestFlight distribution. Inspired by Fastlane, rewritten in
TypeScript with no Ruby dependency.

## Install

```bash
npm install @sitepong/fastnode
```

## Quick start

### As a library

```ts
import { AppStoreConnectClient } from "@sitepong/fastnode/client";
import { createCertificate } from "@sitepong/fastnode/cert";

const client = new AppStoreConnectClient({
  keyId: process.env.APP_STORE_CONNECT_API_KEY_ID!,
  issuerId: process.env.APP_STORE_CONNECT_API_KEY_ISSUER_ID!,
  privateKey: process.env.APP_STORE_CONNECT_API_KEY!,
});

const cert = await createCertificate({
  client,
  type: "IOS_DISTRIBUTION",
  outputDir: "./certs",
});

console.log("Issued cert:", cert.certificate.id);
```

### CLI

```bash
npx @sitepong/fastnode --help
npx @sitepong/fastnode cert --development
npx @sitepong/fastnode sigh --bundle-id com.example.app
```

## Modules

Each module can be imported separately:

| Module | Purpose |
|---|---|
| `@sitepong/fastnode/client` | App Store Connect REST client (JWT) + Apple Developer Portal client (session) |
| `@sitepong/fastnode/cert` | Create, list, revoke signing certificates |
| `@sitepong/fastnode/sigh` | Create and download provisioning profiles |
| `@sitepong/fastnode/match` | Sync certs + profiles across machines via git/S3/local storage |
| `@sitepong/fastnode/produce` | Create App Store Connect apps and bundle IDs, manage capabilities |
| `@sitepong/fastnode/pilot` | Upload builds to TestFlight, manage beta groups, set changelog |
| `@sitepong/fastnode/deliver` | Upload metadata, screenshots, previews, product page headers and search results assets (App Asset Library), submit to App Review |
| `@sitepong/fastnode/review` | Read App Review's Resolution Center: rejection reasons and messages |
| `@sitepong/fastnode/pem` | Create APNS push notification certificates |
| `@sitepong/fastnode/gym` | Build and archive iOS apps via xcodebuild |
| `@sitepong/fastnode/scan` | Run tests via xcodebuild, parse xcresult |
| `@sitepong/fastnode/snapshot` | Capture localized screenshots across devices |
| `@sitepong/fastnode/trainer` | Parse `.xcresult` / `.plist` test output → JUnit XML |
| `@sitepong/fastnode/precheck` | Static-analyze App Store metadata against review rules |
| `@sitepong/fastnode/frameit` | Composite screenshots into device frames |

## App Store assets (App Asset Library)

App Store Connect API 4.5.1 replaced screenshot and preview sets with one
asset library per app. Images and videos are uploaded once, then *placed* on
App Store version localizations. The same library carries the iOS 27 creative
assets: the product page header and the search results asset.

```
assets/
  en-US/
    screenshots/01-home.png              APP_SCREENSHOT, group picked from the image size
    screenshots/IPHONE_DUO/01-home.png   APP_SCREENSHOT in an explicit placement group
    previews/<PLACEMENT_GROUP>/demo.mp4  APP_PREVIEW (videos go in a group folder)
    header/hero.png                      PRODUCT_PAGE_HEADER_ASSET (21:9 3840×1646, or 16:9 5244×2950)
    search_results/card.png              APP_STORE_SEARCH_RESULTS_ASSET (3:2 or 16:9)
```

```bash
npx @sitepong/fastnode assets specs                       # placement groups + accepted sizes, from Apple
npx @sitepong/fastnode deliver -a com.example.app --assets-path ./assets --skip-binary-upload
npx @sitepong/fastnode deliver -a com.example.app --screenshots-path ./screenshots --asset-library --overwrite-assets
npx @sitepong/fastnode assets list -a com.example.app
```

- Placement groups and sizes come from `/v1/appAssetLibraryRefData`, never a
  hard-coded table, so new devices (e.g. `IPHONE_DUO`) work without a release.
- A file is uploaded once per content hash and reused across locales and
  later runs. `--overwrite-assets` makes the folder the source of truth for
  each slot it fills; without it, new placements are added beside existing ones.
- Apple's per-group limits are enforced before upload (10 screenshots,
  3 previews, 1 header per group for versions).
- `--screenshots-path` without `--asset-library` still uses the deprecated
  screenshot sets.
- Assets can be submitted for review on their own:
  `client.reviewSubmissionItems.create({ reviewSubmissionId, appAssetLibraryImageId })`.

As a library: `uploadAssetLibrary({ client, appId, versionId, assetsPath })`
from `@sitepong/fastnode/deliver`, or the raw resources
`client.appAssetLibraries`, `appAssetLibraryImages`, `appAssetLibraryVideos`
and `appAssetLibraryPlacements`.

## App Review feedback

The public API has no Resolution Center, so `fastnode rejections` reads it
through an Apple ID session, the way Spaceship does:

```bash
FASTNODE_USER=you@example.com npx @sitepong/fastnode rejections --app-id 1234567890
npx @sitepong/fastnode rejections --app-id 1234567890 --all --json
```

You sign in once: the Apple ID session (never the password) is saved to
`~/.fastnode/sessions` (0600; override with `FASTNODE_SESSION_DIR`), and later
`rejections` and `privacy` runs on the same Apple ID reuse it until Apple
expires it, with no password or 2FA prompt. `--fresh-login` forces a new
sign-in.

It prints each submission waiting on you (`UNRESOLVED_ISSUES`), the guideline
reasons App Review attached, and the message text. `--all` includes resolved
submissions too. From code: `getReviewFeedback(session, appId)` in
`@sitepong/fastnode/review`.

## Apple sign-in & one-click setup

`fastnode` ships a complete "sign in with your Apple Developer Apple ID
and provision everything" flow built on top of the same SIRP+2FA login
fastlane's `spaceship` uses. Given an email + password and a 2FA code,
it produces a fully-populated credential set without ever touching the
Apple Developer Portal UI.

### Resumable login (HTTP-friendly 2FA)

```ts
import {
  beginLogin,
  submitTwoFactorCode,
  requestSmsCode,
} from "@sitepong/fastnode/client";

// Step 1: SIRP. Returns either a logged-in session or a pending state
// describing the 2FA challenge.
const result = await beginLogin({ email, password });

if (result.kind === "logged_in") {
  // No 2FA on this account — go straight to provisioning
  console.log("Logged in:", result.session.userEmail);
} else {
  // Prompt the user for the 6-digit code Apple pushed to their device
  // (or call requestSmsCode() to fall back to SMS)
  const session = await submitTwoFactorCode({
    pending: result.pending,
    code: "123456",
    source: "device", // or "phone" if the user opted into SMS
  });
}
```

`beginLogin` and `submitTwoFactorCode` are split so the 2FA prompt can
be served by an HTTP request loop (e.g. a wizard in a web app), not
just an interactive CLI. The legacy `loginWithAppleId(...)` is still
available for one-shot CLI use.

### One-click orchestration

```ts
import {
  oneClickListTeams,
  oneClickInventory,
  oneClickSetup,
} from "@sitepong/fastnode";

// 1. List developer-portal teams (the alphanumeric teamIds, e.g. "ABCDE12345")
const teams = await oneClickListTeams(session);

// 2. Inspect the team's current state — bundle ids, dist cert capacity,
// existing push certs, profiles. Used to pre-populate UI / detect the
// 3-distribution-cert limit before trying to provision.
const inventory = await oneClickInventory(session, teams[0].teamId);

// 3. Provision everything in one call
const result = await oneClickSetup({
  session,
  teamId: teams[0].teamId,
  bundleIdentifier: "com.example.myapp",
  appName: "My App",
  options: {
    generateApnsAuthKey: true,    // .p8 APNs auth key (modern push)
    generateAscApiKey: true,      // .p8 ASC API key (TestFlight uploads)
    enableSignInWithApple: true,  // bundle capability via REST API
    enablePushNotifications: true,
    revokeCertIds: [],            // dist cert ids to revoke first
  },
  onProgress: (event) => {
    // structured step events for live UI feedback
    if (event.type === "step_done") console.log("✓", event.label);
  },
});

console.log({
  bundleId: result.bundle_identifier,
  ascKeyId: result.asc_key_id,           // e.g. "MRA2DX6Y6W"
  ascIssuerId: result.asc_issuer_id,     // e.g. "cfadaf94-44ca-4c2c-..."
  ascP8: result.asc_api_key_base64,      // base64 .p8 PEM
  distP12: result.dist_cert_base64,      // base64 PKCS#12
  certPwd: result.cert_password,
  profile: result.provisioning_profile_base64,
  apnsKey: result.additional_certs.find(c => c.cert_type === "apns_key"),
});
```

Under the hood `oneClickSetup` runs:

1. Initialize the developer-portal CSRF context
2. (Optional) revoke the user's existing distribution cert(s) — Apple
   caps a team at 3 active distribution certs and 1 per user
3. Create or reuse the bundle id
4. Generate an RSA CSR + create a fresh distribution certificate, bundle
   it with the private key into a PKCS#12 (.p12) using `node-forge`
5. Create an App Store provisioning profile, picking a non-colliding
   date-stamped name (e.g. `My App App Store 2026-04-14`, `… (1)`, `… (2)`
   if the same day collides)
6. (Optional) create an APNs Authentication Key (.p8) via the developer
   portal's `account/auth/key/v2/create` endpoint and download the PEM
   immediately via `account/auth/key/download`
7. (Optional) create an App Store Connect API key (.p8) via the iris
   admin API at `iris/v1/apiKeys`, then download the .p8 + issuer id via
   the JSON-API sparse fieldset trick (`?fields[apiKeys]=privateKey&include=provider`)
   reverse-engineered from `@expo/apple-utils`
8. (Optional) flip Push Notifications and Sign in with Apple capabilities
   on the bundle id via the JWT-authenticated REST API (the legacy portal
   capability endpoint Apple removed)

Failures at any optional step are converted into structured warnings
rather than halting the orchestration, so the credential is always
saved with whatever could be obtained.

### `PortalClient` and `IrisClient`

Two lower-level clients are exported alongside the high-level orchestrator
for direct use:

```ts
import { PortalClient, IrisClient } from "@sitepong/fastnode/client";

// Apple Developer Portal — session-cookie auth, used by the legacy
// account/* endpoints (bundle ids, certs, profiles, devices, key
// management for service-tied auth keys like APNs / DeviceCheck).
const portal = new PortalClient(session, "ABCDE12345");
await portal.init();
const apnsKey = await portal.createApnsAuthKey("My App APNs");
console.log(apnsKey.pem); // -----BEGIN PRIVATE KEY-----...

// App Store Connect iris admin API — same session cookies, used for
// the modern PUBLIC_API (App Store Connect) keys that show up under
// "Users and Access > Integrations > Keys".
const iris = new IrisClient(session);
const ascKey = await iris.createApiKey({
  nickname: "My App SitePong",
  roles: ["APP_MANAGER"],
  allAppsVisible: true,
  keyType: "PUBLIC_API",
});
const downloaded = await iris.fetchApiKeyPrivateKey(ascKey.id);
console.log(downloaded?.pem, downloaded?.issuerId);
```

Both clients deliberately stay close to the wire format — they do not
hide the JSON-API envelope or Apple's per-section CSRF quirks. The
high-level `oneClickSetup` is where the ergonomics live.

## Environment

The library pulls App Store Connect credentials from:

- `APP_STORE_CONNECT_API_KEY_ID` — the 10-character key ID
- `APP_STORE_CONNECT_API_KEY_ISSUER_ID` — the issuer UUID (omit for individual keys)
- `APP_STORE_CONNECT_API_KEY` — the `-----BEGIN PRIVATE KEY-----` PEM contents

## Requirements

- Node.js ≥ 20
- macOS for Xcode-driven operations (`gym`, `scan`, `snapshot`, `trainer`)
- `xcodebuild`, `security`, and `codesign` on PATH for code-signing flows

## License

MIT
