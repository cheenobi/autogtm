// spec/engine/index.md, "Story: Measure acquisition and guard paid distribution"
import { Schema as S } from "effect";
import { measurementEligible } from "../gen/engine.ts";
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

export function reportingMetrics(tables: Tables, history = tables.performance.list()) {
  const latest = latestPerformance(history);
  return (row: Action) => {
    const { packet, metrics } = row;
    const paidAd = packet.kind === "ad" && placementPacket(packet);
    const bound = paidAd && !!adMeasurement(tables, row, latest.get(packet.id)).prior;
    return measurementEligible(paidAd, bound) ? metrics : undefined;
  };
}
