// spec/engine/index.md, "Story: Measure acquisition and guard paid distribution"
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, onTestFinished, test } from "vitest";
import { analyticsCommand } from "../src/analytics.ts";
import { day } from "../src/contacts.ts";
import { reserve } from "../src/dispatch.ts";
import { Workspace } from "../src/engine.ts";
import { outcomes } from "../src/outcomes.ts";
import { retention } from "../src/retention.ts";

const example: unknown = JSON.parse(readFileSync(new URL("../../../examples/launch/retention.json", import.meta.url), "utf8"));
const sha = (value: string) => createHash("sha256").update(value).digest("hex");
const proof = (key: string) => ({ ref: sha("ref-" + key), proof: sha("proof-" + key) });
const date = (at: number) => new Date(at).toISOString().slice(0, 10);
const product = "private-brand", url = "https://private.example/", reviewer = "private-reviewer";
const channels = ["email", "x", "meta-ads"];
const contactId = "private-contact";
type Binding = { actionId: string; fingerprint: string };

function event(action: Binding, key: string, kind: string, occurredAt: number, subject?: string) {
  return { ...action, ...proof(key), event: kind, occurredAt, source: "product", ...(subject ? { subject: sha(subject) } : {}),
    ...(subject && ["retained", "referral"].includes(kind) ? { measurementConsent: true } : {}) };
}

function charge(action: Binding, key: string, occurredAt: number, valueCents: number, subject: string, original?: string) {
  return { ...action, ...proof(key), occurredAt, source: "billing", valueCents, currency: "USD",
    ...(original ? { event: "refund", originalId: proof(original).ref } : { event: "sale", subject: sha(subject) }) };
}

function setup() {
  const w = new Workspace(":memory:");
  onTestFinished(() => w.close());
  const audiences = ["launch", "partners"].map((campaign, index) => ({
    id: "venues-" + String(index), campaign, audience: "Independent venues", hypothesis: "Try a self-guided tour",
    channels: index ? ["x"] : channels, successMetric: "signup",
  }));
  w.create({ brief: { id: product, name: "Private", url, description: "A self-guided tour", audience: "Venues",
    channels, markets: ["North"], goals: ["Reach a venue"], audiences },
  limits: { turns: 20, sends: 10, armed: true, perTask: 800, daily: 3000, monthly: 3000 } });
  const run = (command: string, value: unknown) => w.run(product, command, value);
  run("advance", { milliseconds: 0 });
  for (const channel of channels) run("account", { id: channel, channel, sender: channel + "@private.example",
    postalAddress: "1 Private Street", dailyCap: 20, warmupDay: 20, risk: 0, suspended: false, linkFree: false });
  const registered = (Math.floor(w.now() / day) + 1) * day + 3_600_000;
  const move = (to: number) => run("advance", { milliseconds: to - w.now() });
  function release(id: string, channel = "x", campaign = "launch", tracking?: unknown) {
    const tables = w.tables(product);
    const target = channel === "email" ? { kind: "message", contactId, subject: "Your pilot", ...(tracking ? { tracking } : {}) }
      : channel === "meta-ads" ? { target: "public", kind: "ad", amountCents: 500 } : { target: "public", kind: "post" };
    run("draft", { id, accountId: channel, channel, campaign, ...target, rights: "Original", review: reviewer,
      source: url, body: "Private copy. 1 Private Street. Reply STOP to opt out." });
    const { fingerprint } = tables.actions.get(id);
    run("approve", { id, fingerprint, reviewer });
    w.store.transaction(() => reserve(tables, product, id, w.now(), fingerprint));
    run("reconcile", { id, reviewer, outcome: "confirmed", evidence: "private-receipt-" + id });
    return { actionId: id, fingerprint };
  }
  function ingest(events: unknown[]) {
    const plan = outcomes(w, product, { events });
    if (plan.op !== "preview") throw new Error("Missing outcome preview");
    return outcomes(w, product, { events, preview: plan.preview, reviewer });
  }
  function report(input: unknown = {}) {
    const result = retention(w, product, input);
    if (result.op !== "report") throw new Error("Missing retention report");
    return result;
  }
  const scope = (source: string, key: string, through = 8, start = 0) => ({
    op: "coverage", complete: true, source, startsOn: date(registered + start * day), through: date(registered + through * day), proof: sha(key),
  });
  function review(input: ReturnType<typeof scope>) {
    const plan = retention(w, product, input);
    if (plan.op !== "preview") throw new Error("Missing coverage preview");
    const confirm = (operator = reviewer) => retention(w, product, { ...input, reviewer: operator, preview: plan.preview });
    return { plan, confirm };
  }
  return { w, run, registered, move, release, ingest, report, scope, review };
}

