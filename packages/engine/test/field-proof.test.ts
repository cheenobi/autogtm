// spec/engine/index.md, "Story: Measure acquisition and guard paid distribution"
// spec/engine/index.md, "Review field evidence without releasing funds"
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { Schema as S } from "effect";
import { expect, onTestFinished, test } from "vitest";
import { registerAsset } from "../src/assets.ts";
import { agenda } from "../src/agenda.ts";
import { Workspace } from "../src/engine.ts";
import { fieldProof } from "../src/field-proof.ts";
import { fingerprint } from "../src/ledger.ts";
import { brief, defaults, id } from "../src/records.ts";
import { socialExamples } from "../src/social-input.ts";

const sample = S.decodeUnknownSync(S.Struct({
  create: S.Struct({ brief }), contact: S.JsonObject, permission: S.JsonObject,
  creatorContact: S.JsonObject, creatorPermission: S.JsonObject,
  street: S.JsonObject, venue: S.JsonObject, creator: S.JsonObject,
}))(JSON.parse(readFileSync(new URL("../../../resources/field-proof.json", import.meta.url), "utf8")));
const product = sample.create.brief.id;
const day = 86_400_000;
const command = fileURLToPath(new URL("../src/main.ts", import.meta.url));
const execute = promisify(execFile);
const previewHash = S.decodeUnknownSync(S.Struct({ preview: id }));
const desk = { reviewer: "compliance", reason: "Pause to review original evidence" };

function setup() {
  const dir = mkdtempSync(join(tmpdir(), "gtm-field-"));
  const db = join(dir, "workspace.sqlite");
  const w = new Workspace(db);
  onTestFinished(() => { w.close(); rmSync(dir, { recursive: true, force: true }); });
  const run = (cmd: string, value: unknown, scope = product) => w.run(scope, cmd, value);
  w.create(sample.create);
  run("advance", { milliseconds: 0 });
  const consent = (permission: object = sample.permission, scope = product) => {
    const { preview } = previewHash(run("contact-review", permission, scope));
    run("contact-review", { ...permission, reviewer: "permission-desk", preview }, scope);
  };
  const packet = (key: "venue" | "street" | "creator") => ({
    ...sample[key], proof: S.decodeUnknownSync(S.JsonObject)(sample[key].proof), observedAt: w.now(),
  });
  const inspect = (input: unknown) => {
    const result = fieldProof(w, product, input);
    if (result.op !== "preview") throw new Error("Expected a field preview");
    return result;
  };
  const attest = (entry: object, reviewer = "field-desk") =>
    run("attest", { ...entry, reviewer, note: "Fictional evidence checked in local rehearsal" });
  const complete = (input: object) => {
    for (const [i, entry] of inspect(input).pending.entries()) attest(entry, i === 0 ? "field-desk" : "callback-desk");
    return { ...input, preview: previewHash(inspect(input)).preview };
  };
  const commit = (input: object) => fieldProof(w, product, input);
  const report = () => fieldProof(w, product);
  const health = () => run("campaign-health", { campaign: "open-week" });
  return { dir, db, w, run, consent, packet, inspect, attest, complete, commit, report, health };
}

