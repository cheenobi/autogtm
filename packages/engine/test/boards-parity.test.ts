// spec/engine/index.md, "Story: Discover open roles on a public job board"
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { expect, test } from "vitest";

const execute = promisify(execFile);
const runner = fileURLToPath(new URL("../../../emulators/board-parity.mjs", import.meta.url));

test("replays public job response contracts against a fresh loopback server without refreshing or stamping the registry", async () => {
  const { stdout } = await execute(process.execPath, [runner], { env: {}, encoding: "utf8" });
  const report: unknown = JSON.parse(stdout);
  expect(report).toMatchObject({
    credentialed: false, registryUpdated: false,
    results: ["greenhouse", "lever", "ashbyhq"].map(service => ({
      service, evidence: "offline-shape-replay", match: true, issues: [],
    })),
  });
  await expect(execute(process.execPath, [runner, "--capture-public", "unsupported"], { env: {} }))
    .rejects.toThrow("Usage: node emulators/board-parity.mjs");
}, 30000);
