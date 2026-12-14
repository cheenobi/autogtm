// spec/engine/index.md, "Story: Measure acquisition and guard paid distribution"
// spec/engine/index.md, "Story: Prepare a paced campaign from sourced agent work"
// spec/engine/index.md, "Story: Review one exact action before release"
import { paidClose } from "../src/paid-close.ts";
import { agenda } from "../src/agenda.ts";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Schema as S } from "effect";
import { expect, onTestFinished, test } from "vitest";
import { registerAsset } from "../src/assets.ts";
import { day } from "../src/contacts.ts";
import { reserve } from "../src/dispatch.ts";
import { distribution } from "../src/distribution.ts";
import { distributionPlan } from "../src/distribution-check.ts";
import { Workspace } from "../src/engine.ts";
import { fingerprint, parse } from "../src/ledger.ts";
import { brief, limits, type Action } from "../src/records.ts";
import { socialExamples } from "../src/social-input.ts";

function examples() {
  const file = (name: string): unknown => JSON.parse(readFileSync(new URL("../../../examples/launch/" + name, import.meta.url), "utf8"));
  const product = parse(S.Struct({ brief, limits }), file("product.json"));
  const plan = S.Struct({ op: S.Literal("preview"), plan: distributionPlan });
  const scenario = parse(S.Struct({
    scope: S.String, product: S.String, accounts: S.Array(S.Json), reporter: S.JsonObject,
    observations: S.Array(S.JsonObject), press: plan, wire: plan, ad: plan, report: S.Json,
  }), file("distribution.json"));
  const { press: { plan: press }, wire: { plan: wire }, ad: { plan: ad } } = scenario;
  if (press.channel !== "press" || wire.channel !== "newswire" || ad.channel !== "meta-ads") throw new Error("Missing launch variant");
  return { product, scenario, press, wire, ad };
}

const { product, scenario, press, wire, ad } = examples();
const productId = product.brief.id;
const budget = { ...product.limits, armed: true, perTask: 100_000, daily: 200_000, monthly: 300_000 };

function setup(motion = "product", workspace = new Workspace(":memory:")) {
  onTestFinished(() => workspace.close());
  const extras = ["google-ads", "linkedin-ads", "tiktok-ads", "x-ads"];
  workspace.create({ brief: { ...product.brief, motion, channels: [...product.brief.channels, ...extras] }, limits: budget });
  const run = (command: string, value: unknown) => workspace.run(productId, command, value);
  if (workspace.simulated) run("advance", { milliseconds: 0 });
  for (const account of scenario.accounts) run("account", account);
  for (const channel of extras) run("account", {
    id: channel, channel, sender: "Test " + channel, dailyCap: 10, warmupDay: 15, risk: 0, linkFree: false, suspended: false,
  });
  run("contact", scenario.reporter);
  for (const source of scenario.observations) run("attest", source);
  const tables = workspace.tables(productId);
  const at = workspace.now();
  const query = (value: unknown) => distribution(workspace, productId, value);
  const preview = (plan: unknown) => {
    const result = query({ op: "preview", plan });
    if (result.op !== "preview") throw new Error("Missing preview");
    return result;
  };
  const draft = (plan: unknown, expected = preview(plan).preview) => {
    const result = query({ op: "draft", plan, preview: expected });
    if (result.op !== "draft") throw new Error("Missing draft");
    return result.action;
  };
  const attest = (source: object) => run("attest", { ...source, reviewer: "Demo authority", note: "Synthetic verification" });
  const authorize = (plan: unknown) => {
    for (const source of preview(plan).required) attest(source);
    return preview(plan);
  };
  const approve = (row: Action) => run("approve", { id: row.packet.id, fingerprint: row.fingerprint, reviewer: "Demo reviewer" });
  const claim = (row: Action) => workspace.store.transaction(() => reserve(tables, productId, row.packet.id, workspace.now(), row.fingerprint));
  const advance = (milliseconds: number) => run("advance", { milliseconds });
  const imageAd = { ...ad, begins: at, ends: at + day };
  const release = { ...wire, embargoUntil: at + 1000, publishAt: at + 10_000, quote: { ...wire.quote, expiresAt: at + 5000 } };
  return { workspace, run, tables, at, query, preview, draft, attest, authorize, approve, claim, advance, imageAd, release };
}

