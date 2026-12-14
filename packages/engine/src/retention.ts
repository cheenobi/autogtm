// spec/engine/index.md, "Story: Measure acquisition and guard paid distribution"
import { Schema as S } from "effect";
import { responseBps, retentionCovered, retentionDecision, retentionReview, retentionWindow } from "../gen/engine.ts";
import { active } from "./authority.ts";
import { day } from "./contacts.ts";
import type { Workspace } from "./engine.ts";
import { fingerprint, requireThat } from "./ledger.ts";
import { amount, id } from "./records.ts";
import { retentionLedger, stream, sum, type Member } from "./retention-ledger.ts";
import { revisionHash } from "./revisions.ts";
import { experimentFor } from "./targets.ts";

const opt = S.optionalKey;
const hash = S.String.check(S.isPattern(/^[a-f0-9]{64}$/u));
const date = S.String.check(S.isPattern(/^\d{4}-\d{2}-\d{2}$/u));
const goal = S.Struct({
  metric: S.Literals(["activation", "retained", "referral", "customers", "repeat"]),
  minimumSample: amount.check(S.isBetween({ minimum: 1, maximum: 1_000_000 })),
  rateBps: amount.check(S.isBetween({ minimum: 1, maximum: 10_000 })),
});
const horizons = [7, 30, 90] as const;
const report = S.Struct({
  op: S.tagDefaultOmit("report"), campaign: opt(id), channel: opt(id), period: opt(S.Literals(["week", "month"])),
  window: opt(S.Literals(horizons)), goal: opt(goal),
});
const scope = S.Struct({ source: stream, startsOn: date, through: date, proof: hash });
const certificate = S.Struct({ ...scope.fields, preview: hash, reviewerHash: hash, at: amount });
const decode = S.decodeUnknownOption(S.Union([report, S.Struct({
  op: S.Literal("coverage"), complete: S.Literal(true), ...scope.fields, preview: opt(hash), reviewer: opt(id.check(S.isPattern(/^[a-z][a-z0-9-]{1,63}$/u))),
})]), { onExcessProperty: "error" });
type Selection = typeof report.Type;
type Interval = { source: typeof stream.Type; begins: number; ends: number };

function midnight(value: string) {
  const at = Date.parse(value);
  requireThat(Number.isFinite(at) && new Date(at).toISOString().slice(0, 10) === value, "Invalid UTC date");
  return at;
}

function groupMembers(members: Member[], input: Selection) {
  type Cohort = { startsOn: string; channel: string; campaign: string; unit: string; members: Member[] };
  const groups = new Map<string, Cohort>();
  for (const member of members) {
    const { at: joined, until, campaign, channel } = member.first;
    if ((input.campaign && input.campaign !== campaign) || (input.channel && input.channel !== channel)) continue;
    const at = new Date(joined);
    const startsOn = input.period === "week" ? new Date(joined - ((at.getUTCDay() + 6) % 7) * day).toISOString().slice(0, 10)
      : at.toISOString().slice(0, 7) + "-01";
    const unit = until === null ? "subject" : "recipient";
    const key = [startsOn, campaign, channel, unit].join("/");
    const group: Cohort = groups.get(key) ?? { startsOn, channel, campaign, unit, members: [] };
    group.members.push(member);
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => a.startsOn.localeCompare(b.startsOn) || a.campaign.localeCompare(b.campaign) ||
    a.channel.localeCompare(b.channel) || a.unit.localeCompare(b.unit));
}

