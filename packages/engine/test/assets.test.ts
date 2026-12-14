// spec/engine/index.md, "Story: Produce and track marketing videos"
// spec/engine/marketingPolicy.md, "Story: Enforce brand isolation, video QA gates, BD kit verification, bandit reallocation bounds, and k-anonymous demand reporting"
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, onTestFinished, test } from "vitest";
import { checkAsset, measuredAsset, media, publishedAsset, registerAsset } from "../src/assets.ts";
import { reserve } from "../src/dispatch.ts";
import { Workspace } from "../src/engine.ts";
import type { Action } from "../src/records.ts";
import { socialExamples } from "../src/social-input.ts";

const slop = "slop.date";
const peon = "peon.biz";
const script = { stage: "VideoScript", evidence: "Script 12" };
const render = { stage: "VideoVoiceRender", safetyLintPass: true, evidence: "Safety and isolation lint report 14" };
const qa = { stage: "VideoQa", qaApproved: true, evidence: "Editor sign-off 15" };
const kill = { stage: "VideoKilled", evidence: "Music license withdrawn" };

function studio() {
  const dir = mkdtempSync(join(tmpdir(), "autogtm-assets-"));
  const database = join(dir, "rehearsal.sqlite");
  const workspace = new Workspace(database);
  const second = new Workspace(database);
  onTestFinished(() => {
    second.close();
    workspace.close();
    rmSync(dir, { recursive: true, force: true });
  });
  for (const id of [slop, peon]) {
    workspace.create({ brief: {
      id, name: id, url: "https://" + id, description: "Rehearsal", goals: ["Review"],
      audience: "Testers", markets: ["North"], channels: ["youtube", "tiktok", "x"],
    } });
  }
  const input = { id: "launch", path: join(dir, "launch.mp4"), description: "Launch preview" };
  writeFileSync(input.path, Buffer.from(socialExamples.youtube.videoBase64, "base64"));
  const tables = workspace.tables(slop);
  const review = (decision: object) => workspace.run(slop, "asset-review", { id: input.id, ...decision });
  const register = () => registerAsset(workspace, slop, input);
  return { workspace, second, database, input, tables, review, register };
}

function post(assetHash: string, channel = "youtube"): Action["packet"] {
  return { id: channel + "-post", accountId: channel, accountHash: "sender", productId: slop, channel, kind: "post",
    sender: "Studio", campaign: "launch", body: "Preview", target: "Testers", source: "Release",
    review: "Editor", rights: "Original", asset: "launch", assetHash };
}

test.each([[slop, peon], [peon, slop]])("refuses a second registration from %s to %s regardless of name", (source, target) => {
  const { workspace, second, input } = studio();
  const original = registerAsset(workspace, source, input);
  const copy = { ...input, id: "different", path: input.path + ".webm" };
  copyFileSync(input.path, copy.path);
  const before = workspace.store.verify();
  expect(() => registerAsset(second, target, copy)).toThrow(/another product/);
  expect(() => registerAsset(second, source, copy)).toThrow(/original asset ID/);
  expect(() => registerAsset(second, target, { ...copy, productId: source })).toThrow();
  expect(second.store.verify()).toEqual(before);
  expect(second.tables(target).media.list()).toEqual([]);
  expect(second.tables(target).creative.list()).toEqual([]);
  expect(second.tables(target).assetOwners.get(original.digest)).toEqual({ productId: source, assetId: input.id });
  writeFileSync(copy.path, Buffer.from("1a45dfa301", "hex"));
  expect(registerAsset(second, target, copy)).toMatchObject({ format: "video/webm" });
});

test("protects an older fingerprint before its owner is indexed and requires fresh QA", () => {
  const { workspace, second, tables, input, register } = studio();
  const { digest, format } = media(input.path);
  const old = { id: input.id, description: input.description, digest, format, created: 1 };
  workspace.store.transaction(() => tables.media.put(old.id, old, 1, "creative fingerprinted"));
  expect(() => registerAsset(second, peon, input)).toThrow(/already registered/);
  expect(register()).toEqual(old);
  expect(() => checkAsset(tables, post(digest))).toThrow(/QA/);
  expect(tables.creative.get(old.id)).toMatchObject({ stage: "VideoTrend", qaApproved: false });
});

test("requires the recorded lint and QA decisions on the exact bytes, including after a rewrite", () => {
  const { review, register, tables, input } = studio();
  const packet = post(register().digest);
  expect(() => review(qa)).toThrow(/stage/);
  review(script);
  expect(() => review({ ...render, safetyLintPass: false })).toThrow(/lint/);
  expect(() => review({ ...render, evidence: " " })).toThrow();
  expect(() => review({ ...render, qaApproved: true })).toThrow();
  expect(tables.creative.get(input.id).stage).toBe("VideoScript");
  review(render);
  expect(() => checkAsset(tables, packet)).toThrow(/QA/);
  review({ ...qa, qaApproved: false, evidence: "Fix captions" });
  expect(() => checkAsset(tables, packet)).toThrow(/QA/);
  expect(() => review({ ...qa, stage: "VideoPublished" })).toThrow(/receipt/);
  expect(() => review({ ...qa, stage: "VideoMeasured" })).toThrow(/receipt/);
  expect(review(qa)).toMatchObject({ lintEvidence: render.evidence, qaEvidence: qa.evidence });
  expect(() => review({ stage: "VideoQa", evidence: "Missing decision" })).toThrow(/stage/);
  checkAsset(tables, packet);
  expect(() => checkAsset(tables, { ...packet, productId: peon })).toThrow(/product/);
  expect(() => checkAsset(tables, { ...packet, assetHash: "replacement" })).toThrow(/changed/);
  expect(() => checkAsset(tables, { ...packet, assetHash: undefined })).toThrow(/changed/);
  expect(() => checkAsset(tables, { ...packet, asset: undefined })).toThrow(/Missing/);
  expect(() => checkAsset(tables, { ...packet, asset: undefined, assetHash: undefined })).toThrow(/video/);
  review(script);
  const rewritten = tables.creative.get(input.id);
  expect(rewritten).toMatchObject({ safetyLintPass: false, qaApproved: false });
  expect(rewritten.lintEvidence).toBeUndefined();
  expect(rewritten.qaEvidence).toBeUndefined();
  expect(() => checkAsset(tables, packet)).toThrow(/QA/);
  expect(() => review({ stage: "VideoVoiceRender", evidence: "Reuse previous lint" })).toThrow(/lint/);
});

