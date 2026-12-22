import { defineConfig } from "tsup";

export default defineConfig({
  entry: {
    index: "src/index.ts",
    "client/index": "src/client/index.ts",
    "cert/index": "src/cert/index.ts",
    "sigh/index": "src/sigh/index.ts",
    "match/index": "src/match/index.ts",
    "produce/index": "src/produce/index.ts",
    "pilot/index": "src/pilot/index.ts",
    "deliver/index": "src/deliver/index.ts",
    "pem/index": "src/pem/index.ts",
    "gym/index": "src/gym/index.ts",
    "gradle/index": "src/gradle/index.ts",
    "playstore/index": "src/playstore/index.ts",
    "scan/index": "src/scan/index.ts",
    "snapshot/index": "src/snapshot/index.ts",
    "trainer/index": "src/trainer/index.ts",
    "precheck/index": "src/precheck/index.ts",
    "privacy/index": "src/privacy/index.ts",
    "review/index": "src/review/index.ts",
    "frameit/index": "src/frameit/index.ts",
    "xcode/index": "src/xcode/index.ts",
    "actions/index": "src/actions/index.ts",
    "lane/index": "src/lane/index.ts",
    "core/index": "src/core/index.ts",
    "cli/index": "src/cli/index.ts",
  },
  format: ["cjs", "esm"],
  dts: true,
  splitting: false,
  sourcemap: true,
  clean: true,
  treeshake: true,
  minify: false,
  platform: "node",
  target: "node20",
  noExternal: ["node-forge"],
  // Produce explicit `.mjs` (ESM) / `.cjs` (CJS) extensions so Node's
  // module resolution is unambiguous regardless of the consumer's
  // `package.json#type`. Matches the exports map in package.json.
  outExtension: ({ format }) => ({ js: format === "esm" ? ".mjs" : ".cjs" }),
});
