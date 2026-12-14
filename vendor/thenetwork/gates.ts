import { Block } from "./scripts/sim/gate.ts";
import { marketingBlock } from "./scripts/sim/marketing.ts";

const block = new Block("marketing", !process.argv.includes("--json"));
await marketingBlock(block, { quick: process.argv.includes("--quick") });
const ok = block.gates.length > 0 && block.gates.every(gate => gate.pass || !gate.blocking);
if (process.argv.includes("--json")) process.stdout.write(JSON.stringify({ ok, gates: block.gates }) + "\n");
if (!ok) process.exitCode = 1;
