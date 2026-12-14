// spec/engine/index.md, "Story: Coordinate parallel agents"
// spec/engine/index.md, "Story: Prepare campaign drafts"
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { PassThrough } from "node:stream";
import { Schema as S } from "effect";
import { expect, onTestFinished, test } from "vitest";
import { serveAssistant } from "../src/assistant-tools.ts";
import { Workspace } from "../src/engine.ts";
import { launchKit } from "../src/launch-kit.ts";
import { feedback, setupReview } from "./chat-review-fixture.ts";

const uuid = S.String.check(S.isUUID(4));
const preview = S.decodeUnknownSync(S.Struct({ reviewId: uuid, digest: S.String }));
const opened = S.decodeUnknownSync(S.Struct({ handle: uuid }));
const content = S.decodeUnknownSync(S.Struct({ result: S.Struct({
  content: S.NonEmptyArray(S.Struct({ type: S.Literal("text"), text: S.String })),
}) }));
const data = (frame: unknown): unknown => JSON.parse(content(frame).result.content[0].text);
const invalid = { error: { code: -32602 } };
const refused = { result: { isError: true } };
const empty = { result: { tools: [] } };
const read = "gtm_review_packet";
const submit = "gtm_submit_review";
const share = (ref: ReturnType<typeof preview>) => ({ ...ref, operation: "share", reviewer: "owner", confirmPublic: true });