// spec/engine/marketingPolicy.md, "Story: Enforce anti-fraud payout caps, BD deal bounds, and bandit eligibility"
// spec/engine/marketingPolicy.md, "Story: Enforce brand isolation, video QA gates, BD kit verification, bandit reallocation bounds, and k-anonymous demand reporting"
// spec/engine/index.md, "Story: Qualify companies and manage introductions"
test("checks a signed venue and separate business callback evidence through the CLI without spending, shipping or activation", async () => {
  const { dir, db, w, run, consent, packet, inspect, attest, commit, report, health } = setup();
  run("contact", sample.contact);
  const venue = packet("venue");
  expect(() => inspect(venue)).toThrow(/participant/);
  expect(w.tables(product).permissions.find("host-01")).toBeUndefined();
  consent();
  expect(w.tables(product).permissions.get("host-01")).toMatchObject({ reviewer: "permission-desk" });
  expect(w.tables(product).contacts.get("host-01").scope).toMatchObject({ campaign: "open-week", channel: "partners" });
  const before = w.store.verify();
  const held = inspect(venue);
  expect(held).toMatchObject({ simulated: true, preview: null, auditDue: false, independentlyVerified: false });
  expect(held.pending).toHaveLength(2);
  expect(held.pending[1].claim).toContain("six-digit DTMF receipt");
  expect(w.store.verify()).toEqual(before);
  for (const patch of [
    { contractSigned: false }, { expectedPin: "123456", enteredPin: "123456" },
    { callbackReceiptDigest: venue.proof.contractDigest }, { callbackRecord: sample.venue.record },
    { offeredCents: 1, maxVenueCents: 10 },
  ]) expect(() => inspect({ ...venue, proof: { ...venue.proof, ...patch } })).toThrow();
  attest(held.pending[0]);
  expect(inspect(venue)).toMatchObject({ preview: null, pending: [held.pending[1]] });
  expect(() => commit({ ...venue, preview: held.commitment })).toThrow(/exact independent/);
  attest(held.pending[1], "field-desk");
  expect(() => inspect(venue)).toThrow(/distinct operator/);
  attest(held.pending[1], "callback-desk");
  const approved = { ...venue, preview: previewHash(inspect(venue)).preview };
  const path = join(dir, "packet.json");
  writeFileSync(path, JSON.stringify(approved), { mode: 0o600 });
  const cli = (...args: string[]) => execute(process.execPath, [command, "--db", db, "field-proof", product, ...args], { cwd: dir });
  await expect(cli(JSON.stringify(approved))).rejects.toMatchObject({ code: 1 });
  const baseline = health();
  const reviewed: unknown = JSON.parse((await cli("@" + path)).stdout);
  expect(reviewed).toMatchObject({ op: "review", replay: false, paymentAuthorized: false, activationAuthorized: false,
    outreachAuthorized: false, review: { kind: "venue", status: "reviewed", commitment: held.commitment } });
  const after = w.store.verify();
  expect(commit(approved)).toMatchObject({ replay: true });
  expect(w.store.verify()).toEqual(after);
  expect(health()).toEqual(baseline);
  expect(w.tables(product).actions.list()).toEqual([]);
  expect(w.tables(product).results.list()).toEqual([]);
  expect(() => commit({ ...approved, proof: { ...venue.proof, maxVenueCents: 2 } })).toThrow(/Conflicting/);
  expect(() => inspect({ ...venue, assignment: "field-alt", evidenceDigest: fingerprint("new packet") })).toThrow(/claimed/);
  const expires = (Math.floor(venue.observedAt / day) + 14) * day;
  run("advance", { milliseconds: expires - w.now() - 1 });
  expect(report()).toMatchObject({ reviews: [{ status: "reviewed", auditDue: false }] });
  run("advance", { milliseconds: 1 });
  expect(report()).toMatchObject({ reviews: [{ status: "audit-due", auditDue: true, closesAt: new Date(expires).toISOString() }] });
  expect(() => commit(approved)).toThrow(/14 UTC/);
  run("lockdown", desk);
  expect(report()).toMatchObject({ reviews: [{ status: "held", auditDue: true }] });
  expect(() => new Workspace(db, false)).toThrow(/Cannot mix/);
}, 60_000);