function asset(workspace: Workspace, video = false) {
  const folder = mkdtempSync(join(tmpdir(), "distribution-source-"));
  onTestFinished(() => rmSync(folder, { recursive: true, force: true }));
  const path = join(folder, video ? "preview.mp4" : "preview.png");
  writeFileSync(path, Buffer.from(video ? socialExamples.youtube.videoBase64 :
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+kvYsAAAAASUVORK5CYII=", "base64"));
  const row = registerAsset(workspace, productId, { id: ad.asset, path, description: "Reviewed sample" });
  const review = (input: object) => workspace.run(productId, "asset-review", { id: ad.asset, ...input });
  if (video) {
    review({ stage: "VideoScript", evidence: "Reviewed script" });
    review({ stage: "VideoVoiceRender", evidence: "Reviewed caption and audio", safetyLintPass: true });
  }
  review({ stage: "VideoQa", evidence: "Checked placement, rights and captions", safetyLintPass: true, qaApproved: true });
  return row;
}

test("a named editorial pitch waits for its embargo and uses the normal approved contact route", () => {
  const { workspace, query, at, preview, draft, approve, claim, advance, run } = setup();
  const plan = { ...press, embargoUntil: at + 1000 };
  const audit = workspace.store.verify();
  const result = preview(plan);
  expect(result.holds).toEqual([]);
  expect(result.action?.packet).toMatchObject({ kind: "message", target: "alex@gazette.example", contactId: "alex", dueAt: at + 1000 });
  expect(result.action?.packet.body).toContain("Alex Example");
  expect(result.action?.packet.body).toContain(press.byline.claim);
  expect(result.action?.packet.body).toContain("Reply STOP");
  expect(result.action?.packet.amountCents).toBeUndefined();
  expect(() => draft(plan, "wrong")).toThrow("fresh distribution preview");
  expect(workspace.store.verify()).toEqual(audit);
  const action = draft(plan, result.preview);
  expect(action.fingerprint).toBe(result.action?.fingerprint);
  expect(action.state.phase).toBe("Draft");
  expect(() => claim(action)).toThrow("Unapproved");
  approve(action);
  expect(() => claim(action)).toThrow("pending schedule");
  advance(1000);
  expect(claim(action).state.phase).toBe("Reserved");
  run("reconcile", { id: action.packet.id, outcome: "confirmed", reviewer: "Demo", evidence: "Simulated accepted pitch" });
  expect(query(scenario.report)).toMatchObject({ held: 0, actions: [{ phase: "Confirmed", earnedCitations: 0, humanReplies: 0 }] });
  run("attribute", { id: "article", actionId: action.packet.id, event: "citation", evidence: "https://gazette.example/article" });
  expect(query({ op: "report", id: plan.id })).toMatchObject({ actions: [{ earnedCitations: 1 }] });
  expect(() => draft(plan)).toThrow("already exists");
});

test("rejects unnamed, ungrounded and suppressed routes and invalidates changed evidence before approval", () => {
  const { preview, draft, approve, run, attest, query } = setup();
  run("contact", { ...scenario.reporter, id: "buyer", role: "buyer", profiles: { email: "buyer@venue.example" } });
  expect(preview({ ...press, contactId: "buyer" }).holds.join(" ")).toContain("named writer");
  expect(preview({ ...press, byline: { ...press.byline, url: "https://other.example/" } }).action).toBeNull();
  expect(preview({ ...press, headline: { ...press.headline, claim: "Unverified launch" } }).action).toBeNull();
  expect(() => preview({ ...press, contactIds: ["alex", "buyer"] })).toThrow();
  const action = draft(press);
  attest(press.byline);
  expect(() => approve(action)).toThrow("Distribution evidence");
  expect(query({ op: "report" })).toMatchObject({ held: 1 });
  run("reconcile", { id: action.packet.id, outcome: "cancelled", reviewer: "Demo", evidence: "Draft discarded" });
  run("stop", { contactId: press.contactId, reason: "Requested no further contact" });
  expect(preview({ ...press, id: "after-stop" }).holds.join(" ")).toContain("suppression");
});

test("requires a separate quote and signed-off purchase amount, holds paid syndication apart from earned pickup", () => {
  const { preview, draft, attest, approve, claim, run, query, release, advance, tables } = setup();
  const pending = preview(release);
  expect(pending.required).toHaveLength(2);
  expect(pending.action).toBeNull();
  attest(pending.required[0]);
  expect(preview(release).action).toBeNull();
  attest(pending.required[1]);
  const reviewed = preview(release);
  expect(reviewed.holds).toEqual([]);
  expect(reviewed.action?.packet).toMatchObject({ kind: "submit", amountCents: release.amountCents });
  expect(reviewed.action?.packet.body).toContain(release.mediaContact.phone);
  expect(reviewed.action?.packet.body).toContain(release.issuer);
  expect(preview({ ...release, circuit: "All regions" }).action).toBeNull();
  expect(preview({ ...release, amountCents: release.amountCents + 1 }).action).toBeNull();
  expect(preview({ ...release, embargoUntil: release.publishAt }).action).toBeNull();
  expect(tables.actions.list()).toEqual([]);
  const action = draft(release, reviewed.preview);
  expect(preview({ ...release, id: "second-quote" }).holds.join(" ")).toContain("already has a submission");
  approve(action);
  expect(() => claim(action)).toThrow("pending schedule");
  advance(1000);
  claim(action);
  expect(query({})).toMatchObject({ actions: [{ heldCents: release.amountCents, measuredSpendCents: null }] });
  run("reconcile", { id: action.packet.id, outcome: "confirmed", reviewer: "Demo", evidence: "Synthetic wire release receipt" });
  run("attribute", { id: "reprint", actionId: action.packet.id, event: "citation", evidence: "https://copies.example/reprint" });
  const history = query({ op: "report", id: action.packet.id });
  expect(history).toMatchObject({ actions: [{ phase: "Confirmed", syndicatedCitations: 1, heldCents: 0 }] });
  expect(JSON.stringify(history)).not.toContain("earnedCitations");
});

test("refuses stale quotes at reservation and stale claims at preview", async () => {
  const { authorize, workspace, preview, draft, release, approve, advance, claim, tables } = setup();
  authorize(release);
  const action = draft(release);
  approve(action);
  advance(5000);
  expect(() => claim(action)).toThrow("expired");
  expect(tables.actions.get(action.packet.id).state.phase).toBe("Approved");
  const [blocked] = await workspace.research(productId, { intent:"public-read", urls: [press.headline.url] });
  expect(blocked.usable).toBe(false);
  expect(preview(press).holds.join(" ")).toContain("copy-1");
});

test.each(["google-ads", "meta-ads", "linkedin-ads", "tiktok-ads", "x-ads"])(
  "prepares an exact paused %s variant and commits only a regular Draft", channel => {
    const { workspace, imageAd, authorize, attest, draft, tables } = setup();
    const { placement, asset: image, ...base } = imageAd;
    const common = { ...base, channel, accountId: channel, amountCents: 12_000, authorizedCents: 12_000 };
    const alternatives = ["Brooklyn market tours", "Self-guided audio walks"].map(claim => ({ ...imageAd.headline, claim }));
    for (const row of alternatives) attest(row);
    const keyword = "audio walks";
    const variant = channel === "google-ads" ? { match: "phrase", keyword, alternatives }
      : channel === "linkedin-ads" ? { asset: image, members: 500, jobFunction: "marketing" }
      : channel === "tiktok-ads" ? { asset: image, sound: "original" }
      : channel === "x-ads" ? { asset: image, keyword } : { asset: image, placement };
    const media = channel === "google-ads" ? undefined : asset(workspace, channel === "tiktok-ads");
    const plan = { ...common, ...variant };
    const result = authorize(plan);
    expect(result.holds).toEqual([]);
    expect(result.settings).toMatchObject({ state: "paused", automaticExpansion: false, audienceUploads: false,
      goal: "visit", market: "Brooklyn", totalCents: 12_000 });
    expect(result.action?.packet.assetHash).toBe(media?.digest);
    expect(tables.actions.list()).toEqual([]);
    const row = draft(plan, result.preview);
    expect(row).toMatchObject({ packet: { kind: "ad", channel, amountCents: 12_000 }, state: { attempts: 0, phase: "Draft" } });
    expect(row.fingerprint).toBe(result.action?.fingerprint);
    expect(row.reviewedBy).toBeUndefined();
    expect(row.reservedAt).toBeUndefined();
  },
);

// spec/engine/index.md, "Story: Research markets and search visibility"
// spec/engine/index.md, "Story: Measure acquisition and guard paid distribution"
test("holds live ad copy until independently attested and rechecks a failed page before approval", { timeout: 90_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "distribution-evidence-"));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  const { workspace, imageAd, authorize, attest, preview, draft, approve, query, tables } =
    setup("product", new Workspace(join(dir, "live.sqlite"), false));
  asset(workspace);
  const claim = "New market audio pilot";
  const input = { url: imageAd.destination, html: "<h1>" + claim + "</h1>" };
  const [document] = await workspace.research(productId, input);
  expect(document).toMatchObject({ origin: "document", usable: true, facts: [claim] });
  const headline = { url: input.url, observedOn: new Date(document.at).toISOString().slice(0, 10), claim };
  const plan = { ...imageAd, headline };
  const held = authorize(plan);
  expect(held.sources[0]).toMatchObject({ origin: "unverified", supported: false });
  expect(held.action).toBeNull();
  expect(() => draft(plan, held.preview)).toThrow("Verify the exact copy-1 claim");
  expect(tables.actions.list()).toEqual([]);
  attest(headline);
  const accepted = preview(plan);
  expect(accepted.sources[0]).toMatchObject({ origin: "attested", supported: true });
  expect(accepted.holds).toEqual([]);
  const action = draft(plan, accepted.preview);
  const [failed] = await workspace.research(productId, { intent: "public-read", urls: [input.url] });
  expect(failed).toMatchObject({ origin: "page", usable: false, error: "Reserved host." });
  await workspace.research(productId, input);
  expect(() => approve(action)).toThrow("Verify the exact copy-1 claim");
  const report = query({ op: "report" });
  if (report.op !== "report") throw new Error("Missing distribution report");
  expect(report).toMatchObject({ held: 1, actions: [{ phase: "Draft" }] });
  expect(report.actions[0].holds).toContain("Verify the exact copy-1 claim, date and source");
});

