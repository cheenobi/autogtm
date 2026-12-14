// spec/engine/index.md, "Story: Coordinate parallel agents"
// spec/engine/marketingPolicy.md, "Story: Enforce daily LLM budgets, queue backpressure, and cross-surface contact hygiene"
import { randomUUID } from "node:crypto";
import { Schema as S } from "effect";
import { agentBudgetRoom, agentExposure, agentReceiptAllowed, agentUsageState } from "../gen/engine.ts";
import { queue } from "./agents.ts";
import { active } from "./authority.ts";
import type { Workspace } from "./engine.ts";
import { fingerprint, requireThat } from "./ledger.ts";
import { amount, id } from "./records.ts";

const opt = S.optionalKey;
const agent = S.Literals(["codex", "claude"]);
const hash = S.String.check(S.isPattern(/^[a-f0-9]{64}$/u));
const invocation = S.String.check(S.isUUID(4));
export const workerAssignment = S.Struct({
  agent, model: opt(id), shareBriefAndEvidence: S.Literal(true),
  estimatedTokens: amount.check(S.isGreaterThan(0)), estimatedCostMicros: amount,
  subscriptionConfirmed: opt(S.Literal(true)),
});
type Assignment = typeof workerAssignment.Type;
export const cliTimeout = 600_000;
const deadline = (start: number) => start + cliTimeout + 60_000;
const date = (time: number) => new Date(time).toISOString().slice(0, 10);
const actual = { actualTokens: amount, actualCostMicros: amount, proof: hash };
const request = S.Union([S.Struct({ operation: opt(S.Literal("report")) }), S.Struct({ id: invocation, ...actual, reviewer: id })]);
const decode = S.decodeUnknownOption(request, { onExcessProperty: "error" });
const observation = S.Struct({ successful: S.Boolean, providerTokens: opt(amount), providerEstimateMicros: opt(amount) });
export type AgentObservation = typeof observation.Type;
const entry = S.Struct({
  id: invocation, agent, billing: S.Literals(["metered", "subscription"]), lease: hash,
  startedAt: amount, estimatedTokens: amount, estimatedCostMicros: amount,
  result: opt(S.Struct({ ...observation.fields, at: amount })),
  receipt: opt(S.Struct({ ...actual, reviewerHash: hash, at: amount })),
});
type Entry = typeof entry.Type;
const ledger = (w: Workspace, product: string) => w.store.collection(product, "agent-invocation", entry);

function summary(row: Entry, now: number) {
  const { id, agent, billing, startedAt, estimatedTokens, estimatedCostMicros, receipt, result } = row;
  const providerTokens = result?.providerTokens ?? null;
  const providerEstimateMicros = result?.providerEstimateMicros ?? null;
  const reviewAfter = deadline(startedAt);
  const state = agentUsageState(!!result, now >= reviewAfter, billing === "subscription",
    !!result?.successful, providerTokens ?? 0, !!receipt);
  const actualTokens = receipt?.actualTokens ?? (state === "subscription" ? providerTokens : null);
  const actualCostMicros = receipt?.actualCostMicros ?? (state === "subscription" ? 0 : null);
  const exposureTokens = agentExposure(estimatedTokens, actualTokens ?? providerTokens ?? 0, actualTokens !== null);
  const exposureMicros = agentExposure(estimatedCostMicros, actualCostMicros ?? providerEstimateMicros ?? 0, actualCostMicros !== null);
  return {
    id, agent, billing, startedAt, reviewAfter, state, finishedAt: result?.at ?? null, reviewedAt: receipt?.at ?? null,
    estimatedTokens, estimatedCostMicros, providerTokens, providerEstimateMicros, actualTokens, actualCostMicros,
    exposureTokens, exposureMicros,
  };
}

function balance(w: Workspace, productId: string, now: number) {
  const tables = w.tables(productId);
  const budget = tables.products.get(productId).limits.agentBudget;
  const utcDay = date(now);
  const calls = ledger(w, productId).list().map(row => summary(row, now));
  let settledTokens = 0, settledCostMicros = 0, exposureTokens = 0, exposureMicros = 0, pending = 0, reviews = 0;
  for (const call of calls) {
    if (call.state === "review") reviews++;
    else if (call.state === "reserved") pending++;
    else if (date(call.startedAt) !== utcDay) continue;
    settledTokens += call.actualTokens ?? 0;
    settledCostMicros += call.actualCostMicros ?? 0;
    exposureTokens += call.exposureTokens;
    exposureMicros += call.exposureMicros;
  }
  requireThat([exposureTokens, exposureMicros].every(Number.isSafeInteger), "Agent accounting exceeds safe precision");
  const overCap = !!budget && (exposureTokens > budget.dailyTokenCap || exposureMicros > budget.dailyCostCapMicros);
  return { budget, utcDay, settledTokens, settledCostMicros, exposureTokens, exposureMicros, overCap, pending, reviews, calls };
}

