// spec/engine/index.md, "Story: Measure acquisition and guard paid distribution"
// spec/engine/index.md, "Reconcile a provider stop and the final bill for a paid placement"
import { Schema as S } from "effect";
import { deliveryProgress, invoiceDelivery, invoiceProgress, paidObservation as timely, paidReviewIssue, validDelivery } from "../gen/engine.ts";
import { active } from "./authority.ts";
import { distributionSource } from "./distribution-check.ts";
import type { Workspace } from "./engine.ts";
import { fingerprint, parse, requireThat } from "./ledger.ts";
import { adMeasurement, bookCost, latestPerformance, observedCharge, paidWire, providerStop } from "./measurements.ts";
import { adStatement, id, paidObservation, type Action, type Tables } from "./records.ts";

const digest = adStatement.fields.proof;
const input = S.Struct({
  record: S.optionalKey(paidObservation), preview: S.optionalKey(digest),
  reviewer: S.optionalKey(id.check(S.isPattern(/^[a-z][a-z0-9-]{1,63}$/u))),
});
type RecordInput = typeof paidObservation.Type;
type Proof = Pick<RecordInput, "actionId" | "channel" | "fingerprint" | "receipt" | "quote">;

function identify(row: Action, productId: string) {
  const { packet, receipt, verifiedAt } = row;
  if (packet.productId !== productId || row.erased || row.state.phase !== "Confirmed" || !row.reviewedBy ||
      !receipt || !verifiedAt || !packet.amountCents || (packet.kind !== "ad" && !paidWire(packet))) return;
  let source: ReturnType<typeof distributionSource>;
  try { source = distributionSource(packet); } catch { return; }
  const plan = source?.plan;
  if (!plan || plan.channel === "press" || packet.channel !== plan.channel || packet.accountId !== plan.accountId ||
      plan.amountCents !== packet.amountCents || row.fingerprint !== fingerprint(packet)) return;
  const quote = plan.channel === "newswire" ? fingerprint([plan.service, plan.quote.number]) : null;
  const binding: Proof = { actionId: packet.id, channel: plan.channel, receipt: fingerprint(receipt), fingerprint: row.fingerprint, quote };
  return {
    binding, confirmedAt: verifiedAt, ceilingCents: plan.amountCents,
    begins: plan.channel === "newswire" ? row.reservedAt ?? verifiedAt : plan.begins,
    ends: plan.channel === "newswire" ? null : plan.ends,
  };
}

function placements(tables: Tables, productId: string, actions: Action[]) {
  const owns = tables.adReceipts.verifier();
  const latest = latestPerformance(tables.performance.list());
  return actions.toSorted((a, b) => a.packet.id.localeCompare(b.packet.id)).flatMap(row => {
    const target = identify(row, productId);
    if (!target) return [];
    const { binding, ceilingCents } = target;
    const { invoice, stop } = row;
    const owner = owns(binding);
    const metrics = latest.get(binding.actionId);
    const { prior } = adMeasurement(tables, row, metrics);
    const wire = binding.channel === "newswire";
    const evidence = invoice?.totalCents ?? null;
    const statementCents = prior ? prior.mediaCents + prior.otherCents : null;
    const stopped = providerStop(row, prior);
    const exceeds = observedCharge(row) > ceilingCents;
    const difference = !!invoice?.final && statementCents !== null && statementCents !== evidence;
    const issue = paidReviewIssue(wire, owner, exceeds, stopped, difference, !!invoice?.final);
    return [{
      ...target, owner, issue, stopped, overrun: exceeds, statementCents, statementThrough: prior?.through ?? null,
      invoiceCents: evidence, invoiceThrough: invoice?.through ?? null, final: invoice?.final ?? false,
      stoppedAt: stop?.stoppedAt ?? null, checkedAt: Math.max(invoice?.observed ?? 0, stop?.observed ?? 0, metrics?.observed ?? 0),
      lastDeliveryAt: row.lastDeliveryAt ?? null,
      lateDelivery: !!target.ends && Math.max(row.lastDeliveryAt ?? 0, stop?.stoppedAt ?? 0) > target.ends,
    }];
  });
}

type Placement = ReturnType<typeof placements>[number];

// spec/engine/index.md, "Story: Coordinate parallel agents"
export function closeoutChecks(tables: Tables, productId: string, actions: Action[]) {
  if (!actions.some(row => row.state.phase === "Confirmed" && (paidWire(row.packet) || row.invoice || row.stop))) return [];
  return placements(tables, productId, actions).flatMap(({ issue, binding, invoiceCents, stoppedAt }, index) =>
    binding.channel !== "newswire" && invoiceCents === null && stoppedAt === null ? [] :
      [{ index, reason: issue, id: binding.actionId, channel: binding.channel }]);
}