test("reuses a reviewed file across channels without rolling back its measured stage", () => {
  const { workspace, second, register, review, tables, input } = studio();
  const { digest } = register();
  const first = post(digest);
  const next = post(digest, "tiktok");
  review(script);
  review(render);
  review(qa);
  const other = second.tables(slop);
  checkAsset(other, first);
  second.store.transaction(() => measuredAsset(other, first, second.now()));
  expect(tables.creative.get(input.id).stage).toBe("VideoQa");
  second.store.transaction(() => publishedAsset(other, first, second.now()));
  expect(tables.creative.get(input.id).stage).toBe("VideoPublished");
  checkAsset(tables, next);
  workspace.store.transaction(() => measuredAsset(tables, first, workspace.now()));
  expect(other.creative.get(input.id).stage).toBe("VideoMeasured");
  checkAsset(other, next);
  const before = workspace.store.verify();
  second.store.transaction(() => {
    publishedAsset(other, next, second.now());
    measuredAsset(other, next, second.now());
  });
  expect(workspace.store.verify()).toEqual(before);
  review({ stage: "VideoMeasured", qaApproved: false, evidence: "Review withdrawn" });
  expect(() => checkAsset(other, first)).toThrow(/QA/);
  expect(() => checkAsset(other, next)).toThrow(/QA/);
  expect(() => review(qa)).toThrow(/stage/);
});

test.each([kill, { stage: "VideoQa", safetyLintPass: false, evidence: "Isolation lint failed" },
  { stage: "VideoQa", qaApproved: false, evidence: "Approval withdrawn" }])(
  "keeps a late receipt from reviving a creative after $evidence", decision => {
    const { workspace, second, database, register, tables, review, input } = studio();
    register();
    review(script);
    review(render);
    review(qa);
    workspace.run(slop, "account", { id: "video", sender: "Studio", channel: "youtube", dailyCap: 5,
      warmupDay: 4, risk: 0, linkFree: false, suspended: false });
    for (const id of ["first", "queued"]) {
      workspace.run(slop, "draft", { id, accountId: "video", channel: "youtube", kind: "post", body: "Preview",
        target: "Testers", source: "Release", campaign: "launch", rights: "Owned", review: "Editor", asset: input.id });
      workspace.run(slop, "approve", { id, reviewer: "Operator", fingerprint: tables.actions.get(id).fingerprint });
    }
    const claim = (id: string) => workspace.store.transaction(() =>
      reserve(tables, slop, id, workspace.now(), tables.actions.get(id).fingerprint));
    expect(claim("first").state.phase).toBe("Reserved");
    const revoked = second.run(slop, "asset-review", { id: input.id, ...decision });
    workspace.run(slop, "reconcile", { id: "first", outcome: "confirmed", evidence: "receipt-1", reviewer: "Operator" });
    workspace.run(slop, "measure", { actionId: "first", observed: workspace.now(), views: 1, evidence: "receipt-1" });
    const refusal = decision === kill ? /Killed/ : /QA/;
    expect(() => claim("queued")).toThrow(refusal);
    const reopened = new Workspace(database);
    try {
      const saved = reopened.tables(slop);
      expect(saved.actions.get("first")).toMatchObject({ state: { phase: "Confirmed" }, receipt: "receipt-1" });
      expect(saved.video.get("first").views).toBe(1);
      expect(saved.actions.get("queued").state).toEqual({ phase: "Approved", attempts: 0 });
      expect(saved.creative.get(input.id)).toEqual(revoked);
      expect(() => checkAsset(saved, saved.actions.get("queued").packet)).toThrow(refusal);
      expect(() => registerAsset(reopened, slop, { ...input, id: "reupload" })).toThrow(/original asset ID/);
      if (decision === kill) {
        for (const stage of [script, render, qa, kill]) expect(() => review(stage)).toThrow(/terminal/);
      }
    } finally { reopened.close(); }
  },
);

test("checks image ownership and review without treating a still as a video", () => {
  const { input, register, tables, review } = studio();
  writeFileSync(input.path, "not media");
  expect(() => register()).toThrow(/signature/);
  writeFileSync(input.path, Buffer.from("89504e470d0a1a0a", "hex"));
  const packet = post(register().digest, "x");
  expect(() => checkAsset(tables, packet)).toThrow(/QA/);
  expect(() => review(script)).toThrow(/Image/);
  expect(() => review(qa)).toThrow(/lint/);
  review({ ...qa, safetyLintPass: true });
  checkAsset(tables, packet);
  expect(() => checkAsset(tables, { ...packet, channel: "youtube" })).toThrow(/video/);
  review(kill);
  expect(() => checkAsset(tables, packet)).toThrow(/Killed/);
});
