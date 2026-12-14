// spec/engine/index.md, "Story: Qualify a deal"
// spec/engine/index.md, "A pipeline history starts at research and keeps every revision in order"
// spec/engine/index.md, "Pipeline movement and dates come from the stored stage"
// spec/engine/index.md, "Only confirmed, receipted outcomes carry pipeline value"
import { Schema as S } from "effect";
import {
  pipelineCredit, pipelineDate, pipelineHistory, pipelineMovement, pipelineStart, pipelineValue, pipelineWindow, responseBps,
} from "../gen/engine.ts";
import { day } from "./contacts.ts";
import type { Workspace } from "./engine.ts";
import { fingerprint, requireThat } from "./ledger.ts";
import { listOpportunities } from "./opportunities.ts";
import { outcomeReview } from "./outcomes.ts";
import { id, type Opportunity, type Tables } from "./records.ts";
import { sum } from "./retention-ledger.ts";
import { terminal } from "./targets.ts";
import { opportunityDetails } from "./vertical.ts";

const date = S.String.check(S.isPattern(/^\d{4}-\d{2}-\d{2}$/u));
const selection = S.Struct({ campaign: S.optionalKey(S.NullOr(id)), from: S.optionalKey(date), through: S.optionalKey(date) });
const decode = S.decodeUnknownOption(selection, { onExcessProperty: "error" });
type Selection = typeof selection.Type;
type Deal = { row: Opportunity; trail: Opportunity[]; complete: boolean; open: boolean };
const sales = ["research", "intro", "contacted", "meeting", "proposal", "won"];
const columns = {
  product: sales, gpu: sales, fundraise: ["research", "intro", "contacted", "meeting", "diligence", "soft", "committed"],
  job: ["research", "applied", "interview", "offer", "accepted"],
  recruit: ["research", "introduced", "interview", "offer", "accepted"],
};

function midnight(value: string) {
  const at = Date.parse(value);
  return S.is(date)(value) && Number.isFinite(at) && new Date(at).toISOString().slice(0, 10) === value ? at : NaN;
}

function cohort(tables: Tables, productId: string, now: number, input: Selection) {
  const { brief } = tables.products.get(productId);
  const rows = listOpportunities(tables, productId, now);
  const { campaign, from, through } = input;
  requireThat(!campaign || brief.audiences?.some(item => item.campaign === campaign) || rows.some(row => row.campaign === campaign),
    "Select a configured or recorded opportunity campaign");
  const begin = from ? midnight(from) : 0, end = through ? midnight(through) + day : now + 1;
  requireThat(begin <= now && begin < end, "Use ordered UTC calendar dates starting no later than today");
  const history = new Map<string, Opportunity[]>();
  for (const row of tables.qualifications.list()) {
    const trail = history.get(row.id) ?? [];
    trail.push(row);
    history.set(row.id, trail);
  }
  const deals: Deal[] = [];
  let excludedUnknownStart = 0;
  for (const row of rows) {
    if (campaign !== undefined && (row.campaign ?? null) !== campaign) continue;
    const trail = (history.get(row.id) ?? []).filter(entry => entry.motion === row.motion && entry.campaign === row.campaign &&
      (!entry.contactId || entry.contactId === row.contactId)).sort((a, b) => (a.revision ?? 0) - (b.revision ?? 0));
    const first = trail[0], last = trail.at(-1);
    const started = pipelineStart(first?.stage ?? "", first?.revision ?? 0, first?.updated ?? 0, now);
    const ordered = trail.every((entry, i) => entry.revision === i + 1 && entry.updated <= now &&
      (!i || trail[i - 1].updated <= entry.updated));
    const complete = pipelineHistory(started, row.revision ?? 0, trail.length, ordered,
      last?.stage === row.stage && last.updated === row.updated);
    if ((from || through) && !started) excludedUnknownStart++;
    if (!pipelineWindow(!!(from || through), started, first?.updated ?? 0, begin, end)) continue;
    deals.push({ row, trail, complete, open: !terminal(row.stage, brief.target) });
  }
  return { deals, excludedUnknownStart };
}

function duration(times: number[]) {
  times.sort((a, b) => a - b);
  const n = times.length, middle = Math.floor(n / 2);
  const medianMs = !n ? null : n % 2 ? times[middle] : (times[middle - 1] + times[middle]) / 2;
  return { count: n, medianMs, longestMs: times.at(-1) ?? null };
}

function stages(deals: Deal[], names: readonly string[], custom: boolean, now: number) {
  const goal = names[names.length - 1];
  const label = (stage: string, index: number) => custom && index > 0 && stage !== "lost" ? "stage-" + (index + 1) : stage;
  const eligible = deals.filter(deal => deal.complete);
  const visits = eligible.map(({ trail }) => trail.filter((entry, i) =>
    !i || pipelineMovement(trail[i - 1].stage, entry.stage, goal) !== "review"));
  const rows = [...names, "lost"].map((name, i) => {
    const age: number[] = [], exited: number[] = [];
    let reached = 0, advanced = 0, lostHere = 0;
    for (const path of visits) {
      const index = path.findIndex(entry => entry.stage === name);
      if (index < 0) continue;
      reached++;
      const entry = path[index], next = path[index + 1];
      const movement = pipelineMovement(name, next?.stage ?? "", goal);
      if (movement === "open") age.push(now - entry.updated);
      if (next) {
        exited.push(next.updated - entry.updated);
        if (movement === "lost") lostHere++;
        if (movement === "advanced") advanced++;
      }
    }
    const current = deals.filter(deal => deal.row.stage === name).length;
    return { stage: label(name, i), current, reached, eligible: eligible.length,
      reachBps: eligible.length ? responseBps(reached, eligible.length) : null,
      advanced, lostHere, openAge: duration(age), timeToExit: duration(exited) };
  });
  return { goal: label(goal, names.length - 1), stages: rows };
}

