// spec/engine/index.md, "Story: Rehearse channel actions in the browser"
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { isAbsolute, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";

const root = resolve(import.meta.dirname, "..");
const checkout = process.env.VIBESTACK_EMULATORS_DIR;
if (!checkout || !isAbsolute(checkout)) throw new Error("Set VIBESTACK_EMULATORS_DIR to the absolute path of the trusted emulator checkout or extracted website bundle.");
const { startTwins } = await import(pathToFileURL(join(checkout, "src", "server.ts")).href);
const server = await startTwins({ port: 0 });
try {
  assert.match(server.origin, /^http:\/\/127\.0\.0\.1:\d+$/u);
  const run = "autogtm-" + randomUUID();
  const { stdout } = await promisify(execFile)(process.execPath, [
    join(root, "packages/engine/src/main.ts"), "twins", JSON.stringify({ run, browse: true }),
  ], {
    cwd: root, env: { ...process.env, VIBESTACK_TWINS_URL: server.origin }, encoding: "utf8", maxBuffer: 4_194_304,
  });
  const result = JSON.parse(stdout);
  const ids = result.sites.map(row => row.id);
  assert.equal(result.run, run);
  assert.equal(result.origin, server.origin);
  assert.equal(ids.length, new Set(ids).size);
  for (const name of ["linkedin", "gmail", "craigslist"]) assert.ok(ids.includes(name), "Missing " + name);
  assert.deepEqual(result.verified, ids);
  assert.deepEqual(result.readOnly.map(row => row.id), ["craigslist"]);
  assert.ok(result.readOnly[0].prompt.includes("read-only research"));
  assert.deepEqual(result.tasks.map(row => row.id), ids.filter(id => id !== "craigslist"));
  for (const item of [...result.tasks, ...result.readOnly]) {
    assert.equal(new URL(item.url).origin, server.origin);
  }
  const localTasks = new Map([
    ["tiktok", "Play Night sky in 15 seconds, then pause it."],
    ["spotify", "Add Moonlit Avenue to a playlist named Late night."],
    ["google", "Open the Lantern Observatory visitor information result."],
  ]);
  for (const item of result.tasks) {
    assert.equal(item.completed, false);
    const localOnly = localTasks.get(item.id) === item.instruction;
    assert.equal(item.requiresConfirmation, !localOnly, item.id + " confirmation policy changed");
    assert.equal(item.prompt.includes("Ask the user for approval before the final action."), !localOnly);
  }
  process.stdout.write(JSON.stringify({
    scope: "Fresh isolated practice websites. Browser search, persisted query, reset, confirmation prompts and the read-only Craigslist route. No external delivery or provider parity.",
    sites: ids.length, verified: result.verified, tasks: result.tasks.length, readOnly: ["craigslist"],
  }, null, 2) + "\n");
} finally {
  await server.close();
}
