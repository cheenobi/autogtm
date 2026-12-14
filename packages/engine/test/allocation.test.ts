// spec/engine/index.md, "Story: Measure acquisition"
// spec/engine/index.md, "Size a trial budget from mature, independent results"
// spec/engine/marketingPolicy.md, "Story: Cap payouts and deals"
import { execFile } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { Schema as S } from "effect";
import { expect, onTestFinished, test } from "vitest";
import { adResults } from "../src/ad-results.ts";
import { allocation } from "../src/allocation.ts";
import { day } from "../src/contacts.ts";
import { reserve } from "../src/dispatch.ts";
import { distribution } from "../src/distribution.ts";
import { economics } from "../src/economics.ts";
import { Workspace } from "../src/engine.ts";
import { experiment } from "../src/experiment.ts";
import { fingerprint } from "../src/ledger.ts";
import { outcomes } from "../src/outcomes.ts";
import { paidClose } from "../src/paid-close.ts";

const product = "walks", campaign = "spring", channel = "google-ads", reviewer = "review-desk";
const assumption = { productId: product, campaign, goal: "signup", currency: "USD", reviewed: true };
const url = "https://routes.example/market";
const limits = { sends: 20, turns: 30, armed: true, perTask: 5000, daily: 6007, monthly: 9000 };
const iso = (at: number) => new Date(at).toISOString().slice(0, 10);

