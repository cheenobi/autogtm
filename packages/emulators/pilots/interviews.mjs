// spec/engine/index.md, "Story: Research markets"
// spec/engine/index.md, "Test a problem hypothesis with independent teams"
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { Workspace } from "../../engine/src/engine.vibe";
import { fingerprint } from "../../engine/src/ledger.vibe";

const execute = promisify(execFile);
const main = fileURLToPath(new URL("../../engine/src/main.vibe", import.meta.url));
const register = import.meta.resolve("vibelang/register");
const example = name => JSON.parse(readFileSync(new URL("../../engine/fixtures/launch/" + name + ".json", import.meta.url), "utf8"));
const plan = example("problem-study");
const { productId, protocol, simulated } = plan;
const scope = { productId, protocol, simulated };
const home = mkdtempSync(join(tmpdir(), "study-rehearsal-"));
const db = join(home, "simulation.sqlite");
const input = join(home, "private.json");
const env = { HOME: home, TMPDIR: home, TZ: "UTC", PATH: process.env.PATH, LANG: "C.UTF-8", NODE_COMPILE_CACHE: join(home, "modules") };

async function call(body) {
  writeFileSync(input, JSON.stringify(body), { mode: 0o600, flag: "wx" });
  try {
    const args = ["--import", register, main, "--db", db, "problem-study", productId, "@" + input];
    const { stdout } = await execute(process.execPath, args, { cwd: home, env, timeout: 90000 });
    const result = JSON.parse(stdout);
    assert.equal(result.simulated, true);
    assert.equal(result.outreachPermission, false);
    assert.equal(result.providerRequests, 0);
    return result;
  } finally {
    rmSync(input, { force: true });
  }
}

async function refusal(body) {
  await assert.rejects(call(body), error => error.code === 1 && error.stdout === "" && /Answer held/.test(error.stderr));
}

async function record(body) {
  const prepared = await call(body);
  assert.equal(prepared.op, "preview");
  assert.equal(prepared.change, body.op);
  const saved = await call({ ...body, preview: prepared.preview, reviewer: "study-owner" });
  assert.equal(saved.op, "recorded");
  return saved.recordedAt;
}

const w = new Workspace(db);
try {
  const { brief } = example("product");
  const limits = { armed: false, turns: 0, sends: 0, perTask: 0, daily: 0, monthly: 0 };
  w.create({ brief, limits });
  w.run(productId, "advance", { milliseconds: 0 });
  const began = await record(plan);
  const slots = plan.groups.flatMap(group => group.teams);
  const answer = (index, result, proof = index) => ({ ...scope, op: "answer", team: slots[index],
    observedAt: w.now(), result, proof: fingerprint(["fictional observation", proof]),
    deidentified: true, firstParty: true, researchAuthorized: true });
  const report = () => call({ ...scope, op: "report" });
  assert.equal(w.now(), began);
  await refusal(answer(0, "one-off"));
  w.run(productId, "advance", { milliseconds: 3_600_000 });
  const results = ["recurring-workaround", "recurring-workaround", "no-example", "recurring-workaround", "recurring", "unclear"];
  for (const i of [0, 1, 3, 4]) await record(answer(i, results[i]));
  await refusal(answer(2, "recurring-workaround", 3));
  const incomplete = await report();
  assert.deepEqual(incomplete.groups.map(row => row.finding), ["collect", "collect"]);
  for (const i of [2, 5]) await record(answer(i, results[i]));
  const audit = w.store.verify();
  const completed = await report();
  assert.deepEqual(await report(), completed);
  assert.deepEqual(w.store.verify(), audit);
  assert.deepEqual(completed.groups.map(row => row.finding), ["test-prototype", "unresolved"]);
  assert.doesNotMatch(JSON.stringify(completed), /[a-f0-9]{64}/u);
  await record({ ...scope, op: "withdraw", team: slots[0] });
  const revised = await report();
  assert.deepEqual(revised.groups.map(row => row.finding), ["hold", "unresolved"]);
  assert.equal("answered" in revised.groups[0], false);
  assert.equal(w.tables(productId).actions.list().length, 0);
  assert.equal(w.tables(productId).contacts.list().length, 0);
  process.stdout.write(JSON.stringify({
    simulation: true, source: "fictional interviews", early: incomplete.groups.map(row => row.finding),
    completed: completed.groups.map(({ next, ...row }) => {
      assert.ok(next);
      return row;
    }),
    withdrawn: revised.groups.map(row => row.finding),
    prePlanRejected: true, duplicateProofRejected: true, outreachPermission: false, contacts: 0, sends: 0,
  }) + "\n");
} finally {
  w.close();
  rmSync(home, { recursive: true, force: true });
}
