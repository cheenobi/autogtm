// spec/engine/index.md, "Story: Measure acquisition"
// spec/engine/index.md, "Story: Review an action before release"
// spec/engine/index.md, "Story: Coordinate parallel agents"
import { execFile } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { Schema as S } from "effect";
import { expect, onTestFinished, test } from "vitest";
import { adResults } from "../src/ad-results.ts";
import { agenda } from "../src/agenda.ts";
import { actionDigest } from "../src/browser-surfaces.ts";
import { day } from "../src/contacts.ts";
import { reserve } from "../src/dispatch.ts";
import { distribution } from "../src/distribution.ts";
import { Workspace } from "../src/engine.ts";
import { outcomes } from "../src/outcomes.ts";
import { fingerprint } from "../src/ledger.ts";

const execute = promisify(execFile);
const cli = fileURLToPath(new URL("../src/main.ts", import.meta.url));
const product = "sponsor";
const channel = "google-ads";
const reviewer = "placement-review";
const campaign = "spring";
const limits = { turns: 10, sends: 1, armed: true, perTask: 1600, daily: 1800, monthly: 2000 };
const url = "https://routes.example/pilot";

function setup() {
  const folder = mkdtempSync(join(tmpdir(), "ad-rehearsal-"));
  const db = join(folder, "private.sqlite");
  const w = new Workspace(db);
  onTestFinished(() => {
    w.close();
    rmSync(folder, { recursive: true, force: true });
  });
  const command = async (name: string, value: unknown = {}): Promise<unknown> => {
    const { stdout } = await execute(process.execPath, [cli, "--db", db, name, product, JSON.stringify(value)],
      { env: { ...process.env, MARKETING_BASE_URL: "" } });
    return JSON.parse(stdout);
  };
  w.create({ brief: { id: product, name: "Market Routes", description: "Self-guided walks", url,
    audience: "Tour operators", goals: ["Book a tour"], channels: [channel], markets: ["Brooklyn"], evidence: [url],
    audiences: [{ id: "visitors", audience: "Weekend visitors", campaign, channels: [channel],
      successMetric: "visit", hypothesis: "Visitors check tour dates." }] }, limits });
  const tables = w.tables(product);
  const run = (name: string, value: unknown = {}) => w.run(product, name, value);
  const advance = (milliseconds: number) => run("advance", { milliseconds });
  advance(0);
  advance(day - w.now() % day);
  const begins = w.now() + 1000, ends = begins + 600_000;
  run("account", { id: "private-desk", channel, sender: "Sample ad desk", dailyCap: 8, warmupDay: 15,
    suspended: false, risk: 0, linkFree: false });
  const source = { url, observedOn: new Date(w.now()).toISOString().slice(0, 10) };
  const cite = (claim: string) => ({ ...source, claim });
  const plan = {
    id: "private-placement", campaign, channel, accountId: "private-desk", headline: cite("Weekend tours"),
    alternatives: ["Hear local stories", "Tour Brooklyn markets"].map(cite),
    claims: ["Choose a guided route", "Listen on your own schedule"].map(cite),
    keyword: "weekend tours", match: "phrase", market: "Brooklyn", destination: url, goal: "visit", category: "standard",
    authorization: source, currency: "USD", amountCents: 1200, authorizedCents: 1500, begins, ends,
  };
  const preview = () => {
    const result = distribution(w, product, { op: "preview", plan });
    if (result.op !== "preview") throw new Error("Expected placement preview");
    return result;
  };
  const attest = (fact: object, note = "Synthetic check") => run("attest", { ...fact, reviewer, note });
  for (const fact of [plan.headline, ...plan.alternatives, ...plan.claims]) attest(fact);
  const [authority] = preview().required;
  attest(authority);
  const ready = preview();
  expect(ready.holds).toEqual([]);
  const proposal = distribution(w, product, { op: "draft", plan, preview: ready.preview });
  if (proposal.op !== "draft") throw new Error("Expected a distribution draft");
  const { packet, fingerprint: exact } = proposal.action;
  const id = packet.id;
  const select = { id, fingerprint: exact };
  const approve = () => run("approve", { ...select, reviewer });
  const reserveNow = () => w.store.transaction(() => reserve(tables, product, id, w.now(), exact));
  const query = () => adResults(w, product);
  const report = () => distribution(w, product, {});
  const pending = () => agenda(w, product, { group: "publishing" }).items;
  const receipt = "sim-" + channel + "-" + actionDigest(packet).slice(0, 24);
  const row = (mediaCents: number, clicks: number) => ({
    actionId: id, fingerprint: exact, receipt: fingerprint(receipt), channel, format: "responsive-search", currency: "USD",
    level: "ad", runRef: fingerprint("Synthetic run"), adRef: fingerprint("Synthetic ad"), proof: fingerprint(["bill", w.now()]),
    from: begins, through: w.now(), observed: w.now(), clickKind: "clicks", mediaCents, otherCents: 11, impressions: clicks * 50, clicks,
  });
  const review = (sample: ReturnType<typeof row>) => {
    const rows = [sample];
    const check = adResults(w, product, { rows });
    if (check.op !== "preview") throw new Error("Missing statement preview");
    expect(check.canCommit).toBe(true);
    return { rows, reviewer, preview: check.preview };
  };
  return { w, tables, run, command, advance, begins, ends, approve, reserveNow, report, pending, query,
    row, review, select, receipt, authority, attest };
}