async function connect(w: Workspace, reviewId?: string, product = "field") {
  const input = new PassThrough();
  const output = new PassThrough();
  const lines = createInterface({ input: output });
  const replies = lines[Symbol.asyncIterator]();
  const serving = serveAssistant(w, product, input, output, reviewId);
  let id = 0;
  const write = (frame: object) => input.write(JSON.stringify({ jsonrpc: "2.0", ...frame }) + "\n");
  async function request(method: string, params: object = {}) {
    write({ id: ++id, method, params });
    const reply = await replies.next();
    if (reply.done) throw new Error("Missing review response");
    const frame: unknown = JSON.parse(reply.value);
    expect(frame).toMatchObject({ jsonrpc: "2.0", id });
    return frame;
  }
  onTestFinished(async () => {
    input.end();
    await serving;
    lines.close();
    output.end();
  });
  const call = (name: string, args: object = {}) => request("tools/call", { name, arguments: args });
  expect(await call(read)).toMatchObject({ error: { code: -32002 } });
  await request("initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "local", version: "1" } });
  write({ method: "notifications/initialized" });
  return { call, list: () => request("tools/list"), notify: (name: string, args: object) =>
    write({ method: "tools/call", params: { name, arguments: args } }) };
}

function fixture(scope?: Parameters<typeof setupReview>[1]) {
  const w = new Workspace(":memory:");
  onTestFinished(() => w.close());
  const state = setupReview(w, scope);
  const review = (value: unknown) => state.run("chat-review", value);
  return { ...state, w, review };
}

// spec/engine/index.md, "A launch kit proposes one unarmed pilot campaign"
// spec/engine/index.md, "Review one redacted campaign proposal with ChatGPT"
test("allows ordinary pilot language for new kit IDs and protects existing segment and account IDs", () => {
  const kit = launchKit({ id: "field", name: "Private Studio", url: "https://studio.example/",
    offer: "Audio walks are available for a pilot.", audience: "Private audience", markets: ["Northeast"],
    channels: ["email"], goal: "Arrange a trial" });
  const fresh = fixture(kit.crmSelection);
  expect(fresh.review(fresh.selection)).toMatchObject({ status: "private", packet: fresh.packet });
  const legacy = fixture({ segment: "pilot" });
  expect(() => legacy.review({ ...legacy.selection, excerpts: legacy.selection.excerpts.slice(0, 1) })).toThrow("private names or IDs");
  for (const identifier of [{ segment: "pilot" }, { accountId: "pilot" }]) {
    const prior = fixture({ ...identifier, description: "Audio walks are available." });
    const before = prior.w.store.verify();
    expect(() => prior.review(prior.selection)).toThrow("private names or IDs");
    expect(prior.w.store.verify()).toEqual(before);
    const excerpts = prior.selection.excerpts.slice(0, 1);
    expect(prior.review({ ...prior.selection, excerpts })).toMatchObject({ status: "private", packet: { excerpts } });
  }
});

// spec/engine/index.md, "Review one redacted campaign proposal with ChatGPT"
test("review-only claims leave ordinary research access and can be revoked before the reviewer reads", async () => {
  const { w, run, review, selection, consent, packet } = fixture();
  const general = await connect(w);
  const count = S.decodeUnknownSync(S.Struct({ sharedEvidence: S.Int }));
  const shared = async () => count(data(await general.call("gtm_status"))).sharedEvidence;
  const before = await shared();
  expect(before).toBeGreaterThan(0);
  run("attest", { ...consent, note: "Proposal reviews only" });
  expect(await shared()).toBe(before - 1);
  const result = review(selection);
  expect(result).toMatchObject({ researchClaims: 0, status: "private" });
  const ref = preview(result);
  review(share(ref));
  const reader = await connect(w, ref.reviewId);
  expect(data(await reader.call(read))).toMatchObject({ packet });
  expect(await shared()).toBe(before - 1);
  const other = preview(review(selection));
  review(share(other));
  const denied = await connect(w, other.reviewId);
  run("attest", { ...consent, note: "Withhold from assistant" });
  expect(await denied.call(read)).toMatchObject(refused);
  expect(() => review(selection)).toThrow();
  expect(await shared()).toBe(before - 1);
});

test("only the sealed selection can open and the reviewer has no power over an independently offered batch", async () => {
  const { w, run, review, selection, packet, brief } = fixture();
  w.create({ brief: { ...brief, id: "other" } });
  const { input, preview: hash } = selection;
  const before = w.store.verify();
  for (const change of [
    { preview: "0".repeat(64) }, { input: { ...input, subject: "Changed" } }, { input: { ...input, preview: hash } },
    { input: { ...input, taskId: "prepare-chatgpt" } }, { recipient: "prospect" }, { intention: "deliver" },
    { excerpts: ["Invented message."] }, { excerpts: ["Ask Jules at West Hall."] }, { excerpts: ["Choose winter-test."] },
    { excerpts: [...selection.excerpts].reverse() },
    { excerpts: ["buyer@venue.example"] }, { excerpts: ["Bearer confidential"] }, { excerpts: ["Call 555 867 5309"] },
    { claimIds: ["private"] }, { claimIds: ["memo"] }, { claimIds: ["staff"] },
    { claimIds: ["unknown"] }, { claimIds: ["supplied", "supplied"] }, { claimIds: [] },
  ]) expect(() => review({ ...selection, ...change })).toThrow();
  expect(w.store.verify()).toEqual(before);
  const local = review(selection);
  const ref = preview(local);
  expect(local).toMatchObject({ status: "private", researchClaims: 1, packet, original: { preview: hash, taskId: input.taskId, campaign: input.id } });
  const { reviewId } = ref;
  const reader = await connect(w, reviewId);
  const other = await connect(w, reviewId, "other");
  const pending = w.store.verify();
  expect(await reader.list()).toMatchObject(empty);
  expect(await reader.call(read)).toMatchObject(refused);
  for (const change of [{ digest: hash }, { confirmPublic: false }, { reviewer: "" }, { input }, { packet },
    { excerpts: ["Different text."] }, { via: "stdio" }, { reviewId: randomUUID() }]) {
    expect(() => review({ ...share(ref), ...change })).toThrow();
  }
  expect(w.store.verify()).toEqual(pending);
  review(share(ref));
  expect(() => review(share(ref))).toThrow();
  const offer = S.decodeUnknownSync(S.Struct({ offerId: uuid }))(run("assistant-offer", { preview: hash, input, reviewer: "owner" }));
  const normal = await connect(w);
  const granted = w.store.verify();
  expect(await normal.call(read)).toMatchObject(invalid);
  expect(await other.list()).toMatchObject(empty);
  expect(await other.call(read)).toMatchObject(refused);
  expect(await reader.list()).toMatchObject({ result: { tools: [read, submit].map(name => ({
    name, inputSchema: { additionalProperties: false }, annotations: { readOnlyHint: false, openWorldHint: false },
  })) } });
  for (const name of ["gtm_status", "gtm_claim", "gtm_report", "gtm_campaigns", "gtm_prepare_drafts",
    "chat-review", "campaign-draft", "approve", "deliver", "release", "contact", "attest"]) {
    expect(await reader.call(name, offer)).toMatchObject(invalid);
  }
  for (const args of [{ reviewId }, { productId: "other" }, { input }, { ["__proto__"]: {} }]) {
    expect(await reader.call(read, args)).toMatchObject(invalid);
  }
  reader.notify(read, {});
  expect(await reader.call(submit, { handle: randomUUID(), ...feedback })).toMatchObject(refused);
  expect(w.store.verify()).toEqual(granted);
  const response = data(await reader.call(read));
  const { handle } = opened(response);
  expect(response).toEqual({ handle, packet });
  const wire = JSON.stringify(response);
  for (const privateValue of [hash, ref.digest, ref.reviewId, w.tables("field").tasks.get(input.taskId).token,
    "Jules", "West Hall", "Private", "desk", "trial.west", "winter-test", "supplied", "https", "@", "Plaza", "record:", "STOP"]) {
    expect(wire).not.toContain(privateValue);
  }
  expect(run("assistant-offers")).toMatchObject([{ ...offer, status: "available", drafts: 0 }]);
  expect(w.tables("field").actions.list()).toEqual([]);
});

test("cannot swap projections or confirm a preview after the underlying consent changes", async () => {
  const { w, run, selection, review, consent } = fixture();
  const first = preview(review(selection));
  const second = preview(review({ ...selection, intention: "explore-fit", excerpts: [selection.excerpts[1]] }));
  expect(first.digest).not.toBe(second.digest);
  expect(() => review({ ...share(first), digest: second.digest })).toThrow();
  run("attest", { ...consent, note: "Withhold from assistant" });
  run("attest", consent);
  const before = w.store.verify();
  for (const ref of [first, second]) {
    expect(() => review(share(ref))).toThrow();
    const client = await connect(w, ref.reviewId);
    expect(await client.list()).toMatchObject(empty);
    expect(await client.call(read)).toMatchObject(refused);
  }
  expect(w.store.verify()).toEqual(before);
});

test("stores one grounded response privately, reopens it beside the original and keeps all delivery state independent", async () => {
  const dir = mkdtempSync(join(tmpdir(), "autogtm-review-"));
  const file = join(dir, "simulation.sqlite");
  const w = new Workspace(file);
  let closed = false;
  onTestFinished(() => {
    if (!closed) w.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const { run, selection, packet } = setupReview(w);
  const tables = w.tables("field");
  const tasks = tables.tasks.list();
  const usage = tables.usage.list();
  const ref = preview(run("chat-review", selection));
  const { reviewId } = ref;
  run("chat-review", share(ref));
  const owner = await connect(w, reviewId);
  const peer = await connect(w, reviewId);
  const first = data(await owner.call(read));
  const { handle } = opened(first);
  const args = { handle, ...feedback };
  const pending = w.store.verify();
  expect(data(await owner.call(read))).toEqual(first);
  expect(await peer.call(read)).toMatchObject(refused);
  expect(await peer.call(submit, args)).toMatchObject(refused);
  expect(await owner.call(submit, { ...args, handle: randomUUID() })).toMatchObject(refused);
  for (const change of [
    { approved: true }, { reviewId }, { recipient: "prospect" }, { action: "send" }, { digest: ref.digest }, { packet },
    { verificationChecklist: [] }, { suggestedRevisions: [] }, { objections: Array(7).fill("Too many.") },
    { unsupportedClaims: [{ ...feedback.unsupportedClaims[0], source: "made-up" }] },
    { suggestedRevisions: [{ ...feedback.suggestedRevisions[0], command: "approve" }] },
  ]) expect(await owner.call(submit, { ...args, ...change })).toMatchObject(invalid);
  for (const text of ["buyer@venue.example", "Call 555 123 4567", "https://bad.example", "password reset", "<script>",
    "Ｃａｌｌ ５５５１２３４５６７", "Never\u202e echo this", "x".repeat(401)]) {
    const error = await owner.call(submit, { ...args, objections: [text] });
    expect(error).toMatchObject(invalid);
    expect(JSON.stringify(error)).not.toContain(text);
  }
  for (const change of [
    { unsupportedClaims: [{ ...feedback.unsupportedClaims[0], quote: "A different promise." }] },
    { suggestedRevisions: [{ ...feedback.suggestedRevisions[0], quote: "Another campaign." }] },
    { suggestedRevisions: [...feedback.suggestedRevisions, ...feedback.suggestedRevisions] },
  ]) expect(await owner.call(submit, { ...args, ...change })).toMatchObject(refused);
  owner.notify(submit, args);
  expect(data(await owner.call(read))).toEqual(first);
  expect(w.store.verify()).toEqual(pending);
  expect(data(await owner.call(submit, args))).toEqual({ status: "awaiting-operator-review" });
  const after = w.store.verify();
  expect(after.count).toBe(pending.count + 1);
  expect(await owner.call(submit, args)).toMatchObject(refused);
  expect(await owner.call(read)).toMatchObject(refused);
  expect(await owner.list()).toMatchObject(empty);
  expect(() => run("chat-review", share(ref))).toThrow();
  expect(JSON.stringify(run("status"))).not.toContain(feedback.objections[0]);
  expect(tables.actions.list()).toEqual([]);
  expect(tables.tasks.list()).toEqual(tasks);
  expect(tables.usage.list()).toEqual(usage);
  expect(run("assistant-offers")).toEqual([]);
  expect(w.store.verify()).toEqual(after);
  w.close();
  closed = true;
  const reopened = new Workspace(file);
  try {
    const local = reopened.run("field", "chat-review", { operation: "show", reviewId });
    expect(local).toMatchObject({ status: "awaiting-operator-review", packet, feedback, original: { preview: selection.preview } });
    expect(local).toMatchObject({ comparison: [
      { original: packet.excerpts[0], suggestion: feedback.suggestedRevisions[0].replacement,
        concern: feedback.unsupportedClaims[0].reason },
      { original: packet.excerpts[1], suggestion: null, concern: null },
    ] });
    expect(JSON.stringify(local)).not.toContain(handle);
    expect(JSON.stringify(reopened.store.activity("field"))).not.toContain(feedback.objections[0]);
    const changed = { ...selection.input, subject: "A different pilot question" };
    expect(() => reopened.run("field", "campaign-draft", { ...changed, preview: selection.preview })).toThrow();
    const fresh = S.decodeUnknownSync(S.Struct({ preview: S.String }))(reopened.run("field", "campaign-preview", changed));
    expect(fresh.preview).not.toBe(selection.preview);
    reopened.run("field", "campaign-draft", { ...changed, ...fresh });
    expect(reopened.tables("field").actions.list().map(row => row.state)).toEqual([{ phase: "Draft", attempts: 0 }]);
  } finally { reopened.close(); }
});

test("masks private names locally without disclosing contact matches in a refusal", async () => {
  const { w, selection, review } = fixture();
  const ref = preview(review(selection));
  review(share(ref));
  const reader = await connect(w, ref.reviewId);
  const { handle } = opened(data(await reader.call(read)));
  const response = data(await reader.call(submit, { handle, ...feedback,
    objections: ["Ask Jules for permission.", ...feedback.objections] }));
  expect(response).toEqual({ status: "awaiting-operator-review" });
  const local = review({ operation: "show", reviewId: ref.reviewId });
  expect(local).toMatchObject({ feedback: { ...feedback, objections: ["Withheld for privacy.", ...feedback.objections] } });
  expect(JSON.stringify(local)).not.toContain("Jules");
});

test("withdrawal of sharing invalidates even a supplied claim whose evidence and campaign preview remain identical", async () => {
  const { w, selection, run, review, consent } = fixture();
  const ref = preview(review(selection));
  review(share(ref));
  const reader = await connect(w, ref.reviewId);
  const args = { ...opened(data(await reader.call(read))), ...feedback };
  run("attest", { ...consent, note: "Withhold from assistant" });
  expect(run("campaign-preview", selection.input)).toMatchObject({ preview: selection.preview });
  expect(await reader.list()).toMatchObject(empty);
  expect(await reader.call(read)).toMatchObject(refused);
  expect(await reader.call(submit, args)).toMatchObject(refused);
  run("attest", consent);
  expect(run("campaign-preview", selection.input)).toMatchObject({ preview: selection.preview });
  expect(await reader.call(read)).toMatchObject(refused);
  expect(await reader.call(submit, args)).toMatchObject(refused);
  const next = preview(review(selection));
  review(share(next));
  const replacement = await connect(w, next.reviewId);
  const fresh = data(await replacement.call(read));
  expect(opened(fresh).handle).not.toBe(args.handle);
  expect(await replacement.call(submit, args)).toMatchObject(refused);
  expect(w.tables("field").actions.list()).toEqual([]);
});

// spec/engine/index.md, "Story: Freeze and isolate products"
test.each(["withdraw", "pause", "lockdown", "unlock", "expiry", "midnight", "stop", "forget", "account", "brief", "draft"])(
  "refuses new reads and pending feedback after %s", async change => {
    const { w, selection, run, review, brief, account } = fixture();
    if (change === "midnight") run("advance", { milliseconds: 43_199_999 });
    const ref = preview(review(selection));
    review(share(ref));
    const reader = await connect(w, ref.reviewId);
    const args = { ...opened(data(await reader.call(read))), ...feedback };
    switch (change) {
      case "withdraw": review({ operation: "withdraw", reviewId: ref.reviewId }); break;
      case "pause": run("pause", { reason: "Hold work" }); break;
      case "lockdown": run("lockdown", { reason: "Freeze work", reviewer: "owner" }); break;
      case "unlock": {
        const reason = { reason: "Operator check", reviewer: "owner" };
        run("lockdown", reason);
        run("unlock", reason);
        break;
      }
      case "expiry": run("advance", { milliseconds: 3_600_000 }); break;
      case "midnight": run("advance", { milliseconds: 1 }); break;
      case "stop": run("stop", { contactId: "prospect", reason: "Stop" }); break;
      case "forget": run("forget", { id: "prospect" }); break;
      case "account": run("account", { ...account, postalAddress: "101 Example Plaza" }); break;
      case "brief": {
        const change = { brief: { ...brief, goals: ["Review a revised trial"] }, reason: "Update objective" };
        const { preview } = S.decodeUnknownSync(S.Struct({ preview: S.String }))(run("brief-review", change));
        run("brief-review", { ...change, preview, reviewer: "owner" });
        break;
      }
      case "draft": run("campaign-draft", { ...selection.input, preview: selection.preview }); break;
    }
    if (["withdraw", "expiry", "midnight", "forget"].includes(change)) {
      expect(() => review({ operation: "show", reviewId: ref.reviewId })).toThrow();
    }
    const before = w.store.verify();
    expect(await reader.list()).toMatchObject(empty);
    expect(await reader.call(read)).toMatchObject(refused);
    expect(await reader.call(submit, args)).toMatchObject(refused);
    expect(w.store.verify()).toEqual(before);
    expect(w.tables("field").actions.list().map(row => row.state.phase)).toEqual(change === "draft" ? ["Draft"] : []);
  },
);