test("does not accept hidden targeting, product changes, restricted audiences or unchecked claims", () => {
  const { workspace, imageAd, preview, draft, authorize, query } = setup();
  asset(workspace);
  for (const extra of [{ profiles: ["alex"] }, { age: 17 }, { gender: "women" }, { postalCode: "11201" },
    { audienceExpansion: true }, { audienceId: "custom" }, { contactId: "alex" }]) {
    expect(() => preview({ ...imageAd, ...extra })).toThrow();
  }
  for (const category of ["employment", "housing", "credit", "finance", "health", "politics", "sensitive", "minors"]) {
    expect(preview({ ...imageAd, category }).holds.join(" ")).toContain("Restricted");
  }
  expect(preview({ ...imageAd, destination: "https://field-notes.example.other.test/" }).action).toBeNull();
  expect(preview({ ...imageAd, market: "11201" }).action).toBeNull();
  expect(preview({ ...imageAd, begins: imageAd.ends }).action).toBeNull();
  expect(preview({ ...imageAd, authorizedCents: imageAd.amountCents - 1 }).holds.join(" ")).toContain("exceeds authorization");
  const ready = authorize(imageAd);
  expect(() => draft({ ...imageAd, goal: "sale" }, ready.preview)).toThrow();
  expect(() => draft({ ...imageAd, placement: "facebook-feed" }, ready.preview)).toThrow();
  expect(query({})).toMatchObject({ actions: [] });
});

