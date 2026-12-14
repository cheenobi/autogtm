// spec/engine/index.md, "Story: Qualify a deal"
// spec/engine/index.md, "A pipeline history starts at research and keeps every revision in order"
// spec/engine/index.md, "Pipeline movement and dates come from the stored stage"
// spec/engine/index.md, "Only confirmed, receipted outcomes carry pipeline value"
import { Schema as S } from "effect";
import { expect, onTestFinished, test } from "vitest";
import { day } from "../src/contacts.ts";
import { reserve } from "../src/dispatch.ts";
import { Workspace } from "../src/engine.ts";
import { fingerprint } from "../src/ledger.ts";
import { outcomes } from "../src/outcomes.ts";
import { pipeline } from "../src/pipeline.ts";
import { motionExamples } from "../src/vertical.ts";

const product = "private-product", campaign = "private-pilot", reviewer = "private-editor";
const url = "https://private.example/notes";
const brief = { id: product, name: "Private studio", url, description: "Bookings", markets: ["Local"], audience: "Teams",
  goals: ["Pilot"], channels: ["email", "x"] };
const proof = S.Struct({ url: S.String, observedOn: S.String, claim: S.String });
const sources = S.decodeUnknownSync(S.Struct({ review: S.Struct({ sources: S.Array(proof) }) }));
const evidence = "Private signed record";

function setup(options: object = {}) {
  const w = new Workspace(":memory:");
  onTestFinished(() => w.close());
  w.create({ brief: { ...brief, ...options } });
  const run = (command: string, value: unknown) => w.run(product, command, value);
  const step = (milliseconds: number) => run("advance", { milliseconds });
  step(day + day / 2 - w.now() % day);
  const date = (offset = 0) => new Date(w.now() + offset * day).toISOString().slice(0, 10);
  const view = (input: unknown = {}) => pipeline(w, product, input);
  function attest(source: typeof proof.Type) {
    run("attest", { ...source, reviewer, note: evidence });
  }
  function qualify(input: object) {
    const data = { ...input, evidence };
    for (const source of sources(run("opportunity", data)).review.sources) attest(source);
    expect(run("opportunity", data)).toMatchObject({ review: { ready: true, sample: false } });
  }
  function milestone(stage: string, cents = 0) {
    const data = { id: "private-deal", stage, cents, evidence, source: { url, observedOn: date() } };
    const source = S.decodeUnknownSync(proof)(run("stage-source", data));
    attest(source);
    return run("stage", { ...data, source });
  }
  return { w, run, step, date, view, qualify, milestone };
}

// spec/engine/index.md, "Story: Qualify companies and introductions"
test("counts observed paths once, keeps skips empty and measures entry across later reviews and a loss", () => {
  const { w, run, step, date, view } = setup();
  const from = date();
  const add = (id: string) => run("opportunity", { id, campaign, details: motionExamples.product, evidence });
  const move = (id: string, stage: string, cents = 0) => run("stage", { id, stage, cents, evidence });
  for (const id of ["a", "b", "c"]) add(id);
  move("a", "meeting");
  move("b", "intro");
  move("c", "contacted");
  step(day);
  add("a");
  move("b", "lost");
  move("c", "meeting");
  move("c", "proposal");
  expect(() => move("c", "won")).toThrow(/milestone/);
  move("c", "won", 4500);
  run("opportunity", { id: "other", details: { motion: "product" }, evidence });
  w.create({ brief: { ...brief, id: "other" } });
  w.run("other", "opportunity", { id: "a", campaign, details: motionExamples.product, evidence });
  step(day);
  const before = w.store.verify();
  const report = view({ campaign, from, through: from });
  expect(report).toMatchObject({ simulated: true, motion: "product", goal: "won", total: 3, open: 1, readyOpen: 1,
    closed: 2, achieved: 1, lost: 1, incompleteHistory: 0, amounts: { closedWonCents: 4500, projectedCents: null,
      reviewed: { netSalesCents: null }, manual: { netSalesCents: null } } });
  expect(report.stages.map(row => [row.stage, row.current, row.reached, row.eligible, row.reachBps])).toEqual([
    ["research", 0, 3, 3, 10000], ["intro", 0, 1, 3, 3333], ["contacted", 0, 1, 3, 3333],
    ["meeting", 1, 2, 3, 6666], ["proposal", 0, 1, 3, 3333], ["won", 1, 1, 3, 3333], ["lost", 1, 1, 3, 3333],
  ]);
  expect(report.stages[1]).toMatchObject({ lostHere: 1, advanced: 0, timeToExit: { count: 1, medianMs: day } });
  expect(report.stages[3]).toMatchObject({ advanced: 1, openAge: { count: 1, medianMs: 2 * day }, timeToExit: { medianMs: 0 } });
  expect(view({ campaign: null })).toMatchObject({ total: 1, readyOpen: 0, goal: "won" });
  expect(view({ from: date(-1) }).total).toBe(1);
  expect(view().total).toBe(4);
  expect(w.store.transaction(() => view({ campaign, from, through: from }))).toEqual(report);
  expect(JSON.stringify(report)).not.toMatch(/private|https:|@|[a-f0-9]{64}/iu);
  expect(w.store.verify()).toEqual(before);
});

