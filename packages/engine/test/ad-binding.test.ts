// spec/engine/index.md, "Story: Measure acquisition"
// spec/engine/index.md, "Story: Review an action before release"
// spec/engine/index.md, "Story: Freeze and isolate products"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Schema as S } from "effect";
import { expect, onTestFinished, test } from "vitest";
import { adResults } from "../src/ad-results.ts";
import { agenda } from "../src/agenda.ts";
import { registerAsset } from "../src/assets.ts";
import { openRehearsal } from "../src/browser.ts";
import { day } from "../src/contacts.ts";
import { deliver } from "../src/delivery.ts";
import { recordTransition, reserve, settle } from "../src/dispatch.ts";
import { distribution } from "../src/distribution.ts";
import { Workspace } from "../src/engine.ts";
import { fingerprint } from "../src/ledger.ts";

const reviewer = "desk-reviewer";
const deviceId = "private-unit";
const url = "https://routes.example/market";

function ledger() {
  const folder = mkdtempSync(join(tmpdir(), "ad-ownership-"));
  const db = join(folder, "ledger.sqlite");
  const one = new Workspace(db);
  const two = new Workspace(db);
  onTestFinished(() => {
    one.close();
    two.close();
    rmSync(folder, { recursive: true, force: true });
  });
  return { folder, one, two };
}

function offer(w: Workspace, product: string, options: { device?: boolean; image?: string } = {}) {
  const channel = options.image ? "meta-ads" : "google-ads";
  const account = { id: "desk-" + product, sender: "Market desk " + product, channel, risk: 0, dailyCap: 12,
    warmupDay: 1, suspended: false, linkFree: false, ...(options.device ? { device: true, deviceId } : {}) };
  w.create({ brief: { id: product, name: "Market walks", description: "Explore local markets", url, channels: [channel],
    audience: "Visitors", markets: ["Brooklyn"], goals: ["Visit"], evidence: [url] },
    limits: { sends: 4, turns: 12, armed: true, perTask: 1500, daily: 2000, monthly: 5000 } });
  const tables = w.tables(product);
  const run = (name: string, data: unknown = {}) => w.run(product, name, data);
  const advance = (milliseconds: number) => run("advance", { milliseconds });
  advance(0);
  run("account", account);
  const begins = w.now();
  const source = { url, observedOn: new Date(begins).toISOString().slice(0, 10) };
  const cite = (claim: string) => ({ ...source, claim });
  const headline = cite("Local walks");
  const claims = ["Explore on your schedule", "Meet neighborhood guides"].map(cite);
  const alternatives = ["Tour Brooklyn markets", "Listen on the way"].map(cite);
  const variant = options.image ? { placement: "instagram-feed", asset: "card" } :
    { alternatives, keyword: "local walks", match: "phrase" };
  if (options.image) {
    registerAsset(w, product, { id: "card", path: options.image, description: "Reviewed image" });
    run("asset-review", { id: "card", stage: "VideoQa", safetyLintPass: true, qaApproved: true, evidence: "Image rights checked" });
  }
  const plan = { id: "trial", accountId: account.id, campaign: "spring", channel, headline, claims, ...variant,
    market: "Brooklyn", destination: url, goal: "visit", category: "standard", currency: "USD", amountCents: 1000,
    authorizedCents: 1000, authorization: source, begins, ends: begins + 3 * day };
  const preview = () => {
    const result = distribution(w, product, { op: "preview", plan });
    if (result.op !== "preview") throw new Error("Expected a distribution preview");
    return result;
  };
  for (const fact of [headline, ...claims, ...alternatives, ...preview().required]) {
    run("attest", { ...fact, reviewer, note: "Fictional placement" });
  }
  const ready = preview();
  expect(ready.holds).toEqual([]);
  const draft = distribution(w, product, { op: "draft", plan, preview: ready.preview });
  if (draft.op !== "draft") throw new Error("Expected a distribution draft");
  const { packet, fingerprint: exact } = draft.action;
  const selection = { id: packet.id, fingerprint: exact };
  run("approve", { ...selection, reviewer });
  const read = () => tables.actions.get(packet.id);
  const claim = (reading?: unknown) => w.store.transaction(() => reserve(tables, product, packet.id, w.now(), exact, { reading }));
  const confirm = (evidence: string) => run("reconcile", { id: packet.id, outcome: "confirmed", reviewer, evidence });
  const statement = (receipt: string) => ({
    actionId: packet.id, fingerprint: exact, channel, receipt: fingerprint(receipt), level: "ad", currency: "USD",
    runRef: fingerprint(["run", product]), adRef: fingerprint(["ad", product]), proof: fingerprint(["proof", product]),
    from: begins, through: w.now(), observed: w.now(), mediaCents: 530, otherCents: 12, impressions: 250, clicks: 14,
    format: options.image ? "instagram-feed" : "responsive-search", clickKind: options.image ? "link-clicks" : "clicks",
  });
  const submit = (receipt: string) => {
    const rows = [statement(receipt)];
    const feedback = adResults(w, product, { rows });
    if (feedback.op !== "preview") throw new Error("Expected statement preview");
    expect(feedback.held).toBe(0);
    return adResults(w, product, { rows, reviewer, preview: feedback.preview });
  };
  return { account, tables, run, advance, selection, read, claim, confirm, statement, submit };
}