test.each(["job", "recruit", "fundraise"])("holds %s advertising even if labeled standard", motion => {
  const { imageAd, workspace, preview } = setup(motion);
  asset(workspace);
  expect(preview(imageAd).holds.join(" ")).toContain("Restricted");
});

test("rechecks media, pending budgets, late billing changes, pause and expiry before handoff", () => {
  const { workspace, imageAd, authorize, draft, approve, advance, claim, tables, query, run } = setup();
  asset(workspace);
  const ready = authorize(imageAd);
  run("limits", { ...budget, armed: false });
  expect(() => draft(imageAd, ready.preview)).toThrow("Billing disarmed");
  run("limits", { ...budget, daily: imageAd.amountCents });
  expect(() => draft(imageAd, ready.preview)).toThrow("fresh distribution preview");
  const action = draft(imageAd);
  expect(authorize({ ...imageAd, id: "second" }).holds.join(" ")).toContain("headroom");
  approve(action);
  run("pause", { reason: "Stop spend" });
  expect(() => claim(action)).toThrow("paused");
  run("resume", { reason: "Resume review" });
  run("limits", { ...budget, armed: false });
  expect(() => claim(action)).toThrow("Billing disarmed");
  run("limits", budget);
  run("asset-review", { id: imageAd.asset, stage: "VideoQa", qaApproved: false, evidence: "Rights withdrawn" });
  expect(() => claim(action)).toThrow("QA");
  advance(day);
  expect(() => claim(action)).toThrow("expired");
  expect(tables.actions.get(action.packet.id).state.phase).toBe("Approved");
  expect(query({})).toMatchObject({ held: 1 });
});