function setup(options: { goal?: string; target?: string; spent?: number; impressions?: number; second?: boolean } = {}) {
  const w = new Workspace(":memory:");
  onTestFinished(() => w.close());
  const goal = options.goal ?? "signup";
  const spent = options.spent ?? 1701;
  const channels = [channel, "meta-ads", "email"];
  w.create({ brief: { id: product, name: "Market walks", url, audience: "Visitors", description: "Local tours",
    channels, goals: ["Book a tour"], markets: ["Brooklyn"], evidence: [url], audiences: [
      { id: "visitors", campaign, audience: "Museum visitors", hypothesis: "Plan a walk", channels, successMetric: options.target ?? goal },
      { id: "other", campaign: "parallel", audience: "Other visitors", hypothesis: "Visit", channels: ["meta-ads", channel], successMetric: "visit" },
    ] }, limits });
  const run = (command: string, value: unknown) => w.run(product, command, value);
  const advance = (milliseconds: number) => run("advance", { milliseconds });
  advance(0);
  advance(Date.UTC(new Date(w.now()).getUTCFullYear() + 1, 0, 1, 12) - w.now());
  const at = w.now(), through = at + day;
  const tables = w.tables(product);
  for (const key of channels) run("account", { id: key, channel: key, sender: key + "@routes.example",
    postalAddress: "1 Test Street", risk: 0, dailyCap: 20, warmupDay: 20, suspended: false, linkFree: false });
  const source = { url, observedOn: iso(at) };
  const cite = (claim: string) => ({ ...source, claim });
  const headline = cite("Local walks");
  const claims = ["Explore on your schedule", "Meet neighborhood guides"].map(cite);
  const alternatives = ["Tour Brooklyn markets", "Listen on the way"].map(cite);
  const amountCents = Math.max(1800, spent);
  const plan = { id: "first", campaign, channel, accountId: channel, headline, claims, alternatives, keyword: "local walks",
    match: "phrase", category: "standard", market: "Brooklyn", destination: url, goal, currency: "USD", amountCents,
    authorizedCents: amountCents, authorization: source, begins: at, ends: through };
  const preview = () => {
    const check = distribution(w, product, { op: "preview", plan });
    if (check.op !== "preview") throw new Error("Missing preview");
    return check;
  };
  for (const fact of [headline, ...claims, ...alternatives, ...preview().required]) {
    run("attest", { ...fact, reviewer, note: "Reviewed fictional source" });
  }
  const ready = preview();
  expect(ready.holds).toEqual([]);
  const draft = distribution(w, product, { op: "draft", plan, preview: ready.preview });
  if (draft.op !== "draft") throw new Error("Missing distribution draft");
  const actionId = draft.action.packet.id;
  const claim = (id: string, outcome = "confirmed") => {
    const exact = tables.actions.get(id).fingerprint;
    run("approve", { id, fingerprint: exact, reviewer });
    w.store.transaction(() => reserve(tables, product, id, w.now(), exact));
    run("reconcile", { id, outcome, reviewer, evidence: "Private receipt " + id });
  };
  claim(actionId);
  const otherId = "cross-channel";
  if (options.second) {
    run("draft", { id: otherId, channel: "meta-ads", accountId: "meta-ads", campaign: "parallel", kind: "ad",
      source: url, review: reviewer, rights: "Owned", body: "Plan a tour", target: "Visitors", amountCents: 300 });
    claim(otherId);
  }
  advance(day + 5000);
  const key = { actionId, fingerprint: draft.action.fingerprint };
  const order = { ...key, channel, receipt: fingerprint("Private receipt " + actionId) };
  const report = () => allocation(w, product, { campaign });
  const statement = (emptyThrough?: number) => {
    const rows = [{ ...order, currency: "USD", level: "ad", runRef: fingerprint("order"), adRef: fingerprint("ad"),
      proof: fingerprint("statement"), format: "responsive-search", clickKind: "clicks", from: at, through, observed: through + 1000,
      otherCents: 0, ...(emptyThrough ? { through: emptyThrough, observed: emptyThrough + 1, mediaCents: 0,
        impressions: 0, clicks: 0, proof: fingerprint("before-first-view") } :
        { lastDeliveryAt: through, mediaCents: spent, impressions: options.impressions ?? 100, clicks: 10 }) }];
    const check = adResults(w, product, { rows });
    if (check.op !== "preview") throw new Error("Missing statement preview");
    expect(check.canCommit).toBe(true);
    adResults(w, product, { rows, preview: check.preview, reviewer });
  };
  const close = (record: object) => {
    const input = { ...order, quote: null, ...record };
    const check = paidClose(w, product, { record: input });
    if (check.op !== "preview") throw new Error("Missing closure preview");
    expect(check.holds).toEqual([]);
    paidClose(w, product, { record: input, preview: check.preview, reviewer });
  };
  const settle = (totalCents = spent) => {
    statement();
    close({ kind: "stop", stoppedAt: through, providerStopped: true, proof: fingerprint("stop"), observed: through + 2000 });
    close({ kind: "invoice", final: true, through, observed: through + 3000, totalCents, proof: fingerprint("bill"),
      invoiceRef: fingerprint("invoice"), currency: "USD" });
  };
  const event = (ref: string, subject?: string) => ({
    ...key, event: goal, ref: fingerprint(ref), proof: fingerprint(["proof", ref]), occurredAt: at + 1000,
    ...(subject ? { subject: fingerprint(subject) } : {}),
    ...(goal === "sale" ? { source: "billing", currency: "USD", valueCents: 1000 } : { source: "product" }),
  });
  const credit = (events: unknown[] = [event("one", "first buyer"), event("two", "second buyer"), event("again", "first buyer")]) => {
    const check = outcomes(w, product, { events });
    if (check.op !== "preview") throw new Error("Missing conversion preview");
    outcomes(w, product, { events, preview: check.preview, reviewer });
  };
  const second = () => ({ ...event("second", "buyer"), actionId: otherId, fingerprint: tables.actions.get(otherId).fingerprint });
  return { w, run, report, advance, settle, statement, claim, close, credit, event, second, actionId, through };
}