// spec/engine/index.md, "Story: Rehearse a channel in the browser"
test("an automatic confirmation owns its ad receipt before either of two products can submit a statement", async () => {
  const { one, two, folder } = ledger();
  const west = offer(one, "west");
  const east = offer(two, "east");
  east.claim();
  const browser = await openRehearsal();
  try {
    const result = await deliver(one, "west", { ...west.selection, intent: "rehearse" }, { browser });
    expect(result.action.state.phase).toBe("Confirmed");
    const id = "declined-ad";
    west.run("draft", { id, channel: west.account.channel, accountId: west.account.id, kind: "ad",
      target: "Local visitors", source: url, rights: "Original", review: reviewer, campaign: "spring",
      body: "Try a market walk", amountCents: 100, scenario: "reject" });
    const selection = { id, fingerprint: west.tables.actions.get(id).fingerprint };
    west.run("approve", { ...selection, reviewer });
    const rejected = await deliver(one, "west", { ...selection, intent: "rehearse" }, { browser });
    expect(rejected.action.state.phase).toBe("Cancelled");
    expect(west.tables.paidEvidence.cancellations.find(id)).toBeUndefined();
    expect(west.run("status")).toMatchObject({ totals: { reservedCents: 0 } });
  } finally { await browser.close(); }
  const receipt = west.read().receipt;
  if (!receipt) throw new Error("Missing browser receipt");
  east.advance(1000);
  expect(east.statement(receipt).proof).not.toEqual(west.statement(receipt).proof);
  const before = one.store.verify();
  expect(() => east.confirm(receipt)).toThrow("already attributed");
  expect(() => two.store.transaction(() => recordTransition(east.tables, east.read(),
    { type: "confirm", evidence: true }, two.now()))).toThrow("confirmation receipt");
  expect(east.read()).toMatchObject({ state: { phase: "Reserved", attempts: 1 } });
  expect(east.read().receipt).toBeUndefined();
  expect(east.run("status")).toMatchObject({ totals: { reservedCents: 1000 } });
  expect(adResults(two, "east", { rows: [east.statement(receipt)] })).toMatchObject({ canCommit: false });
  expect(one.store.verify()).toEqual(before);
  expect(west.submit(receipt)).toMatchObject({ added: 1, measuredDeltaCents: 542 });
  east.run("reconcile", { id: east.selection.id, outcome: "uncertain", evidence: "No independent receipt", reviewer });
  expect(() => east.confirm(receipt)).toThrow("already attributed");
  expect(east.read().state.phase).toBe("Uncertain");
  east.confirm("other paid placement");
  expect(east.submit("other paid placement")).toMatchObject({ added: 1, measuredDeltaCents: 542 });
  const image = join(folder, "fixture.png");
  writeFileSync(image, Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+kvYsAAAAASUVORK5CYII=", "base64"));
  const otherChannel = offer(one, "south", { image });
  otherChannel.claim();
  otherChannel.confirm(receipt);
  otherChannel.advance(1000);
  expect(otherChannel.submit(receipt)).toMatchObject({ added: 1 });
  expect(one.store.verify()).toEqual(two.store.verify());
}, 90_000);

test("an aborted manual confirmation rolls back its claim and only the first committed reconciliation owns the receipt", () => {
  const { one, two } = ledger();
  const west = offer(one, "west");
  const east = offer(two, "east");
  west.claim();
  east.claim();
  const before = one.store.verify();
  expect(() => one.store.transaction(() => {
    settle(west.tables, { id: west.selection.id, outcome: "confirmed", evidence: "billing receipt", reviewer }, one.now());
    throw new Error("Operator interrupted");
  })).toThrow("Operator interrupted");
  expect(one.store.verify()).toEqual(before);
  east.confirm("billing receipt");
  expect(() => west.confirm("billing receipt")).toThrow("already attributed");
  expect(west.read().state.phase).toBe("Reserved");
  west.advance(1000);
  expect(east.submit("billing receipt")).toMatchObject({ added: 1 });
});

// spec/engine/index.md, "Story: Coordinate parallel agents"
test("pre-upgrade confirmations block reuse and ambiguous older data cannot be claimed by the first importer", () => {
  const { one, two } = ledger();
  const west = offer(one, "west");
  const east = offer(two, "east");
  const receipt = "old dashboard receipt";
  const legacy = (w: Workspace, ad: ReturnType<typeof offer>) => w.store.transaction(() =>
    ad.tables.actions.put(ad.selection.id, { ...ad.read(), state: { phase: "Confirmed", attempts: 1 },
      verifiedAt: w.now(), receipt, result: receipt }, w.now(), "historical confirmation"));
  west.claim();
  legacy(one, west);
  east.claim();
  east.advance(1000);
  expect(() => east.confirm(receipt)).toThrow("already attributed");
  expect(adResults(one, "west", { rows: [west.statement(receipt)] })).toMatchObject({ canCommit: true });
  legacy(two, east);
  east.advance(1000);
  const before = one.store.verify();
  for (const [w, key] of [[one, "west"], [two, "east"]] as const) {
    const rows = [key === "west" ? west.statement(receipt) : east.statement(receipt)];
    expect(adResults(w, key)).toMatchObject({ placements: [{ gap: "receipt-conflict" }] });
    expect(adResults(w, key, { rows })).toMatchObject({ held: 1, canCommit: false, selected: [{ gap: "receipt-conflict" }] });
    expect(agenda(w, key, { group: "receipts" }).items).toMatchObject([{ reason: "ad-receipt-conflict", blocked: true }]);
  }
  expect(one.store.verify()).toEqual(before);
});

// spec/engine/index.md, "Story: Work the operator agenda"
// spec/engine/index.md, "Story: Lease a healthy account"
// spec/engine/index.md, "Check the placement device before offering a handoff"
// spec/engine/index.md, "A leased device is rechecked at execution"
test("agenda distinguishes a missing, expired, occupied or depleted placement device without reading a token or using quota", () => {
  const { one, two } = ledger();
  const product = "north";
  const { run, claim, advance, tables, account } = offer(one, product, { device: true });
  advance(day - one.now() % day);
  const next = () => agenda(two, product, { group: "publishing" }).items;
  const hold = { reason: "device-lease", blocked: true, next: { command: "distribution", pointer: "/actions/0" },
    account: { command: "status", pointer: "/accountDetails/0" } };
  const before = one.store.verify();
  expect(next()).toMatchObject([hold]);
  expect(() => claim()).toThrow("current lease");
  expect(tables.devices.find(account.id)).toBeUndefined();
  expect(one.store.verify()).toEqual(before);
  const telemetry = { worker: "private-worker", deviceId, online: true, battery: 54, temperature: 23 };
  const acquire = (id: string) => {
    const lease = run("lease", { ...telemetry, id, seconds: 30, voip: false });
    const { token } = S.decodeUnknownSync(S.Struct({ token: S.String }))(lease);
    return { ...telemetry, token, observed: one.now() };
  };
  const first = acquire(account.id);
  const leased = one.store.verify();
  expect(next()).toMatchObject([{ reason: "device-reading", blocked: false }]);
  expect(JSON.stringify(next())).not.toMatch(/private-worker|private-unit|[0-9a-f]{64}/u);
  expect(JSON.stringify(next())).not.toContain(first.token);
  expect(() => claim({ ...first, temperature: 42 })).toThrow("Device holder");
  expect(tables.devices.get(account.id).used).toBe(0);
  expect(one.store.verify()).toEqual(leased);
  advance(30_000);
  expect(next()).toMatchObject([hold]);
  expect(() => claim(first)).toThrow("current lease");
  const peer = { ...account, id: "peer", sender: "Second desk" };
  run("account", peer);
  const second = acquire(peer.id);
  expect(next()).toMatchObject([{ reason: "device-held", blocked: true }]);
  for (let i = 0; i < 5; i++) {
    const id = "check-" + i;
    run("draft", { id, accountId: peer.id, channel: peer.channel, kind: "research", campaign: "planning",
      target: "Search", source: url, body: "Review a campaign setting" });
    const { fingerprint: exact } = tables.actions.get(id);
    run("approve", { id, fingerprint: exact, reviewer });
    one.store.transaction(() => reserve(tables, product, id, one.now(), exact, { reading: second }));
    run("reconcile", { id, outcome: "cancelled", reviewer, evidence: "Closed without submission" });
  }
  advance(30_000);
  expect(tables.devices.get(peer.id).used).toBe(5);
  expect(next()).toMatchObject([{ reason: "device-held", blocked: true }]);
  expect(() => acquire(account.id)).toThrow("Unsafe");
  advance(day);
  expect(next()).toMatchObject([hold]);
  expect(claim(acquire(account.id)).state.phase).toBe("Reserved");
  expect(tables.devices.get(account.id).used).toBe(1);
});

test("paid cancellation binds two unused provider checks to the exact outstanding attempt across workspace connections", () => {
  const { one, two } = ledger();
  const west = offer(one, "west");
  const east = offer(two, "east");
  const prior = west.read();
  const held = west.claim();
  const peer = east.claim();
  const evidence = "Private review note";
  const cancel = { id: held.packet.id, outcome: "cancelled", reviewer, evidence };
  const check = { fingerprint: held.fingerprint, accountId: held.packet.accountId, phase: held.state.phase,
    reservedAt: held.reservedAt, checkedAt: one.now(), neverSubmitted: true, neverBilled: true,
    submissionProof: fingerprint("West order history"), billingProof: fingerprint("West billing history") };
  const before = one.store.verify();
  expect(() => west.run("reconcile", cancel)).toThrow("nonSubmission");
  expect(() => one.store.transaction(() => recordTransition(west.tables, held, { type: "cancel", verified: true }, one.now())))
    .toThrow("nonSubmission");
  expect(() => one.store.transaction(() => recordTransition(west.tables, prior, { type: "cancel", verified: true }, one.now())))
    .toThrow("Refresh");
  for (const patch of [{ neverSubmitted: false }, { neverBilled: false }, { phase: "Uncertain" },
    { accountId: peer.packet.accountId }, { fingerprint: peer.fingerprint }, { reservedAt: one.now() - 1 },
    { checkedAt: one.now() + 1 }, { checkedAt: one.now() - 1 }, { billingProof: check.submissionProof },
    { billingProof: "No charge" }, { submissionProof: held.fingerprint }]) {
    expect(() => west.run("reconcile", { ...cancel, nonSubmission: { ...check, ...patch } })).toThrow();
  }
  expect(() => west.run("reconcile", { ...cancel, outcome: "confirmed", nonSubmission: check })).toThrow("requires cancellation");
  expect(() => one.store.transaction(() => {
    settle(west.tables, { ...cancel, nonSubmission: check }, one.now());
    throw new Error("Cancellation interrupted");
  })).toThrow("Cancellation interrupted");
  expect(one.store.verify()).toEqual(before);
  expect(west.tables.paidEvidence.cancellations.find(cancel.id)).toBeUndefined();
  expect(west.run("status")).toMatchObject({ totals: { reservedCents: 1000 } });
  west.advance(1000);
  west.run("reconcile", { ...cancel, outcome: "uncertain", evidence: "No independent receipt" });
  const current = { ...check, phase: "Uncertain", checkedAt: one.now() };
  expect(() => west.run("reconcile", cancel)).toThrow("nonSubmission");
  expect(() => west.run("reconcile", { ...cancel, nonSubmission: { ...check, phase: "Uncertain" } })).toThrow("latest attempt");
  expect(west.run("status")).toMatchObject({ totals: { reservedCents: 1000 } });
  west.run("reconcile", { ...cancel, nonSubmission: current });
  const reopened = two.tables("west");
  expect(reopened.actions.get(cancel.id)).toMatchObject({ state: { phase: "Cancelled", attempts: 1 } });
  expect(reopened.actions.get(cancel.id).result).not.toContain(evidence);
  expect(reopened.paidEvidence.cancellations.get(cancel.id)).toMatchObject({ ...current, reviewerHash: fingerprint(reviewer),
    noteHash: fingerprint(evidence), accountHash: held.packet.accountHash });
  expect(west.run("status")).toMatchObject({ totals: { reservedCents: 0 } });
  const other = { ...check, fingerprint: peer.fingerprint, accountId: peer.packet.accountId, reservedAt: peer.reservedAt,
    checkedAt: two.now(), submissionProof: check.billingProof, billingProof: fingerprint("East billing history") };
  expect(() => east.run("reconcile", { ...cancel, id: peer.packet.id, nonSubmission: other })).toThrow("unused paid evidence");
  expect(east.tables.paidEvidence.claimed(other.billingProof)).toBe(false);
  expect(east.read().state.phase).toBe("Reserved");
  east.confirm("East receipt");
  east.advance(1000);
  const rows = [{ ...east.statement("East receipt"), proof: check.submissionProof }];
  expect(adResults(two, "east", { rows })).toMatchObject({ held: 1, canCommit: false });
  expect(east.submit("East receipt")).toMatchObject({ added: 1 });
  expect(west.tables.paidEvidence.claimed(east.statement("East receipt").proof)).toBe(true);
  expect(one.store.verify()).toEqual(two.store.verify());
});

test("payment conflicts and observations made during an unresolved execution keep the full reservation", () => {
  const { one } = ledger();
  const north = offer(one, "north");
  const { id, fingerprint: exact } = north.selection;
  const action = one.store.transaction(() => reserve(north.tables, "north", id, one.now(), exact, { token: "working" }));
  const until = action.flight?.until;
  if (!until) throw new Error("Missing execution lease");
  const cancel = { id, outcome: "cancelled", reviewer, evidence: "Operator review", nonSubmission: {
    accountId: action.packet.accountId, fingerprint: exact, phase: "Reserved", reservedAt: action.reservedAt, checkedAt: one.now(),
    neverSubmitted: true, neverBilled: true, submissionProof: fingerprint("order audit"), billingProof: fingerprint("billing audit"),
  } };
  expect(() => north.run("reconcile", cancel)).toThrow("Active execution");
  north.advance(until - one.now());
  expect(() => north.run("reconcile", cancel)).toThrow("latest attempt");
  const nonSubmission = { ...cancel.nonSubmission, checkedAt: one.now() };
  for (const conflict of [{ pendingReceipt: "submitted order" }, { providerSubmittedAt: one.now() },
    { metrics: { spentCents: 1, clicks: 0, impressions: 0 } }]) {
    one.store.transaction(() => north.tables.actions.put(id, { ...action, ...conflict }, one.now(), "historical provider evidence"));
    expect(() => north.run("reconcile", { ...cancel, nonSubmission })).toThrow("conflicts with cancellation");
    expect(north.tables.paidEvidence.claimed(nonSubmission.billingProof)).toBe(false);
    expect(north.run("status")).toMatchObject({ totals: { reservedCents: 1000 } });
  }
});
