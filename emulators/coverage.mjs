import { readFileSync } from "node:fs";
import { shared } from "./shared.mjs";

if (process.argv.length > 3) throw new Error("Usage: pnpm qa:plan [launch.json]");
const { sites } = await import("./.shared/src/catalog.ts");
const { coverage, launches, readLaunch } = await import("../packages/engine/src/lab-coverage.vibe");
const websites = sites.map(({ id, title, category, path, apiPath }) => ({ id, title, category, path, apiPath }));
const input = process.argv[2];
const selected = input ? [readLaunch(JSON.parse(readFileSync(input, "utf8")))] : launches;
process.stdout.write(JSON.stringify({ shared, websites, ...coverage(selected) }, null, 2) + "\n");
