// spec/engine/index.md, "Story: Produce and track marketing videos"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Schema as S } from "effect";
import { expect, onTestFinished, test, vi } from "vitest";
import { registerAsset } from "../src/assets.ts";
import { creativeReport } from "../src/creative-report.ts";
import { deliver, finishUpload, syncSocial } from "../src/delivery.ts";
import { Workspace } from "../src/engine.ts";
import { fingerprint } from "../src/ledger.ts";
import { releasePlan } from "../src/release-plan.ts";
import { socialExamples } from "../src/social-input.ts";
import { videoInsights } from "../src/video-insights.ts";

const product = "field-notes", reviewer = "editor-desk";
const example = S.Struct({
  campaign: S.String, channel: S.String, accountId: S.String, period: S.Literal("lifetime"),
  columns: S.Array(S.Struct({ heading: S.String, field: S.String })),
  rows: S.Array(S.Struct({ actionId: S.String, values: S.Array(S.NullOr(S.String)) })),
});

function studio(channel: "youtube" | "facebook" = "youtube") {
  const dir = mkdtempSync(join(tmpdir(), "gtm-studio-"));
  const file = join(dir, "workspace.sqlite");
  const w = new Workspace(file);
  vi.stubEnv("SOCIAL_BASE_URL", undefined);
  vi.stubEnv("PAGE_REELS_BASE_URL", undefined);
  onTestFinished(() => { w.close(); vi.unstubAllEnvs(); rmSync(dir, { recursive: true, force: true }); });
  const template = new URL("../../../examples/video/insights-" + channel + ".json", import.meta.url);
  const sample = S.decodeUnknownSync(example)(JSON.parse(readFileSync(template, "utf8")));
  const { campaign, accountId } = sample;
  w.create({ brief: { id: product, name: "Field Notes", description: "Guided walks", audience: "Visitors",
    url: "https://field-notes.example/", markets: ["Queens"], goals: ["Bookings"], channels: [channel] } });
  const run = (command: string, args: unknown) => w.run(product, command, args);
  const advance = (milliseconds = 1000) => run("advance", { milliseconds });
  advance(0);
  run("account", { id: accountId, channel, sender: "Studio", providerId: socialExamples[channel].accountId,
    dailyCap: 10, warmupDay: 10, suspended: false, risk: 0, linkFree: false });
  const tables = w.tables(product);
  const read = (value: unknown = {}) => videoInsights(w, product, value);
  async function publish(asset = "reel") {
    const variant = asset !== "reel";
    const path = join(dir, asset + ".mp4");
    const bytes = Buffer.from(socialExamples.youtube.videoBase64, "base64");
    if (variant) bytes.write("mp42", 8);
    writeFileSync(path, bytes);
    registerAsset(w, product, { id: asset, path, description: "Studio cut" });
    for (const patch of [{ stage: "VideoScript" }, { stage: "VideoVoiceRender", safetyLintPass: true },
      { stage: "VideoQa", qaApproved: true }]) run("asset-review", { ...patch, id: asset, evidence: "Reviewed rehearsal" });
    const id = variant ? "alternate" : sample.rows[0].actionId;
    const post = { id, accountId, channel, body: variant ? "An afternoon tour." : "A morning tour.",
      ...(channel === "youtube" ? { subject: "Guided walks", madeForKids: false, privacy: "unlisted", synthetic: true } : { original: true }) };
    const plan = { asset, path, campaign, posts: [post], source: "https://field-notes.example/",
      rights: "Rehearsal only. Original recording.", review: "Checked ownership and audience." };
    const choice = releasePlan(w, product, plan);
    const [{ fingerprint: hash }] = releasePlan(w, product, { ...plan, preview: choice.preview }).posts;
    run("approve", { id, fingerprint: hash, reviewer });
    await deliver(w, product, { id, fingerprint: hash, path, intent: "rehearse" });
    if (channel === "youtube") {
      expect(tables.actions.get(id).state.phase).toBe("Uncertain");
      const inventory = read();
      if (inventory.op !== "report") throw new Error("Expected candidate report");
      expect(inventory.publications.some(row => row.actionId === id)).toBe(false);
      await finishUpload(w, product, { id });
    }
    const inventory = read();
    if (inventory.op !== "report") throw new Error("Expected confirmed publication");
    const binding = inventory.publications.find(row => row.actionId === id);
    if (!binding) throw new Error("Missing verified binding");
    const receipt = tables.actions.get(id).receipt;
    if (!receipt) throw new Error("Missing publication receipt");
    expect(binding.receiptHash).toBe(fingerprint(receipt));
    return { actionId: id, fingerprint: hash, receiptHash: binding.receiptHash, digest: binding.digest,
      values: [receipt.replace(/^page-reel:/, ""), ...sample.rows[0].values.slice(1)] };
  }
  function batch(...rows: Awaited<ReturnType<typeof publish>>[]) {
    return { ...sample, observed: w.now(), rows, proof: fingerprint(["fictional", rows, w.now()]) };
  }
  function preview(value: unknown) {
    const result = read(value);
    if (result.op !== "preview") throw new Error("Expected creator preview");
    return result;
  }
  return { file, w, tables, read, publish, batch, preview, advance, run };
}

