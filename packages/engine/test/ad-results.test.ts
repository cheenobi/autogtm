// spec/engine/index.md, "Story: Measure acquisition and guard paid distribution"
// spec/engine/index.md, "Story: Review one exact action before release"
import { paidClose } from "../src/paid-close.ts";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Schema as S } from "effect";
import { expect, onTestFinished, test } from "vitest";
import { adResults } from "../src/ad-results.ts";
import { agenda } from "../src/agenda.ts";
import { registerAsset } from "../src/assets.ts";
import { day } from "../src/contacts.ts";
import { reserve } from "../src/dispatch.ts";
import { distribution } from "../src/distribution.ts";
import { distributionPlan } from "../src/distribution-check.ts";
import { Workspace } from "../src/engine.ts";
import { fingerprint, parse } from "../src/ledger.ts";
import { brief, limits } from "../src/records.ts";
import { campaignHealth, checkSpend } from "../src/spending.ts";
import { socialExamples } from "../src/social-input.ts";

const file = (name: string): unknown => JSON.parse(readFileSync(new URL("../../../examples/launch/" + name + ".json", import.meta.url), "utf8"));
const product = parse(S.Struct({ brief, limits }), file("product"));
const demo = parse(S.Struct({ rows: S.Array(S.JsonObject) }), file("ad-results")).rows[0];
const scenario = S.decodeUnknownSync(S.Struct({
  observations: S.Array(S.JsonObject), ad: S.Struct({ plan: distributionPlan }),
}))(file("distribution"));
const variants = {
  "google-ads": ["responsive-search", "clicks"], "meta-ads": ["instagram-feed", "link-clicks"],
  "linkedin-ads": ["single-image", "landing-page-clicks"], "tiktok-ads": ["non-spark-vertical", "destination-clicks"],
  "x-ads": ["promoted-post", "link-clicks"],
};
type Channel = keyof typeof variants;
const reviewer = "review-operator";

