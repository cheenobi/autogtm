// spec/engine/index.md, "Story: Measure acquisition and guard paid distribution"
// spec/engine/index.md, "Story: Prepare a paced campaign from sourced agent work"
// spec/engine/index.md, "Story: Review one exact action before release"
import { Schema as S } from "effect";
import { placementRequired } from "../gen/engine.ts";
import { propose } from "./dispatch.ts";
import { distributionPlan, distributionSource, placementCheck, reviewDistribution, type DistributionPlan } from "./distribution-check.ts";
import type { Workspace } from "./engine.ts";
import { parse, requireThat } from "./ledger.ts";
import { id, type Action, type Tables } from "./records.ts";
import { adMeasurement, billedCents, latestPerformance, providerStop } from "./measurements.ts";
import { reserved } from "./spending.ts";
import { chargeable } from "./paid-guard.ts";

const command = S.Union([
  S.Struct({ op: S.Literal("preview"), plan: distributionPlan }),
  S.Struct({ op: S.Literal("draft"), plan: distributionPlan, preview: id }),
  S.Struct({ op: S.tagDefaultOmit("report"), id: S.optionalKey(id) }),
]);

// spec/engine/index.md, "Story: Coordinate parallel agents"
// spec/engine/index.md, "Story: Measure acquisition and guard paid distribution"
export function distributionEntries(tables: Tables, rows: Action[], at: number, selected?: string) {
  const simulated = tables.mode.get("clock").simulated;
  const invalid: { actionId: string; holds: string[] }[] = [];
  const entries = rows.flatMap(row => {
    const { packet, state } = row;
    if (row.erased) return [];
    let source: ReturnType<typeof distributionSource>;
    try { source = distributionSource(packet); }
    catch {
      if (!selected || selected === packet.id) invalid.push({ actionId: packet.id, holds: ["Invalid distribution binding"] });
      return [];
    }
    if (!source) {
      if ((!selected || selected === packet.id) && !placementRequired(simulated, chargeable(simulated, packet), false)) {
        invalid.push({ actionId: packet.id, holds: ["Prepare and verify the live placement through distribution"] });
      }
      return [];
    }
    if (selected && selected !== packet.id && selected !== source.plan.id) return [];
    const check = state.phase === "Draft" || state.phase === "Approved"
      ? placementCheck(tables, packet, source.plan, at, row.fingerprint, rows) : undefined;
    return [{ row, source, check }];
  });
  return { entries, invalid };
}

function checklist(row: Action, plan: Extract<DistributionPlan, { begins: number }>, stopped: string, evidence?: string) {
  return {
    approval: row.reviewedBy ? "recorded" : "missing", evidence: evidence ?? "historical",
    creative: { headline: row.packet.subject, copy: row.packet.body, asset: row.packet.asset ?? null, digest: row.packet.assetHash ?? null },
    audience: { market: plan.market, category: plan.category, automaticExpansion: false, audienceUploads: false },
    destination: plan.destination, goal: plan.goal,
    billing: { currency: plan.currency, maximumPayableCents: plan.amountCents, authorizedCents: plan.authorizedCents },
    flight: { begins: plan.begins, ends: plan.ends, providerStop: stopped },
    operator: "Compare the account, ad preview, audience, conversion settings, USD total including fees and time zone. Verify the hard stop at the provider and retain independent billing evidence. Keep the placement paused on any mismatch.",
  };
}

function report(tables: Tables, at: number, selected?: string) {
  const outcomes = tables.results.list();
  const messages = tables.replies.list();
  const { entries, invalid } = distributionEntries(tables, tables.actions.list(), at, selected);
  const latest = latestPerformance(tables.performance.list());
  const actions = entries.map(({ row, source, check }) => {
    const { packet, state } = row;
    const { plan, settings } = source;
    const holds = [...(check?.holds ?? [])];
    if (check) {
      if (state.phase === "Draft" || !row.reviewedBy) holds.push("Exact action approval required");
      if (packet.dueAt && packet.dueAt > at) holds.push("Scheduled hold until " + new Date(packet.dueAt).toISOString());
    }
    if (reserved(row)) holds.push("Reconcile this attempt with independent evidence before any retry");
    const attributed = outcomes.filter(event => event.actionId === packet.id);
    const citations = attributed.filter(event => event.event === "citation").length;
    const measurement = adMeasurement(tables, row, latest.get(packet.id));
    const billed = billedCents(row);
    const statement = measurement.prior ? row.metrics?.spentCents : undefined;
    return {
      id: plan.id, actionId: packet.id, campaign: packet.campaign, channel: packet.channel, phase: state.phase,
      fingerprint: row.fingerprint, settings, holds,
      ...(plan.channel === "press" ? {
        earnedCitations: citations,
        humanReplies: messages.filter(reply => reply.actionId === packet.id && reply.human && reply.matched !== false).length,
      } : {
        authorizedCents: plan.authorizedCents, amountCents: plan.amountCents, heldCents: reserved(row) ? plan.amountCents : 0,
        invoiceCents: row.invoice?.totalCents ?? null, invoiceFinal: row.invoice?.final ?? false,
        measuredSpendCents: billed === undefined ? row.metrics?.spentCents ?? null : Math.max(billed, statement ?? 0),
        impressions: plan.channel === "newswire" ? null : row.metrics?.impressions ?? null,
        clicks: plan.channel === "newswire" ? null : row.metrics?.clicks ?? null,
        ...(plan.channel === "newswire" ? { syndicatedCitations: citations,
          measurementSource: row.invoice ? "paid-close" : row.metrics ? "unbound" : "unmeasured" } :
          { goal: plan.goal, outcomes: attributed.filter(event => event.event === plan.goal).length,
            checklist: checklist(row, plan, providerStop(row, measurement.prior), check?.reason), measurementSource: billed !== undefined && (statement === undefined || billed > statement) ? "paid-close" : measurement.measurementSource,
            statementSpendCents: measurement.prior ? row.metrics?.spentCents ?? null : null,
            rehearsalEstimate: measurement.rehearsalEstimate }),
      }),
    };
  });
  requireThat(!selected || actions.length + invalid.length === 1, "Unknown distribution action");
  return { actions, invalid, held: invalid.length + actions.filter(action => action.holds.length > 0).length };
}

export function distribution(workspace: Workspace, productId: string, value: unknown = {}) {
  const data = parse(command, value);
  return workspace.store.transaction(() => {
    const tables = workspace.tables(productId);
    const at = workspace.now();
    const scope = { productId, simulated: workspace.simulated };
    if (data.op === "report") return { ...scope, op: data.op, ...report(tables, at, data.id) };
    const { prepared, ...review } = reviewDistribution(tables, productId, data.plan, at);
    if (data.op === "preview") {
      const action = prepared ? { packet: prepared.packet, fingerprint: prepared.fingerprint } : null;
      return { ...scope, op: data.op, ...review, action };
    }
    requireThat(prepared && !review.holds.length, "Distribution held. " + review.holds.join(". "));
    requireThat(data.preview === review.preview, "Review a fresh distribution preview");
    const action = propose(tables, productId, prepared.input, at, workspace.simulated);
    requireThat(action.fingerprint === prepared.fingerprint && action.state.phase === "Draft", "Proposed action changed");
    return { ...scope, op: data.op, preview: review.preview, action };
  });
}