// spec/engine/marketingPolicy.md, "Story: Hire and pay only verified adult participants within campaign limits"
// spec/engine/index.md, "Story: Freeze operations and separate product accounts"
test("checks work and disclosure, rejects stale reviews and preserves the global STOP across independent products", () => {
  const { w, run, consent, packet, inspect, attest, commit, report, health } = setup();
  run("contact", sample.contact);
  consent();
  const work = packet("street");
  for (const patch of [
    { verifiedAdultRange: "unverified" }, { workerAge: 21 }, { geoTimeValid: false }, { shiftDone: false },
    { ftcDisclosed: false }, { needsRelease: true }, { evidenceUrl: "https://coop.example.org/?token=private" },
    { coordinates: "forbidden" }, { evidenceUrl: "http://127.0.0.1/file" },
  ]) expect(() => inspect({ ...work, proof: { ...work.proof, ...patch } })).toThrow();
  for (const patch of [
    { simulated: false }, { observedAt: work.observedAt + 1 }, { observedAt: work.observedAt - 1 },
    { campaign: "other" }, { record: "record:missing" },
  ]) expect(() => inspect({ ...work, ...patch })).toThrow();
  const [statement] = inspect(work).pending;
  attest({ ...statement, claim: statement.claim + " changed" });
  expect(inspect(work).preview).toBeNull();
  attest(statement, "review-desk");
  expect(() => inspect(work)).toThrow(/distinct operator/);
  attest(statement);
  const stale = { ...work, preview: previewHash(inspect(work)).preview };
  run("pause", { reason: desk.reason });
  expect(() => commit(stale)).toThrow(/pause/);
  run("resume", { reason: desk.reason });
  expect(() => commit(stale)).toThrow(/fresh/);
  expect(report()).toMatchObject({ reviews: [] });
  const exact = { ...work, preview: previewHash(inspect(work)).preview };
  expect(commit(exact)).toMatchObject({ review: { status: "reviewed" } });
  expect(health()).toMatchObject({ acquisitions: 0, contactedCount: 0, spentCents: 0 });
  const other = "field-guides";
  w.create({ brief: { ...sample.create.brief, id: other } });
  run("contact", sample.contact, other);
  consent(sample.permission, other);
  expect(() => fieldProof(w, other, { ...work, assignment: "field-another" })).toThrow(/claimed/);
  expect(fieldProof(w, other)).toMatchObject({ reviews: [] });
  run("stop", { contactId: sample.contact.id, reason: "Rehearsal withdrawal" }, other);
  expect(() => commit(exact)).toThrow(/stopped/);
  expect(report()).toMatchObject({ reviews: [{ status: "held" }] });
  run("forget", { id: sample.contact.id });
  expect(report()).toMatchObject({ reviews: [{ status: "held" }] });
  const storage = w.store.db.prepare("SELECT data FROM documents WHERE collection IN ('field-proof','field-claim')").all();
  expect(JSON.stringify(storage)).not.toContain(fingerprint([product, "field-contact", "host-01"]));
  expect(JSON.stringify(storage)).not.toContain(fingerprint("review-desk"));
  expect(JSON.stringify([storage, report()])).not.toMatch(/host-01|@example|coop\.example|review-desk|field-desk|permission-desk|geoTimeValid/u);
});

// spec/engine/marketingPolicy.md, "Story: Hire and pay only verified adult participants within campaign limits"
// spec/engine/marketingPolicy.md, "Story: Enforce brand isolation, video QA gates, BD kit verification, bandit reallocation bounds, and k-anonymous demand reporting"
// spec/engine/index.md, "Story: Produce and track marketing videos"
test("requires the reviewed creator video, all disclosure checks and release, then holds on QA revocation", () => {
  const { w, dir, run, consent, packet, inspect, complete, commit, report } = setup();
  run("contact", sample.creatorContact);
  consent(sample.creatorPermission);
  const path = join(dir, "source.mp4");
  writeFileSync(path, Buffer.from(socialExamples.youtube.videoBase64, "base64"));
  const asset = { id: "demo-cut", path, description: "Original rehearsal cut" };
  registerAsset(w, product, asset);
  const early = packet("creator");
  expect(() => inspect(early)).toThrow(/owned video/);
  run("advance", { milliseconds: 1000 });
  for (const step of [{ stage: "VideoScript" }, { stage: "VideoVoiceRender", safetyLintPass: true },
    { stage: "VideoQa", qaApproved: true }]) run("asset-review", { id: asset.id, ...step, evidence: "Original cut checked" });
  expect(() => inspect(early)).toThrow(/video QA/);
  const video = packet("creator");
  const link = "https://www.tiktok.com/@studio/video/7412189001122334411";
  const tiktok = { ...video, proof: { ...video.proof, evidenceUrl: link } };
  expect(inspect(tiktok).pending).toHaveLength(1);
  for (const evidenceUrl of ["https://www.youtube.com/watch?v=QnJLgVj9jzs", "https://youtu.be/QnJLgVj9jzs",
    "https://www.youtube.com/shorts/QnJLgVj9jzs", "https://www.instagram.com/reel/Dj_testID34/",
    "https://www.threads.com/@studio/post/abCd1e", "https://x.com/studio/status/12345678",
    "https://www.facebook.com/reel/100000003"])
    expect(inspect({ ...video, proof: { ...video.proof, evidenceUrl } }).pending).toHaveLength(1);
  for (const evidenceUrl of [link + "?token=fake", link + "#secret", link.replace("www.", "bad."), link.replace("https:", "http:"),
    link.replace("@studio", "@name:pass"), "https://www.tiktok.com/@studio", "https://www.youtube.com/watch?v=QnJLgVj9jzs&session=fixture",
    "https://www.youtube.com/@studio", "https://youtube.com/user/example", "https://instagram.com/studio/"])
    expect(() => inspect({ ...tiktok, proof: { ...tiktok.proof, evidenceUrl } })).toThrow(/permalink/);
  for (const check of ["visible", "spoken", "nativeLabel"])
    expect(() => inspect({ ...video, proof: { ...video.proof, [check]: false } })).toThrow(/disclosure/);
  const noRelease = { ...video.proof };
  delete noRelease.releaseDigest;
  expect(() => inspect({ ...video, proof: noRelease })).toThrow(/releases/);
  const request = complete(video);
  expect(commit(request)).toMatchObject({ review: { status: "reviewed" } });
  run("asset-review", { id: asset.id, stage: "VideoQa", qaApproved: false, evidence: "Rights withdrawn" });
  expect(report()).toMatchObject({ reviews: [{ status: "held" }] });
  expect(() => commit(request)).toThrow(/owned video/);
});