function check(tables: Tables, event: RecordInput, target: Placement, now: number) {
  const { actionId, channel, receipt, fingerprint: approval, quote, proof, observed } = event;
  const holds: string[] = [];
  if (!target.owner || fingerprint(target.binding) !== fingerprint({ actionId, channel, receipt, fingerprint: approval, quote })) {
    holds.push("Match the confirmed receipt, quote and approval to this placement");
  }
  const refs = [receipt, approval, proof, ...(quote ? [quote] : []), ...(event.kind === "invoice" ? [event.invoiceRef] : [])];
  if (new Set(refs).size !== refs.length || tables.paidEvidence.claimed(proof) ||
      tables.performance.list().some(item => item.evidence === proof)) holds.push("Use distinct, previously unused evidence");
  const end = event.kind === "invoice" ? event.through : event.stoppedAt;
  if (!timely(target.confirmedAt, end, observed, target.checkedAt, now) || end < target.begins) {
    holds.push("Check the confirmation, coverage and observation times");
  }
  if (event.kind === "invoice") {
    if (!validDelivery(target.begins, end, event.lastDeliveryAt ?? 0, target.lastDeliveryAt ?? 0)) {
      holds.push("Check the last delivery against launch, coverage and known activity");
    }
    // spec/engine/index.md, "Correct an ad delivery time without recounting spend"
    const wire = channel === "newswire";
    const cost = target.invoiceCents ?? 0, through = target.invoiceThrough ?? 0;
    const later = deliveryProgress(target.begins, end, event.lastDeliveryAt ?? 0, target.lastDeliveryAt ?? 0);
    if (!invoiceProgress(wire, event.totalCents, cost, through, event.through, event.final, target.final) &&
        !invoiceDelivery(wire, event.totalCents, cost, through, event.through, event.final, target.final, later)) {
      holds.push("Review the cumulative amount, billing coverage and finality");
    }
    const owner = tables.adReceipts.claims.find(fingerprint(["invoice", event.invoiceRef]));
    if (owner && owner !== fingerprint(target.binding)) holds.push("Invoice already belongs to another placement");
  } else if (channel === "newswire" || end < Math.max(target.lastDeliveryAt ?? 0, target.stoppedAt ?? 0)) {
    holds.push("Check the ad stop against all recorded delivery");
  }
  return holds;
}

export function paidClose(w: Workspace, productId: string, value: unknown = {}) {
  const { record, preview: expected, reviewer } = parse(input, value);
  requireThat(!!expected === !!reviewer && (!expected || record), "Supply the same record, preview and reviewer together");
  return w.store.transaction(() => {
    const tables = w.tables(productId);
    const at = w.now();
    const scope = { productId, simulated: w.simulated };
    const previous = expected && tables.paidReviews.find(expected);
    if (previous) {
      requireThat(previous.reviewerHash === fingerprint(reviewer) && fingerprint(previous.record) === fingerprint(record),
        "Review belongs to a different record or reviewer");
      return { ...scope, op: "recorded" as const, replay: true, preview: expected };
    }
    const available = active(tables, productId);
    const entries = placements(tables, productId, tables.actions.list());
    if (!record) return { ...scope, op: "report" as const, active: available, placements: entries,
      history: tables.paidReviews.list().map(({ record, at }) => ({ record, at })),
      note: "Local reviews only. Verify delivery and billing at the provider. Stopping an ad and checking the invoice are separate actions." };
    const { actionId, proof } = record;
    const placement = entries.find(item => item.binding.actionId === actionId);
    requireThat(placement, "Choose a confirmed ad or paid wire in this product");
    const holds = check(tables, record, placement, at);
    if (!available) holds.push("Wait for workspace and product review");
    const row = tables.actions.get(actionId);
    const preview = fingerprint([scope, placement, record, row, tables.products.get(productId), tables.control.find("lockdown")]);
    const canCommit = holds.length === 0;
    if (!expected || !reviewer) return { ...scope, op: "preview" as const, preview, canCommit, holds, placement, record,
      overrun: record.kind === "invoice" && record.totalCents > placement.ceilingCents };
    requireThat(canCommit && preview === expected, "Resolve holds and review a fresh exact payment preview");
    const review = { at, reviewerHash: fingerprint(reviewer), record };
    tables.paidEvidence.claim([proof], fingerprint(review), at);
    if (record.kind === "invoice") {
      const key = fingerprint(["invoice", record.invoiceRef]);
      if (!tables.adReceipts.claims.find(key)) tables.adReceipts.claims.put(key, fingerprint(placement.binding), at, "paid invoice bound");
      tables.actions.put(actionId, bookCost(row, { ...row, invoice: record }, at, record.lastDeliveryAt), at, "cumulative invoice recorded");
    } else {
      const stop = { ...record, totalCents: observedCharge(row), impressions: row.metrics?.impressions ?? 0, clicks: row.metrics?.clicks ?? 0 };
      tables.actions.put(actionId, { ...row, stop }, at, "provider stop reviewed");
    }
    tables.paidReviews.put(preview, review, at, "placement evidence reviewed");
    return { ...scope, op: "recorded" as const, replay: false, preview };
  });
}