test("distinguishes capped, reserved and measured spend and counts the selected goal only after confirmation", () => {
  const { workspace, imageAd, authorize, draft, approve, claim, query, run, at } = setup();
  asset(workspace);
  const { preview } = authorize(imageAd);
  const action = draft(imageAd, preview);
  approve(action);
  claim(action);
  const actionId = action.packet.id;
  expect(query({})).toMatchObject({ held: 1, actions: [{ phase: "Reserved", heldCents: imageAd.amountCents,
    measuredSpendCents: null, outcomes: 0 }] });
  expect(() => run("attribute", { id: "premature", actionId, event: "visit", evidence: "Unconfirmed view" })).toThrow("confirmed");
  run("reconcile", { id: actionId, outcome: "confirmed", reviewer: "Demo", evidence: "Synthetic campaign ID" });
  run("performance", { actionId, observed: at, spentCents: 900, impressions: 130, clicks: 6, evidence: "Synthetic billing report" });
  run("attribute", { id: "verified-visit", actionId, event: "visit", evidence: "Synthetic landing event" });
  run("attribute", { id: "verified-signup", actionId, event: "signup", evidence: "Synthetic conversion" });
  expect(query({})).toMatchObject({ held: 0, actions: [{ phase: "Confirmed", heldCents: 0, amountCents: imageAd.amountCents,
    authorizedCents: imageAd.authorizedCents, goal: "visit", outcomes: 1, measuredSpendCents: 900, impressions: 130, clicks: 6 }] });
});

test.each([false, true])("an uncertain wire keeps its quote until orders and billing are checked, simulation %s", simulated => {
  const folder = mkdtempSync(join(tmpdir(), "autogtm-wire-check-"));
  onTestFinished(() => rmSync(folder, { recursive: true, force: true }));
  const { workspace, run, tables, preview, authorize, draft, approve, claim, query, at } =
    setup("product", new Workspace(join(folder, "desk.sqlite"), simulated));
  const release = { ...wire, embargoUntil: at, publishAt: at + day, quote: { ...wire.quote, expiresAt: at + day } };
  const ready = authorize(release);
  const row = draft(release, ready.preview);
  approve(row);
  const held = claim(row);
  const id = row.packet.id;
  const decision = { id, reviewer: "Wire desk", evidence: "No receipt in this workspace" };
  run("reconcile", { ...decision, outcome: "uncertain" });
  expect(() => run("reconcile", { ...decision, outcome: "cancelled" })).toThrow("nonSubmission");
  const replacement = { ...release, id: "replacement" };
  expect(preview(replacement).action).toBeNull();
  expect(query({ id })).toMatchObject({ actions: [{ phase: "Uncertain", heldCents: release.amountCents }] });
  run("pause", { reason: "Verify the outstanding release" });
  run("reconcile", { ...decision, outcome: "cancelled", evidence: "Provider order and billing checks complete", nonSubmission: {
    accountId: row.packet.accountId, phase: "Uncertain", fingerprint: row.fingerprint,
    reservedAt: held.reservedAt, checkedAt: workspace.now(), neverSubmitted: true, neverBilled: true,
    submissionProof: fingerprint(["orders", id]), billingProof: fingerprint(["charges", id]),
  } });
  expect(tables.paidEvidence.cancellations.get(id).phase).toBe("Uncertain");
  expect(query({ id })).toMatchObject({ actions: [{ phase: "Cancelled", heldCents: 0 }] });
  run("resume", { reason: "Review a fresh placement" });
  expect(authorize(replacement).holds).toEqual([]);
  expect(draft(replacement).state.phase).toBe("Draft");
});

