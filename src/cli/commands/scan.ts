import { Command } from "commander";

export function createScanCommand(): Command {
  return new Command("scan")
    .description("Run unit and UI tests")
    .option("-s, --scheme <scheme>", "Xcode scheme")
    .option("-w, --workspace <path>", "Xcode workspace")
    .option("-p, --project <path>", "Xcode project")
    .option("-d, --devices <devices...>", "Simulator devices")
    .option("--test-plan <plan>", "Test plan name")
    .option("--clean", "Clean before testing")
    .option("--code-coverage", "Enable code coverage")
    .option("--retries <count>", "Number of retries", "0")
    .option("-o, --output-directory <path>", "Output directory")
    .action(async (opts) => {
      const { runTests } = await import("../../scan/index.js");

      const result = await runTests({
        scheme: opts.scheme,
        workspace: opts.workspace,
        project: opts.project,
        devices: opts.devices,
        testPlan: opts.testPlan,
        clean: opts.clean,
        codeCoverage: opts.codeCoverage,
        maxRetries: parseInt(opts.retries, 10),
        outputDirectory: opts.outputDirectory,
        onOutput: (chunk) => process.stdout.write(chunk),
      });

      console.log(`\nTests: ${result.totalTests} total, ${result.failures} failures, ${result.skipped} skipped`);
      console.log(`Duration: ${result.duration.toFixed(1)}s`);
      if (!result.success) process.exit(1);
    });
}
