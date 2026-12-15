// spec/engine/index.md, "Story: Rehearse the plan offline"
// spec/engine/index.md, "Track candidates independently under a watched mandate"
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { date, day, prepare, reviewer, scenario } from "../motion-cases.mjs";

const data = scenario("recruit");
const { productId, campaign, brief, story } = data;
const home = mkdtempSync(join(tmpdir(), "autogtm-candidates-"));
const db = join(home, "simulation.sqlite"), file = join(home, "private.json");
const cli = fileURLToPath(new URL("../../packages/engine/src/main.vibe", import.meta.url));
const register = import.meta.resolve("vibelang/register");
const env = { HOME: home, TMPDIR: home, TZ: "UTC", LANG: "C.UTF-8", PATH: process.env.PATH, NODE_COMPILE_CACHE: join(home, "modules") };
const allowed = new Set(["create", "advance", "job-watch", "contact", "contact-review", "attest", "opportunity-preview",
  "opportunity", "opportunity-history", "candidate-review", "status", "audit"]);
const refusals = [];
let step = "setup", calls = 0, at;

function run(command, input, expected, label) {
  step = label ?? command;
  assert.ok(allowed.has(command) && !input?.intent);
  const args = ["--import", register, cli, "--db", db, command];
  if (command !== "create") args.push(productId);
  if (input !== undefined) {
    writeFileSync(file, JSON.stringify(input), { mode: 0o600, flag: "wx" });
    args.push("@" + file);
  }
  calls++;
  const child = spawnSync(process.execPath, args, { cwd: home, env, encoding: "utf8", timeout: 90000,
    killSignal: "SIGKILL", maxBuffer: 4 << 20, stdio: ["ignore", "pipe", "pipe"] });
  rmSync(file, { force: true });
  assert.ok(!child.error && child.status !== null);
  if (expected) {
    assert.ok(child.status === 1 && !child.stdout.trim());
    const line = child.stderr.split("\n").findLast(row => row.startsWith('{"error":'));
    assert.ok(line && expected.test(JSON.parse(line).error));
    refusals.push(label);
    return;
  }
  assert.equal(child.status, 0);
  const result = JSON.parse(child.stdout);
  assert.notEqual(result.simulated, false);
  return result;
}

function review(command, input) {
  const pending = run(command, input);
  assert.equal(pending.committed, false);
  assert.match(pending.preview, /^[a-f0-9]{64}$/u);
  const confirmed = run(command, { ...input, preview: pending.preview, reviewer });
  assert.ok(confirmed.committed);
  return confirmed;
}

function attest({ url, claim, observedOn }) {
  assert.ok(data.refs.has(url) && claim.trim() && observedOn === date(at));
  run("attest", { url, claim, observedOn, reviewer, note: "Owner verified this fictional recruiting record." });
}

function mandate() {
  const segment = "test-candidates";
  const audience = { id: segment, campaign, audience: brief.audience, channels: brief.channels,
    hypothesis: "Compare candidate decisions for one approved search.", successMetric: "outcome" };
  const limits = { armed: false, turns: 0, sends: 0, perTask: 0, daily: 0, monthly: 0, apolloDaily: 0, apolloMonthly: 0 };
  const { product } = run("create", { brief: { ...brief, audiences: [audience] }, limits });
  assert.ok(product.brief.motion === "recruit" && !product.limits.armed);
  const start = run("advance", { milliseconds: 0 });
  assert.ok(start.simulated);
  at = run("advance", { milliseconds: day + day / 2 - start.time % day }).time;
  const { opportunityId, details, selection, summary } = prepare(data, run, attest, at);
  for (const id of ["desk", "first", "second"]) {
    const employer = id === "desk";
    run("contact", { id, role: employer ? "employer" : "candidate", segment, basis: "research", timeZone: "UTC",
      name: "Fictional " + id, company: employer ? "Sample Test Lab" : story.company, sources: [brief.url],
      profiles: { email: id + "@team.example" }, minor: false, banned: false,
      fit: { audience: true, market: true, stage: true, size: true } });
  }
  const proposal = { id: opportunityId, campaign, contactId: "desk", details, evidence: "Reviewed fictional search." };
  const initial = run("opportunity-preview", proposal);
  assert.ok(initial.status === "held" && initial.review.sources.some(row => row.id === "mandate" && !row.supported));
  for (const source of initial.review.sources) if (!source.supported) attest(source);
  const checked = run("opportunity-preview", proposal);
  assert.ok(checked.status === "ready" && !checked.recorded && !checked.permissionGranted && !checked.review.sample);
  assert.ok(checked.review.sources.every(source => source.supported && source.current));
  const { row } = run("opportunity", proposal);
  assert.ok(row.ready && row.stage === "research" && row.contactId === "desk");
  const repeat = run("job-watch", selection);
  assert.ok(repeat.existingId === opportunityId && repeat.opportunity === null);
  return { opportunityId, ...summary };
}

