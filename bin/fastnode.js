#!/usr/bin/env node
// Entry shim for the published CLI. Loads the compiled ESM build so we don't
// need `tsx` at runtime for installed users. Keep this file in sync with
// `src/cli/index.ts` whose compiled output lives at `dist/cli/index.mjs`.

import("../dist/cli/index.mjs")
  .then(({ createCli }) => {
    createCli().parse(process.argv);
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