test("keeps prior evidence visible when a permission, brief, campaign, workspace limit or attestation changes", () => {
  const { w, run, packet, consent, inspect, attest, complete, commit, report } = setup();
  run("contact", sample.contact);
  const scope = { channel: "partners", campaign: "open-week", expiresAt: w.now() + 5000 };
  consent({ ...sample.permission, scope });
  const budget = { ...defaults, armed: true, perTask: 500, daily: 200, monthly: 200 };
  run("limits", budget);
  const offer = packet("venue");
  const paid = { ...offer, proof: { ...offer.proof, offeredCents: 150, maxVenueCents: 200 } };
  expect(() => inspect({ ...paid, proof: { ...paid.proof, offeredCents: 201 } })).toThrow(/budget/);
  const [original] = inspect(paid).pending;
  const reviewed = complete(paid);
  expect(commit(reviewed)).toMatchObject({ paymentAuthorized: false, review: { offeredCents: 150 } });
  const other = { ...paid, assignment: "field-new-venue", evidenceDigest: fingerprint("new venue"),
    proof: { ...paid.proof, markerDigest: fingerprint("new marker"), contractDigest: fingerprint("new contract"),
      callbackReceiptDigest: fingerprint("new callback") } };
  expect(() => inspect(other)).toThrow(/budget/);
  expect(inspect({ ...other, proof: { ...other.proof, offeredCents: 50 } }).pending).toHaveLength(2);
  expect(report()).toMatchObject({ reviews: [{ status: "reviewed" }] });
  run("limits", { ...budget, armed: false });
  expect(report()).toMatchObject({ reviews: [{ status: "held" }] });
  expect(JSON.stringify(report())).toMatch(/budget/u);
  run("limits", budget);
  attest(original);
  expect(report()).toMatchObject({ reviews: [{ status: "held" }] });
  expect(() => commit(reviewed)).toThrow(/no longer current/);
  const refreshed = complete(paid);
  expect(refreshed.preview).not.toEqual(reviewed.preview);
  expect(commit(refreshed)).toMatchObject({ replay: false, review: { status: "reviewed" } });
  expect(commit(refreshed)).toMatchObject({ replay: true });
  expect(() => inspect(other)).toThrow(/budget/);
  const shift = packet("street");
  const reviewedShift = complete(shift);
  expect(commit(reviewedShift)).toMatchObject({ review: { status: "reviewed" } });
  run("advance", { milliseconds: 5000 });
  expect(() => commit(reviewedShift)).toThrow(/permission/);
  consent();
  const change = { brief: { ...sample.create.brief, goals: ["Observe local guide requests"] }, reason: "Revisit objective" };
  const { preview } = previewHash(run("brief-review", change));
  run("brief-review", { ...change, preview, reviewer: "launch-lead" });
  expect(report()).toMatchObject({ reviews: [{ status: "held" }, { status: "held" }] });
  run("campaign-signal", { signal: { campaign: "open-week", ftcFailCount: 1 }, url: "record:field-register",
    observedOn: new Date(w.now()).toISOString().slice(0, 10), reviewer: "safety-review", note: "Rehearsal FTC failure" });
  expect(() => inspect(packet("street"))).toThrow(/campaign health/);
});

