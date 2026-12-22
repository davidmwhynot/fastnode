import { registerAction } from "../index.js";

registerAction({
  name: "run_tests",
  aliases: ["scan"],
  description: "Run unit and UI tests using xcodebuild",
  async run(params, ctx) {
    const { runTests } = await import("../../scan/index.js");
    const result = await runTests({
      scheme: (params.scheme ?? ctx.get("SCHEME")) as string | undefined,
      workspace: params.workspace as string | undefined,
      project: params.project as string | undefined,
      devices: params.devices as string[] | undefined,
      testPlan: params.test_plan as string | undefined,
      onlyTesting: params.only_testing as string[] | undefined,
      skipTesting: params.skip_testing as string[] | undefined,
      configuration: params.configuration as string | undefined,
      outputDirectory: params.output_directory as string | undefined,
      clean: params.clean as boolean | undefined,
      codeCoverage: params.code_coverage as boolean | undefined,
      maxRetries: params.number_of_retries as number | undefined,
      xcargs: params.xcargs as string | undefined,
      onOutput: params.on_output as ((chunk: string) => void) | undefined,
    });
    ctx.set("SCAN_GENERATED_REPORT", result.reportPaths[0]);
    return result;
  },
});

registerAction({
  name: "capture_ios_screenshots",
  aliases: ["snapshot", "capture_screenshots"],
  description: "Capture screenshots using iOS simulators",
  async run(params, ctx) {
    const { captureScreenshots } = await import("../../snapshot/index.js");
    return captureScreenshots({
      scheme: (params.scheme ?? ctx.get("SCHEME")) as string | undefined,
      workspace: params.workspace as string | undefined,
      project: params.project as string | undefined,
      devices: (params.devices ?? []) as string[],
      languages: (params.languages ?? ["en-US"]) as string[],
      outputDirectory: params.output_directory as string | undefined,
      clearPreviousScreenshots: params.clear_previous_screenshots as boolean | undefined,
      concurrent: params.concurrent as boolean | undefined,
      numberOfRetries: params.number_of_retries as number | undefined,
      onOutput: params.on_output as ((chunk: string) => void) | undefined,
    });
  },
});

registerAction({
  name: "trainer",
  aliases: ["parse_test_results"],
  description: "Parse test results and generate JUnit XML",
  async run(params) {
    const { parseTestResults } = await import("../../trainer/index.js");
    return parseTestResults({
      path: params.path as string | undefined,
      outputDirectory: params.output_directory as string | undefined,
      outputFilename: params.output_filename as string | undefined,
      failBuildOnError: params.fail_build as boolean | undefined,
    });
  },
});

registerAction({
  name: "precheck",
  aliases: ["check_app_store_metadata"],
  description: "Validate app metadata against App Store review guidelines",
  async run(params, ctx) {
    const { validateMetadata } = await import("../../precheck/index.js");
    const { AppStoreConnectClient } = await import("../../client/index.js");
    const client = params.client as InstanceType<typeof AppStoreConnectClient> ?? ctx.get("client");
    if (!client) throw new Error("precheck: client is required");
    return validateMetadata({
      client: client as any,
      bundleIdentifier: (params.app_identifier ?? ctx.get("APP_IDENTIFIER")) as string,
    });
  },
});

registerAction({
  name: "frame_screenshots",
  aliases: ["frameit"],
  description: "Frame screenshots with device bezels",
  async run(params) {
    const { frameScreenshots } = await import("../../frameit/index.js");
    return frameScreenshots({
      screenshotsPath: params.path as string,
      outputPath: params.output_path as string | undefined,
      whiteBackground: params.white as boolean | undefined,
    });
  },
});