test("review a projected Studio row, preserve API history and recheck the published ID after restart", async () => {
  const { w, file, tables, publish, batch, preview, read, advance } = studio();
  const row = await publish();
  advance();
  const input = batch(row);
  const before = w.store.verify();
  const decision = preview(input);
  expect(decision).toMatchObject({ canCommit: true, selected: [{ counts: {
    views: 120, watchSeconds: 4444, averageViewedBps: 11235, impressions: 790, likes: 12, comments: 0,
  } }] });
  expect(decision.selected[0].counts).not.toHaveProperty("completions");
  expect(decision.selected[0].counts).not.toHaveProperty("shares");
  const commit = { ...input, preview: decision.preview, reviewer };
  expect(() => read({ ...commit, proof: fingerprint("other") })).toThrow("fresh exact");
  expect(() => read({ ...commit, campaign: "other" })).toThrow("campaign");
  expect(() => read({ ...commit, accountId: "other" })).toThrow("confirmed");
  expect(w.store.verify()).toEqual(before);
  const second = new Workspace(file);
  try {
    expect(videoInsights(second, product, commit)).toMatchObject({ op: "import", added: 1 });
    expect(() => read(commit)).toThrow("already imported");
    expect(videoInsights(second, product)).toMatchObject({
      publications: [{ latestExport: { proof: input.proof, observed: input.observed } }],
    });
  } finally { second.close(); }
  expect(tables.video.get(row.actionId)).toMatchObject(decision.selected[0].counts);
  expect(creativeReport(tables, w.now(), {})).toMatchObject({ creatives: [{ views: 120, completions: null,
    publications: [{ history: [{ views: 83 }, { views: 120, watchSeconds: 4444, delta: { views: 37 } }] }] }] });
  expect(tables.performance.list()).toEqual([]);
  for (const secret of [row.values[0], reviewer, file, socialExamples.youtube.accountId]) {
    expect(JSON.stringify([decision, read()])).not.toContain(secret);
  }
  advance();
  const later = batch(row);
  const stale = preview(later);
  await syncSocial(w, product, { id: row.actionId });
  expect(() => read({ ...later, reviewer, preview: stale.preview })).toThrow("observation time");
  expect(read()).toMatchObject({ publications: [{ latestExport: null }] });
  expect(tables.samples.list()).toHaveLength(3);
});