test("the bounded trial deducts product commitments once, rounds down, and never changes the ledger", () => {
  const { w, run, report, advance, settle, claim, credit } = setup();
  credit();
  expect(report().arms[0]).toMatchObject({ spentCents: null, impressions: null, acquired: null, trialCents: 0 });
  settle();
  expect(report().arms[0]).toMatchObject({ acquired: 0, immature: 2, trialCents: 0 });
  advance(14 * day);
  const placement = { channel: "meta-ads", accountId: "meta-ads", campaign: "parallel", kind: "ad",
    source: url, review: reviewer, rights: "Owned", body: "Plan a tour", target: "Visitors" };
  run("draft", { ...placement, id: "outstanding", amountCents: 300 });
  claim("outstanding", "uncertain");
  run("draft", { ...placement, id: "planned", amountCents: 200 });
  const before = w.store.verify();
  const reviewed = report();
  expect(reviewed).toMatchObject({
    authorizesSpend: false, simulated: true, currency: "USD", holds: [], shareCeilingBps: 2000,
    budget: { dailyChargedCents: 300, monthlyChargedCents: 2100, includedHoldsCents: 300, pendingCents: 200 },
    headroomCents: 5507, proposedCents: 1101, unallocatedCents: 4406,
    policy: { allowed: true, contacted: 0, stopped: 0, stopRateBps: null },
    arms: [
      { channel, spentCents: 1701, impressions: 100, acquired: 2, cpaCents: 851, trialCents: 1101, trialBps: 2000, decision: "review" },
      { channel: "meta-ads", acquired: null, trialCents: 0 },
    ],
  });
  expect(report()).toEqual(reviewed);
  expect(JSON.stringify(reviewed)).not.toMatch(/Private receipt|@routes|first buyer|[a-f0-9]{64}/u);
  expect(() => allocation(w, product, { campaign, outcomes: 9999 })).toThrow();
  expect(() => allocation(w, product, { campaign: "unselected" })).toThrow();
  expect(allocation(w, product, { campaign: "parallel" }).proposedCents).toBe(0);
  expect(w.store.verify()).toEqual(before);
  run("limits", { ...limits, perTask: 123 });
  expect(report().proposedCents).toBe(123);
  run("limits", { ...limits, armed: false });
  expect(report()).toMatchObject({ proposedCents: 0, unallocatedCents: 5507, holds: ["billing-disarmed"] });
  run("limits", { ...limits, daily: 500 });
  expect(report().headroomCents).toBe(0);
  run("limits", limits);
  run("pause", { reason: "Inspect all placements" });
  expect(report()).toMatchObject({ proposedCents: 0, holds: ["paused"] });
});

// spec/engine/index.md, "Compare acquisition targets against paid results"
test("uses settled paid costs for the target and leaves the blended policy and original allocation intact", () => {
  const { w, run, report, settle, credit, advance } = setup();
  const low = { ...assumption, unitContributionCents: 1701, conversionBps: 5000 };
  const read = () => economics(w, product, low);
  expect(read().paid.channels[0]).toMatchObject({ spentCents: null, acquired: null, reading: "missing-paid-evidence", gapCents: null });
  settle();
  credit();
  expect(read().paid.channels[0]).toMatchObject({ immature: 2, reading: "immature-placement", gapCents: null });
  advance(14 * day);
  const prior = report();
  const health = run("campaign-health", { campaign });
  const audit = w.store.verify();
  const result = read();
  expect(result).toMatchObject({
    productId: product, campaign, currency: "USD", simulated: true, authorizesSpend: false,
    assumption: { basis: "break-even", goal: "signup", targetCpaCents: 850, unitContributionCents: 1701, conversionBps: 5000 },
    blendedGate: { targetCpaCents: 858, maxCpaCents: 2145, allowed: true },
    paid: { minimumImpressions: 100, holds: [], channels: [
      { channel, spentCents: 1701, acquired: 2, cpaCents: 851, gapCents: 1, reading: "above-target", trialDecision: "review" },
      { channel: "meta-ads", reading: "missing-paid-evidence", gapCents: null },
    ] },
  });
  expect(w.store.transaction(read)).toEqual(result);
  expect(economics(w, product, { ...assumption, targetCpaCents: 851 }).paid.channels[0])
    .toMatchObject({ reading: "within-target", gapCents: 0 });
  expect(economics(w, product, { ...low, unitContributionCents: 1 })).toMatchObject({ assumption: { targetCpaCents: 0 } });
  expect(economics(w, product, { ...low, conversionBps: 0 }).paid.channels[0]).toMatchObject({ reading: "above-target", gapCents: 851 });
  expect(JSON.stringify(result)).not.toMatch(/Private receipt|@routes|first buyer|[a-f0-9]{64}/u);
  expect(run("campaign-health", { campaign })).toEqual(health);
  expect(report()).toEqual(prior);
  expect(w.store.verify()).toEqual(audit);
});

