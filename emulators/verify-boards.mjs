// spec/engine/index.md, "Story: Discover open roles on a public job board"
import { execFile } from "node:child_process";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { startBoardsEmulator } from "../packages/engine/src/boards-emulator.ts";
import { boardParity } from "./board-parity.mjs";

if (process.argv.length !== 2) throw new Error("Usage: node emulators/verify-boards.mjs");
const { results } = await boardParity();
if (results.length !== 3 || results.some(row => !row.match || row.evidence !== "offline-shape-replay")) {
  throw new Error("Run the board shape replay and resolve contract changes before verifying");
}
const server = await startBoardsEmulator();
try {
  for (const { service, local, capturedAt } of results) {
    const capture = "emulators/captures/" + service + "/public-jobs.json";
    const { stdout } = await promisify(execFile)("pnpm", [
      "exec", "vibestack", "emulate", "verify", "--service", service, "--capture", capture,
      "--emulator-url", server.origin, "--path", local, "--json",
    ], { cwd: resolve(import.meta.dirname, ".."), encoding: "utf8" });
    process.stdout.write(JSON.stringify({ service, capturedAt, verification: JSON.parse(stdout) }) + "\n");
  }
} finally {
  await server.close();
}
