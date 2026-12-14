// spec/engine/index.md, "Story: Research markets and search visibility"
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Schema as S } from "effect";
import { expect, onTestFinished, test } from "vitest";
import { Workspace } from "../src/engine.ts";
import { searchExport, searchPerformance } from "../src/search-performance.ts";

const reports = "emulators/.shared/gtm/fixtures/reports/";
const example = (name: string) => readFileSync(new URL("../../../" + (name.endsWith(".csv") ? reports : "examples/launch/") + name, import.meta.url), "utf8");
const product: unknown = JSON.parse(example("product.json"));
const site = "https://field-notes.example/";
const productId = "field-notes", reviewer = "owner-review";
const sha = (value: string) => createHash("sha256").update(value).digest("hex");

function setup() {
  const dir = mkdtempSync(join(tmpdir(), "search-console-"));
  const db = join(dir, "workspace.sqlite");
  const w = new Workspace(db);
  onTestFinished(() => { w.close(); rmSync(dir, { recursive: true, force: true }); });
  const run = (input: unknown = {}) => searchPerformance(w, productId, input);
  w.create(product);
  w.run(productId, "advance", { milliseconds: 0 });
  w.run(productId, "advance", { milliseconds: Date.UTC(2090, 0, 1, 7, 59) - w.now() });
  function sample(version: string) {
    const base = "search-performance-" + version;
    const request = S.decodeUnknownSync(searchExport)(JSON.parse(example(base + ".json")));
    expect(request.csvFile).toBe(reports + base + ".csv");
    const csvFile = join(dir, base + ".csv");
    writeFileSync(csvFile, example(base + ".csv"));
    return { ...request, csvFile };
  }
  function preview(input: unknown) {
    const row = run(input);
    if (row.op !== "preview") throw new Error("Expected a page export preview");
    return row;
  }
  function commit(input: object, expected = preview(input).preview) {
    const row = run({ ...input, preview: expected, reviewer });
    if (row.op !== "import") throw new Error("Expected a reviewed period");
    return row.receipt;
  }
  function report(receipt?: string) {
    const row = run(receipt ? { receipt } : {});
    if (row.op !== "report") throw new Error("Expected private period history");
    return row;
  }
  return { w, db, run, preview, commit, report, before: sample("before"), after: sample("after") };
}

test("compares two owned AI page exports across the Pacific clock change without inventing missing clicks or pages", () => {
  const { w, db, before, after, run, preview, commit, report } = setup();
  const head = w.store.verify();
  const plan = preview(before);
  expect(plan).toMatchObject({ rows: 5, unknown: 1, canCommit: true, digest: sha(example("search-performance-before.csv")) });
  expect(w.store.verify()).toEqual(head);
  const previous = commit(before, plan.preview);
  const current = commit(after);
  expect(report().snapshots).toMatchObject([{ receipt: current, previous }, { receipt: previous, previous: null }]);
  const input = { op: "compare", previous, current };
  const view = run(input);
  if (view.op !== "compare") throw new Error("Expected page evidence");
  expect(view.unavailable).toBe(2);
  expect(view.priorities.map(row => [row.url, row.priority])).toEqual([
    [site + "pilot", "review-clicks"], [site + "guides", "review-clicks"], [site + "access", "review-impressions"],
  ]);
  const find = (name: string) => view.pages.find(row => row.url === site + name);
  expect(find("pilot")).toMatchObject({ changes: { clicks: -24, impressions: 0, ctrBps: -200 } });
  expect(find("market")).toMatchObject({ current: { clicks: null, impressions: 230, ctrBps: null }, changes: { clicks: null } });
  expect(find("guides")).toMatchObject({ current: { clicks: 0, ctrBps: 0 }, changes: { clicks: -5 } });
  expect(find("groups")).toMatchObject({ previous: null, changes: { clicks: null }, next: null });
  expect(find("map")).toMatchObject({ current: null, changes: { impressions: null }, next: null });
  expect(JSON.stringify([view, report(current)])).not.toMatch(/\.csv|owner-review|position|@/iu);
  expect(JSON.stringify(view)).not.toContain(after.metadata.proof);
  expect(w.tables(productId).actions.list()).toHaveLength(0);
  const saved = w.store.verify();
  const reopened = new Workspace(db);
  try {
    expect(searchPerformance(reopened, productId, input)).toEqual(view);
    expect(reopened.store.verify()).toEqual(saved);
  } finally { reopened.close(); }
});