// spec/engine/index.md, "Compare acquisition targets against paid results"
test.each([
  [99, 1500, "insufficient-impressions", 750],
  [100, 1717, "cpa-above-target", 859],
  [100, 4291, "cpa-over-limit", 2146],
] as const)("checks %i paid impressions and %i settled cents with conservative CPA rounding", (impressions, spent, issue, cpaCents) => {
  const { w, settle, credit, advance, report } = setup({ impressions, spent });
  settle();
  credit();
  advance(14 * day);
  const reading = report();
  expect(reading.arms[0]).toMatchObject({ cpaCents, acquired: 2, trialCents: 0 });
  expect(reading.arms[0].issues).toContain(issue);
  expect(reading.proposedCents).toBe(0);
  expect(reading.unallocatedCents).toBe(reading.headroomCents);
  const high = economics(w, product, { ...assumption, targetCpaCents: 25000 });
  expect(high.paid.channels[0]).toMatchObject({ cpaCents, trialDecision: "hold",
    reading: impressions < 100 ? "insufficient-impressions" : "within-target",
    gapCents: impressions < 100 ? null : cpaCents - 25000 });
  expect(high.paid.channels[0].issues).toContain(issue);
  if (issue === "cpa-over-limit") expect(high.blendedGate).toMatchObject({ allowed: false, maxCpaCents: 2145 });
  expect(report()).toEqual(reading);
});

// spec/engine/index.md, "Compare acquisition targets against paid results"
test("manual or anonymous events and views never substitute for reviewed acquisition evidence", () => {
  const { w, run, report, advance, settle, credit, event, actionId } = setup();
  settle();
  run("measure", { actionId, views: 9000, observed: w.now(), evidence: "Generic views" });
  run("attribute", { id: "manual", actionId, event: "signup", evidence: "Operator summary" });
  credit([event("anonymous")]);
  advance(14 * day);
  const arm = report().arms[0];
  expect(arm).toMatchObject({ impressions: 100, acquired: 0, cpaCents: null, trialCents: 0 });
  expect(arm.issues).toContain("no-mature-acquisitions");
  const reviewed = economics(w, product, { ...assumption, targetCpaCents: 3000 });
  expect(reviewed.blendedGate.acquisitions).toBeGreaterThan(0);
  expect(reviewed.paid.channels[0]).toMatchObject({ acquired: 0, cpaCents: null, reading: "no-mature-acquisitions", gapCents: null });
});

// spec/engine/index.md, "Compare acquisition targets against paid results"
test("a full refund removes credit and unrelated first-party evidence cannot disguise a conflicting bill", () => {
  const { w, report, advance, settle, event, credit } = setup({ goal: "sale", spent: 700 });
  const read = () => economics(w, product, { ...assumption, goal: "sale", unitContributionCents: 800, conversionBps: 10000 });
  settle();
  const sale = event("sale-event", "buyer");
  credit([sale]);
  advance(14 * day);
  expect(report().proposedCents).toBe(700);
  expect(read().paid.channels[0]).toMatchObject({ reading: "within-target", gapCents: -100 });
  expect(() => economics(w, product, { ...assumption, goal: "sale", unitContributionCents: 800, conversionBps: 9999 }))
    .toThrow("exactly 10000");
  credit([{ actionId: sale.actionId, fingerprint: sale.fingerprint, event: "refund", originalId: sale.ref,
    source: "billing", valueCents: 1000, currency: "USD", occurredAt: sale.occurredAt + 1, ref: fingerprint("refund"), proof: fingerprint("refund-source") }]);
  expect(report().arms[0]).toMatchObject({ acquired: 0, trialCents: 0 });
  expect(read().paid.channels[0]).toMatchObject({ acquired: 0, cpaCents: null, reading: "no-mature-acquisitions", gapCents: null });
  const conflict = setup();
  conflict.settle(1700);
  conflict.credit();
  conflict.advance(14 * day);
  expect(conflict.report().arms[0].issues).toContain("payment-difference");
  expect(conflict.report().arms[0]).toMatchObject({ spentCents: null, cpaCents: null, trialCents: 0 });
  expect(economics(conflict.w, product, { ...assumption, targetCpaCents: 5000 }).paid.channels[0])
    .toMatchObject({ reading: "missing-paid-evidence", gapCents: null });
});

