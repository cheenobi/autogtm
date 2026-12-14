// spec/engine/index.md, "Story: Coordinate parallel agents"
// spec/engine/marketingPolicy.md, "Story: Enforce daily LLM budgets, queue backpressure, and cross-surface contact hygiene"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, onTestFinished, test, vi } from "vitest";
import { agenda } from "../src/agenda.ts";
import { agentUsage } from "../src/agent-budget.ts";
import { cycle } from "../src/cycle.ts";
import { Workspace } from "../src/engine.ts";
import { fingerprint } from "../src/ledger.ts";
import { work } from "../src/worker.ts";

const product = "field";
const brief = { id: product, name: "Field", audience: "Pilot partners", description: "Private launch detail",
  url: "https://studio.example", goals: ["One meeting"], channels: ["email"], markets: ["East"] };
const metered = { billing: "metered", dailyTokenCap: 40, dailyCostCapMicros: 500 };
const request = { agent: "codex", estimatedTokens: 20, estimatedCostMicros: 500, shareBriefAndEvidence: true };
const fixed = { ...request, estimatedCostMicros: 0, subscriptionConfirmed: true };
const reviewer = "studio";
function usage(w: Workspace, id = product) {
  const row = agentUsage(w, id);
  if (!("unresolved" in row)) throw new Error("Expected agent usage");
  return row;
}