// spec/engine/index.md, "Story: Rehearse a channel in the browser"
test("a CLI ad rehearsal keeps estimates out of booked spend and accepts reviewed reports through final coverage", async () => {
  const { command, w, run, approve, select, receipt, advance, row, review, query, report, ends, tables } = setup();
  approve();
  advance(1000);
  const delivered = await command("deliver", { ...select, intent: "rehearse" });
  expect(delivered).toMatchObject({ action: { receipt, state: { phase: "Confirmed", attempts: 1 },
    rehearsalEstimate: { spentCents: 1200, impressions: 727, clicks: 23 } } });
  expect(tables.actions.get(select.id).metrics).toBeUndefined();
  expect(run("performance-history", { id: select.id })).toEqual([]);
  expect(report()).toMatchObject({ actions: [{ measuredSpendCents: null, impressions: null, clicks: null,
    rehearsalEstimate: { spentCents: 1200 }, measurementSource: "unmeasured" }] });
  expect(query()).toMatchObject({ simulated: true, placements: [{ manual: false, measuredCents: null,
    gap: "missing", recommendation: "hold-for-review", last: null, rehearsalEstimate: { spentCents: 1200 } }] });
  expect(run("status")).toMatchObject({ totals: { measuredSpendCents: null, unmeasuredPlacements: 1,
    budgetExposureCents: 1200, spendCents: 1200 }, channels: [{ impressions: null, clicks: null, views: null }],
    audiences: [{ measuredSpendCents: null, budgetExposureCents: 1200 }] });
  expect(run("campaign-health", { campaign })).toMatchObject({ adImpressions: 0 });
  const manual = () => run("performance", { actionId: select.id, observed: w.now(), impressions: 5000, clicks: 42,
    spentCents: 2500, evidence: "Unreviewed" });
  advance(1000);
  const first = row(438, 3);
  const before = w.store.verify();
  expect(manual).toThrow("ad-results");
  const proposed = await command("ad-results", { rows: [first] });
  expect(proposed).toMatchObject({ canCommit: true, measuredDeltaCents: 449, selected: [{ previousMeasuredCents: null }] });
  expect(w.store.verify()).toEqual(before);
  const { preview } = S.decodeUnknownSync(S.Struct({ preview: S.String }))(proposed);
  const input = { rows: [first], preview, reviewer };
  expect(await command("ad-results", input)).toMatchObject({ replay: false, added: 1, measuredDeltaCents: 449 });
  const firstAudit = w.store.verify();
  expect(adResults(w, product, input)).toMatchObject({ replay: true, added: 0, measuredDeltaCents: 0 });
  expect(w.store.verify()).toEqual(firstAudit);
  expect(run("status")).toMatchObject({ totals: { measuredSpendCents: 449, budgetExposureCents: 1200, unmeasuredPlacements: 0 },
    channels: [{ impressions: 150, clicks: 3 }], audiences: [{ measuredSpendCents: 449 }] });
  advance(1000);
  expect(manual).toThrow("ad-results");
  expect(adResults(w, product, review(row(900, 6)))).toMatchObject({ measuredDeltaCents: 462 });
  advance(1000);
  const excess = review(row(2100, 8));
  expect(adResults(w, product, excess)).toMatchObject({ measuredDeltaCents: 1200,
    selected: [{ recommendation: "stop-over-cap" }], budgetCents: { daily: 2111, monthly: 2111, overBudget: true } });
  advance(ends - w.now());
  const notices = () => agenda(w, product).items.filter(item => item.next.command === "ad-results").map(item => item.reason);
  expect(notices()).toEqual(["ad-stop-over-cap", "ad-final-missing"]);
  expect(adResults(w, product, review(row(2100, 8)))).toMatchObject({ added: 1, measuredDeltaCents: 0 });
  expect(notices()).toEqual(["ad-stop-over-cap"]);
  expect(outcomes(w, product)).toMatchObject({ totals: { paidSpendCents: 2111 } });
  expect(query()).toMatchObject({ placements: [{ gap: "covered", missing: false, measurementSource: "ad-results",
    rehearsalEstimate: { spentCents: 1200 }, measuredCents: 2111, last: { through: ends, clicks: 8 } }] });
  expect(report()).toMatchObject({ actions: [{ measuredSpendCents: 2111, measurementSource: "ad-results",
    clicks: 8, impressions: 400, checklist: { flight: { providerStop: "unverified" } } }] });
  expect(run("status")).toMatchObject({ totals: { measuredSpendCents: 2111, budgetExposureCents: 2111,
    dailyExposureCents: 2111, monthlyExposureCents: 2111, acquisitions: 0, reservedCents: 0 }, audiences: [{ successes: 0 }] });
  expect(run("performance-history", { id: select.id })).toHaveLength(4);
  expect(tables.actions.list()).toHaveLength(1);
  expect(tables.replies.list()).toEqual([]);
  expect(tables.results.list()).toEqual([]);
}, 90_000);