function observe(member: Member, closes: number, intervals: Interval[]) {
  const { activity, sales, first } = member;
  const covered = (source: Interval["source"]) => intervals.some(item =>
    item.source === source && retentionCovered(item.begins, item.ends, first.at, closes));
  const product = covered("product");
  const used = activity.filter(row => row.at < closes);
  const orders = sales.filter(item => item.row.at < closes);
  const paidAt = new Set<number>();
  let gross = 0, refunds = 0, later = 0, repeatNet = 0;
  for (const { row, credits } of orders) {
    const price = row.valueCents;
    const returned = sum(credits.filter(item => item.at < closes).map(item => item.valueCents));
    gross = sum([gross, price]);
    refunds = sum([refunds, returned]);
    later = sum([later, ...credits.filter(item => item.at >= closes).map(item => item.valueCents)]);
    if (price <= returned) continue;
    paidAt.add(row.at);
    if (paidAt.size > 1) repeatNet = sum([repeatNet, price - returned]);
  }
  return {
    product, financial: product && covered("billing"), touched: used.length > 0 || orders.length > 0,
    activation: used.some(row => row.event === "activation"),
    retained: used.some(row => row.event === "retained" && row.at >= closes - day),
    referral: used.some(row => row.event === "referral"), customers: paidAt.size > 0, repeat: paidAt.size > 1,
    gross, refunds, later, repeatNet,
  };
}

const gaps = {
  activation: "Check the first-use experience before testing a shorter onboarding flow.",
  retained: "Inspect where users stop returning and test a product change against a control.",
  referral: "Review whether the sharing feature offers enough value.",
  customers: "Review checkout completion and price clarity.",
  repeat: "Investigate barriers to a second purchase and test a change in the product.",
};

function summarize(members: Member[], window: number, now: number, intervals: Interval[], target?: typeof goal.Type) {
  const data: ReturnType<typeof observe>[] = [];
  let pending = 0, open = 0, outside = 0;
  for (const member of members) {
    const { at, until } = member.first;
    const opens = at + window * day, closes = opens + day;
    const phase = retentionWindow(opens, closes, now, until === null || closes <= until);
    if (phase === "mature") data.push(observe(member, closes, intervals));
    else if (phase === "open") open++;
    else if (phase === "pending") pending++;
    else outside++;
  }
  const mature = data.length;
  const productCovered = data.filter(row => row.product).length;
  const bothCovered = data.filter(row => row.financial).length;
  const financial = mature > 0 && bothCovered === mature;
  function metric(name: keyof typeof gaps) {
    const paid = name === "customers" || name === "repeat";
    const observed = data.filter(row => row[name]).length;
    const absent = data.filter(row => !row[name] && (paid ? row.financial : row.product)).length;
    const complete = paid ? financial : mature > 0 && productCovered === mature;
    return { observed, absent, unknown: mature - observed - absent, rateBps: complete ? responseBps(observed, mature) : null };
  }
  const metrics = { activation: metric("activation"), retained: metric("retained"), referral: metric("referral"),
    customers: metric("customers"), repeat: metric("repeat") };
  const gross = sum(data.map(row => row.gross)), refunds = sum(data.map(row => row.refunds)), later = sum(data.map(row => row.later));
  const rate = target ? metrics[target.metric].rateBps : null;
  const enough = !target || mature >= target.minimumSample;
  const deltaBps = target && rate !== null && enough ? rate - target.rateBps : null;
  const decision = retentionDecision(mature, target ? rate !== null : financial, enough, deltaBps !== null && deltaBps < 0,
    refunds > 0 || later > 0);
  const next = decision === "wait-for-window" ? "Wait for a complete authorized day or review the eligibility window."
    : decision === "verify-coverage" ? "Check missing evidence and reconcile complete exports for the entire window."
    : decision === "wait-for-sample" ? "Wait for the specified minimum number of mature registrations."
    : decision === "investigate-gap" && target ? gaps[target.metric]
    : decision === "review-refunds" ? "Reconcile credits and investigate the reasons for returns."
    : "Compare similarly measured cohorts and test any proposed change with a control.";
  return { window, registrations: members.length, pending, open, outside, mature, productCovered, bothCovered,
    untouched: data.filter(row => !row.touched && row.financial).length,
    unknownFollowup: data.filter(row => !row.touched && !row.financial).length, ...metrics,
    revenue: { observedGrossCents: gross || (financial ? 0 : null), observedRefundCents: refunds || (financial ? 0 : null),
      netCents: financial ? gross - refunds : null, repeatNetCents: financial ? sum(data.map(row => row.repeatNet)) : null,
      laterObservedCreditsCents: later || null },
    decision, deltaBps, next };
}