// spec/engine/index.md, "Story: Attribute replies and honor opt-outs"
test("a STOP from one of two distinct recipients halts new trials independently of the ad impression count", () => {
  const { run, report, advance, settle, credit, claim } = setup({ impressions: 800_000 });
  settle();
  credit();
  advance(14 * day);
  for (const id of ["a", "b", "c"]) {
    run("contact", { id, name: "Fixture " + id, company: "Venue", segment: "visitors", role: "buyer", profiles: { email: id + "@venue.example" },
      sources: [url], timeZone: "UTC", basis: "consent", permission: "Requested the pilot", minor: false, banned: false,
      fit: { audience: true, market: true, stage: true, size: true } });
  }
  for (const [id, contactId] of [["first", "a"], ["again", "a"], ["second", "b"], ["bounce", "c"]]) {
    run("draft", { id, contactId, campaign, channel: "email", accountId: "email", kind: "message",
      body: "Pilot details. 1 Test Street. Reply STOP to opt out.", source: url });
    claim(id);
  }
  run("reply", { id: "delivery", actionId: "bounce", from: "c@venue.example", body: "550 5.1.1 Recipient address rejected" });
  expect(report().policy.contacted).toBe(2);
  run("reply", { id: "stop", actionId: "first", from: "a@venue.example", body: "STOP" });
  expect(report()).toMatchObject({ policy: { contacted: 2, stopped: 1, stopRateBps: 5000, allowed: false }, proposedCents: 0 });
  expect(report().holds).toContain("campaign-policy");
});

// spec/engine/index.md, "Compare acquisition targets against paid results"
test("an unresolved experiment and a late FTC disclosure hold keep trials unallocated", () => {
  const { w, run, report, advance, settle, credit } = setup();
  settle();
  credit();
  advance(14 * day);
  const plan = { id: "pilot", campaign, channel, hypothesis: "Faster start", eligible: "All adult visitors",
    exclude: "Existing accounts", unit: "account", control: "Original page", variant: "Shorter page", design: "descriptive",
    startsOn: iso(w.now() + day), through: iso(w.now() + 4 * day), primary: "activation", conversion: "First completed walk",
    minimumPerArm: 100, minimumLiftBps: 200, guardrail: "complaint", ceilingBps: 100, budgetCents: 0 };
  const preview = experiment(w, product, { op: "preview", plan });
  if (preview.op !== "preview") throw new Error("Expected experiment preview");
  experiment(w, product, { op: "register", plan, preview: preview.preview, reviewer });
  expect(report().arms[0].issues).toContain("experiment-hold");
  run("campaign-signal", { signal: { campaign, ftcFailCount: 1 }, url, observedOn: iso(w.now()), reviewer, note: "Review disclosure" });
  expect(report()).toMatchObject({ policy: { allowed: false, ftcFailCount: 1 }, proposedCents: 0 });
  const held = economics(w, product, { ...assumption, targetCpaCents: 5000 });
  expect(held).toMatchObject({ authorizesSpend: false, blendedGate: { allowed: false, ftcFailCount: 1 } });
  expect(held.paid.holds).toContain("campaign-policy");
  expect(held.paid.channels[0]).toMatchObject({ reading: "within-target", trialDecision: "hold" });
  expect(held.paid.channels[0].issues).toContain("experiment-hold");
});

