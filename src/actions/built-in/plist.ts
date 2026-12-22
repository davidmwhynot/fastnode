import { registerAction } from "../index.js";
import { readFile, writeFile } from "node:fs/promises";
import * as plist from "plist";

registerAction({
  name: "get_info_plist_value",
  description: "Get a value from an Info.plist file",
  async run(params) {
    const path = params.plist_path as string;
    const key = params.key as string;
    const content = await readFile(path, "utf-8");
    const parsed = plist.parse(content) as Record<string, unknown>;
    return parsed[key];
  },
});

registerAction({
  name: "set_info_plist_value",
  description: "Set a value in an Info.plist file",
  async run(params) {
    const path = params.plist_path as string;
    const key = params.key as string;
    const value = params.value;
    const content = await readFile(path, "utf-8");
    const parsed = plist.parse(content) as Record<string, unknown>;
    parsed[key] = value;
    await writeFile(path, plist.build(parsed as any));
    return value;
  },
});

registerAction({
  name: "update_plist",
  description: "Update multiple values in a plist file",
  async run(params) {
    const path = params.plist_path as string;
    const block = params.block as Record<string, unknown> | undefined;
    const content = await readFile(path, "utf-8");
    const parsed = plist.parse(content) as Record<string, unknown>;
    if (block) Object.assign(parsed, block);
    await writeFile(path, plist.build(parsed as any));
    return parsed;
  },
});
