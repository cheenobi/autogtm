import assert from "node:assert/strict";
import { chmodSync, copyFileSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { coverage, launches } from "../packages/engine/src/lab-coverage.ts";
import { Workspace } from "../packages/engine/src/engine.ts";
import { work } from "../packages/engine/src/worker.ts";

if (!import.meta.main || process.argv.length !== 2) throw new Error("Usage: pnpm qa:workers");
const home = mkdtempSync(join(tmpdir(), "autogtm-workers-"));
const workspace = new Workspace(":memory:");
try {
  const binaries = ["codex", "claude"];
  symlinkSync(process.execPath, join(home, "node"));
  for (const name of binaries) {
    const command = join(home, name);
    copyFileSync(new URL("./agent-fixture.mjs", import.meta.url), command);
    chmodSync(command, 0o700);
  }
  process.env.PATH = home;
  process.env.HOME = home;
  process.env.TMPDIR = home;
  process.env.AUTOGTM_CODEX = join(home, "codex");
  delete process.env.CODEX_HOME;
  delete process.env.CLAUDE_CONFIG_DIR;
  const run = (id, agent, input) => work(workspace, id, { agent, shareBriefAndEvidence: true, ...input });
  const sample = { ...launches[2].brief, id: "test-failures" };
  workspace.create({ brief: sample });
  for (const agent of binaries) {
    for (const model of ["malformed", "unsupported"]) {
      const [result] = await run(sample.id, agent, { model, taskId: "evidence" });
      assert.equal(result.report.status, "blocked");
      assert.match(result.report.gaps[0], model === "malformed" ? /invalid report/ : /exact URL/);
    }
  }
  const results = [];
  for (const launch of launches) {
    const { product, tasks } = workspace.create(launch);
    const id = product.brief.id;
    const turns = Math.min(tasks, product.limits.turns);
    assert.equal(turns, tasks, id + " needs multiple simulated days");
    const first = await run(id, "codex", { turns: 1 });
    assert.equal(first[0].report.status, "ready");
    const rest = await run(id, "claude", { parallel: 3, turns: turns - 1 });
    assert.equal(rest.length + first.length, tasks);
    const rows = workspace.run(id, "plan");
    for (const row of rows) {
      assert.equal(row.status, "ready", row.id);
      assert.deepEqual(row.report.deliverables.map(output => output.name), row.deliverables);
      assert.ok(row.provenance.length && row.provenance.every(item => item.supported && item.origin === "supplied"));
    }
    const tables = workspace.tables(id);
    assert.equal(tables.actions.list().length, 0);
    results.push({ id, tasks, outputs: rows.reduce((sum, row) => sum + row.report.deliverables.length, 0), actions: 0 });
  }
  const { summary } = coverage();
  assert.equal(results.reduce((sum, row) => sum + row.outputs, 0), summary.outputs);
  process.stdout.write(JSON.stringify({ synthetic: true, agents: binaries, refused: 4, results, summary }) + "\n");
} finally {
  workspace.close();
  rmSync(home, { recursive: true, force: true });
}
