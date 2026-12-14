// spec/engine/index.md, "Story: Measure acquisition and guard paid distribution"
import { Schema as S } from "effect";
import { attributable, audienceMatch, outcomeEligible, outcomeRefund, outcomeSource, outcomeValue, retentionSignal } from "../gen/engine.ts";
import { checkTracking } from "./analytics.ts";
import type { Workspace } from "./engine.ts";
import { fingerprint, requireThat } from "./ledger.ts";
import { outcomeReview } from "./outcomes.ts";
import type { Action, Tables } from "./records.ts";

export const stream = S.Literals(["product", "billing"]);
type Stream = typeof stream.Type;
type Result = ReturnType<Tables["results"]["get"]>;
type Delivery = { action: Action; owner: string; until: number | null };
type Event = Delivery & { row: Result };
type Amount = { at: number; valueCents: number };
type Sale = { row: Amount; credits: Amount[] };
export type Member = {
  first: { at: number; channel: string; campaign: string; until: number | null };
  activity: Pick<Result, "event" | "at">[];
  sales: Sale[];
};
type Mark = { at: number; stream: Stream; digest: string; registration: boolean; accepted: boolean; gap: boolean };
const signals = new Set(["signup", "activation", "sale", "retained", "referral", "refund"]);
const origin = (row: Result): Stream => row.event === "sale" || row.event === "refund" ? "billing" : "product";

export function sum(values: number[]) {
  const total = values.reduce((total, n) => total + n, 0);
  requireThat(Number.isSafeInteger(total), "Aggregate value exceeds safe precision");
  return total;
}

function delivery(tables: Tables, productId: string, action: Action, row: Result): Delivery | undefined {
  const { packet } = action;
  if (!packet.contactId) return { action, owner: row.subject ? "subject:" + row.subject : "", until: null };
  if (!packet.tracking || row.subject) return;
  const binding = tables.analyticsSources.find(fingerprint(packet.tracking.token));
  const contact = tables.contacts.find(packet.contactId);
  const audience = tables.products.get(productId).brief.audiences?.find(item => item.campaign === packet.campaign);
  if (!contact || !binding || binding.contactHash !== fingerprint(contact.id) || binding.audience !== (audience?.id ?? null)) return;
  try { checkTracking(tables, packet, row.at); }
  catch { return; }
  const until = Math.min(binding.expiresAt, contact.scope?.expiresAt ?? binding.expiresAt);
  return { action, owner: "recipient:" + contact.id, until };
}

