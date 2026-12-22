import { Command } from "commander";
import { createRunCommand } from "./commands/run.js";
import { createInitCommand } from "./commands/init.js";
import { createCertCommand } from "./commands/cert.js";
import { createSighCommand } from "./commands/sigh.js";
import { createGymCommand } from "./commands/gym.js";
import { createPilotCommand } from "./commands/pilot.js";
import { createDeliverCommand } from "./commands/deliver.js";
import { createProduceCommand } from "./commands/produce.js";
import { createScanCommand } from "./commands/scan.js";
import { createMatchCommand } from "./commands/match.js";
import { createActionsCommand } from "./commands/actions.js";
import { createLanesCommand } from "./commands/lanes.js";
import { createPrivacyCommand } from "./commands/privacy.js";
import { createRejectionsCommand } from "./commands/rejections.js";
import { createAssetsCommand } from "./commands/assets.js";
import { resolveClientFromEnv } from "./options.js";

export function createCli(): Command {
  const program = new Command();

  program
    .name("fastnode")
    .description("Fastlane for Node.js — iOS & Android build automation")
    .version("0.1.0");

  program.addCommand(createRunCommand());
  program.addCommand(createInitCommand());
  program.addCommand(createCertCommand());
  program.addCommand(createSighCommand());
  program.addCommand(createGymCommand());
  program.addCommand(createPilotCommand());
  program.addCommand(createDeliverCommand());
  program.addCommand(createProduceCommand());
  program.addCommand(createScanCommand());
  program.addCommand(createMatchCommand());
  program.addCommand(createActionsCommand());
  program.addCommand(createLanesCommand());
  program.addCommand(createPrivacyCommand());
  program.addCommand(createRejectionsCommand());
  program.addCommand(createAssetsCommand());

  return program;
}

export { resolveClientFromEnv };