function setup(split = false) {
  const dir = mkdtempSync(join(tmpdir(), "agent-meter-"));
  const db = join(dir, "campaign.sqlite");
  const w = new Workspace(db);
  onTestFinished(() => {
    vi.unstubAllEnvs();
    w.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const audiences = ["west","east"].map(id => ({ id, audience: id, campaign: id + "-pilot",
    hypothesis: "Local pilot", channels: ["email"], successMetric: "meeting" }));
  const { product: created } = w.create({ brief: split ? { ...brief, audiences } : brief });
  const run = (command: string, input: unknown) => w.run(product, command, input);
  const configure = (agentBudget = metered) => run("limits", { ...created.limits, agentBudget });
  const observedOn = new Date(created.created).toISOString().slice(0, 10);
  const response = {
    status: "ready", gaps: [], nextStep: "Review the pilot.",
    sources: [{ id: "overview", url: brief.url, claim: brief.description, observedOn }],
    deliverables: ["product-facts","assumptions"].map(name => ({ name, content: "Private work", sourceIds: ["overview"] })),
  };
  const command = join(dir, "claude");
  const log = join(dir, "calls");
  writeFileSync(log, "");
  const claude = {
    type: "result", subtype: "success", is_error: false, result: JSON.stringify(response), total_cost_usd: 0.00125001,
    usage: { input_tokens: 9, output_tokens: 4 },
    modelUsage: {
      one: { inputTokens: 9, outputTokens: 4, cacheReadInputTokens: 8, cacheCreationInputTokens: 1, thinkingTokens: 2 },
      two: { inputTokens: 3, outputTokens: 1, cacheReadInputTokens: 0, cacheCreationInputTokens: 0 },
    },
  };
  const done = { type: "turn.completed", usage: { input_tokens: 12, cached_input_tokens: 8, output_tokens: 3 } };
  writeFileSync(command, [
    "#!" + process.execPath,
    'const fs = require("node:fs");',
    "const args = process.argv.slice(2);",
    "const done = " + JSON.stringify(done) + ";",
    "process.stdin.on('end', () => {",
    "  fs.appendFileSync(" + JSON.stringify(log) + ", args.join(' ') + '\\n');",
    "  if (args[0] === 'exec') {",
    "    fs.writeFileSync(args[args.indexOf('-o') + 1], " + JSON.stringify(JSON.stringify(response)) + ");",
    "    const emit = object => process.stdout.write(JSON.stringify(object) + '\\n');",
    "    emit({ type:'turn.started' });",
    "    if (!args.includes('missing')) emit(done);",
    "    if (args.includes('duplicate')) emit(done);",
    "    if (args.includes('failed')) process.exitCode = 1;",
    "  } else process.stdout.write(" + JSON.stringify(JSON.stringify(claude)) + ");",
    "});",
    "process.stdin.resume();",
  ].join("\n"), { mode: 0o700, flag: "wx" });
  vi.stubEnv("AUTOGTM_CODEX", command);
  vi.stubEnv("PATH", dir);
  const calls = () => readFileSync(log, "utf8").split("\n").filter(Boolean);
  return { w, db, configure, run, calls };
}

test("requires an explicit CLI budget without changing manual claims or bypassing lockdown", async () => {
  const { w, configure, run, calls } = setup();
  await expect(work(w, product, request)).rejects.toThrow("agentBudget");
  configure();
  const before = w.store.verify();
  for (const invalid of [fixed, { ...request, estimatedCostMicros: 0 }, { ...request, estimatedTokens: 41 },
    { ...request, estimatedCostMicros: 501 }, { ...request, shareBriefAndEvidence: false }]) {
    await expect(work(w, product, invalid)).rejects.toThrow();
  }
  expect(w.store.verify()).toEqual(before);
  run("lockdown", { reviewer, reason: "Pause across products" });
  await expect(work(w, product, request)).rejects.toThrow("agent-usage");
  run("unlock", { reviewer, reason: "Resume" });
  expect(w.claim(product, { agent: "codex" }).taskId).toBe("evidence");
  expect(usage(w)).toMatchObject({ settledTokens: 0, unresolved: [], recent: [] });
  expect(calls()).toEqual([]);
});

test("reserves in the ledger before spawning and keeps a token-only result unknown until exact review", async () => {
  const { w, configure, db, run, calls } = setup();
  configure();
  const peer = new Workspace(db);
  onTestFinished(() => peer.close());
  const pending = work(w, product, { ...request, turns: 4 });
  const started = usage(peer).unresolved[0];
  expect(started).toMatchObject({ state: "reserved", exposureTokens: 20, exposureMicros: 500, actualCostMicros: null });
  const charge = { id: started.id, actualTokens: 15, actualCostMicros: 0, proof: fingerprint("line-one"), reviewer };
  expect(() => agentUsage(peer, product, charge)).toThrow("completed or overdue");
  await expect(work(peer, product, request)).rejects.toThrow("agent-usage");
  expect(await pending).toMatchObject([{ report: { status: "ready" }, usage: {
    state: "review", providerTokens: 15, providerEstimateMicros: null, actualCostMicros: null, held: true,
  } }]);
  expect(calls()).toHaveLength(1);
  expect(calls()[0]).toContain("exec --json");
  const prior = usage(peer);
  const billingQueue = () => agenda(peer, product, { group: "receipts" }).items.filter(item => item.reason === "agent-charge");
  const beforeReading = peer.store.verify();
  expect(billingQueue()).toMatchObject([{ priority: 1, blocked: true,
    next: { command: "agent-usage", pointer: "/unresolved/0" } }]);
  expect(JSON.stringify(billingQueue())).not.toContain(started.id);
  expect(peer.store.verify()).toEqual(beforeReading);
  run("pause", { reason: "Check the invoice" });
  expect(billingQueue()).toHaveLength(1);
  run("resume", { reason: "Review outstanding" });
  expect(prior).toMatchObject({ reviews: 1, pending: 0, exposureMicros: 500, settledCostMicros: 0, actualCostMicros: null });
  for (const secret of [brief.description, brief.url, "Private work", w.tables(product).tasks.get("evidence").token]) {
    expect(JSON.stringify(prior)).not.toContain(secret);
  }
  run("advance", { milliseconds: 86_400_000 });
  expect(usage(w).utcDay).toBe(prior.utcDay);
  await expect(work(peer, product, request)).rejects.toThrow("agent-usage");
  expect(() => agentUsage(w, product, { ...charge, actualTokens: 14 })).toThrow("tokens");
  w.create({ brief: { ...brief, id: "other" } });
  expect(() => agentUsage(w, "other", charge)).toThrow();
  expect(agentUsage(w, product, charge)).toMatchObject({ replay: false, call: { state: "reconciled", actualCostMicros: 0 } });
  const head = w.store.verify();
  expect(agentUsage(peer, product, charge)).toMatchObject({ replay: true });
  expect(() => agentUsage(peer, product, { ...charge, actualCostMicros: 1 })).toThrow("conflicts");
  expect(peer.store.verify()).toEqual(head);
  expect(billingQueue()).toEqual([]);
  expect(usage(peer)).toMatchObject({ reviews: 0, settledTokens: 15, exposureTokens: 15, exposureMicros: 0, actualCostMicros: 0 });
});

test("only an explicitly fixed plan can settle zero incremental spend and parallel calls share one cap", async () => {
  const { w, configure, calls } = setup(true);
  configure({ ...metered, billing: "subscription", dailyTokenCap: 30 });
  await expect(work(w, product, { ...request, estimatedCostMicros: 0 })).rejects.toThrow("agent-usage");
  await expect(work(w, product, request)).rejects.toThrow("agent-usage");
  const batch = await work(w, product, { ...fixed, turns: 2, parallel: 2 });
  expect(batch).toMatchObject([
    { taskId: "west.evidence", usage: { state: "subscription", actualCostMicros: 0, actualTokens: 15, held: false } },
    { status: "blocked" },
  ]);
  expect(w.tables(product).tasks.list()).toHaveLength(1);
  await work(w, product, { ...fixed, estimatedTokens: 15, taskId: "east.evidence" });
  expect(usage(w)).toMatchObject({ pending: 0, reviews: 0, settledTokens: 30, settledCostMicros: 0 });
  await expect(work(w, product, fixed)).rejects.toThrow("agent-usage");
  expect(calls()).toHaveLength(2);
});

test("sums Claude model usage once and stops the cycle for billing review even on a ready report", async () => {
  const { w, configure, run, calls } = setup();
  const plan = { id: "pilot", productId: product, agents: { ...request, agent: "claude", parallel: 1, turns: 3 } };
  await expect(cycle(w, product, { plan })).rejects.toThrow("agentBudget");
  configure();
  const selection = await cycle(w, product, { plan });
  if (selection.op !== "preview") throw new Error("Expected preview");
  expect(calls()).toEqual([]);
  const commit = { plan, preview: selection.preview, reviewer };
  expect(await cycle(w, product, commit)).toMatchObject({ status: "review", progress: [{ name: "agents", held: 1 }] });
  expect(await cycle(w, product, commit)).toMatchObject({ replay: true });
  expect(calls()).toHaveLength(1);
  expect(calls()[0]).toContain("--output-format json --max-budget-usd 0.000500");
  expect(w.tables(product).tasks.get("evidence").status).toBe("ready");
  const measured = usage(w);
  expect(measured).toMatchObject({ overCap: true, exposureTokens: 26, exposureMicros: 1251, unresolved: [{
    providerTokens: 26, providerEstimateMicros: 1251, actualCostMicros: null,
  }] });
  run("pause", { reason: "Inspect excess spend" });
  agentUsage(w, product, { id: measured.unresolved[0].id, actualTokens: 26, actualCostMicros: 800,
    proof: fingerprint("invoice-row"), reviewer });
  expect(usage(w)).toMatchObject({ overCap: true, settledCostMicros: 800, exposureMicros: 800, reviews: 0 });
  run("resume", { reason: "Reviewed" });
  await expect(work(w, product, request)).rejects.toThrow("agent-usage");
  expect(calls()).toHaveLength(1);
});

test("missing, duplicate or failed CLI receipts never cause automatic retries or release a charge twice", async () => {
  const { w, configure, calls } = setup();
  configure({ ...metered, dailyTokenCap: 100 });
  const prior = fingerprint("first-line");
  for (const model of ["missing", "duplicate", "failed"]) {
    const batch = await work(w, product, { ...request, model, turns: 3, ...(model === "missing" ? {} : { taskId: "evidence" }) });
    expect(batch).toMatchObject([{ report: { status: "blocked" }, usage: { state: "review", held: true } }]);
    const [call] = usage(w).unresolved;
    expect(call.providerTokens).toBe(model === "failed" ? 15 : null);
    const charge = { id: call.id, actualTokens: 15, actualCostMicros: 0, proof: prior, reviewer };
    if (model !== "missing") expect(() => agentUsage(w, product, charge)).toThrow("unique");
    agentUsage(w, product, { ...charge, proof: model === "missing" ? prior : fingerprint(model) });
    expect(await work(w, product, request)).toEqual([]);
  }
  expect(usage(w)).toMatchObject({ reviews: 0, settledTokens: 45 });
  expect(calls()).toHaveLength(3);
});