function setup(channel: Channel = "google-ads") {
  const w = new Workspace(":memory:");
  onTestFinished(() => w.close());
  const productId = product.brief.id;
  const channels = [...new Set([...product.brief.channels, channel])];
  w.create({ brief: { ...product.brief, channels }, limits: {
    ...product.limits, armed: true, perTask: 20_000, daily: 30_000, monthly: 40_000,
  } });
  const run = (command: string, data: unknown) => w.run(productId, command, data);
  const advance = (milliseconds: number) => run("advance", { milliseconds });
  advance(day - w.now() % day);
  const at = w.now();
  const tables = w.tables(productId);
  run("account", { id: channel, channel, sender: "Sample ad desk", dailyCap: 10, warmupDay: 15, risk: 0, suspended: false, linkFree: false });
  for (const observation of scenario.observations) run("attest", observation);
  const attest = (input: object) => run("attest", { ...input, reviewer: "Demo authority", note: "Synthetic verification" });
  const original = scenario.ad.plan;
  if (original.channel !== "meta-ads") throw new Error("Missing demonstration ad");
  const { asset, placement, ...base } = original;
  const alternatives = ["Brooklyn market tours", "Self-guided audio walks"].map(claim => ({ ...original.headline, claim }));
  if (channel === "google-ads") {
    for (const line of alternatives) attest(line);
  } else {
    const folder = mkdtempSync(join(tmpdir(), "ad-report-"));
    onTestFinished(() => rmSync(folder, { recursive: true, force: true }));
    const video = channel === "tiktok-ads";
    const path = join(folder, video ? "preview.mp4" : "preview.png");
    writeFileSync(path, Buffer.from(video ? socialExamples.youtube.videoBase64 :
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+kvYsAAAAASUVORK5CYII=", "base64"));
    registerAsset(w, productId, { id: asset, path, description: "Reviewed sample" });
    if (video) {
      run("asset-review", { id: asset, stage: "VideoScript", evidence: "Reviewed script" });
      run("asset-review", { id: asset, stage: "VideoVoiceRender", evidence: "Reviewed audio", safetyLintPass: true });
    }
    run("asset-review", { id: asset, stage: "VideoQa", evidence: "Checked media", safetyLintPass: true, qaApproved: true });
  }
  const keyword = "audio walks";
  const variant = channel === "google-ads" ? { match: "phrase", keyword, alternatives }
    : channel === "linkedin-ads" ? { asset, members: 500, jobFunction: "marketing" }
    : channel === "tiktok-ads" ? { asset, sound: "original" }
    : channel === "x-ads" ? { asset, keyword } : { asset, placement };
  function launch(id = "first", confirm = true) {
    const plan = { ...base, ...variant, id, campaign: id, channel, accountId: channel, begins: at, ends: at + day,
      amountCents: 12_000, authorizedCents: 15_000 };
    const preview = () => {
      const result = distribution(w, productId, { op: "preview", plan });
      if (result.op !== "preview") throw new Error("Missing distribution preview");
      return result;
    };
    for (const fact of preview().required) attest(fact);
    const ready = preview();
    expect(ready.holds).toEqual([]);
    const draft = distribution(w, productId, { op: "draft", plan, preview: ready.preview });
    if (draft.op !== "draft") throw new Error("Missing placement");
    const { action } = draft;
    const actionId = action.packet.id;
    run("approve", { id: actionId, fingerprint: action.fingerprint, reviewer });
    w.store.transaction(() => reserve(tables, productId, actionId, w.now(), action.fingerprint));
    const evidence = "Private synthetic receipt " + id;
    if (confirm) run("reconcile", { id: actionId, outcome: "confirmed", evidence, reviewer });
    const [format, clickKind] = variants[channel];
    return { ...demo, actionId, fingerprint: action.fingerprint, receipt: fingerprint(evidence),
      channel, format, clickKind, from: at, through: at + 500, observed: at + 1000,
      proof: fingerprint("report-" + id), adRef: fingerprint("ad-" + id) };
  }
  const query = (value: unknown = {}) => adResults(w, productId, value);
  const preview = (rows: unknown[]) => {
    const report = query({ rows });
    if (report.op !== "preview") throw new Error("Missing report preview");
    return report;
  };
  const submit = (rows: unknown[]) => query({ rows, preview: preview(rows).preview, reviewer });
  return { w, productId, run, launch, query, preview, submit, tables, advance, at };
}

test.each(["google-ads", "meta-ads", "linkedin-ads", "x-ads", "tiktok-ads"] as const)(
  "records a reviewed %s placement without creating a response or leaking its receipt", channel => {
    const { w, launch, query, run, preview, tables, advance } = setup(channel);
    const row = launch();
    advance(1500);
    expect(query()).toMatchObject({ placements: [{ measuredCents: null, missing: true, receipt: row.receipt, last: null }] });
    const before = w.store.verify();
    const check = preview([row]);
    expect(check).toMatchObject({ canCommit: true, held: 0, measuredDeltaCents: 657,
      selected: [{ channel, spentCents: 657, clicksPerImpressionBps: 170, recommendation: "monitor" }],
      budgetCents: { baseline: { daily: 12000 }, projected: { daily: 12000 } } });
    expect(w.store.verify()).toEqual(before);
    const input = { rows: [row], preview: check.preview, reviewer };
    expect(query(input)).toMatchObject({ op: "import", replay: false, added: 1 });
    expect(tables.performance.list()).toEqual([{ actionId: row.actionId, observed: row.observed, spentCents: 657,
      impressions: 1346, clicks: 23, evidence: row.proof }]);
    const committed = w.store.verify();
    expect(query(input)).toMatchObject({ replay: true, added: 0, measuredDeltaCents: 0 });
    expect(() => query({ ...input, reviewer: "somebody-else" })).toThrow(/reviewer/);
    expect(w.store.verify()).toEqual(committed);
    expect(JSON.stringify(query())).not.toContain("Private synthetic receipt");
    expect(run("status", {})).toMatchObject({ totals: { measuredSpendCents: 657, unmeasuredPlacements: 0 } });
    expect(tables.results.list()).toEqual([]);
    expect(tables.replies.list()).toEqual([]);
    expect(query()).toMatchObject({ placements: [{ lifetimeGoalEvents: 0, last: { proof: row.proof, clickKind: row.clickKind } }] });
    run("attribute", { id: "verified", actionId: row.actionId, event: "visit", evidence: "Synthetic landing record" });
    expect(query()).toMatchObject({ placements: [{ lifetimeGoalEvents: 1 }] });
  },
);

test("adds only the cumulative increase, keeps zero distinct and flags real overspend even when approvals were higher", () => {
  const { launch, query, submit, preview, tables, advance, at } = setup();
  const row = launch();
  advance(5000);
  const zero = { ...row, impressions: 0, clicks: 0, mediaCents: 0, otherCents: 0, proof: fingerprint("zero") };
  expect(preview([zero])).toMatchObject({ canCommit: true, selected: [{ clicksPerImpressionBps: null, measuredDeltaCents: 0 }] });
  submit([zero]);
  const first = { ...row, through: at + 1500, observed: at + 2000 };
  expect(submit([first])).toMatchObject({ measuredDeltaCents: 657 });
  const revised = { ...first, through: at + 2500, observed: at + 3000, mediaCents: 12_040, otherCents: 20,
    clicks: 3_000, impressions: 1_500, proof: fingerprint("overrun") };
  expect(preview([revised])).toMatchObject({
    canCommit: true, measuredDeltaCents: 11_403, budgetCents: { baseline: { daily: 12000 }, projected: { daily: 12060 } },
    selected: [{ recommendation: "stop-over-cap", clicksPerImpressionBps: 20000 }],
  });
  submit([revised]);
  expect(query()).toMatchObject({ placements: [{ measuredCents: 12060, recommendation: "stop-over-cap" }] });
  expect(tables.actions.get(row.actionId)).toMatchObject({ state: { phase: "Confirmed" }, metrics: { spentCents: 12060 } });
  expect(tables.performance.list()).toHaveLength(3);
});

test("holds every row on duplicate references, missing cost, incompatible click basis or a stale exact preview", () => {
  const { w, launch, preview, query, submit, tables, advance, at } = setup();
  const first = launch();
  const second = launch("second");
  advance(5000);
  const audit = w.store.verify();
  for (const changed of [
    { otherCents: null }, { impressions: null }, { proof: first.proof }, { adRef: first.adRef },
    { receipt: first.receipt }, { fingerprint: first.fingerprint }, { clickKind: "link-clicks" },
    { format: "promoted-post" }, { from: at + 1 }, { through: at + day + 1 }, { observed: at + 5001 },
    { through: at + 1100 }, { impressions: 0 },
  ]) {
    const rows = [first, { ...second, ...changed }];
    const review = preview(rows);
    expect(review).toMatchObject({ canCommit: false, measuredDeltaCents: null, budgetCents: { projected: null } });
    expect(review.selected[1].holds.length).toBeGreaterThan(0);
    expect(() => query({ rows, preview: review.preview, reviewer })).toThrow(/holds/);
  }
  expect(preview([first, first]).held).toBe(2);
  expect(w.store.verify()).toEqual(audit);
  const stale = preview([first, second]).preview;
  expect(() => query({ rows: [second], preview: stale, reviewer })).toThrow(/fresh/);
  expect(submit([first])).toMatchObject({ added: 1 });
  expect(() => query({ rows: [first, second], preview: stale, reviewer })).toThrow(/holds/);
  expect(tables.performance.list()).toHaveLength(1);
  expect(tables.actions.get(second.actionId).metrics).toBeUndefined();
  expect(preview([{ ...second, adRef: first.adRef }])).toMatchObject({ canCommit: false, held: 1 });
  expect(submit([second])).toMatchObject({ added: 1 });
});

// spec/engine/index.md, "Story: Coordinate parallel agents"
test("records both placements once and carries an overrun into the remaining product budget", () => {
  const { w, productId, run, launch, query, preview, tables, advance } = setup();
  const rows = [
    { ...launch(), mediaCents: 19_400, otherCents: 0 },
    { ...launch("second"), mediaCents: 10_000, otherCents: 0 },
  ];
  advance(1500);
  const plan = preview(rows);
  expect(plan).toMatchObject({
    canCommit: true, measuredDeltaCents: 29_400, budgetCents: { projected: { daily: 31_400, overBudget: true } },
    selected: [{ recommendation: "stop-over-cap" }, { recommendation: "stop-over-budget" }],
  });
  const input = { rows, preview: plan.preview, reviewer };
  expect(query(input)).toMatchObject({ added: 2, measuredDeltaCents: 29_400 });
  const audit = w.store.verify();
  expect(query(input)).toMatchObject({ replay: true, added: 0 });
  expect(tables.performance.list()).toHaveLength(2);
  expect(w.store.verify()).toEqual(audit);
  const stops = () => agenda(w, productId).items.filter(item => item.next.command === "ad-results");
  const notices = [
    { reason: "ad-stop-over-cap", priority: 0, group: "safety", next: { pointer: "/placements/0" } },
    { reason: "ad-stop-over-budget", priority: 0, group: "safety", next: { pointer: "/placements/1" } },
  ];
  expect(stops()).toMatchObject(notices);
  run("pause", { reason: "Review the overrun" });
  expect(stops()).toMatchObject(notices);
  run("lockdown", { reviewer, reason: "Confirm provider status" });
  expect(stops()).toMatchObject(notices);
  const later = { ...rows[0], observed: w.now(), through: w.now(), proof: fingerprint("later") };
  expect(preview([later]).canCommit).toBe(false);
  expect(preview([later]).freeze).toContain("Keep the freeze in force");
  expect(() => query({ rows: [later], reviewer, preview: preview([later]).preview })).toThrow(/active/);
  expect(tables.performance.list()).toHaveLength(2);
});

test("uses the latest observation even when an older row is stored last", () => {
  const { w, launch, query, preview, submit, advance, at, tables } = setup();
  const first = launch();
  advance(5000);
  submit([first]);
  const second = { ...first, through: at + 1700, observed: at + 2000, mediaCents: 750, proof: fingerprint("second") };
  submit([second]);
  const key = fingerprint([first.actionId, first.observed]);
  w.store.transaction(() => tables.performance.put(key, tables.performance.get(key), w.now(), "restore unchanged older statement"));
  expect(query()).toMatchObject({ placements: [{ manual: false, measuredCents: 762, last: { proof: second.proof } }] });
  const next = { ...second, mediaCents: 780, proof: fingerprint("next") };
  expect(preview([{ ...next, through: at + 1300, observed: at + 1500 }]).canCommit).toBe(false);
  expect(submit([{ ...next, through: at + 2500, observed: at + 3000 }])).toMatchObject({ added: 1, measuredDeltaCents: 30 });
  expect(tables.performance.list()).toHaveLength(3);
});

test("rejects declining totals, shortened windows, changed runs, repeated proof and disguised duplicate coverage", () => {
  const { launch, query, preview, submit, advance, at, tables } = setup();
  const first = launch();
  advance(10_000);
  submit([first]);
  const next = { ...first, observed: at + 2500, through: at + 2000, proof: fingerprint("second reading") };
  expect(preview([{ ...next, clicks: 0 }]).historyReview).toContain("performance-history");
  for (const changed of [
    { mediaCents: 644, otherCents: 20 }, { otherCents: 10, mediaCents: 760 }, { clicks: 22 }, { impressions: 1345 },
    { through: first.through }, { through: first.through - 1 }, { observed: first.observed },
    { runRef: fingerprint("other run") }, { adRef: fingerprint("other ad") }, { proof: first.proof },
  ]) expect(preview([{ ...next, ...changed }]).canCommit).toBe(false);
  expect(tables.performance.list()).toHaveLength(1);
  advance(day);
  expect(query()).toMatchObject({ placements: [{ missing: true, recommendation: "verify-stop" }] });
  submit([{ ...next, through: at + day, observed: at + day + 100 }]);
  expect(query()).toMatchObject({ placements: [{ missing: false, recommendation: "verify-stop" }] });
});

test("refuses foreign, unconfirmed, manually measured or frozen placements and raw identities", () => {
  const { w, launch, query, preview, run, advance, at } = setup();
  const row = launch();
  const pending = launch("pending", false);
  advance(2000);
  expect(preview([pending]).canCommit).toBe(false);
  w.create({ ...product, brief: { ...product.brief, id: "second-product" } });
  expect(adResults(w, "second-product", { rows: [row] })).toMatchObject({ held: 1, canCommit: false });
  for (const extra of [{ currency: "EUR" }, { level: "campaign" }, { email: "private@example.test" },
    { clicks: 3.5 }, { runRef: "raw-campaign-id" }, { proof: "raw dashboard receipt" }]) {
    expect(() => query({ rows: [{ ...row, ...extra }] })).toThrow(/USD ad rows/);
  }
  const ready = preview([row]);
  run("pause", { reason: "Check billing" });
  expect(preview([row]).canCommit).toBe(false);
  expect(() => query({ rows: [row], preview: ready.preview, reviewer })).toThrow(/active/);
  run("resume", { reason: "Reviewed" });
  run("performance", { actionId: row.actionId, observed: at + 250, spentCents: 100, impressions: 10, clicks: 1, evidence: "Manual" });
  expect(query()).toMatchObject({ placements: [{ manual: true, measuredCents: 100, missing: true }] });
  expect(run("status", {})).toMatchObject({ totals: { measuredSpendCents: null, unmeasuredPlacements: 1,
    budgetExposureCents: 24000, reservedCents: 12000 } });
  expect(w.run("second-product", "status", {})).toMatchObject({
    actions: [], totals: { measuredSpendCents: null, budgetExposureCents: 0, unmeasuredPlacements: 0 },
  });
  expect(preview([row]).selected[0].holds).toContain("Manual performance history needs reconciliation");
  const review = agenda(w, product.brief.id, { group: "receipts" }).items.find(item => item.reason === "ad-manual");
  expect(review).toMatchObject({ reason: "ad-manual", priority: 1, next: { command: "ad-results", pointer: "/placements/0" } });
});

// spec/engine/index.md, "Reconcile a provider stop and the final bill for a paid placement"
test("checks the actual provider stop, keeps an independent bill and reopens on late delivery", () => {
  const { w, productId, run, launch, query, submit, advance, at, tables } = setup();
  const first = launch();
  const second = launch("second");
  advance(2 * day);
  const through = at + day;
  const record = { ...first, through, lastDeliveryAt: through, observed: through + 1000 };
  submit([record]);
  const report = () => paidClose(w, productId);
  const paid = report();
  if (paid.op !== "report") throw new Error("Expected a closeout report");
  const index = paid.placements.findIndex(entry => entry.binding.actionId === first.actionId);
  const order = paid.placements[index], other = paid.placements[1 - index];
  expect(other.binding.actionId).toBe(second.actionId);
  expect(order).toMatchObject({ binding: { actionId: first.actionId }, lastDeliveryAt: through });
  const review = (record: unknown) => {
    const result = paidClose(w, productId, { record });
    if (result.op !== "preview") throw new Error("Expected a payment preview");
    return result;
  };
  const commit = (record: unknown) => paidClose(w, productId, { record, preview: review(record).preview, reviewer });
  const stop = { ...order.binding, kind: "stop", providerStopped: true, stoppedAt: through,
    observed: through + 2000, proof: fingerprint("stopped at provider") };
  expect(query()).toMatchObject({ placements: [{ recommendation: "verify-stop" }, { recommendation: "verify-stop" }] });
  const before = w.store.verify();
  for (const change of [
    { fingerprint: second.fingerprint }, { stoppedAt: through - 1 }, { stoppedAt: stop.observed + 1 },
    { observed: record.observed }, { observed: w.now() + 1 }, { proof: record.proof }, { receipt: second.receipt },
  ]) expect(review({ ...stop, ...change }).canCommit, JSON.stringify(change)).toBe(false);
  expect(() => review({ ...stop, providerStopped: false })).toThrow();
  expect(() => review({ ...stop, rawAccount: "Private account" })).toThrow();
  const preview = review(stop);
  expect(preview.canCommit).toBe(true);
  expect(w.store.verify()).toEqual(before);
  run("pause", { reason: "Inspect stale stop proof" });
  expect(review(stop).canCommit).toBe(false);
  expect(() => commit(stop)).toThrow("Resolve holds");
  run("resume", { reason: "Continue" });
  expect(commit(stop)).toMatchObject({ replay: false });
  const placements = () => {
    const check = query();
    if (check.op !== "report") throw new Error("Missing ad report");
    return check.placements;
  };
  expect(placements()[index]).toMatchObject({ actionId: first.actionId, providerStop: "verified", recommendation: "provider-stopped", gap: "covered" });
  expect(placements()[1 - index]).toMatchObject({ actionId: second.actionId, recommendation: "verify-stop" });
  const checks = () => agenda(w, productId, { limit: 100 }).items;
  expect(checks().filter(row => row.reason === "ad-verify-stop")).toHaveLength(1);
  expect(checks().find(row => row.reason === "payment-invoice")).toMatchObject({
    group: "receipts", next: { command: "paid-close", pointer: "/placements/" + index },
  });
  const bill = { ...order.binding, kind: "invoice", currency: "USD", invoiceRef: fingerprint("order invoice"),
    totalCents: 657, final: true, through, observed: through + 3000, proof: fingerprint("provider invoice") };
  const expected = review(bill).preview;
  expect(commit(bill)).toMatchObject({ replay: false });
  const saved = w.store.verify();
  expect(paidClose(w, productId, { record: bill, preview: expected, reviewer })).toMatchObject({ replay: true });
  expect(() => paidClose(w, productId, { record: bill, preview: expected, reviewer: "different" })).toThrow("different");
  expect(review({ ...bill, ...other.binding, proof: fingerprint("new proof") }).canCommit).toBe(false);
  expect(review({ ...bill, observed: through + 3100, proof: fingerprint("lower charge"), totalCents: 656 }).canCommit).toBe(false);
  expect(checks().some(row => row.reason === "payment-invoice")).toBe(false);
  expect(w.store.verify()).toEqual(saved);
  const late = { ...bill, totalCents: 12501, through: through + 4000, lastDeliveryAt: through + 4000, observed: through + 5000, proof: fingerprint("provider overrun") };
  expect(review(late)).toMatchObject({ canCommit: true, overrun: true });
  commit(late);
  expect(placements()[index]).toMatchObject({ actionId: first.actionId, providerStop: "reopened", recommendation: "stop-over-cap",
    measuredCents: 657, invoiceCents: 12501 });
  expect(placements()[1 - index]).toMatchObject({ actionId: second.actionId, measuredCents: null });
  const reopened = report();
  if (reopened.op !== "report") throw new Error("Missing provider report");
  expect(reopened.placements[index]).toMatchObject({ lateDelivery: true, issue: "payment-reopened", binding: order.binding });
  expect(reopened.placements[1 - index]).toMatchObject({ owner: true, binding: other.binding });
  expect(checks().find(row => row.reason === "payment-reopened")).toMatchObject({ priority: 0 });
  expect(run("status", {})).toMatchObject({ totals: { budgetExposureCents: 24501, measuredSpendCents: null } });
  expect(review({ ...stop, observed: through + 6000, proof: fingerprint("uncovered") }).canCommit).toBe(false);
  commit({ ...stop, stoppedAt: late.through, observed: through + 7000, proof: fingerprint("second stop") });
  expect(checks().some(row => row.reason === "payment-overrun")).toBe(true);
  expect(tables.performance.list()).toHaveLength(1);
  expect(tables.paidReviews.list()).toHaveLength(4);
});

test("reopens an early stop when a reviewed provider statement contradicts the boundary", () => {
  const { w, productId, launch, query, submit, advance, at } = setup();
  const first = launch();
  advance(10_000);
  submit([first]);
  const records = paidClose(w, productId);
  if (records.op !== "report") throw new Error("Expected a confirmed order");
  const record = { ...records.placements[0].binding, kind: "stop", providerStopped: true, stoppedAt: first.through,
    observed: at + 2000, proof: fingerprint("cut campaign short") };
  const preview = paidClose(w, productId, { record });
  if (preview.op !== "preview") throw new Error("Missing review");
  paidClose(w, productId, { record, reviewer, preview: preview.preview });
  expect(query()).toMatchObject({ placements: [{ gap: "covered", providerStop: "verified" }] });
  submit([{ ...first, through: at + 2500, observed: at + 3000, proof: fingerprint("late impressions"), impressions: 1401 }]);
  expect(query()).toMatchObject({ placements: [{ providerStop: "reopened", recommendation: "verify-stop" }] });
});

// spec/engine/index.md, "Reconcile a provider stop and the final bill for a paid placement"
function billingSession() {
  const context = setup();
  const { w, productId, launch } = context;
  const first = launch();
  const report = () => paidClose(w, productId);
  const initial = report();
  if (initial.op !== "report") throw new Error("Missing provider report");
  const { binding } = initial.placements[0];
  function commit(record: unknown) {
    const result = paidClose(w, productId, { record });
    if (result.op !== "preview") throw new Error("Missing provider review");
    expect(result.holds).toEqual([]);
    return paidClose(w, productId, { record, preview: result.preview, reviewer });
  }
  const stop = { ...binding, kind: "stop", providerStopped: true, proof: fingerprint("confirmed stop") };
  const invoice = { ...binding, kind: "invoice", currency: "USD", invoiceRef: fingerprint("ad invoice"),
    proof: fingerprint("ad cost"), final: true };
  return { ...context, stop, invoice, commit, first, report };
}

test("separates delivery from a period close before and after the stop", () => {
  const { first, query, preview, advance, at, submit, report, stop, invoice, commit } = billingSession();
  advance(35 * day);
  const stoppedAt = at + day / 2;
  const statement = { ...first, through: at + day - 100, observed: at + day };
  submit([statement]);
  commit({ ...stop, stoppedAt, observed: at + day + 100 });
  submit([{ ...statement, through: at + day, observed: at + day + 200, proof: fingerprint("no changes") }]);
  commit({ ...invoice, totalCents: 657, through: at + 31 * day, observed: at + 32 * day });
  expect(report()).toMatchObject({ placements: [{ stopped: "verified", lateDelivery: false, issue: "none" }] });
  expect(query()).toMatchObject({ placements: [{ requiredThrough: stoppedAt, gap: "covered", providerStop: "verified" }] });
  const revision = { ...statement, through: at + day, observed: at + 33 * day, proof: fingerprint("extra delivery"), impressions: 1600 };
  expect(preview([{ ...revision, lastDeliveryAt: at - 1 }]).canCommit).toBe(false);
  expect(preview([{ ...revision, lastDeliveryAt: at + day + 1 }]).canCommit).toBe(false);
  submit([revision]);
  expect(report()).toMatchObject({ placements: [{ stopped: "reopened" }] });
});

// spec/engine/index.md, "Correct an ad delivery time without recounting spend"
// spec/engine/index.md, "Reconcile a provider stop and the final bill for a paid placement"
test.each(["statement", "invoice"])("reopens a stop on a later %s delivery alone and never books the same excess twice", basis => {
  const { w, productId, first, query, preview, advance, at, submit, report, stop, invoice, commit, tables, run } = billingSession();
  advance(35 * day);
  const through = at + day, stoppedAt = at + day / 2;
  const statement = { ...first, through, observed: through + 100, mediaCents: 12500, otherCents: 0 };
  const bill = { ...invoice, through, observed: through + 200, totalCents: 12500 };
  submit([statement]);
  commit(bill);
  commit({ ...stop, observed: through + 300, stoppedAt });
  const baseline = tables.actions.get(first.actionId);
  expect(baseline.overages).toEqual([{ at: w.now(), cents: 500 }]);
  const inspect = (record: object) => {
    if (basis === "statement") return preview([record]);
    const result = paidClose(w, productId, { record });
    if (result.op !== "preview") throw new Error("Expected a payment preview");
    return result;
  };
  const save = (record: object, preview: string) => basis === "statement"
    ? query({ rows: [record], preview, reviewer })
    : paidClose(w, productId, { record, preview, reviewer });
  const source = basis === "statement" ? statement : bill;
  const correction = { ...source, proof: fingerprint("later only"), observed: through + 500, lastDeliveryAt: stoppedAt + 1 };
  const stale = inspect(correction);
  expect(stale.canCommit).toBe(true);
  const boundary = { proof: fingerprint("delivery at stop"), observed: through + 400, lastDeliveryAt: stoppedAt };
  if (basis === "statement") commit({ ...bill, ...boundary });
  else expect(submit([{ ...statement, ...boundary }])).toMatchObject({ measuredDeltaCents: 0 });
  expect(report()).toMatchObject({ placements: [{ stopped: "verified", lastDeliveryAt: stoppedAt }] });
  expect(() => save(correction, stale.preview)).toThrow(/fresh/);
  const before = w.store.verify();
  const lower = basis === "statement" ? [{ mediaCents: 12499 }, { impressions: 1345 }, { clicks: 22 }]
    : [{ totalCents: 12499 }, { final: false }];
  for (const patch of [
    { lastDeliveryAt: stoppedAt }, { lastDeliveryAt: stoppedAt - 1 }, { lastDeliveryAt: through + 1 },
    { through: through - 1 }, { proof: boundary.proof }, { observed: source.observed }, { observed: w.now() + 1 }, ...lower,
  ]) {
    const record = { ...correction, ...patch };
    const check = inspect(record);
    expect(check.canCommit, JSON.stringify(patch)).toBe(false);
    expect(() => save(record, check.preview)).toThrow(/holds/);
  }
  expect(inspect({ ...source, observed: correction.observed, proof: correction.proof }).canCommit).toBe(false);
  expect(w.store.verify()).toEqual(before);
  const current = inspect(correction);
  expect(current.canCommit).toBe(true);
  if (basis === "statement") expect(current).toMatchObject({ measuredDeltaCents: 0 });
  expect(save(correction, current.preview)).toMatchObject({ replay: false });
  expect(report()).toMatchObject({ placements: [{ stopped: "reopened", issue: "payment-reopened", lastDeliveryAt: stoppedAt + 1 }] });
  expect(query()).toMatchObject({ placements: [{ providerStop: "reopened", requiredThrough: through, lastDeliveryAt: stoppedAt + 1 }] });
  expect(agenda(w, productId, { limit: 100 }).items.find(item => item.reason === "payment-reopened")).toMatchObject({ priority: 0 });
  expect(tables.actions.get(first.actionId)).toMatchObject({ overages: baseline.overages, metrics: baseline.metrics });
  expect(run("status", {})).toMatchObject({ totals: { measuredSpendCents: 12500, budgetExposureCents: 12500,
    dailyExposureCents: 500, monthlyExposureCents: 500 } });
  commit({ ...stop, stoppedAt: stoppedAt + 1, observed: through + 600, proof: fingerprint("verified updated stop") });
  const saved = w.store.verify();
  expect(save(correction, current.preview)).toMatchObject({ replay: true });
  expect(inspect({ ...correction, observed: through + 700, proof: fingerprint("same delivery again") }).canCommit).toBe(false);
  expect(report()).toMatchObject({ placements: [{ stopped: "verified", lastDeliveryAt: stoppedAt + 1 }] });
  expect(w.store.verify()).toEqual(saved);
});

test("asks for statements through a provider stop even when it followed the planned end", () => {
  const { w, productId, first, query, advance, at, submit, report, stop, commit } = billingSession();
  advance(4 * day);
  const stoppedAt = at + 3 * day;
  submit([{ ...first, through: at + day, observed: at + day + 100 }]);
  commit({ ...stop, stoppedAt, observed: stoppedAt + 100 });
  expect(report()).toMatchObject({ placements: [{ lateDelivery: true, stopped: "verified" }] });
  expect(query()).toMatchObject({ placements: [{ gap: "final-missing", requiredThrough: stoppedAt }] });
  expect(agenda(w, productId).items.some(item => item.reason === "ad-final-missing")).toBe(true);
  submit([{ ...first, through: stoppedAt, observed: stoppedAt + 200, proof: fingerprint("final late coverage") }]);
  expect(query()).toMatchObject({ placements: [{ gap: "covered", providerStop: "verified" }] });
  expect(agenda(w, productId).items.some(item => item.reason === "ad-final-missing")).toBe(false);
});

test.each(["statement", "invoice"])("books the excess of a late %s exactly once in the current budget", basis => {
  const { w, tables, first, run, advance, at, submit, invoice, commit, preview } = billingSession();
  advance(35 * day);
  const through = at + day;
  const totalCents = 12_500;
  const reading = { ...first, through, mediaCents: 12_500, otherCents: 0, observed: through + 100 };
  if (basis === "invoice") {
    commit({ ...invoice, through, observed: through + 100, totalCents });
    const status = S.decodeUnknownSync(S.Struct({ channels: S.Array(S.JsonObject) }))(run("status", {}));
    expect(status.channels.find(row => row.channel === first.channel)).toMatchObject({ clicks: null, impressions: null });
  } else {
    expect(preview([reading])).toMatchObject({ budgetCents: { projected: { daily: 500, monthly: 500 } } });
    submit([reading]);
  }
  const row = tables.actions.get(first.actionId);
  const check = () => checkSpend(tables, row, tables.actions.list(), w.now());
  const expectSpend = (cents: number, daily: number, monthly: number) => {
    expect(run("status", {})).toMatchObject({ totals: {
      measuredSpendCents: cents, budgetExposureCents: cents, dailyExposureCents: daily,
      monthlyExposureCents: monthly, unmeasuredPlacements: 0,
    } });
    expect(campaignHealth(tables, row.packet.campaign).spentCents).toBe(cents);
  };
  expectSpend(totalCents, 500, 500);
  const caps = { ...product.limits, perTask: 12000, daily: 12499, monthly: 12499, armed: true };
  run("limits", caps);
  expect(check).toThrow(/UTC daily/);
  run("limits", { ...caps, daily: 13000 });
  expect(check).toThrow(/UTC monthly/);
  if (basis === "invoice") submit([{ ...reading, mediaCents: totalCents - 10, observed: through + 200 }]);
  else commit({ ...invoice, totalCents: totalCents - 10, through, observed: through + 200, final: false });
  expectSpend(totalCents, 500, 500);
  const old = new Date(w.now());
  advance(day);
  const carried = old.getUTCMonth() === new Date(w.now()).getUTCMonth() ? 500 : 0;
  commit({ ...invoice, proof: fingerprint("revision"), through, observed: through + 300, totalCents: 12_700 });
  expectSpend(12700, 200, carried + 200);
  submit([{ ...reading, proof: fingerprint("duplicate cost"), mediaCents: 12700, observed: through + 400 }]);
  expectSpend(12700, 200, carried + 200);
});
