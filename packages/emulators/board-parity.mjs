// spec/engine/index.md, "Story: Find open roles"
import "./shared.mjs";
import { resolve } from "node:path";
import "vibelang/register";

const parity = await import("./.shared/qa/board-parity.mjs");
export const boardCapturePath = service => "packages/emulators/.shared/" + parity.boardCapturePath(service);
export const validateBoardReplay = parity.validateBoardReplay;
export const boardParity = (args = []) =>
  parity.boardParity(args, resolve(import.meta.dirname, "../.."), "packages/emulators/board-parity.mjs");

if (import.meta.main) {
  const report = await boardParity(process.argv.slice(2));
  process.stdout.write(JSON.stringify(report, null, 2) + "\n");
  if (report.results.some(row => !row.match)) process.exitCode = 1;
}
