// spec/engine/index.md, "Story: Measure acquisition and guard paid distribution"
import { Schema as S } from "effect";
import { measurementEligible, newlyExposed, paidStopState, requiredCoverage } from "../gen/engine.ts";
import { fingerprint } from "./ledger.ts";
import { adStatement, type performance, type Action, type Tables } from "./records.ts";

export function placementPacket(packet: Action["packet"]) {
  return S.is(adStatement.fields.actionId)(packet.id) || packet.source.startsWith('{"distribution":1,');
}

export function latestPerformance(history: readonly (typeof performance.Type)[]) {
  const latest = new Map<string, typeof performance.Type>();
  for (const entry of history) {
    const prior = latest.get(entry.actionId);
    if (!prior || entry.observed > prior.observed) latest.set(entry.actionId, entry);
  }
  return latest;
}

export function reviewedStatement(tables: Tables, row: Action, sample: typeof performance.Type) {
  const record = tables.adReports.find(sample.evidence);
  if (record && record.proof === sample.evidence && record.actionId === row.packet.id && record.channel === row.packet.channel &&
    row.receipt && record.receipt === fingerprint(row.receipt) && record.fingerprint === row.fingerprint &&
    record.observed === sample.observed && record.impressions === sample.impressions && record.clicks === sample.clicks &&
    record.mediaCents + record.otherCents === sample.spentCents) return record;
}

export function adMeasurement(tables: Tables, row: Action, latest?: typeof performance.Type) {
  const prior = latest && row.metrics && row.metrics.spentCents === latest.spentCents &&
    row.metrics.impressions === latest.impressions && row.metrics.clicks === latest.clicks
    ? reviewedStatement(tables, row, latest) : undefined;
  const manual = !prior && !!(latest || row.metrics);
  return { prior, manual, measurementSource: prior ? "ad-results" : manual ? "unbound" : "unmeasured",
    rehearsalEstimate: row.rehearsalEstimate ?? null };
}

// spec/engine/index.md, "Reconcile a provider stop and the final bill for a paid placement"
export function paidWire(packet: Action["packet"]) {
  return packet.channel === "newswire" && packet.kind === "submit" && !!packet.amountCents;
}

export function observedCharge(row: Action) {
  return Math.max(row.invoice?.totalCents ?? 0, row.metrics?.spentCents ?? 0);
}

export function bookCost(prior: Action, next: Action, at: number, lastDeliveryAt?: number): Action {
  const cents = newlyExposed(prior.packet.amountCents ?? 0, observedCharge(prior), observedCharge(next));
  return { ...next, ...(lastDeliveryAt ? { lastDeliveryAt: Math.max(lastDeliveryAt, prior.lastDeliveryAt ?? 0) } : {}),
    ...(cents ? { overages: [...prior.overages ?? [], { at, cents }] } : {}) };
}

export function coverageEnd(row: Action, ends: number, stopped: string, lastDeliveryAt = 0) {
  return requiredCoverage(ends, row.stop?.stoppedAt ?? 0, Math.max(row.lastDeliveryAt ?? 0, lastDeliveryAt), stopped === "verified");
}

export function providerStop(row: Action, statement?: typeof adStatement.Type) {
  const stop = row.stop;
  const increased = !!stop && (observedCharge(row) > stop.totalCents ||
    (statement?.impressions ?? 0) > stop.impressions || (statement?.clicks ?? 0) > stop.clicks);
  return paidStopState(stop?.stoppedAt ?? 0, Math.max(statement?.lastDeliveryAt ?? 0, row.lastDeliveryAt ?? 0), increased);
}

export type Measured = { spentCents: number; impressions?: number; clicks?: number };

export function billedCents(row: Action) {
  const { invoice, receipt, packet } = row;
  return invoice && invoice.actionId === packet.id && invoice.channel === packet.channel &&
    invoice.fingerprint === row.fingerprint && receipt && invoice.receipt === fingerprint(receipt) ? invoice.totalCents : undefined;
}

export function reportingMetrics(tables: Tables, history = tables.performance.list()) {
  const latest = latestPerformance(history);
  return (row: Action): Measured | undefined => {
    const { packet, metrics } = row;
    const billed = billedCents(row);
    if (paidWire(packet)) return billed === undefined ? undefined : { spentCents: billed };
    const paidAd = packet.kind === "ad" && placementPacket(packet);
    const bound = paidAd && !!adMeasurement(tables, row, latest.get(packet.id)).prior;
    const verified = measurementEligible(paidAd, bound) ? metrics : undefined;
    return billed === undefined ? verified : { ...verified, spentCents: Math.max(billed, verified?.spentCents ?? 0) };
  };
}
