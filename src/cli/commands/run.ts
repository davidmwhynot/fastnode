import { Command } from "commander";

export function createRunCommand(): Command {
  const cmd = new Command("run")
    .description("Execute a lane from Fastfile.ts")
    .argument("<lane>", "Lane name to execute")
    .argument("[params...]", "Key:value parameters")
    .option("-p, --platform <platform>", "Platform (ios, android)")
    .action(async (laneName: string, params: string[], opts) => {
      const { loadFastfile } = await import("../../lane/fastfile.js");
      const { runLane } = await import("../../lane/runner.js");

      // Parse key:value params
      const parameters: Record<string, unknown> = {};
      for (const p of params) {
        const [key, ...rest] = p.split(":");
        parameters[key] = rest.join(":");
      }

      // Load Fastfile
      const { path, laneCount } = await loadFastfile();
      console.log(`Loaded ${laneCount} lane(s) from ${path}`);

      // Run the lane
      const start = Date.now();
      const result = await runLane({
        lane: laneName,
        platform: opts.platform,
        parameters,
      });

      const seconds = ((Date.now() - start) / 1000).toFixed(1);
      if (result.success) {
        console.log(`\n✓ Lane '${laneName}' completed in ${seconds}s`);
      } else {
        console.error(`\n✗ Lane '${laneName}' failed after ${seconds}s`);
        if (result.error) console.error(`  ${result.error.message}`);
        process.exit(1);
      }
    });

  return cmd;
}