// spec/engine/index.md, "Compare acquisition targets against paid results"
test("buyer evidence must be independent from ad statements and match the audience objective", () => {
  const { w, settle, credit, event, report, advance } = setup({ spent: 700 });
  settle();
  credit([{ ...event("registration", "buyer"), proof: fingerprint("statement") }]);
  advance(14 * day);
  expect(report().arms[0].issues).toContain("attribution-conflict");
  expect(report().proposedCents).toBe(0);
  expect(economics(w, product, { ...assumption, targetCpaCents: 900 }).paid.channels[0])
    .toMatchObject({ reading: "review-attribution", gapCents: null });
  const mixed = setup({ target: "sale" });
  mixed.settle();
  mixed.credit();
  mixed.advance(14 * day);
  expect(mixed.report().arms[0].issues).toContain("acquisition-goal-required");
  expect(mixed.report().proposedCents).toBe(0);
  expect(economics(mixed.w, product, { ...assumption, goal: "sale", targetCpaCents: 900 }).paid.channels[0])
    .toMatchObject({ reading: "different-goal", gapCents: null });
});

test("a rejected signup cannot capture a later sale from another acquisition channel", () => {
  const { report, advance, settle, event, credit, second } = setup({ goal: "sale", spent: 700, second: true });
  settle();
  const sale = event("sale", "buyer");
  credit([{ ref: fingerprint("bad-event"), actionId: sale.actionId, fingerprint: sale.fingerprint, subject: sale.subject,
    occurredAt: sale.occurredAt, proof: fingerprint("statement"), event: "signup", source: "product" },
  { ...second(), occurredAt: sale.occurredAt + 1 }, { ...sale, occurredAt: sale.occurredAt + 2 }]);
  advance(14 * day);
  expect(report().arms[0]).toMatchObject({ acquired: 0, trialCents: 0 });
});

test("manual refunds cannot resolve a tie or move acquisition credit", () => {
  const { run, report, advance, settle, event, credit, second } = setup({ goal: "sale", spent: 700, second: true });
  settle();
  const other = second();
  credit([event("sale", "buyer"), other]);
  advance(14 * day);
  expect(report().arms[0].issues).toContain("attribution-conflict");
  run("attribute", { id: "unreviewed", actionId: other.actionId, event: "refund", valueCents: 1000,
    originalId: other.ref, evidence: "Refund reported by the sales desk" });
  const arm = report().arms[0];
  expect(arm.issues).toContain("attribution-conflict");
  expect(arm).toMatchObject({ acquired: 0, trialCents: 0 });
});

test.each([[0, 0], [1, 0], [-1, 700]])("dated zero delivery ending %i ms after signup limits trial cents to %i", (offset, expected) => {
  const { report, advance, settle, statement, event, credit } = setup({ spent: 700 });
  const signup = event("before-delivery", "buyer");
  statement(signup.occurredAt + offset);
  settle();
  credit([signup]);
  advance(14 * day);
  const arm = report().arms[0];
  expect(arm.trialCents).toBe(expected);
  if (offset >= 0) expect(arm.issues).toContain("attribution-conflict");
});

test("an unresolved claim on the same account in a different campaign blocks a trial", () => {
  const { run, report, advance, settle, claim, credit } = setup();
  credit();
  settle();
  advance(14 * day);
  run("draft", { channel, accountId: channel, campaign: "parallel", kind: "ad", id: "outstanding", amountCents: 300,
    source: url, review: reviewer, rights: "Owned", body: "Plan a tour", target: "Visitors" });
  claim("outstanding", "uncertain");
  const arm = report().arms[0];
  expect(arm.issues).toContain("outstanding-reservation");
  expect(arm.trialCents).toBe(0);
});

