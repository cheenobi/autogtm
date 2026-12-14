import { readFileSync } from "node:fs";
import { coverage, launches, readLaunch } from "../packages/engine/src/lab-coverage.vibe";

if (process.argv.length > 3) throw new Error("Usage: pnpm qa:plan [launch.json]");
const input = process.argv[2];
const selected = input ? [readLaunch(JSON.parse(readFileSync(input, "utf8")))] : launches;
process.stdout.write(JSON.stringify(coverage(selected), null, 2) + "\n");