// spec/engine/index.md, "Reconcile a provider stop and the final bill for a paid placement"
test("binds a paid wire to its quote, order and invoice without inventing impressions", async () => {
  const directory = mkdtempSync(join(tmpdir(), "wire-receipt-"));
  onTestFinished(() => rmSync(directory, { recursive: true, force: true }));
  const db = join(directory, "review.sqlite");
  const { workspace, run, tables, at, query, draft, authorize, approve, claim, advance, release } = setup("product", new Workspace(db));
  const action = draft(release, authorize(release).preview);
  const actionId = action.packet.id;
  approve(action);
  advance(1000);
  claim(action);
  const receipt = "Synthetic wire order confirmation";
  run("reconcile", { id: actionId, outcome: "confirmed", reviewer: "Desk", evidence: receipt });
  advance(20_000);
  const close = (value?: unknown) => paidClose(workspace, productId, value);
  const pending = close();
  if (pending.op !== "report") throw new Error("Missing paid order");
  const { binding } = pending.placements[0];
  expect(binding).toMatchObject({ channel: "newswire", fingerprint: action.fingerprint, receipt: fingerprint(receipt),
    quote: fingerprint([release.service, release.quote.number]) });
  expect(JSON.stringify(pending)).not.toContain(receipt);
  expect(agenda(workspace, productId).items.some(row => row.reason === "payment-invoice")).toBe(true);
  const amount = release.amountCents;
  const bill = { ...binding, kind: "invoice", currency: "USD", invoiceRef: fingerprint("wire-invoice-number"),
    through: release.publishAt, observed: at + 11000, totalCents: amount, final: true, proof: fingerprint("billing evidence") };
  const before = workspace.store.verify();
  expect(() => run("performance", { actionId, evidence: bill.proof, impressions: 200, clicks: 25, observed: at + 5000, spentCents: 0 }))
    .toThrow("paid-close");
  for (const changes of [
    { quote: null }, { quote: fingerprint("different quote") }, { receipt: fingerprint("unrelated") }, { proof: bill.receipt },
    { totalCents: 0 }, { fingerprint: fingerprint("other approval") }, { observed: at + 25000 }, { through: at + 15000 },
  ]) expect(close({ record: { ...bill, ...changes } })).toMatchObject({ op: "preview", canCommit: false });
  expect(() => close({ record: { ...bill, paymentCard: "private" } })).toThrow();
  expect(run("status", {})).toMatchObject({ totals: { measuredSpendCents: null, budgetExposureCents: amount } });
  const cli = fileURLToPath(new URL("../src/main.ts", import.meta.url));
  const inspect = async (input: object): Promise<unknown> => {
    const result = await promisify(execFile)(process.execPath, [cli, "paid-close", productId, JSON.stringify(input), "--db", db]);
    return JSON.parse(result.stdout);
  };
  const preview = close({ record: bill });
  if (preview.op !== "preview") throw new Error("Missing invoice preview");
  expect(await inspect({ record: bill })).toMatchObject({ canCommit: true, preview: preview.preview });
  expect(workspace.store.verify()).toEqual(before);
  const input = { record: bill, preview: preview.preview, reviewer: "payments" };
  expect(() => close({ ...input, record: { ...bill, totalCents: amount + 1 } })).toThrow("fresh exact");
  expect(await inspect(input)).toMatchObject({ op: "recorded", replay: false });
  const saved = workspace.store.verify();
  expect(await inspect(input)).toMatchObject({ op: "recorded", replay: true });
  expect(workspace.store.verify()).toEqual(saved);
  expect(tables.paidEvidence.claimed(bill.proof)).toBe(true);
  expect(tables.performance.list()).toHaveLength(0);
  expect(agenda(workspace, productId).items.some(row => row.reason === "payment-invoice")).toBe(false);
  expect(run("status", {})).toMatchObject({ totals: { measuredSpendCents: amount, budgetExposureCents: amount } });
  expect(query({})).toMatchObject({ actions: [{ measurementSource: "paid-close", invoiceFinal: true,
    measuredSpendCents: amount, impressions: null, clicks: null }] });
  advance(day * 35);
  const late = { ...bill, observed: at + 16000, totalCents: amount + 100, proof: fingerprint("adjusted wire total") };
  const check = close({ record: late });
  if (check.op !== "preview") throw new Error("Missing adjustment preview");
  expect(check).toMatchObject({ canCommit: true, overrun: true });
  close({ record: late, reviewer: "payments", preview: check.preview });
  expect(run("status", {})).toMatchObject({ totals: { measuredSpendCents: amount + 100, budgetExposureCents: amount + 100,
    dailyExposureCents: 100, monthlyExposureCents: 100 } });
  expect(agenda(workspace, productId).items.find(row => row.reason === "payment-overrun")).toMatchObject({ priority: 0 });
}, 60_000);