// spec/engine/index.md, "Compare acquisition targets against paid results"
test("binds each assumption to one product, campaign and paid goal and rejects commercial value for other motions", () => {
  const { w } = setup();
  const { brief } = w.tables(product).products.get(product);
  const target = { ...assumption, targetCpaCents: 5000 };
  const contribution = { ...assumption, unitContributionCents: 900719925474, conversionBps: 10000 };
  for (const motion of ["gpu", "fundraise", "job", "recruit"]) {
    w.create({ brief: { ...brief, id: motion, motion } });
    const explicit = economics(w, motion, { ...target, productId: motion });
    expect(explicit).toMatchObject({ productId: motion, motion, authorizesSpend: false, assumption: { basis: "explicit" },
      blendedGate: { exposures: 0, cpaSampleReady: false, costBasisCents: 0, cpaCents: null, assessedCpaCents: null } });
    expect(explicit.paid.channels[0]).toMatchObject({ placements: 0, spentCents: null, reading: "missing-paid-evidence" });
    expect(() => economics(w, motion, target)).toThrow("exact product");
    const derived = () => economics(w, motion, { ...contribution, productId: motion });
    if (motion === "gpu") expect(derived().assumption.targetCpaCents).toBe(contribution.unitContributionCents);
    else expect(derived).toThrow("Only product and GPU");
  }
  const before = w.store.verify();
  for (const invalid of [
    assumption, { ...target, ...contribution }, { ...target, campaign: "unknown" }, { ...target, campaign: "parallel" },
    { ...target, reviewed: false }, { ...target, currency: "EUR" }, { ...target, productId: "gpu" },
    { ...target, goal: "funded" }, { ...target, goal: "sale" }, { ...target, acquired: 20 }, { ...target, commit: true },
    ...[0, -1, 0.01, 9_000_000_000_001, "850"].map(targetCpaCents => ({ ...target, targetCpaCents })),
    ...[-1, 10001, 0.5].map(conversionBps => ({ ...contribution, conversionBps })),
    ...[-1, 900719925475, 0.1].map(unitContributionCents => ({ ...contribution, unitContributionCents })),
  ]) expect(() => economics(w, product, invalid)).toThrow();
  expect(w.store.verify()).toEqual(before);
});

// spec/engine/index.md, "Compare acquisition targets against paid results"
test("reads the Alpha Phone example through the CLI and leaves a campaign without paid channels empty", async () => {
  const dir = mkdtempSync(join(tmpdir(), "gtm-economics-"));
  const db = join(dir, "workspace.sqlite");
  const w = new Workspace(db);
  onTestFinished(() => { w.close(); rmSync(dir, { recursive: true, force: true }); });
  const launch: unknown = JSON.parse(readFileSync(new URL("../../../examples/launch/alpha-phone.json", import.meta.url), "utf8"));
  w.create(launch);
  const command = fileURLToPath(new URL("../src/main.ts", import.meta.url));
  const sample = "@" + fileURLToPath(new URL("../../../examples/launch/economics.json", import.meta.url));
  const cli = (path: string, ...args: string[]) =>
    promisify(execFile)(process.execPath, [command, "--db", path, "economics", "alpha-phone", ...args], { cwd: dir });
  const before = w.store.verify();
  const result: unknown = JSON.parse((await cli(db, sample)).stdout);
  expect(result).toMatchObject({ productId: "alpha-phone", campaign: "alpha-enthusiasts", authorizesSpend: false,
    assumption: { basis: "break-even", goal: "signup", targetCpaCents: 1000 },
    paid: { channels: [] } });
  const paid = S.decodeUnknownSync(S.Struct({ paid: S.Struct({ holds: S.Array(S.String) }) }))(result).paid;
  expect(paid.holds).toContain("no-paid-ad-channels");
  await expect(cli(db, sample, "--out", "plan.json")).rejects.toMatchObject({ code: 1 });
  await expect(cli(join(dir, "missing.sqlite"), sample)).rejects.toMatchObject({ code: 1 });
  expect(existsSync(join(dir, "missing.sqlite"))).toBe(false);
  expect(existsSync(join(dir, "plan.json"))).toBe(false);
  expect(w.store.verify()).toEqual(before);
}, 60_000);
