import { Command } from "commander";
import { writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { existsSync } from "node:fs";

export function createInitCommand(): Command {
  return new Command("init")
    .description("Create a new Fastfile.ts in the current directory")
    .option("-d, --dir <directory>", "Directory to create Fastfile in", ".")
    .action(async (opts) => {
      const { generateFastfileTemplate } = await import("../../lane/fastfile.js");

      const dir = opts.dir;
      const fastfilePath = join(dir, "Fastfile.ts");

      if (existsSync(fastfilePath)) {
        console.error(`Fastfile.ts already exists at ${fastfilePath}`);
        process.exit(1);
      }

      await mkdir(dir, { recursive: true });
      await writeFile(fastfilePath, generateFastfileTemplate());
      console.log(`Created ${fastfilePath}`);
      console.log("\nEdit the file and run lanes with: fastnode run <lane>");
    });
}