// spec/engine/index.md, "Story: Coordinate parallel agents"
// spec/engine/index.md, "Close a due venue audit with separate evidence"
test("surfaces a private venue receipt and closes it once on a fresh follow-up with separate testimony", () => {
  const { w, run, consent, packet, complete, commit, report, attest } = setup();
  run("contact", sample.contact);
  consent();
  const venue = packet("venue");
  const accepted = commit(complete(venue));
  if (accepted.op !== "review") throw new Error("Expected the field review");
  const original = accepted.review.commitment;
  const source = S.decodeUnknownSync(S.Struct({ assignment: id, record: S.String, evidenceDigest: id }))(sample.venue);
  const queue = () => agenda(w, product, { group: "receipts" }).items.filter(item => item.next.command === "field-proof");
  const request = { op: "audit", simulated: true, original, assignment: source.assignment, finding: "seen",
    evidenceDigest: fingerprint("audit-visit"), record: source.record, reviewer: "audit-desk", observedAt: w.now() };
  expect(() => commit(request)).toThrow(/venue receipt/);
  expect(queue()).toEqual([]);
  run("advance", { milliseconds: 14 * day });
  const due = queue();
  expect(due).toMatchObject([{ reason: "venue-audit", next: { command: "field-proof", pointer: "/reviews/0" } }]);
  expect(JSON.stringify(due)).not.toContain(original);
  expect(JSON.stringify(due)).not.toContain(source.assignment);
  const fresh = { ...request, observedAt: w.now() };
  expect(() => commit(request)).toThrow(/venue receipt/);
  expect(() => commit({ ...fresh, original: fingerprint("different venue") })).toThrow(/venue receipt/);
  expect(() => commit({ ...fresh, evidenceDigest: source.evidenceDigest })).toThrow(/unclaimed/);
  const first = commit(fresh);
  if (first.op !== "audit-preview") throw new Error("Expected an audit preview");
  expect(first.preview).toBeNull();
  expect(first.pending).toHaveLength(1);
  attest(first.pending[0], fresh.reviewer);
  expect(() => commit(fresh)).toThrow(/separate attester/);
  attest(first.pending[0], "audit-witness");
  const read = () => ({ ...fresh, preview: previewHash(commit(fresh)).preview });
  const stale = read();
  run("pause", { reason: "Check local evidence" });
  expect(queue()).toMatchObject([{ reason: "venue-audit-held" }]);
  expect(() => commit(stale)).toThrow(/venue receipt/);
  run("resume", { reason: "Evidence review complete" });
  expect(() => commit(stale)).toThrow(/exact current/);
  const reviewed = read();
  expect(() => commit({ ...reviewed, finding: "removed" })).toThrow(/separate evidence/);
  expect(commit(reviewed)).toMatchObject({ op: "audit", replay: false, paymentAuthorized: false,
    review: { status: "audited", auditDue: false, followup: { finding: "seen" } } });
  const after = w.store.verify();
  expect(commit(reviewed)).toMatchObject({ replay: true });
  expect(queue()).toEqual([]);
  expect(w.store.verify()).toEqual(after);
  expect(w.tables(product).actions.list()).toEqual([]);
  expect(w.tables(product).results.list()).toEqual([]);
  attest(first.pending[0], "replacement-desk");
  expect(report()).toMatchObject({ reviews: [{ status: "held", auditDue: true }] });
  expect(queue()).toMatchObject([{ reason: "venue-audit-held" }]);
  expect(() => commit(reviewed)).toThrow(/no longer current/);
  const replacement = read();
  expect(replacement.preview).not.toEqual(reviewed.preview);
  expect(commit(replacement)).toMatchObject({ replay: false, review: { status: "audited", auditDue: false } });
  expect(queue()).toEqual([]);
});