test("withholds rates without a denominator, rejects extraneous or invalid filters and never treats an edit as entry", () => {
  const { w, run, date, view } = setup();
  expect(view().stages.every(row => row.eligible === 0 && row.reachBps === null)).toBe(true);
  const tables = w.tables(product);
  w.store.transaction(() => tables.opportunities.put("old", { id: "old", stage: "proposal", motion: "product",
    updated: w.now(), ready: false, cents: 0, evidence, details: { motion: "product" } }, w.now(), "legacy opportunity"));
  expect(view()).toMatchObject({ total: 1, incompleteHistory: 1, open: 1 });
  run("opportunity", { id: "old", details: motionExamples.product, evidence });
  const before = w.store.verify();
  expect(view().stages.find(row => row.stage === "proposal")).toMatchObject({
    current: 1, eligible: 0, reachBps: null, openAge: { count: 0, medianMs: null },
  });
  expect(view().stages[0].reached).toBe(0);
  expect(view({ from: date() })).toMatchObject({ total: 0, cohort: { excludedUnknownStart: 1 } });
  for (const invalid of [null, { campaign: "unknown" }, { campaign: "private@example.com" }, { from: "2026-02-29" },
    { through: "2026-13-01" }, { through: date(-1), from: date() }, { from: date(1), through: date(2) },
    { contactId: "private" }, { execute: true }]) {
    expect(() => view(invalid)).toThrow(/campaign|UTC/);
  }
  expect(() => pipeline(w, "missing")).toThrow(/Unknown product/);
  expect(w.store.verify()).toEqual(before);
});

test.each(["job", "recruit"] as const)("follows %s through acceptance without valuing an offer or reminding on closed work", motion => {
  const { run, date, view } = setup({ motion });
  const first = motion === "job" ? "applied" : "introduced";
  run("opportunity", { id: "closed", details: motionExamples[motion], evidence });
  for (const stage of [first, "interview", "offer", "accepted"]) run("stage", { id: "closed", stage, evidence });
  for (const [index, followUpOn] of [date(-1), date(), date(7), date(8), "private-date"].entries()) {
    run("opportunity", { id: "open-" + index, evidence, details: { motion, followUpOn, role: { through: date(1) } } });
  }
  const result = view();
  expect(result).toMatchObject({ goal: "accepted", open: 5, achieved: 1, readyOpen: 0,
    dates: { followUpOn: { past: 1, today: 1, next7Days: 1, invalid: 1, nextOn: date() }, roleThrough: { next7Days: 5 } },
    amounts: { closedWonCents: null, committedCents: null, projectedCents: null } });
  expect(result.stages[1]).toMatchObject({ stage: first, reached: 1, eligible: 6 });
  expect(JSON.stringify(result)).not.toMatch(/private|https:/iu);
});