// spec/engine/index.md, "Check the current placement before suggesting release"
test("the private checklist and agenda surface the same launch, budget, evidence and expiry gates as reservation", () => {
  const { w, run, select, approve, reserveNow, advance, report, pending, begins, ends, attest, authority, tables } = setup();
  const location = { command: "distribution", input: {}, pointer: "/actions/0" };
  expect(pending()).toMatchObject([{ reason: "draft-review", blocked: true, next: location }]);
  approve();
  expect(pending()).toMatchObject([{ reason: "scheduled", next: location }]);
  expect(reserveNow).toThrow("pending schedule");
  advance(1000);
  const before = w.store.verify();
  expect(pending()).toMatchObject([{ reason: "approved-review", blocked: false, next: location }]);
  expect(report()).toMatchObject({ held: 0, actions: [{ actionId: select.id, checklist: {
    approval: "recorded", evidence: "current", creative: { headline: "Weekend tours", asset: null },
    audience: { market: "Brooklyn", automaticExpansion: false, audienceUploads: false },
    billing: { currency: "USD", maximumPayableCents: 1200, authorizedCents: 1500 },
    flight: { begins, ends, providerStop: "unverified" } } }] });
  expect(w.store.verify()).toEqual(before);
  run("limits", { ...limits, daily: 1000 });
  expect(pending()).toMatchObject([{ reason: "placement-held", blocked: true, next: location }]);
  expect(reserveNow).toThrow("headroom");
  run("limits", limits);
  attest(authority, "Approval basis changed");
  expect(reserveNow).toThrow("Distribution evidence");
  expect(pending()).toMatchObject([{ reason: "placement-held", next: location }]);
  expect(report()).toMatchObject({ held: 1, actions: [{ holds: ["Evidence or settings changed"] }] });
  advance(ends - w.now());
  const expired = w.store.verify();
  expect(reserveNow).toThrow("expired");
  expect(pending()).toMatchObject([{ reason: "placement-expired", blocked: true, next: location }]);
  expect(JSON.stringify(pending())).not.toMatch(/private-|distribution-|Brooklyn|weekend tours|routes\.example|[0-9a-f]{64}/iu);
  expect(report()).toMatchObject({ held: 1, actions: [{ phase: "Approved", checklist: { evidence: "placement-expired" } }] });
  expect(tables.actions.get(select.id)).toMatchObject({ state: { phase: "Approved", attempts: 0 } });
  expect(w.store.verify()).toEqual(expired);
});

// spec/engine/index.md, "Story: Rehearse a channel in the browser"
test("only an audited legacy browser outcome can be read as an estimate, never a manually copied receipt", () => {
  for (const browser of [true, false]) {
    const { w, run, select, receipt, tables, approve, advance, reserveNow, query, review, row } = setup();
    approve();
    advance(1000);
    reserveNow();
    run("reconcile", { id: select.id, evidence: receipt, outcome: "confirmed", reviewer });
    const prior = tables.actions.get(select.id);
    const metrics = { spentCents: 1200, impressions: 727, clicks: 23 };
    w.store.transaction(() => tables.actions.put(select.id, { ...prior, metrics }, w.now(),
      browser ? "provider outcome" : "manual snapshot"));
    advance(1000);
    const before = w.store.verify();
    if (browser) {
      expect(query()).toMatchObject({ placements: [{ manual: false, measuredCents: null, rehearsalEstimate: metrics }] });
      expect(run("status")).toMatchObject({ totals: { measuredSpendCents: null, budgetExposureCents: 1200 } });
      expect(w.store.verify()).toEqual(before);
      expect(adResults(w, product, review(row(100, 1)))).toMatchObject({ added: 1, measuredDeltaCents: 111 });
      expect(query()).toMatchObject({ placements: [{ measurementSource: "ad-results", measuredCents: 111,
        rehearsalEstimate: metrics }] });
    } else {
      expect(query()).toMatchObject({ placements: [{ manual: true, measuredCents: 1200,
        measurementSource: "unbound", rehearsalEstimate: null }] });
      expect(run("status")).toMatchObject({
        totals: { measuredSpendCents: null, budgetExposureCents: 1200, unmeasuredPlacements: 1 },
        audiences: [{ measuredSpendCents: null, unmeasuredPlacements: 1 }],
        channels: [{ unmeasuredPlacements: 1, impressions: null, clicks: null, views: null }],
      });
      expect(outcomes(w, product)).toMatchObject({ totals: { paidSpendCents: null, costPerPaidAcquisitionCents: null } });
      expect(run("campaign-health", { campaign })).toMatchObject({ adImpressions: 0, spentCents: 1200 });
      expect(adResults(w, product, { rows: [row(100, 1)] })).toMatchObject({ canCommit: false, held: 1 });
      expect(w.store.verify()).toEqual(before);
    }
  }
});