const pendingCalls = (calls: ReturnType<typeof summary>[]) =>
  calls.filter(row => row.state === "review" || row.state === "reserved");

export function openCharges(w: Workspace, productId: string) {
  return pendingCalls(balance(w, productId, Date.now()).calls);
}

export function checkAgentBudget(w: Workspace, productId: string, options: Assignment, now = Date.now()) {
  const { budget, reviews, exposureTokens, exposureMicros } = balance(w, productId, now);
  requireThat(budget, "Configure limits.agentBudget before using an external agent");
  const open = active(w.tables(productId), productId);
  requireThat(agentBudgetRoom(open, !reviews, budget.billing === "subscription", !!options.subscriptionConfirmed,
    exposureTokens, options.estimatedTokens, budget.dailyTokenCap, exposureMicros, options.estimatedCostMicros, budget.dailyCostCapMicros),
  "Check product state, agent-usage, billing mode and remaining daily token and cost budget");
  return budget.billing;
}

export function startAgent(w: Workspace, productId: string, options: Assignment, taskId: string, check?: () => void) {
  return w.store.transaction(() => {
    check?.();
    const startedAt = Date.now();
    const billing = checkAgentBudget(w, productId, options, startedAt);
    const { agent, estimatedTokens, estimatedCostMicros } = options;
    const task = queue(w.tables(productId), productId, w.now()).claim(agent, taskId);
    const id = randomUUID();
    ledger(w, productId).put(id, { id, agent, billing, estimatedTokens, estimatedCostMicros,
      startedAt, lease: fingerprint(task.token) }, startedAt, "reserved CLI estimates");
    return { id, ...task };
  });
}

export function finishAgent(w: Workspace, productId: string, id: string, token: string, observed: AgentObservation) {
  return w.store.transaction(() => {
    const calls = ledger(w, productId);
    const row = calls.get(id);
    const at = Date.now();
    requireThat(!row.receipt && !row.result && row.lease === fingerprint(token), "Agent receipt already recorded or replaced");
    const saved = calls.put(id, { ...row, result: { ...observed, at } }, at, "recorded CLI usage");
    const usage = summary(saved, at);
    const { reviews, overCap } = balance(w, productId, at);
    return { ...usage, held: reviews > 0 || overCap };
  });
}

export function agentUsage(w: Workspace, productId: string, value: unknown = {}) {
  const selection = decode(value);
  requireThat(selection._tag === "Some", "Supply a call ID, actual tokens and cost, SHA-256 proof digest and reviewer ID together");
  const input = selection.value;
  return w.store.transaction(() => {
    const now = Date.now();
    const { calls, budget, ...totals } = balance(w, productId, now);
    if (!("id" in input)) {
      const unresolved = pendingCalls(calls);
      const recent = calls.filter(row => row.state === "reconciled" || row.state === "subscription").slice(-50).reverse();
      return { productId, simulated: w.simulated, currency: "USD", budget: budget ?? null, ...totals,
        actualTokens: unresolved.length ? null : totals.settledTokens,
        actualCostMicros: unresolved.length ? null : totals.settledCostMicros, unresolved, recent };
    }
    const { id, reviewer, ...charge } = input;
    const entries = ledger(w, productId);
    const row = entries.get(id);
    const bill = { ...charge, reviewerHash: fingerprint(reviewer) };
    if (row.receipt) {
      requireThat(fingerprint(row.receipt) === fingerprint({ ...bill, at: row.receipt.at }), "Agent receipt conflicts with prior review");
      return { replay: true, call: summary(row, now) };
    }
    const proofs = w.store.collection("workspace", "agent-proof", S.Struct({ id: invocation }));
    requireThat(agentReceiptAllowed(summary(row, now).state === "review", !proofs.find(input.proof),
      row.result?.providerTokens ?? 0, input.actualTokens, input.actualCostMicros),
    "Reconcile a completed or overdue call with unique evidence covering all reported tokens");
    proofs.put(input.proof, { id }, now, "claimed agent receipt");
    const saved = entries.put(id, { ...row, receipt: { ...bill, at: now } }, now, "reviewed agent charge");
    return { replay: false, call: summary(saved, now) };
  });
}