export function retentionLedger(w: Workspace, productId: string, now: number) {
  const tables = w.tables(productId);
  const { brief } = tables.products.get(productId);
  const motion = brief.target?.id ?? brief.motion ?? "product";
  const actions = new Map(tables.actions.list().map(action => [action.packet.id, action]));
  const reviewed = new Map<string, number>();
  for (const batch of w.store.collection(productId, "outcome-review", outcomeReview).list()) {
    for (const key of batch.refs) reviewed.set(key, batch.at);
  }
  const skipped = { manual: 0, invalid: 0, unauthorized: 0, anonymous: 0, duplicateSignup: 0,
    ambiguousRegistration: 0, noPriorSignup: 0, otherCampaign: 0, unmatchedRefund: 0 };
  const marks: Mark[] = [];
  function mark(row: Result, reason?: keyof typeof skipped, gap = false) {
    if (reason) skipped[reason]++;
    marks.push({ stream: origin(row), at: row.at, digest: fingerprint([row, reason ?? "accepted"]),
      registration: !reason && row.event === "signup", accepted: !reason, gap });
  }

  const rows = tables.results.list().filter(row => signals.has(row.event)).sort((a, b) =>
    a.at - b.at || Number(a.event === "refund") - Number(b.event === "refund") || a.id.localeCompare(b.id));
  const events: Event[] = [];
  const first = new Map<string, Event>();
  const ambiguous = new Set<string>();
  for (const row of rows) {
    const action = actions.get(row.actionId);
    if (action?.erased) continue;
    const at = reviewed.get(row.id);
    if (at === undefined) {
      if (row.event === "refund" && row.originalId && reviewed.has(row.originalId)) mark(row, "manual", true);
      else skipped.manual++;
      continue;
    }
    const parts = /^first-party:(product|billing):([a-f0-9]{64})$/u.exec(row.evidence);
    const claim = tables.outcomeKeys.find(row.id)?.claim;
    if (!action || action.packet.productId !== productId || !parts || !claim || row.id === parts[2] ||
      tables.outcomeKeys.find(parts[2])?.claim !== claim || at < row.at || at > now ||
      !outcomeSource(motion, parts[1], row.event) || !outcomeValue(row.event, row.valueCents ?? 0, origin(row) === "billing", !!row.originalId) ||
      !attributable(action.packet.kind, action.state.phase === "Confirmed") ||
      !outcomeEligible(action.fingerprint === fingerprint(action.packet), !!action.receipt && !!action.reviewedBy, false,
        action.verifiedAt ?? 0, row.at, now)) {
      mark(row, "invalid", true);
      continue;
    }
    const { channel, campaign } = action.packet;
    if (!brief.channels.includes(channel) || (brief.audiences && !brief.audiences.some(item =>
      audienceMatch(item.campaign, campaign, item.channels.includes(channel))))) {
      mark(row, "invalid", true);
      continue;
    }
    const data = delivery(tables, productId, action, row);
    if (!data) { mark(row, "unauthorized", true); continue; }
    if (!data.owner && row.event !== "refund") {
      mark(row, "anonymous", true);
      continue;
    }
    const event = { ...data, row };
    events.push(event);
    if (row.event !== "signup") continue;
    const prior = first.get(data.owner);
    if (!prior) first.set(data.owner, event);
    else if (prior.row.at === row.at &&
      (prior.action.packet.campaign !== campaign || prior.action.packet.channel !== channel)) ambiguous.add(data.owner);
  }

  const members = new Map<string, Member>();
  const purchases = new Map<string, { order: Sale; actionId: string; refunded: number }>();
  for (const event of events) {
    const { row, owner, action } = event;
    if (row.event === "refund") {
      const sale = row.originalId && purchases.get(row.originalId);
      if (!sale || !outcomeRefund(sale.actionId === row.actionId, sale.order.row.valueCents,
        sale.refunded, row.valueCents ?? 0, sale.order.row.at, row.at)) {
        mark(row, "unmatchedRefund", true);
        continue;
      }
      sale.order.credits.push({ at: row.at, valueCents: row.valueCents ?? 0 });
      sale.refunded += row.valueCents ?? 0;
      mark(row);
      continue;
    }
    if (ambiguous.has(owner)) {
      mark(row, "ambiguousRegistration", true);
      continue;
    }
    if (row.event === "signup") {
      if (first.get(owner) !== event) mark(row, "duplicateSignup");
      else {
        const { channel, campaign } = action.packet;
        members.set(owner, { first: { at: row.at, channel, campaign, until: event.until }, activity: [], sales: [] });
        mark(row);
      }
      continue;
    }
    const member = members.get(owner);
    const same = member?.first.campaign === action.packet.campaign;
    if (!member || !retentionSignal(same, member.first.at, row.at)) {
      mark(row, member && !same ? "otherCampaign" : "noPriorSignup");
      continue;
    }
    if (row.event === "sale") {
      const order: Sale = { row: { at: row.at, valueCents: row.valueCents ?? 0 }, credits: [] };
      purchases.set(row.id, { order, actionId: row.actionId, refunded: 0 });
      member.sales.push(order);
    } else member.activity.push({ at: row.at, event: row.event });
    mark(row);
  }
  return { members: [...members.values()], marks, skipped };
}
