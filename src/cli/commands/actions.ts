import { Command } from "commander";

export function createActionsCommand(): Command {
  return new Command("actions")
    .description("List all available actions")
    .action(async () => {
      const { listActions, ensureActionsRegistered } = await import("../../actions/index.js");
      await ensureActionsRegistered();

      const actions = listActions();
      console.log(`\n${actions.length} actions available:\n`);

      for (const action of actions.sort((a, b) => a.name.localeCompare(b.name))) {
        const aliases = action.aliases?.length ? ` (aliases: ${action.aliases.join(", ")})` : "";
        console.log(`  ${action.name}${aliases}`);
        console.log(`    ${action.description}`);
      }
    });
}