test("rejects duplicate imports and stale corrections while preserving the original evidence and current period", () => {
  const { w, before, after, preview, commit, report } = setup();
  const raw = example("search-performance-before.csv");
  const accepted = preview(before);
  const receipt = commit(before, accepted.preview);
  expect(receipt).not.toBe(accepted.preview);
  const corrected = {
    ...before, metadata: { ...before.metadata, proof: sha("owner checked market") },
    knownZeros: { clicks: [site + "market"] }, correction: { replaces: receipt, reason: "zero-review" },
  };
  const proof = sha("another export");
  const once = w.store.verify();
  expect(() => commit(before, accepted.preview)).toThrow(/already bound/);
  expect(() => preview({ ...before, metadata: { ...before.metadata, proof } })).toThrow(/Duplicate/);
  expect(() => preview({ ...before, metadata: after.metadata })).toThrow(/already bound/);
  expect(() => preview({ ...before, metadata: corrected.metadata, knownZeros: corrected.knownZeros })).toThrow(/correction/);
  expect(() => preview({ ...corrected, correction: { replaces: receipt, reason: "coverage" } })).toThrow(/reason/);
  writeFileSync(before.csvFile, "\uFEFF" + raw.replaceAll("\n", "\r\n"));
  expect(() => preview({ ...before, metadata: { ...before.metadata, proof } })).toThrow(/Duplicate/);
  writeFileSync(before.csvFile, raw);
  expect(w.store.verify()).toEqual(once);
  const replacement = commit(corrected);
  expect(() => report(receipt)).toThrow(/latest/);
  expect(report(replacement)).toMatchObject({ archived: 1, selected: { unknown: 0, replaces: receipt } });
  writeFileSync(before.csvFile, raw.replace(",48,", ",47,"));
  const revision = { ...corrected, metadata: { ...before.metadata, proof }, correction: { replaces: replacement, reason: "source-revision" } };
  expect(() => preview({ ...revision, correction: { ...revision.correction, replaces: receipt } })).toThrow(/latest/);
  const updated = commit(revision);
  expect(report(updated)).toMatchObject({ archived: 2, snapshots: [{ receipt: updated, replaces: replacement }] });
  expect(w.store.verify().count).toBeGreaterThan(once.count);
});

test("keeps page aggregation, report, device, type, country, finality and period boundaries independent", () => {
  const { before, after, run, commit, report } = setup();
  const previous = commit(before);
  const { filters } = after.metadata;
  const changes = [
    { filters: { ...filters, report: "search" } }, { filters: { ...filters, device: "mobile" } },
    { filters: { ...filters, country: "US" } }, { filters: { ...filters, type: "multimodal" } },
    { filters: { ...filters, property: site + "pilot" } }, { startsOn: "2026-11-03" },
    { startsOn: "2026-11-01", through: "2026-11-07" }, { final: false },
  ];
  const comparison = (current: string) => run({ op: "compare", previous, current });
  for (const [index, change] of changes.entries()) {
    const ordinary = index === 0;
    writeFileSync(after.csvFile, "Page,Clicks,Impressions,CTR" + (ordinary ? ",Position" : "") + "\n" +
      site + "pilot," + (index + 1) + ",100," + (index + 1) + "%" + (ordinary ? ",4.6" : ""));
    const metadata = { ...after.metadata, ...change, proof: sha("conditions-" + index) };
    const current = commit({ ...before, csvFile: after.csvFile, metadata });
    expect(() => comparison(current)).toThrow(/equal/);
    if (ordinary) expect(JSON.stringify(report(current))).not.toMatch(/4\.6|position/iu);
    if (change.final === false) {
      const updated = commit({ ...before, csvFile: after.csvFile, metadata: { ...metadata, proof: sha("final"), final: true },
        correction: { replaces: current, reason: "coverage" } });
      expect(comparison(updated)).toMatchObject({ previous: { receipt: previous }, current: { receipt: updated } });
    }
  }
  expect(() => comparison(previous)).toThrow(/equal/);
});

