// spec/engine/index.md, "Story: Measure acquisition and guard paid distribution"
// spec/engine/index.md, "Story: Prepare a paced campaign from sourced agent work"
// spec/engine/index.md, "Story: Review one exact action before release"
import { Schema as S } from "effect";
import { propose } from "./dispatch.ts";
import { distributionPlan, distributionSource, reviewDistribution } from "./distribution-check.ts";
import type { Workspace } from "./engine.ts";
import { parse, requireThat } from "./ledger.ts";
import { id, type Tables } from "./records.ts";
import { reserved } from "./spending.ts";

const command = S.Union([
  S.Struct({ op: S.Literal("preview"), plan: distributionPlan }),
  S.Struct({ op: S.Literal("draft"), plan: distributionPlan, preview: id }),
  S.Struct({ op: S.tagDefaultOmit("report"), id: S.optionalKey(id) }),
]);

function report(tables: Tables, productId: string, at: number, selected?: string) {
  const outcomes = tables.results.list();
  const messages = tables.replies.list();
  const invalid: { actionId: string; holds: string[] }[] = [];
  const actions = tables.actions.list().flatMap(row => {
    const { packet, state } = row;
    if (row.erased) return [];
    let source: ReturnType<typeof distributionSource>;
    try { source = distributionSource(packet); }
    catch {
      if (!selected || selected === packet.id) invalid.push({ actionId: packet.id, holds: ["Invalid distribution binding"] });
      return [];
    }
    if (!source || (selected && selected !== packet.id && selected !== source.plan.id)) return [];
    const { plan, settings } = source;
    const holds: string[] = [];
    if (state.phase === "Draft" || state.phase === "Approved") {
      const review = reviewDistribution(tables, productId, plan, at, packet.id);
      holds.push(...review.holds);
      if (review.prepared && review.prepared.fingerprint !== row.fingerprint) holds.push("Evidence or settings changed");
      if (state.phase === "Draft") holds.push("Exact action approval required");
      if (packet.dueAt && packet.dueAt > at) holds.push("Scheduled hold until " + new Date(packet.dueAt).toISOString());
    }
    if (reserved(row)) holds.push("Reconcile this attempt with independent evidence before any retry");
    const attributed = outcomes.filter(event => event.actionId === packet.id);
    const citations = attributed.filter(event => event.event === "citation").length;
    return [{
      id: plan.id, actionId: packet.id, campaign: packet.campaign, channel: packet.channel, phase: state.phase,
      fingerprint: row.fingerprint, settings, holds,
      ...(plan.channel === "press" ? {
        earnedCitations: citations,
        humanReplies: messages.filter(reply => reply.actionId === packet.id && reply.human && reply.matched !== false).length,
      } : {
        authorizedCents: plan.authorizedCents, amountCents: plan.amountCents, heldCents: reserved(row) ? plan.amountCents : 0,
        measuredSpendCents: row.metrics?.spentCents ?? null, impressions: row.metrics?.impressions ?? null, clicks: row.metrics?.clicks ?? null,
        ...(plan.channel === "newswire" ? { syndicatedCitations: citations } :
          { goal: plan.goal, outcomes: attributed.filter(event => event.event === plan.goal).length }),
      }),
    }];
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
    if (data.op === "report") return { ...scope, op: data.op, ...report(tables, productId, at, data.id) };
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