test("uses the original signup cohort, exact elapsed return day and net repeat purchases with separate late credits", () => {
  const { w, registered: t, move, release, ingest, report, scope, review } = setup();
  const start = release("private-post"), companion = release("private-ad", "meta-ads"), other = release("private-other", "x", "partners");
  const signup = event(start, "new", "signup", t, "one");
  move(t + 7 * day);
  const first = [
    event(other, "duplicate", "signup", t + 20, "one"),
    event(start, "too-soon", "activation", t - 1, "three"),
    event(start, "at-signup", "activation", t + 2, "three"),
    event(other, "other", "activation", t + 9, "three"),
    event(start, "two", "signup", t + 1, "two"), event(start, "three", "signup", t + 2, "three"), signup,
    event(companion, "started", "activation", t + day, "one"),
    event(companion, "shared", "referral", t + 2 * day, "one"),
    event(start, "returned", "retained", t + 7 * day, "one"),
    event(start, "early", "retained", t + 7 * day, "two"),
    charge(start, "partial", t + 3 * day, 200, "one", "third"),
    charge(start, "first", t + day, 1000, "one"), charge(start, "split", t + day, 500, "one"),
    charge(start, "third", t + 2 * day, 700, "one"), charge(start, "cancelled", t + day, 400, "two"),
    charge(start, "cancel", t + day, 400, "two", "cancelled"),
  ];
  ingest(first);
  expect(ingest(first)).toMatchObject({ replay: true });
  expect(report(example).cohorts).toMatchObject([{ registrations: 3, open: 1, pending: 2, mature: 0, decision: "wait-for-window" }]);
  expect(report({ campaign: "partners" }).cohorts).toEqual([]);
  expect(report({ channel: "meta-ads" }).cohorts).toEqual([]);
  expect(() => report({ campaign: "partners", channel: "email" })).toThrow(/audience/);
  move(t + 9 * day);
  ingest([event(start, "twice", "retained", t + 7 * day + 1, "one"),
    event(start, "late", "retained", t + 8 * day + 1, "two")]);
  expect(report(example)).toMatchObject({ skipped: { duplicateSignup: 1, noPriorSignup: 2, otherCampaign: 1 },
    cohorts: [{ channel: "x", campaign: "launch", unit: "subject", mature: 3, unknownFollowup: 1, untouched: 0,
      activation: { observed: 1 }, retained: { observed: 1, absent: 0, unknown: 2, rateBps: null },
      customers: { observed: 1, rateBps: null }, repeat: { observed: 1 }, referral: { observed: 1 },
      revenue: { netCents: null }, decision: "verify-coverage" }] });
  const before = w.store.verify();
  const partial = review(scope("product", "partial-export", 7));
  expect(partial.plan).toMatchObject({ canCommit: true, registrations: 3 });
  expect(w.store.verify()).toEqual(before);
  partial.confirm();
  expect(report(example).cohorts[0].productCovered).toBe(0);
  const complete = review(scope("product", "product-export"));
  expect(complete.confirm()).toMatchObject({ replay: false });
  const once = w.store.verify();
  expect(complete.confirm()).toMatchObject({ replay: true });
  expect(() => complete.confirm("another")).toThrow(/operator/);
  expect(w.store.verify()).toEqual(once);
  expect(report(example).cohorts[0]).toMatchObject({ productCovered: 3, bothCovered: 0, untouched: 0,
    retained: { observed: 1, absent: 2, unknown: 0, rateBps: 3333 }, repeat: { rateBps: null },
    decision: "wait-for-sample", deltaBps: null });
  review(scope("billing", "billing-export")).confirm();
  const target = { metric: "retained", minimumSample: 3, rateBps: 5000 };
  const cohort = () => report({ window: 7, goal: target }).cohorts[0];
  expect(cohort()).toMatchObject({ bothCovered: 3, untouched: 1, unknownFollowup: 0, customers: { rateBps: 3333 },
    repeat: { rateBps: 3333 }, revenue: { observedGrossCents: 2600, observedRefundCents: 600, netCents: 2000,
      repeatNetCents: 500, laterObservedCreditsCents: null }, decision: "investigate-gap", deltaBps: -1667 });
  ingest([charge(start, "credit", t + 9 * day, 100, "one", "third")]);
  expect(cohort().revenue).toMatchObject({ netCents: 2000, laterObservedCreditsCents: 100 });
  expect(report().cohorts.map(row => row.decision)).toEqual(["review-refunds", "wait-for-window", "wait-for-window"]);
  expect(JSON.stringify(report())).not.toMatch(/private|@|https:|[a-f0-9]{64}/iu);
});

