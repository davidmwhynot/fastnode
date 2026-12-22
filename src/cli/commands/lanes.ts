import { Command } from "commander";

export function createLanesCommand(): Command {
  return new Command("lanes")
    .description("List all lanes from Fastfile.ts")
    .action(async () => {
      const { loadFastfile } = await import("../../lane/fastfile.js");
      const { listAvailableLanes } = await import("../../lane/runner.js");

      try {
        const { path, laneCount } = await loadFastfile();
        console.log(`Loaded ${laneCount} lane(s) from ${path}\n`);

        const lanes = listAvailableLanes();
        for (const lane of lanes) {
          const platform = lane.platform ? `[${lane.platform}] ` : "";
          const visibility = lane.isPrivate ? " (private)" : "";
          const desc = lane.description ? ` — ${lane.description}` : "";
          console.log(`  ${platform}${lane.name}${visibility}${desc}`);
        }
      } catch (err) {
        console.error(err instanceof Error ? err.message : String(err));
        process.exit(1);
      }
    });
}