function dates(open: Deal[], now: number) {
  const today = Math.floor(now / day);
  const groups = new Map<string, { past: number; today: number; next7Days: number; nextOn: string | null; invalid: number }>();
  function add(kind: string, value?: string) {
    if (value === undefined) return;
    const group = groups.get(kind) ?? { past: 0, today: 0, next7Days: 0, nextOn: null, invalid: 0 };
    groups.set(kind, group);
    const at = midnight(value);
    if (!Number.isFinite(at)) { group.invalid++; return; }
    const timing = pipelineDate(at / day - today);
    if (timing === "past") group.past++;
    if (timing === "today") group.today++;
    if (timing === "soon") group.next7Days++;
    if (timing !== "past" && (!group.nextOn || value < group.nextOn)) group.nextOn = value;
  }
  for (const { row } of open) {
    const d = opportunityDetails(row.details);
    if (d.motion === "job" || d.motion === "recruit") {
      add("followUpOn", d.followUpOn);
      add("roleThrough", d.role?.through);
      if (d.motion === "recruit") add("mandateThrough", d.mandate?.through);
    } else if (d.motion === "gpu") {
      add("requestFrom", d.request?.from);
      add("requestThrough", d.request?.through);
      add("availabilityFrom", d.availability?.from);
      add("availabilityThrough", d.availability?.through);
    } else if (d.motion === "custom") {
      for (const fact of Object.values(d.facts)) add("evidenceThrough", fact.through);
    }
  }
  return Object.fromEntries(groups);
}

function amounts(w: Workspace, productId: string, tables: Tables, motion: string, deals: Deal[], now: number) {
  const values = new Map<string, number[]>();
  function record(key: string, cents: number) {
    const entries = values.get(key) ?? [];
    entries.push(cents);
    values.set(key, entries);
  }
  const bindings = new Map<string, Opportunity>();
  if (pipelineValue(motion, "sale") || pipelineValue(motion, "funded")) {
    for (const { row, trail } of deals) {
      if (pipelineValue(motion, row.stage) && row.cents > 0) record(row.stage, row.cents);
      for (const entry of trail) if (entry.contactId) bindings.set(fingerprint(entry), entry);
    }
  }
  if (bindings.size) {
    const reviewed = new Set(w.store.collection(productId, "outcome-review", outcomeReview).list().flatMap(batch => batch.refs));
    for (const result of tables.results.list()) {
      const { event, valueCents, actionId } = result;
      if (!valueCents || !pipelineValue(motion, event)) continue;
      const action = tables.actions.find(actionId);
      if (!action) continue;
      const packet = action.packet;
      const match = bindings.get(packet.opportunityHash ?? "");
      const bound = !!match && packet.productId === productId && packet.opportunityId === match.id &&
        packet.contactId === match.contactId && (!match.campaign || match.campaign === packet.campaign);
      if (!pipelineCredit(bound && fingerprint(packet) === action.fingerprint, packet.kind, action.state.phase === "Confirmed",
        !!action.erased, !!action.receipt && !!action.reviewedBy, action.verifiedAt ?? 0, result.at, now)) continue;
      const original = event === "refund" ? result.originalId : result.id;
      record((original && reviewed.has(original) ? "reviewed" : "manual") + event, valueCents);
    }
  }
  const total = (key: string) => values.has(key) ? sum(values.get(key) ?? []) : null;
  function linked(source: string) {
    const salesCents = total(source + "sale"), refundCents = total(source + "refund");
    return { salesCents, refundCents, netSalesCents: salesCents === null ? null : salesCents - (refundCents ?? 0),
      commitmentCents: total(source + "commitment"), fundedCents: total(source + "funded") };
  }
  return { closedWonCents: total("won"), committedCents: total("committed"), projectedCents: null,
    reviewed: linked("reviewed"), manual: linked("manual") };
}

export function pipeline(w: Workspace, productId: string, value: unknown = {}) {
  requireThat(S.is(id)(productId), "Select an existing product");
  const decoded = decode(value);
  requireThat(decoded._tag === "Some", "Use only campaign, from and through for a pipeline report");
  const input = decoded.value;
  const run = () => {
    const now = w.now(), tables = w.tables(productId);
    const { target, motion = "product" } = tables.products.get(productId).brief;
    const workflow = target ? "custom" : motion;
    const { deals, excludedUnknownStart } = cohort(tables, productId, now, input);
    const open = deals.filter(deal => deal.open);
    const lost = deals.filter(deal => deal.row.stage === "lost").length;
    return { asOf: now, simulated: w.simulated, motion: workflow,
      cohort: { campaign: input.campaign === undefined ? "all" : input.campaign === null ? "unassigned" : "selected",
        from: input.from ?? null, through: input.through ?? null, excludedUnknownStart },
      total: deals.length, open: open.length, readyOpen: open.filter(deal => deal.row.ready).length,
      closed: deals.length - open.length, achieved: deals.length - open.length - lost, lost,
      incompleteHistory: deals.filter(deal => !deal.complete).length,
      ...stages(deals, target?.stages ?? columns[motion], !!target, now), dates: dates(open, now),
      amounts: amounts(w, productId, tables, workflow, deals, now),
      note: "UTC opening cohort. Only complete histories contribute to reach and timing. Open dates are for review. " +
        "Realized amounts are recorded net sales and funding. Refunds follow the original sale's source. " +
        "Never add linked events to milestones. Null means unknown or inapplicable." };
  };
  return w.store.db.isTransaction ? run() : w.store.transaction(run);
}
