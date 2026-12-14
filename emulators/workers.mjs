import assert from "node:assert/strict";
import { chmodSync, copyFileSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { coverage, launches } from "../packages/engine/src/lab-coverage.ts";
import { agentUsage } from "../packages/engine/src/agent-budget.ts";
import { fingerprint } from "../packages/engine/src/ledger.ts";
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
  const create = (launch, billing = "subscription") => {
    const created = workspace.create(launch);
    const { brief, limits } = created.product;
    const agentBudget = { billing, dailyTokenCap: 20 * created.tasks, dailyCostCapMicros: billing === "metered" ? 500 : 1 };
    workspace.run(brief.id, "limits", { ...limits, agentBudget });
    return created;
  };
  const run = (id, agent, input) => work(workspace, id, { agent, shareBriefAndEvidence: true,
    estimatedTokens: 20, estimatedCostMicros: 0, subscriptionConfirmed: true, ...input });
  for (const agent of binaries) {
    for (const model of ["malformed", "unsupported", "missing", "metered"]) {
      const id = "test-" + agent + "-" + model;
      const metered = model === "metered";
      create({ brief: { ...launches[2].brief, id } }, metered ? "metered" : "subscription");
      const [result] = metered ? await work(workspace, id, { agent, model, taskId: "evidence", shareBriefAndEvidence: true,
        estimatedTokens: 20, estimatedCostMicros: 500 }) : await run(id, agent, { model, taskId: "evidence" });
      if (!metered) {
        assert.equal(result.report.status, "blocked");
        assert.match(result.report.gaps[0], model === "unsupported" ? /exact URL/ : /invalid usage or results/);
      }
      if (metered || model === "missing") {
        assert.equal(result.usage.held, true);
        assert.equal(agentUsage(workspace, id).actualCostMicros, null);
        await assert.rejects(run(id, agent, { taskId: "evidence" }), /agent-usage/);
        if (metered) {
          assert.equal(result.report.status, "ready");
          const receipt = { id: result.usage.id, proof: fingerprint(["synthetic", id]), reviewer: "fixture",
            actualTokens: 20, actualCostMicros: 250 };
          assert.equal(agentUsage(workspace, id, receipt).replay, false);
          assert.equal(agentUsage(workspace, id, receipt).replay, true);
          assert.equal(agentUsage(workspace, id).actualCostMicros, 250);
        }
      } else assert.equal(result.usage.actualTokens, 20);
    }
  }
  const results = [];
  for (const launch of launches) {
    const { product, tasks } = create(launch);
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
    const usage = agentUsage(workspace, id);
    assert.equal(usage.actualTokens, 20 * tasks);
    assert.equal(usage.actualCostMicros, 0);
    assert.equal(usage.reviews + usage.pending, 0);
    await assert.rejects(run(id, "codex", {}), /remaining daily token/);
    const tables = workspace.tables(id);
    assert.equal(tables.actions.list().length, 0);
    results.push({ id, tasks, outputs: rows.reduce((sum, row) => sum + row.report.deliverables.length, 0), actions: 0,
      simulatedTokens: usage.actualTokens, providerCalls: 0 });
  }
  const { summary } = coverage();
  assert.equal(results.reduce((sum, row) => sum + row.outputs, 0), summary.outputs);
  process.stdout.write(JSON.stringify({ synthetic: true, agents: binaries, refused: 6, simulatedMeteredReceipts: 2, results, summary }) + "\n");
} finally {
  workspace.close();
  rmSync(home, { recursive: true, force: true });
}
