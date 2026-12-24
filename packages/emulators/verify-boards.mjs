// spec/engine/index.md, "Story: Find openings"
import { execFile } from "node:child_process";
import { resolve } from "node:path";
import { promisify } from "node:util";
import "vibelang/register";
import { boardCapturePath, boardParity } from "./board-parity.mjs";
import { copyRegistry } from "./shared.mjs";

const { startBoardsEmulator } = await import("./.shared/emulators/gtm/api/boards-emulator.vibe");

if (process.argv.length !== 2) throw new Error("Usage: node packages/emulators/verify-boards.mjs");
const { results } = await boardParity();
if (results.length !== 3 || results.some(row => !row.match || row.evidence !== "offline-shape-replay")) {
  throw new Error("Run the board shape replay and resolve contract changes before verifying");
}
const server = await startBoardsEmulator();
try {
  for (const { service, local, capturedAt } of results) {
    const capture = boardCapturePath(service);
    const { stdout } = await promisify(execFile)("pnpm", [
      "exec", "vibestack", "emulate", "verify", "--manifest", "packages/emulators/manifest.json", "--service", service, "--capture", capture,
      "--emulator-url", server.origin, "--path", local, "--json",
    ], { cwd: resolve(import.meta.dirname, "../.."), encoding: "utf8" });
    process.stdout.write(JSON.stringify({ service, capturedAt, verification: JSON.parse(stdout) }) + "\n");
  }
  copyRegistry();
} finally {
  await server.close();
}
