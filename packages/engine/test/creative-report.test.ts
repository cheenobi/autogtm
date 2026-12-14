// spec/engine/index.md, "Story: Produce and track marketing videos"
// spec/engine/index.md, "Story: Measure acquisition and guard paid distribution"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, onTestFinished, test } from "vitest";
import { registerAsset } from "../src/assets.ts";
import { creativeReport } from "../src/creative-report.ts";
import { reserve } from "../src/dispatch.ts";
import { Workspace } from "../src/engine.ts";
import { socialExamples } from "../src/social-input.ts";

const product = "studio", campaign = "launch", reviewer = "editor@example.com";
const evidence = "https://private.example/analytics";

function studio() {
  const workspace = new Workspace(":memory:");
  const dir = mkdtempSync(join(tmpdir(), "autogtm-creative-"));
  onTestFinished(() => {
    workspace.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const channels = ["youtube", "meta-ads", "newswire"];
  workspace.create({
    brief: { id: product, name: "Walks", url: "https://walks.example", description: "Guided walks",
      audience: "Visitors", markets: ["East"], goals: ["Bookings"], channels },
    limits: { turns: 10, sends: 10, armed: true, perTask: 500, daily: 1000, monthly: 2000 },
  });
  const tables = workspace.tables(product);
  const run = (command: string, value: unknown) => workspace.run(product, command, value);
  run("advance", { milliseconds: 0 });
  for (const channel of channels) {
    run("account", { id: channel, channel, sender: "Studio " + channel, dailyCap: 10,
      warmupDay: 10, risk: 0, suspended: false, linkFree: false });
  }
  function review(id: string) {
    const path = join(dir, id + ".mp4");
    const bytes = Buffer.from(socialExamples.youtube.videoBase64, "base64");
    if (id === "sunset") bytes.write("mp42", 8);
    writeFileSync(path, bytes);
    const asset = registerAsset(workspace, product, { id, path, description: path });
    run("asset-review", { id, stage: "VideoScript", evidence });
    run("asset-review", { id, stage: "VideoVoiceRender", safetyLintPass: true, evidence });
    run("asset-review", { id, stage: "VideoQa", qaApproved: true, evidence });
    return asset.digest;
  }
  function claim(id: string, asset: string, channel = "youtube") {
    const purchase = channel === "meta-ads" ? { kind: "ad", amountCents: 500 } :
      { kind: channel === "newswire" ? "submit" : "post" };
    run("draft", { id, asset, campaign, channel, accountId: channel, ...purchase, target: "Visitors",
      body: "Book a walk", source: evidence, rights: "Original footage", review: reviewer });
    const { fingerprint } = tables.actions.get(id);
    run("approve", { id, fingerprint, reviewer });
    workspace.store.transaction(() => reserve(tables, product, id, workspace.now(), fingerprint));
  }
  const confirm = (id: string) => run("reconcile", { id, reviewer, outcome: "confirmed", evidence: evidence + "/" + id });
  const measure = (actionId: string, counts: object) =>
    run("measure", { actionId, observed: workspace.now(), evidence, ...counts });
  const report = (filter: unknown = {}) => creativeReport(tables, workspace.now(), filter);
  return { workspace, tables, run, review, claim, confirm, measure, report, dir };
}

test("keeps an unverified ad out of delivery and preserves corrections, gaps and refunded revenue", () => {
  const { workspace, tables, run, review, claim, confirm, measure, report, dir } = studio();
  const digest = review("sunrise");
  const actionId = "reel";
  claim(actionId, "sunrise", "meta-ads");
  expect(() => measure(actionId, { views: 3 })).toThrow(/unpublished/);
  expect(() => run("reconcile", { id: actionId, reviewer, outcome: "confirmed", evidence: "upload:42" })).toThrow(/upload/);
  run("reconcile", { id: actionId, reviewer, outcome: "uncertain", evidence: "Waiting for delivery" });
  const pending = report();
  expect(pending).toMatchObject({ creatives: [], spendCents: 0, reservedCents: 500 });
  run("advance", { milliseconds: 1000 });
  confirm(actionId);
  expect(creativeReport(tables, pending.asOf, {})).toEqual(pending);
  expect(report().creatives[0]).toMatchObject({ views: null, measuredSpendCents: null, authorizedCents: 500 });
  measure(actionId, { views: 120, completions: 60, watchSeconds: 300, likes: 7, comments: 0 });
  run("performance", { actionId, observed: workspace.now(), evidence, impressions: 800, clicks: 12, spentCents: 210 });
  run("attribute", { actionId, event: "sale", id: "order", valueCents: 2400, evidence });
  const refund = { actionId, originalId: "order", event: "refund", evidence };
  run("attribute", { ...refund, id: "partial", valueCents: 400 });
  run("advance", { milliseconds: 60000 });
  expect(() => measure(actionId, { views: 110, completions: 111 })).toThrow(/Invalid/);
  measure(actionId, { views: 110, completions: 66, watchSeconds: 330, likes: 8 });
  run("performance", { actionId, observed: workspace.now(), evidence, impressions: 790, clicks: 14, spentCents: 230 });
  const at = workspace.now();
  const before = workspace.store.verify();
  const result = report({ campaign, asset: "sunrise", channel: "meta-ads" });
  expect(result).toMatchObject({ simulated: true, reservedCents: 0, spendCents: 230, comparisons: [], creatives: [{
    digest, publicationCount: 1, views: 110, averageWatchSeconds: 3, completionBps: 6000, comments: null,
    measuredSpendCents: 230, revenueCents: 2000, acquisitions: 1, outcomes: { sale: 1, refund: 1 },
    publications: [{ actionId, history: [{ views: 120, comments: 0, delta: null }, { views: 110, observed: at }],
      latest: { delta: { views: -10, completions: 6, likes: 1, comments: null }, corrections: ["views"] },
      latestPerformance: { delta: { impressions: -10, clicks: 2, spentCents: 20 }, corrections: ["impressions"] } }],
  }] });
  for (const secret of [dir, reviewer, evidence, "Book a walk", "Visitors"]) expect(JSON.stringify(result)).not.toContain(secret);
  expect(() => report({ campaign, target: "Visitors" })).toThrow();
  expect(workspace.store.verify()).toEqual(before);
  run("advance", { milliseconds: 60000 });
  measure(actionId, { views: null, likes: 0 });
  run("attribute", { ...refund, id: "rest", valueCents: 2000 });
  run("asset-review", { id: "sunrise", stage: "VideoKilled", evidence: "License ended" });
  expect(report().creatives[0]).toMatchObject({ views: null, likes: 0, completionBps: null, averageWatchSeconds: null,
    impressions: 790, revenueCents: 0, acquisitions: 0, publications: [{ latest: { delta: { views: null, likes: -8 } } }] });
  expect(creativeReport(tables, at, {})).toEqual(result);
});

test("pools copies by digest within a channel and compares only complete, matched cohorts", () => {
  const { workspace, run, review, claim, confirm, measure, report } = studio();
  const first = review("sunrise"), second = review("sunset");
  for (const [id, asset] of [["early", "sunrise"], ["repeat", "sunrise"], ["late", "sunset"]]) {
    claim(id, asset);
    confirm(id);
  }
  claim("wire", "sunrise", "newswire");
  confirm("wire");
  expect(() => measure("wire", { views: 1000 })).toThrow("unpublished measurement");
  expect(run("status",{})).toMatchObject({videos:[]});
  claim("paid", "sunrise", "meta-ads");
  confirm("paid");
  measure("late", { views: 0, completions: 0 });
  expect(report({ asset: "sunset" }).creatives[0]).toMatchObject({ views: 0, completionBps: null });
  expect(report().comparisons).toEqual([]);
  run("advance", { milliseconds: 1000 });
  measure("early", { views: 300, completions: 120 });
  measure("repeat", { views: 100, completions: 80 });
  measure("late", { views: 120, completions: 72 });
  expect(report()).toMatchObject({
    creatives: [{ digest: first, channel: "youtube", publicationCount: 2, views: 400, completionBps: 5000 },
      { digest: second, channel: "youtube", views: 120 }, { digest: first, channel: "meta-ads", views: null }],
    comparisons: [{ channel: "youtube", metric: "completionBps", strongest: [second],
      cohorts: [{ numerator: 200, denominator: 400 }, { numerator: 72, denominator: 120 }] }],
  });
  expect(report({ campaign: "winter" }).creatives).toEqual([]);
  expect(report({ asset: "sunrise" }).comparisons).toEqual([]);
  expect(report({ channel: "meta-ads" }).creatives).toHaveLength(1);
  run("advance", { milliseconds: 3600000 });
  measure("early", { views: 500, completions: 440 });
  expect(report().comparisons).toEqual([]);
  for (const actionId of ["early", "repeat", "late"]) {
    run("performance", { actionId, observed: workspace.now(), evidence, impressions: 10001,
      clicks: actionId === "late" ? 1 : 0, spentCents: 0 });
  }
  expect(report().comparisons).toMatchObject([{ metric: "clickThroughBps", strongest: [second],
    cohorts: [{ valueBps: 0 }, { valueBps: 0 }] }]);
});
