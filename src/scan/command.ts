export interface TestCommandOptions {
  scheme?: string;
  workspace?: string;
  project?: string;
  destination?: string;
  devices?: string[];
  testPlan?: string;
  onlyTesting?: string[];
  skipTesting?: string[];
  configuration?: string;
  derivedDataPath?: string;
  resultBundlePath?: string;
  codeCoverage?: boolean;
  xcargs?: string;
  clean?: boolean;
  // ── Parallel testing (Fastlane scan parity) ──────────────────────────────
  /** Enable `-parallel-testing-enabled YES`. */
  parallelTesting?: boolean;
  /** Sets `-parallel-testing-worker-count`. */
  concurrentWorkers?: number;
  /** Sets `-maximum-concurrent-test-simulator-destinations`. */
  maxConcurrentSimulators?: number;
  /** Explicitly disable concurrent destinations (`-disable-concurrent-destination-testing`). */
  disableConcurrentTesting?: boolean;
  // ── Sanitizers ───────────────────────────────────────────────────────────
  addressSanitizer?: boolean;
  threadSanitizer?: boolean;
  undefinedBehaviorSanitizer?: boolean;
}

export function buildTestCommand(options: TestCommandOptions): string[] {
  const args: string[] = [];

  if (options.clean) args.push("clean");
  args.push("test");

  if (options.workspace) args.push("-workspace", options.workspace);
  else if (options.project) args.push("-project", options.project);

  if (options.scheme) args.push("-scheme", options.scheme);

  // Destination
  if (options.destination) {
    args.push("-destination", options.destination);
  } else if (options.devices && options.devices.length > 0) {
    for (const device of options.devices) {
      args.push("-destination", `platform=iOS Simulator,name=${device}`);
    }
  }

  if (options.testPlan) args.push("-testPlan", options.testPlan);
  if (options.configuration) args.push("-configuration", options.configuration);
  if (options.derivedDataPath) args.push("-derivedDataPath", options.derivedDataPath);
  if (options.resultBundlePath) args.push("-resultBundlePath", options.resultBundlePath);

  if (options.codeCoverage) args.push("-enableCodeCoverage", "YES");

  if (options.onlyTesting) {
    for (const test of options.onlyTesting) {
      args.push("-only-testing:" + test);
    }
  }
  if (options.skipTesting) {
    for (const test of options.skipTesting) {
      args.push("-skip-testing:" + test);
    }
  }

  // Parallel testing flags (xcodebuild native, not xcargs)
  if (options.parallelTesting !== undefined) {
    args.push("-parallel-testing-enabled", options.parallelTesting ? "YES" : "NO");
  }
  if (options.concurrentWorkers !== undefined) {
    args.push("-parallel-testing-worker-count", String(options.concurrentWorkers));
  }
  if (options.maxConcurrentSimulators !== undefined) {
    args.push(
      "-maximum-concurrent-test-simulator-destinations",
      String(options.maxConcurrentSimulators)
    );
  }
  if (options.disableConcurrentTesting) {
    args.push("-disable-concurrent-destination-testing");
  }

  // Runtime sanitizers
  if (options.addressSanitizer !== undefined) {
    args.push("-enableAddressSanitizer", options.addressSanitizer ? "YES" : "NO");
  }
  if (options.threadSanitizer !== undefined) {
    args.push("-enableThreadSanitizer", options.threadSanitizer ? "YES" : "NO");
  }
  if (options.undefinedBehaviorSanitizer !== undefined) {
    args.push(
      "-enableUndefinedBehaviorSanitizer",
      options.undefinedBehaviorSanitizer ? "YES" : "NO"
    );
  }

  if (options.xcargs) args.push(...options.xcargs.split(/\s+/));

  return args;
}