test("requires owner review, exact current bytes and dates closed in Pacific time", () => {
  const { w, run, before, preview, commit, report } = setup();
  const { metadata } = before;
  for (const input of [
    { productId: "other" }, { reviewer }, { preview: sha("before") }, { query: "private" },
    { metadata: { ...metadata, verifiedOwner: false } }, { metadata: { ...metadata, noOtherFilters: false } },
    { metadata: { ...metadata, publicPagesOnly: false } },
    { metadata: { ...metadata, startsOn: "2026-02-30" } }, { metadata: { ...metadata, through: metadata.exportedOn } },
    { metadata: { ...metadata, filters: { ...metadata.filters, aggregation: "property" } } },
    { metadata: { ...metadata, filters: { ...metadata.filters, report: "search", type: "multimodal" } } },
    { metadata: { ...metadata, filters: { ...metadata.filters, property: "https://other.example/" } } },
    { knownZeros: { clicks: [site + "missing"] } }, { knownZeros: { impressions: [site + "pilot"] } },
  ]) expect(() => run({ ...before, ...input })).toThrow();
  const next = { ...before, metadata: { ...metadata, exportedOn: "2090-01-01" } };
  expect(() => preview(next)).toThrow(/Pacific/);
  w.run(productId, "advance", { milliseconds: 60_000 });
  const plan = preview(next);
  expect(() => commit(before, plan.preview)).toThrow(/exact/);
  w.run(productId, "pause", { reason: "Check ownership" });
  expect(preview(next).canCommit).toBe(false);
  expect(() => commit(next, plan.preview)).toThrow(/active/);
  w.run(productId, "resume", { reason: "Checked" });
  writeFileSync(before.csvFile, "\uFEFF" + example("search-performance-before.csv"));
  expect(() => commit(next, plan.preview)).toThrow(/exact/);
  expect(report().snapshots).toEqual([]);
  commit(next);
  expect(report().snapshots).toHaveLength(1);
});

test("rejects private or foreign URLs, query exports and oversized tables while keeping unverified zeros unknown", () => {
  const { before, preview, report } = setup();
  const header = "Top pages,Clicks,Impressions\n";
  const row = site + "pilot,2,100";
  const link = before.csvFile + ".linked.csv";
  symlinkSync(before.csvFile, link);
  expect(() => preview({ ...before, csvFile: link })).toThrow(/non-symlink/);
  for (const csv of [
    "Top queries,Clicks,Impressions\nprivate,1,20", "Pages,Clicks,Impressions,Position\n" + row + ",1.2",
    "Pages,Top Pages,Clicks,Impressions\n" + site + "," + row, header + row + "\n" + row,
    header + site + "a,21,20", header + site + "a,=1,20", header + site + 'a,"1,20', header + site + "a,1",
    ...["../pilot", "login", "account/name", "u%40example.com", "a?private=name", "a#fragment", "%2fsecret"].map(path => header + site + path + ",1,2"),
    header + "https://field-notes.example.other.example/a,1,2", header + "https://owner@field-notes.example/a,1,2",
    "x".repeat(2_000_001),
  ]) {
    writeFileSync(before.csvFile, csv);
    expect(() => preview(before)).toThrow();
  }
  writeFileSync(before.csvFile, header + site + "a,-,200\n" + site + "b,0,0\n" + site + "c,0,");
  expect(preview(before).pages).toMatchObject([{ clicks: null }, { impressions: null }, { impressions: null }]);
  expect(() => preview({ ...before, knownZeros: { clicks: [site + "a"] } })).toThrow(/zero/);
  expect(() => preview({ ...before, knownZeros: { clicks: [site + "b", site + "b"] } })).toThrow(/once/);
  const verified = preview({ ...before, knownZeros: { clicks: [site + "b"], impressions: [site + "b"] } });
  expect(verified.pages[1]).toMatchObject({ clicks: 0, impressions: 0, ctrBps: null });
  const rows = Array.from({ length: 1001 }, (_, index) => site + "guide-" + index + ",1,2");
  writeFileSync(before.csvFile, header + rows.join("\n"));
  expect(() => preview(before)).toThrow(/1000/);
  writeFileSync(before.csvFile, header + rows.slice(1).join("\n"));
  expect(preview(before)).toMatchObject({ rows: 1000, capped: true, coverage: "partial" });
  expect(() => preview({ ...before, metadata: { ...before.metadata, coverage: "complete" } })).toThrow(/capped/);
  expect(report().snapshots).toEqual([]);
});