test("refuse mixed definitions, wrong IDs, changed digests, unobserved time and paused writes without saving partial rows", async () => {
  const { w, tables, read, publish, advance, batch, preview, run } = studio();
  const row = await publish();
  advance();
  const input = batch(row);
  const before = w.store.verify();
  const values = (...items: (string | null)[]) => [{ ...row, values: [row.values[0], ...items] }];
  const first = input.columns.slice(0, 2);
  for (const change of [
    { period: "last-30-days" }, { rows: [row, row] }, { rows: Array.from({ length: 26 }, () => row) },
    { rows: [{ ...row, receiptHash: fingerprint("other") }] }, { rows: [{ ...row, fingerprint: fingerprint("edited") }] },
    { rows: [{ ...row, digest: fingerprint("unrelated") }] }, { observed: w.now() + 1 }, { observed: 1 },
    { rows: [{ ...row, values: ["wrong", ...row.values.slice(1)] }] }, { reviewer }, { preview: fingerprint("missing") },
    { title: "unneeded copy" }, { rows: [{ ...row, name: "private" }] },
    { columns: [...first, first[1]], rows: values("1", "1") },
    { columns: [...first, { heading: "Impressions", field: "views" }], rows: values("3", "9") },
    { columns: [first[0], { heading: "Reach", field: "views" }], rows: values("2") },
    { columns: [...first, input.columns[2], { heading: "Watch time (seconds)", field: "watchSeconds" }], rows: values("2", "1", "1") },
    { columns: first, rows: values("1.00") }, { columns: first, rows: values("1,000") },
    { columns: first, rows: values("3e2") }, { columns: first, rows: values("-1") },
    { columns: first, rows: values("9000000000001") }, { columns: first, rows: values(null) },
    { columns: input.columns.slice(0, 3), rows: values("0", "0.4") },
    { columns: input.columns.slice(0, 3), rows: values(null, "0") },
    { columns: input.columns.slice(0, 4), rows: values("10", "1", "56.72%") },
  ]) expect(() => read({ ...input, ...change })).toThrow();
  expect(w.store.verify()).toEqual(before);
  const choice = preview(input);
  run("pause", { reason: "Review creator evidence" });
  expect(preview(input).canCommit).toBe(false);
  expect(() => read({ ...input, reviewer, preview: choice.preview })).toThrow("active");
  run("resume", { reason: "Resolved" });
  run("asset-review", { id: "reel", stage: "VideoKilled", evidence: "License expired" });
  expect(() => read({ ...input, reviewer, preview: choice.preview })).toThrow("confirmed");
  expect(tables.samples.list()).toHaveLength(1);
});

test("retain independent Page play history when only impressions are available", async () => {
  const { w, tables, publish, advance, batch, read, preview } = studio("facebook");
  const row = await publish();
  advance();
  const input = batch(row);
  const [publication] = input.columns;
  for (const heading of ["Impressions", "Views", "Plays", "blue_reels_play_count"]) {
    expect(() => read({ ...input, columns: [publication, { heading, field: "views" }] })).toThrow();
  }
  expect(read({ ...input, preview: preview(input).preview, reviewer })).toMatchObject({ added: 1 });
  expect(tables.video.get(row.actionId)).toMatchObject({ impressions: 150, views: null });
  expect(tables.pageReels.latest.get(row.actionId).plays).toBe(83);
  expect(creativeReport(tables, w.now(), {})).toMatchObject({ creatives: [{ views: null,
    publications: [{ facebook: { history: [{ plays: 83 }] } }] }] });
  expect(tables.performance.list()).toHaveLength(0);
});

test("compare independently supplied completed-view counts only for matching original and alternate cuts", async () => {
  const { w, tables, read, publish, advance, batch, preview } = studio();
  const original = await publish(), alternate = await publish("alternate");
  advance();
  const input = batch(original, alternate);
  const columns = [...input.columns.slice(0, 2), { heading: "Completed views", field: "completions" }];
  const rows = [original, alternate].map((row, index) => ({ ...row, values: [row.values[0], "100", index ? "68" : "53"] }));
  const picked = { ...input, columns, rows, completionBase: "views" };
  const compare = { original: "reel", campaign: input.campaign, channel: input.channel };
  expect(read(compare)).toMatchObject({ comparisons: [] });
  expect(() => read({ ...input, columns, rows })).toThrow("base");
  const selection = preview(picked);
  const before = w.store.verify();
  const invalid = { ...rows[1], values: [rows[1].values[0], "100", "101"] };
  expect(() => read({ ...picked, reviewer, preview: selection.preview, rows: [rows[0], invalid] })).toThrow("completion");
  expect(w.store.verify()).toEqual(before);
  expect(read({ ...picked, reviewer, preview: selection.preview })).toMatchObject({ added: 2 });
  expect(read(compare)).toMatchObject({ comparisons: [{ original: original.digest, originalBps: 5300,
    variants: [{ digest: alternate.digest, completionBps: 6800, differenceInDisplayedBps: 1500 }] }] });
  expect(tables.samples.list()).toHaveLength(4);
  advance(3600000);
  const partial = { ...picked, rows: [rows[0]], proof: fingerprint("subsequent capture"), observed: w.now() };
  read({ ...partial, reviewer, preview: preview(partial).preview });
  expect(read(compare)).toMatchObject({ comparisons: [] });
});