test("reserves zeroes for closed covered windows and invalidates both certificates when a registration arrives late", () => {
  const { w, run, registered: t, move, release, ingest, report, scope, review } = setup();
  const action = release("private-release");
  move(t + 92 * day);
  const first = event(action, "first", "signup", t, "one");
  ingest([first]);
  const exportScope = scope("product", "source-export", 91);
  const read = (value: unknown) => retention(w, product, value);
  for (const bad of [
    { contactId }, { subject: sha("one") }, { window: 0 }, { period: "day" }, { channel: "absent" },
    { goal: { metric: "activation", rateBps: 10001, minimumSample: 0 } }, { ...exportScope, proof: "personal@example.com" },
    { ...exportScope, complete: false }, { ...exportScope, startsOn: "2026-02-30" }, scope("billing", "future", 92), scope("product", "reverse", 0, 1),
    scope("product", "overlong", 91, -275), { ...exportScope, reviewer }, { ...exportScope, preview: sha("preview") },
  ]) expect(() => read(bad)).toThrow();
  expect(review(scope("billing", "empty", 91, 1)).plan.canCommit).toBe(false);
  expect(review({ ...exportScope, proof: first.proof }).plan.distinct).toBe(false);
  const stale = review(exportScope);
  ingest([event(action, "two", "signup", t + 1, "two")]);
  expect(stale.confirm).toThrow(/preview/);
  run("pause", { reason: "Review scope" });
  expect(review(exportScope).plan.canCommit).toBe(false);
  expect(review(exportScope).confirm).toThrow(/active/);
  run("resume", { reason: "Scope verified" });
  review(exportScope).confirm();
  expect(review({ ...exportScope, source: "billing" }).plan.distinct).toBe(false);
  review(scope("billing", "billing", 91)).confirm();
  const complete = report({ period: "week" });
  expect(complete.cohorts).toHaveLength(3);
  for (const row of complete.cohorts) {
    expect(new Date(row.startsOn).getUTCDay()).toBe(1);
    expect(row).toMatchObject({ mature: 2, untouched: 2, unknownFollowup: 0, revenue: { netCents: 0 },
      retained: { observed: 0, absent: 2, rateBps: 0, unknown: 0 }, decision: "compare-cohorts" });
  }
  ingest([event(action, "backfill", "signup", t + 2, "three")]);
  expect(report(example)).toMatchObject({ coverage: [{ valid: false }, { valid: false }],
    cohorts: [{ registrations: 3, untouched: 0, unknownFollowup: 3, retained: { absent: 0, rateBps: null, unknown: 3 },
      decision: "verify-coverage", revenue: { netCents: null } }] });
  expect(review(exportScope).confirm).toThrow(/proof/);
});