test("honors a custom final stage even when an intermediate stage is named won", () => {
  const target = { id: "private-renewal", name: "Private renewal", outcome: "Private agreement", guidance: "Review renewal",
    roles: ["buyer"], stages: ["research", "won", "private-renewed"], requirements: [{ key: "renew", requirement: "Request" }] };
  const { date, view, qualify, milestone, step } = setup({ target });
  qualify({ id: "private-deal", details: { motion: "custom", target: target.id,
    facts: { renew: { source: url, fact: "Private request", confirmed: true, through: date(2) } } } });
  milestone("won");
  expect(view()).toMatchObject({ motion: "custom", open: 1, achieved: 0, dates: { evidenceThrough: { nextOn: date(2) } } });
  expect(() => milestone("private-renewed", 50)).toThrow(/amounts/);
  milestone("private-renewed");
  const result = view();
  expect(result).toMatchObject({ goal: "stage-3", open: 0, achieved: 1, dates: {}, amounts: { closedWonCents: null } });
  expect(result.stages.map(row => [row.stage, row.current])).toEqual([
    ["research", 0], ["stage-2", 0], ["stage-3", 1], ["lost", 0],
  ]);
  expect(JSON.stringify(result)).not.toMatch(/private|https:|won"/u);
  qualify({ id: "another", details: { motion: "custom", target: target.id,
    facts: { renew: { source: url, fact: "Another request", confirmed: true, through: date() } } } });
  expect(view().readyOpen).toBe(1);
  step(day);
  expect(view()).toMatchObject({ readyOpen: 0, open: 1, achieved: 1, dates: { evidenceThrough: { past: 1 } } });
});

// spec/engine/index.md, "Story: Measure acquisition"
test.each(["fundraise", "gpu"] as const)("separates %s closes from reviewed and manual outcomes bound to an earlier revision", motion => {
  const investor = motion === "fundraise";
  const sample = motionExamples[motion];
  const audience = { id: "pilot", campaign, audience: "Teams", hypothesis: "Pilot", channels: brief.channels, successMetric: "outcome" };
  const { w, run, date, view, step, qualify, milestone } = setup({ motion, audiences: [audience],
    evidence: [...new Set(JSON.stringify(sample).match(/record:[a-z-]+/gu))] });
  const tables = w.tables(product), contactId = "private-person";
  run("contact", { id: contactId, name: "Private person", company: "Private firm", segment: "pilot", timeZone: "UTC",
    profiles: { email: "guest@private.example" }, sources: [url], minor: false, banned: false, permission: evidence,
    fit: { audience: true, market: true, stage: true, size: true }, ...(investor ? { role: "investor", basis: "intro",
      introduction: motionExamples.fundraise.introduction?.fact } : { role: "buyer", basis: "consent" }) });
  const details = sample.motion === "gpu" ? { ...sample,
    request: { ...sample.request, from: date(2), through: date(4) },
    availability: { ...sample.availability, from: date(1), through: date(6) } } : sample;
  qualify({ id: "private-deal", contactId, details, campaign });
  if (!investor) expect(view().dates).toMatchObject({ requestFrom: { nextOn: date(2) }, requestThrough: { nextOn: date(4) },
    availabilityFrom: { nextOn: date(1) }, availabilityThrough: { nextOn: date(6) } });
  function confirm(channel: string, fields: object) {
    run("account", { id: channel, channel, sender: channel + "@private.example", postalAddress: "1 Example Plaza",
      dailyCap: 5, warmupDay: 5, risk: 0, suspended: false, linkFree: true });
    run("draft", { id: channel, accountId: channel, channel, campaign, source: url,
      body: "Private pilot details. Reply STOP to opt out. 1 Example Plaza", ...fields });
    const exact = tables.actions.get(channel).fingerprint;
    run("approve", { id: channel, reviewer, fingerprint: exact });
    w.store.transaction(() => reserve(tables, product, channel, w.now(), exact));
    run("reconcile", { id: channel, reviewer, outcome: "confirmed", evidence: "private-receipt-" + channel });
    return { actionId: channel, fingerprint: exact };
  }
  const message = confirm("email", { kind: "message", subject: "Pilot", contactId, opportunityId: "private-deal" });
  confirm("x", { kind: "post", target: "public", rights: "Original", review: reviewer });
  const event = investor ? "funded" : "sale";
  run("attribute", { id: "unrelated", event, actionId: "x", valueCents: 9000, evidence });
  milestone("meeting");
  milestone(investor ? "diligence" : "proposal");
  if (investor) milestone("soft");
  expect(view().amounts).toMatchObject({ closedWonCents: null, committedCents: null,
    manual: { fundedCents: null, salesCents: null } });
  milestone(investor ? "committed" : "won", 5000);
  expect(view().amounts.reviewed).toMatchObject({ fundedCents: null, netSalesCents: null });
  step(1);
  const payment = { ...message, source: investor ? "finance" : "billing", event, ref: fingerprint("payment"),
    proof: fingerprint("reviewed receipt"), currency: "USD", occurredAt: w.now(), valueCents: 3000 };
  const events = investor ? [payment, { ...payment, event: "commitment", ref: fingerprint("pledge"),
    proof: fingerprint("terms"), valueCents: 5000 }] : [payment];
  const preview = outcomes(w, product, { events });
  if (preview.op !== "preview") throw new Error("Expected outcome preview");
  expect(view().amounts.reviewed).toMatchObject({ fundedCents: null, netSalesCents: null });
  outcomes(w, product, { events, preview: preview.preview, reviewer });
  run("attribute", { id: "manual", actionId: "email", event, valueCents: 150, evidence });
  if (!investor) run("attribute", { id: "credit", actionId: "email", event: "refund", originalId: payment.ref,
    valueCents: 3000, evidence });
  const audit = w.store.verify();
  const result = view({ campaign });
  expect(result).toMatchObject({ achieved: 1, open: 0, closed: 1, dates: {}, amounts: investor ?
    { committedCents: 5000, closedWonCents: null, reviewed: { commitmentCents: 5000, fundedCents: 3000, netSalesCents: null },
      manual: { fundedCents: 150 } } :
    { closedWonCents: 5000, committedCents: null, reviewed: { salesCents: 3000, refundCents: 3000, netSalesCents: 0, fundedCents: null },
      manual: { salesCents: 150, netSalesCents: 150 } } });
  expect(view({ campaign: null })).toMatchObject({ total: 0, amounts: { reviewed: { fundedCents: null, netSalesCents: null } } });
  expect(JSON.stringify(result)).not.toMatch(/private|https:|@|[a-f0-9]{64}/iu);
  expect(w.store.verify()).toEqual(audit);
  run("forget", { id: contactId });
  expect(view()).toMatchObject({ total: 0, amounts: { reviewed: { fundedCents: null, netSalesCents: null } } });
});