export function retention(w: Workspace, productId: string, value: unknown = {}) {
  requireThat(S.is(id)(productId), "Select an existing product");
  const decoded = decode(value);
  requireThat(decoded._tag === "Some", "Use aggregate cohort filters or a complete export review without personal fields");
  const input = decoded.value;
  const run = () => {
    const now = w.now();
    const tables = w.tables(productId);
    const { brief, revision } = tables.products.get(productId);
    const briefHash = revisionHash(brief, revision);
    const { marks, members, skipped } = retentionLedger(w, productId, now);
    const reviews = w.store.collection(productId, "retention-coverage", certificate);
    const claims = w.store.collection("workspace", "retention-proof", hash);
    function inspect({ source, startsOn, through, proof }: typeof scope.Type) {
      const begins = midnight(startsOn), ends = midnight(through) + day;
      const days = (ends - begins) / day;
      requireThat(days > 0 && days <= 366 && ends <= now, "Provide one to 366 closed UTC days");
      const rows = marks.filter(row => row.at >= begins && row.at < ends && (row.stream === source || row.registration));
      const registrations = rows.filter(row => row.registration).length;
      const gaps = rows.filter(row => row.gap).length;
      const signals = rows.filter(row => row.stream === source && row.accepted).length;
      const preview = fingerprint({ productId, briefHash, simulated: w.simulated, source, begins, ends, proof, rows });
      const claim = claims.find(proof);
      const distinct = !tables.outcomeKeys.find(proof) && (!claim || claim === preview);
      return { interval: { source, begins, ends }, preview, registrations, gaps, signals, days, distinct, claim };
    }
    if (input.op === "coverage") {
      const { source, startsOn, through, proof, reviewer } = input;
      requireThat(!!input.preview === !!reviewer, "Provide the exact preview and reviewer together");
      const { registrations, gaps, signals, preview, days, distinct, claim } = inspect(input);
      const canCommit = distinct && retentionReview(active(tables, productId), registrations, gaps, days);
      const result = { source, startsOn, through, registrations, gaps, signals, preview, simulated: w.simulated };
      if (!reviewer) return { op: "preview" as const, ...result, canCommit, distinct };
      requireThat(canCommit && preview === input.preview, "Use a fresh complete preview on an active product with distinct proof");
      const reviewerHash = fingerprint(reviewer);
      if (claim) requireThat(reviews.get(preview).reviewerHash === reviewerHash, "Review belongs to another operator");
      else {
        claims.put(proof, preview, now, "bound complete export proof");
        reviews.put(preview, { source, startsOn, through, proof, reviewerHash, preview, at: now }, now, "reviewed complete export");
      }
      return { op: "coverage" as const, ...result, replay: !!claim };
    }
    if (input.channel) requireThat(brief.channels.includes(input.channel), "Channel outside this product");
    if (input.campaign) experimentFor(brief, input.campaign, input.channel);
    const intervals: Interval[] = [];
    const coverage = reviews.list().map(review => {
      const { source, startsOn, through } = review;
      const { interval, preview, claim, distinct, registrations, gaps, days } = inspect(review);
      const valid = distinct && claim === preview && preview === review.preview && interval.ends <= review.at &&
        review.at <= now && retentionReview(true, registrations, gaps, days);
      if (valid) intervals.push(interval);
      return { source, startsOn, through, valid };
    });
    const windows = input.window ? [input.window] : horizons;
    const cohorts = groupMembers(members, input).flatMap(({ members, ...group }) => windows.map(window =>
      ({ ...group, ...summarize(members, window, now, intervals, input.goal) })));
    return { op: "report" as const, asOf: now, simulated: w.simulated, period: input.period ?? "month", goal: input.goal ?? null,
      coverage, skipped, cohorts, note: "Descriptive signup cohorts. Subjects and recipients can overlap. Returns use elapsed days. Other metrics accumulate through day end. An absence only covers the original campaign. A repeat buyer has purchases at distinct times. Repeat purchases do not establish recurring revenue. Coverage and exclusions are product-wide." };
  };
  if (input.op === "report" && w.store.db.isTransaction) return run();
  return w.store.transaction(run);
}