test("refuses unconsented public return links and withholds rates for unresolved exports and conflicting registration ties", () => {
  const { w, run, registered: t, move, release, ingest, report, scope, review } = setup();
  const first = release("private-first"), second = release("private-second", "x", "partners");
  move(t + 9 * day);
  const joined = event(first, "join", "signup", t, "member");
  for (const kind of ["retained", "referral"]) {
    expect(() => ingest([{ ...joined, event: kind }])).toThrow();
    expect(() => ingest([{ ...joined, event: kind, measurementConsent: false }])).toThrow();
  }
  run("attribute", { id: "manual", actionId: first.actionId, event: "signup", evidence: "first-party:product:" + sha("unknown") });
  ingest([joined, event(first, "anonymous", "signup", t), event(first, "unlinked", "retained", t + 7 * day),
    event(first, "later", "activation", t + 1, "unknown"), event(first, "tie", "signup", t, "ambiguous"),
    event(second, "tie2", "signup", t, "ambiguous")]);
  expect(report(example)).toMatchObject({ skipped: { manual: 1, anonymous: 2, ambiguousRegistration: 2, noPriorSignup: 1 },
    cohorts: [{ registrations: 1, retained: { observed: 0, unknown: 1, rateBps: null } }] });
  const blocked = review(scope("product", "unresolved"));
  expect(blocked.plan).toMatchObject({ canCommit: false, gaps: 4 });
  expect(blocked.confirm).toThrow(/complete/);
  expect(w.tables(product).actions.list()).toHaveLength(2);
});

test("requires an opted-in measurement binding and honors expiry, revocation, STOP and erasure", () => {
  for (const reason of ["revoke", "stop", "forget", "untracked"]) {
    const { w, run, registered: t, move, release, ingest, report, scope, review } = setup();
    run("contact", { id: contactId, name: "Private name", company: "Private venue", segment: "venues-0", role: "buyer",
      profiles: { email: "private@venue.example" }, sources: [url], timeZone: "UTC", basis: "consent", permission: "Requested a pilot",
      minor: false, banned: false, fit: { audience: true, market: true, stage: true, size: true } });
    const actionId = "private-invite";
    const grant = analyticsCommand(w, product, { operation: "issue", campaign: "launch", actionId, contactId,
      consent: true, evidence: "Private opt-in", expiresAt: t + 20 * day });
    if (!("tracking" in grant)) throw new Error("Missing tracking");
    const action = release(actionId, "email", "launch", reason === "untracked" ? undefined : grant.tracking);
    move(t + 35 * day);
    ingest([event(action, "recipient", "signup", t), event(action, "return", "retained", t + 7 * day)]);
    if (reason === "untracked") {
      expect(report()).toMatchObject({ cohorts: [], skipped: { unauthorized: 2 } });
      continue;
    }
    review(scope("product", "product")).confirm();
    const view = report();
    expect(view.cohorts).toMatchObject([
      { unit: "recipient", channel: "email", mature: 1, retained: { rateBps: 10000 } },
      { outside: 1, mature: 0 }, { outside: 1, mature: 0 },
    ]);
    expect(JSON.stringify(view)).not.toMatch(/private|@|https:|[a-f0-9]{64}/iu);
    if (reason === "revoke") analyticsCommand(w, product, { operation: "revoke", id: grant.id });
    else if (reason === "forget") run("forget", { id: contactId });
    else run("stop", { contactId, reason: "Stop" });
    expect(report()).toMatchObject({ cohorts: [], coverage: [{ valid: false }] });
  }
});
