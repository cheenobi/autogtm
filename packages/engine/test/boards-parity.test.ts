// spec/engine/index.md, "Story: Find open roles"
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { loadManifest, resolveManifestStatus } from "vibestack/emulate";
import { expect, test } from "vitest";

const execute = promisify(execFile);
const runner = fileURLToPath(new URL("../../../emulators/board-parity.mjs", import.meta.url));

test("replays public job response contracts against a fresh loopback server without refreshing or stamping the registry", async () => {
  const root = fileURLToPath(new URL("../../../", import.meta.url));
  const prior = loadManifest(root);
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
  expect(loadManifest(root)).toEqual(prior);
  const { entries } = resolveManifestStatus(root, prior);
  for (const [service, endpoint] of [
    ["greenhouse", "GET /v1/boards/open/jobs"],
    ["lever", "GET /v0/postings/example"],
    ["ashbyhq", "GET /posting-api/job-board/example"],
  ] as const) {
    const route = entries.find(entry => entry.service === service);
    expect(route, service + " needs a current board replay. Run pnpm exec node emulators/register.mjs then pnpm exec node emulators/verify-boards.mjs.")
      .toMatchObject({ effectiveStatus: "verified", missingFiles: [] });
    expect(route?.verifiedEndpoints).toContain(endpoint);
  }
}, 30000);