function rehearse() {
  const { opportunityId, watchedOpenings } = mandate();
  const pair = contactId => ({ productId, simulated: true, opportunityId, contactId, campaign });
  const expiresAt = at + day;
  const proof = (id, event) => createHash("sha256").update(JSON.stringify([pair(id), event, at])).digest("hex");
  const consent = id => ({ ...pair(id), event: "consented", occurredAt: at, expiresAt, proof: proof(id, "consented") });
  const receipts = new Map();
  function record(id, event) {
    const input = event === "consented" ? consent(id) :
      { ...pair(id), event, previous: receipts.get(id), proof: proof(id, event), occurredAt: at };
    const saved = review("candidate-review", input);
    assert.ok(saved.stage === event && !saved.permissionGranted);
    assert.match(saved.previous, /^[0-9a-f]{64}$/u);
    receipts.set(id, saved.previous);
  }
  run("candidate-review", consent("first"), /consent/u, "unreviewed contact");
  for (const id of ["first", "second"]) {
    review("contact-review", { id, source: brief.url, basis: "consent", permission: story.permission, adultConfirmed: true,
      scope: { channel: "email", campaign, expiresAt } });
  }
  record("first", "consented");
  const before = run("audit");
  run("candidate-review", { ...consent("second"), proof: consent("first").proof }, /proof/u, "reused proof");
  run("candidate-review", { ...consent("second"), proof: receipts.get("first") }, /proof/u, "receipt used as proof");
  assert.deepEqual(run("audit"), before);
  record("second", "consented");
  const active = run("candidate-review");
  assert.ok(active.current === 2 && active.stages.consented === 2 && active.closed === 0);
  at = run("advance", { milliseconds: 60000 }).time;
  record("first", "introduced");
  record("second", "withdrawn");
  for (const event of ["interview", "offer", "accepted"]) {
    at = run("advance", { milliseconds: 60000 }).time;
    record("first", event);
  }
  const audit = run("audit");
  const expected = { first: ["consented", "introduced", "interview", "offer", "accepted"], second: ["consented", "withdrawn"] };
  const histories = Object.entries(expected).map(([id, stages]) => {
    const history = run("candidate-review", { ...pair(id), op: "history" });
    assert.ok(history.op === "history" && history.status === "closed" && history.stage === stages.at(-1));
    assert.equal(history.previous, receipts.get(id));
    assert.deepEqual(history.receipts.map(row => row.event), stages);
    return stages;
  });
  const counts = run("candidate-review");
  assert.doesNotMatch(JSON.stringify(counts), /@|https:|contactId|opportunityId|campaign|[a-f0-9]{64}/u);
  assert.ok(counts.simulated && counts.op === "summary" && counts.renew === 0);
  assert.ok(counts.candidacies === 2 && counts.closed === 2 && counts.held === 0 && counts.current === 0);
  assert.ok(counts.stages.accepted === 1 && counts.stages.withdrawn === 1);
  const history = run("opportunity-history", { id: opportunityId });
  assert.deepEqual(history.map(row => row.stage), ["research"]);
  const status = run("status");
  assert.ok(status.simulated && !status.settings.limits.armed && status.totals.sent === 0);
  for (const rows of [status.accounts, status.actions, status.credits, status.outcomes]) assert.deepEqual(rows, []);
  assert.deepEqual(run("audit"), audit);
  return { simulated: true, motion: "recruit", calls, watchedOpenings, mandateStage: history[0].stage,
    candidacies: counts.candidacies, closed: counts.closed, accepted: counts.stages.accepted, withdrawn: counts.stages.withdrawn,
    histories, refusals, verifiedAfterRestart: true, paidCredits: status.credits.length, messagesSent: status.totals.sent };
}

try {
  process.stdout.write(JSON.stringify(rehearse()) + "\n");
} catch (error) {
  const line = error?.stack?.match(/(?:candidates|motion-cases)\.mjs:\d+/u)?.[0];
  process.stderr.write(JSON.stringify({ simulated: true, failedAt: step, calls, line }) + "\n");
  process.exitCode = 1;
} finally {
  rmSync(home, { recursive: true, force: true });
}
