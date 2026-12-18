// spec/engine/index.md, "Story: Rehearse the plan offline"
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { change, date, day, prepare, record, reviewer, scenario } from "./motion-cases.mjs";

const motion = process.argv[2];
if (process.argv.length !== 3 || !["job", "recruit", "fundraise", "gpu"].includes(motion)) {
  throw new Error("Usage: pnpm qa:motion <job|recruit|fundraise|gpu>");
}
const expectedHistory = {
  job: ["research", "research", "applied", "applied", "interview", "offer", "accepted"],
  recruit: ["research", "research", "introduced", "introduced", "interview", "offer", "accepted"],
  gpu: ["research", "contacted", "meeting", "proposal", "won"],
  fundraise: ["research", "intro", "meeting", "diligence", "soft", "committed"],
}[motion];
const [, first, conversation, ...closing] = expectedHistory.filter((name, i) => name !== expectedHistory[i - 1]);
const terminal = closing.at(-1);
let data;
const digest = value => createHash("sha256").update(value).digest("hex");
const register = import.meta.resolve("vibelang/register");
const main = fileURLToPath(new URL("../engine/src/main.vibe", import.meta.url));
const home = mkdtempSync(join(tmpdir(), "autogtm-" + motion + "-"));
const db = join(home, "simulation.sqlite");
const packet = join(home, "private.json");
const env = { HOME: home, TMPDIR: home, TZ: "UTC", LANG: "C.UTF-8", NODE_COMPILE_CACHE: join(home, "modules"),
  PATH: process.env.PATH, PLAYWRIGHT_BROWSERS_PATH: process.env.PLAYWRIGHT_BROWSERS_PATH };
const refusals = [];
let calls = 0;
let step = "fixtures";
let at, observedOn;

function run(command, input, expected, label) {
  step = command;
  if (command === "deliver") assert.equal(input.intent, "rehearse");
  if (command === "research") assert.ok(input.html && !input.intent && new URL(input.url).hostname.endsWith(".example"));
  if (command === "job-watch") assert.ok(!input.intent);
  const args = ["--import", register, main, "--db", db, command];
  if (command !== "create") args.push(data.productId);
  if (input !== undefined) {
    writeFileSync(packet, JSON.stringify(input), { mode: 0o600, flag: "wx" });
    args.push("@" + packet);
  }
  calls++;
  const child = spawnSync(process.execPath, args, { cwd: home, env, encoding: "utf8", timeout: 120000,
    killSignal: "SIGKILL", maxBuffer: 8 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
  rmSync(packet, { force: true });
  assert.ok(!child.error && child.status !== null);
  if (expected) {
    assert.ok(child.status === 1 && !child.stdout.trim());
    const line = child.stderr.trim().split("\n").findLast(row => row.startsWith('{"error":'));
    assert.ok(line && expected.test(JSON.parse(line).error));
    if (label) refusals.push(label);
    return;
  }
  assert.equal(child.status, 0);
  const result = JSON.parse(child.stdout);
  assert.notEqual(result?.simulated, false);
  return result;
}

function advance(milliseconds) {
  const clock = run("advance", { milliseconds });
  assert.ok(clock.simulated && clock.time === at + milliseconds);
  at = clock.time;
  if (observedOn) assert.equal(date(at), observedOn);
}

function review(command, input) {
  const pending = run(command, input);
  assert.equal(pending.committed, false);
  assert.match(pending.preview, /^[a-f0-9]{64}$/u);
  const result = run(command, { ...input, preview: pending.preview, reviewer });
  assert.equal(result.committed, true);
  return result;
}

function attest({ url, observedOn: when, claim }, actor = reviewer) {
  assert.ok(data.refs.has(url) && claim.trim() && when === observedOn);
  run("attest", { url, observedOn, claim, reviewer: actor, note: "Fictional owner review of a simulation fixture." });
}

// spec/engine/index.md, "Review first-party inquiries without granting permission"
function intake({ opportunityId, details, link }) {
  const { productId, origin, story, campaign, brief, raising } = data;
  const inquiry = { productId, simulated: true, origin, ref: digest("fixture form"), email: story.email };
  const profile = { role: story.role, name: story.person, company: story.company, segment: story.segment, timeZone: "UTC" };
  const contactId = "recipient";
  const account = { id: "desk", channel: "email", sender: "desk@" + productId + ".example",
    postalAddress: "100 Example Plaza", dailyCap: 1, warmupDay: 10, risk: 0, suspended: false, linkFree: true };
  run("account", account);
  const draft = { id: "response", accountId: account.id, kind: "message", channel: "email", contactId, campaign,
    opportunityId, source: brief.url, scenario: "positive", subject: story.subject,
    body: story.message + "\n\n" + account.sender + " · " + account.postalAddress + "\nReply STOP to opt out." };
  const form = { ...profile, op: "submit", occurredAt: at, purpose: story.purpose, campaign, adultConfirmed: true };
  const fresh = { ...inquiry, ref: digest("new inquiry"), email: "new@intake.example" };
  const created = review("inquiry", { ...fresh, ...form, name: "Morgan Example", proof: digest("new submission") });
  assert.ok(created.created && !created.permissionGranted);
  const people = run("contacts");
  assert.equal(people.length, 1);
  const [person] = people;
  assert.ok(person.basis === "research" && !person.fit.audience && person.profiles.email === fresh.email);
  run("draft", { ...draft, contactId: person.id }, /permission/iu, "intake without permission");
  // spec/engine/index.md, "An out-of-network candidate is invited once, after value and a positive signal"
  run("contact-review", { id: person.id, basis: "consent", source: brief.url, adultConfirmed: true,
    permission: "Form submission only" }, /out-of-network candidate/u, "invitation before confirmed answer");
  review("inquiry", { ...fresh, op: "withdraw", occurredAt: at, proof: digest("new withdrawal") });

  run("contact", { ...profile, id: contactId, profiles: { email: story.email }, sources: [brief.url], verifiedOn: observedOn,
    minor: false, banned: false, basis: "research", fit: { audience: false, market: false, stage: false, size: false } });
  const basis = raising ? { basis: "intro", introduction: details.introduction.fact, source: details.thesisFit.source }
    : { basis: "consent", source: brief.url };
  review("contact-review", { ...basis, id: contactId, adultConfirmed: true, permission: story.permission,
    scope: { channel: "email", campaign, expiresAt: at + day } });
  const before = run("contacts");
  const receipt = review("inquiry", { ...inquiry, ...form, proof: digest("fixture submission") });
  assert.ok(receipt.matched && !receipt.created && !receipt.permissionGranted);
  assert.equal(run("inquiry").pending, 1);
  assert.deepEqual(run("contacts"), before);
  run("draft", { ...draft, campaign: "unrelated" }, /permission/iu, "intake outside permission scope");
  const fit = { operation: "fit", id: contactId, adultConfirmed: true, source: { url: record("fit"), observedOn },
    fit: { audience: true, market: true, stage: true, size: true } };
  const pending = run("contact-review", fit);
  assert.ok(!pending.canCommit && !pending.supported);
  assert.match(pending.required.claim, /^Private professional fit review\./u);
  attest(pending.required);
  const fitted = review("contact-review", fit);
  assert.equal(fitted.permissionChanged, false);
  link?.(contactId);
  return { contactId, draft, inquiry, receipt, fitHash: fitted.preview };
}

// spec/engine/index.md, "Story: Advance an opportunity"
function checkSources(sources, revision, details) {
  const expected = {
    job: ["contact", "role", "posting", "materials"],
    recruit: ["contact", "role", "posting", "mandate", "agencyFit", "route"],
    gpu: ["contact", "model", "latency", "throughput", "request", "availability", "terms", "proof"],
    fundraise: ["contact", "thesisFit", "stageFit", "checkFit", "introduction"],
  }[motion];
  if (data.hiring && revision > 0) expected.push(motion === "job" ? "application" : "introduction");
  if (data.hiring && revision > 1) expected.push("interview", "milestone");
  assert.deepEqual(sources.map(item => item.id).sort(), expected.sort());
  for (const item of sources) {
    const { id, current, supported, origin, claim, url } = item;
    assert.ok(current && item.observedOn === observedOn);
    if (id === "materials") assert.ok(supported && origin === "attested");
    if (["thesisFit", "stageFit", "checkFit"].includes(id)) assert.ok(supported && origin === "observed");
    const evidence = id === "posting" ? details.role.evidence : details[id];
    if (evidence?.source) assert.equal(url, evidence.source);
    if (evidence?.fact) assert.ok(claim.includes(evidence.fact));
  }
}

function deal({ opportunityId, details, selection }, contactId) {
  const { campaign, price, commitment, milestones, raising } = data;
  const stages = [];
  let revision = 0;
  const proposal = () => ({ id: opportunityId, campaign, contactId, details, evidence: "Synthetic owner-reviewed qualification." });
  function qualify() {
    const initial = run("opportunity-preview", proposal());
    assert.ok(initial.simulated && !initial.recorded && !initial.permissionGranted && !initial.review.sample);
    assert.ok(initial.status === "held" && initial.review.sources.some(item => !item.supported));
    checkSources(initial.review.sources, revision, details);
    for (const item of initial.review.sources) if (!item.supported) {
      assert.ok(item.current);
      attest(item);
    }
    const checked = run("opportunity-preview", proposal());
    assert.ok(checked.status === "ready" && checked.review.ready && !checked.recorded && !checked.permissionGranted);
    assert.ok(checked.review.sources.every(item => item.supported && item.current));
    checkSources(checked.review.sources, revision, details);
    assert.equal(checked.proposedRevision, revision + 1);
    const { row, review: saved } = run("opportunity", proposal());
    checkSources(saved.sources, revision, details);
    assert.ok(row.ready && row.contactId === contactId && row.campaign === campaign);
    assert.equal(row.revision, ++revision);
    assert.equal(row.stage, stages.at(-1) ?? "research");
  }
  qualify();
  stages.push("research");
  if (selection) {
    const repeat = run("job-watch", selection);
    assert.ok(repeat.existingId === opportunityId && repeat.opportunity === null);
    run("opportunity-preview", { ...proposal(), id: "duplicate" }, /existing watched opportunity/u, "duplicate watched opening");
  }
  function stage(name) {
    const cents = name === terminal ? price ?? commitment ?? 0 : 0;
    const progress = { id: opportunityId, stage: name, evidence: milestones[name], cents, source: { url: record(name), observedOn } };
    const key = { introduced: "introduction", applied: "application", interview: "interview" }[name];
    if (key) {
      details = { ...details, [key]: { source: record(name), fact: milestones[name], on: observedOn, observedOn },
        followUpOn: date(at + 2 * day) };
      qualify();
    }
    const source = run("stage-source", progress);
    assert.ok(source.claim.startsWith("Recorded " + name + " ") && source.claim.includes("revision " + revision + "."));
    assert.equal(source.url, record(name));
    const unverified = /^Verify the exact milestone source$/u;
    if (name === terminal) run("stage", { ...progress, source }, unverified, "unsupported close");
    attest(source);
    if (cents) {
      const altered = { ...progress, cents: cents + 1 };
      run("stage", { ...altered, source }, /^Stage claim must match the exact milestone$/u);
      const changed = run("stage-source", altered);
      assert.equal(changed.claim, source.claim.replace(" for " + cents + " cents", " for " + altered.cents + " cents"));
      assert.notEqual(changed.claim, source.claim);
      run("stage", { ...altered, source: changed }, unverified, raising ? "altered commitment" : "altered price");
    }
    const saved = run("stage", { ...progress, source });
    assert.ok(saved.ready && saved.stage === name && saved.cents === cents);
    assert.equal(saved.revision, ++revision);
    stages.push(saved.stage);
  }
  return { stages, stage, revision: () => revision, variation: { ...proposal(), details: change(details) } };
}

// spec/engine/index.md, "Story: Review an action before release"
function replyToInquiry({ draft, inquiry, fitHash }, variation) {
  const action = run("draft", draft);
  assert.ok(action.state.phase === "Draft" && action.packet.target === inquiry.email && action.packet.fitHash === fitHash);
  assert.equal(action.packet.opportunityId, draft.opportunityId);
  const exact = { id: draft.id, fingerprint: action.fingerprint };
  assert.equal(run("approve", { ...exact, reviewer }).state.phase, "Approved");
  const before = run("audit");
  const held = run("opportunity-preview", variation);
  assert.ok(held.simulated && held.status === "held" && held.previousStatus === "ready" && !held.recorded && held.affectedApprovals === 1);
  assert.ok(held.review.checklist.some(item => item.key === data.story.key && !item.met));
  assert.equal(run("audit").head, before.head);
  assert.match(action.packet.target, /^[a-z]+@[a-z]+\.example$/u);
  const sent = run("deliver", { ...exact, intent: "rehearse" });
  assert.ok(sent.action.state.phase === "Confirmed" && sent.action.receipt.startsWith("sim-"));
  assert.equal(sent.replies.length, 1);
  const response = sent.replies[0];
  assert.ok(response.simulated && response.human && response.type === "positive" && response.actionId === exact.id);
  const identity = { actionId: exact.id, fingerprint: exact.fingerprint };
  review("inquiry", { ...inquiry, op: "answer", proof: digest("fixture sent record"), ...identity });
  const queue = run("inquiry");
  assert.ok(queue.submitted === 2 && queue.created === 1 && queue.matched === 1 &&
    queue.withdrawn === 1 && queue.answered === 1 && queue.pending === 0);
  return { queue, before, held, identity, reply: { ...identity, replyId: response.id } };
}

// spec/engine/index.md, "Distinguish a booking from a completed conversation"
function attend(opportunityId, contactId, reply) {
  const scope = { productId: data.productId, simulated: true, opportunityId, contactId, ref: digest("fixture calendar instance") };
  const booking = { ...scope, event: "booked", proof: digest("fixture booking"), reply,
    occurredAt: at, startsAt: at + 1800000, endsAt: at + 3600000 };
  const booked = review("meeting-review", booking);
  const upcoming = run("meeting-review");
  assert.ok(upcoming.booked === 1 && upcoming.upcoming === 1 && upcoming.completed === 0 &&
    upcoming.opportunities.bookedFromReply === 1 && upcoming.attendanceBps === null);
  const completion = { ...scope, event: "completed", previous: booked.previous,
    proof: digest("fixture attendance"), occurredAt: booking.endsAt,
    attended: true, intendedRole: true, fitVerified: true, outcome: "follow-up" };
  run("meeting-review", { ...completion, occurredAt: at }, /appointment sequence and event times/u, "early attendance");
  advance(booking.endsAt - at);
  review("meeting-review", completion);
  assert.equal(run("opportunities")[0].stage, first);
}

// spec/engine/index.md, "Story: Measure acquisition"
function importEvents(events) {
  const preview = run("outcomes", { events });
  assert.ok(preview.canCommit && !preview.committed && preview.newEvents === events.length);
  const reviewed = { events, preview: preview.preview, reviewer };
  const imported = run("outcomes", reviewed);
  assert.ok(imported.committed && imported.added === events.length && !imported.replay);
  const replay = run("outcomes", reviewed);
  assert.ok(replay.committed && replay.replay && replay.added === 0 && replay.duplicates === events.length);
  const totals = run("outcomes").totals;
  assert.deepEqual(totals, preview.projected);
  return { totals, duplicateEventsAdded: replay.added };
}

function close(deal, response, scope) {
  const { hiring, raising, price, commitment } = data;
  const events = [];
  function event(source, name, valueCents) {
    events.push({ source, event: name, ...response.identity, occurredAt: at,
      ref: digest("fixture event " + name), proof: digest("fixture first-party record " + name),
      ...(valueCents ? { currency: "USD", valueCents } : {}) });
  }
  advance(15 * 60000);
  deal.stage(first);
  if (first === "applied") event("hiring", "application");
  attend(scope.opportunityId, scope.contactId, response.reply);
  deal.stage(conversation);
  if (hiring) event("hiring", "interview");
  else event("crm", "meeting");
  for (const stage of closing) {
    advance(stage === terminal ? 7200000 : 3600000);
    deal.stage(stage);
    if (stage === "offer") event("hiring", "offer");
    if (stage === "soft") assert.equal(run("pipeline").amounts.committedCents, null);
  }
  const prior = run("pipeline");
  assert.ok(prior.simulated && prior.total === 1 && prior.closed === 1 && prior.achieved === 1 &&
    prior.open === 0 && prior.lost === 0 && prior.incompleteHistory === 0);
  assert.equal(prior.amounts.closedWonCents, price);
  assert.equal(prior.amounts.committedCents, commitment);
  assert.equal(prior.amounts.reviewed.netSalesCents, null);
  assert.equal(prior.amounts.reviewed.fundedCents, null);
  const uncredited = run("outcomes").totals;
  assert.ok(uncredited.imported === 0 && uncredited.manual === 0 && uncredited.revenueCents === 0 &&
    uncredited.events.hire === 0 && uncredited.fundedCents === 0 && uncredited.committedCents === 0);
  let offset = 0;
  if (raising) {
    event("finance", "commitment", commitment);
    const signed = importEvents(events).totals;
    assert.ok(signed.committedCents === commitment && signed.fundedCents === 0 && signed.acquisitions === 0);
    const linked = run("pipeline").amounts.reviewed;
    assert.ok(linked.commitmentCents === commitment && linked.fundedCents === null);
    offset = events.length;
  }
  advance(3600000);
  if (hiring) event("hiring", "hire");
  else if (raising) event("finance", "funded", commitment);
  else event("billing", "sale", price);
  const receipt = events.at(-1);
  run("outcomes", { events: [{ ...receipt, fingerprint: digest("another approved message") }] },
    /matching confirmed outreach/u, "unrelated attribution");
  if (raising) run("outcomes", { events: [{ ...receipt, proof: events.at(-2).proof }] },
    /already attributed differently/u, "commitment reused as settlement");
  const { totals, duplicateEventsAdded } = importEvents(events.slice(offset));
  assert.ok(totals.delivered === 1 && totals.positiveResponders === 1 && totals.humanReplySources.simulated === 1 &&
    totals.responders === 1 && totals.responseBps === 10000 && totals.imported === events.length && totals.manual === 0);
  assert.equal(totals.revenueCents, price ?? 0);
  assert.equal(totals.reviewedRevenueCents, totals.revenueCents);
  assert.equal(totals.committedCents, commitment ?? 0);
  assert.equal(totals.fundedCents, commitment ?? 0);
  assert.equal(totals.acquisitions, 1);
  for (const item of events) assert.equal(totals.events[item.event], 1);
  return { totals, duplicateEventsAdded, revenueBeforeAttributionCents: uncredited.revenueCents };
}

function rehearse() {
  const { brief, story, hiring, price, commitment, milestones } = data;
  assert.deepEqual(Object.keys(milestones), [first, conversation, ...closing]);
  assert.equal(run("create", { brief }).product.brief.motion, motion);
  const start = run("advance", { milliseconds: 0 });
  assert.equal(start.simulated, true);
  at = start.time;
  advance(day + day / 2 - at % day);
  observedOn = date(at);
  const prepared = prepare(data, run, attest, at);
  const lead = intake(prepared);
  const dealState = deal(prepared, lead.contactId);
  const response = replyToInquiry(lead, dealState.variation);
  const { queue, before, held } = response;
  const { totals, duplicateEventsAdded, revenueBeforeAttributionCents } = close(dealState, response,
    { opportunityId: prepared.opportunityId, contactId: lead.contactId });
  const audit = run("audit");
  assert.ok(audit.count > before.count && /^[a-f0-9]{64}$/u.test(audit.head));
  const history = run("opportunity-history", { id: prepared.opportunityId });
  assert.equal(history.length, dealState.revision());
  assert.deepEqual(history.map(row => row.stage), expectedHistory);
  assert.deepEqual(history.map(row => row.revision), expectedHistory.map((_, index) => index + 1));
  assert.deepEqual(dealState.stages, ["research", ...Object.keys(milestones)]);
  const pipeline = run("pipeline");
  assert.equal(pipeline.amounts.closedWonCents, price);
  assert.equal(pipeline.amounts.reviewed.netSalesCents, price);
  assert.equal(pipeline.amounts.reviewed.commitmentCents, commitment);
  assert.equal(pipeline.amounts.reviewed.fundedCents, commitment);
  const meetings = run("meeting-review");
  assert.ok(meetings.completed === 1 && meetings.attendanceBps === 10000 && meetings.opportunities.completedFromReply === 1);
  assert.equal(meetings.completedInterviews, hiring ? 1 : 0);
  assert.equal(meetings.qualifiedMeetings, hiring ? 0 : 1);
  assert.equal(meetings.opportunities.recordedAfterCompletion[terminal], 1);
  assert.equal(run("audit").head, audit.head);
  assert.equal(statSync(db).mode & 0o077, 0);
  assert.equal(existsSync(db + ".operator-key"), false);
  return {
    simulated: true, motion, cliProcesses: calls, inquiries: queue.submitted, answered: queue.answered, withdrawn: queue.withdrawn,
    pending: queue.pending, permissionGrantedByIntake: lead.receipt.permissionGranted, ...prepared.summary,
    previewHold: story.hold, affectedApprovals: held.affectedApprovals, qualificationRevisions: history.length,
    rehearsedEmails: totals.delivered, simulatedReplies: totals.humanReplySources.simulated, responseBps: totals.responseBps,
    bookedFromReply: meetings.opportunities.bookedFromReply, completedFromReply: meetings.opportunities.completedFromReply,
    qualifiedMeetings: meetings.qualifiedMeetings, completedInterviews: meetings.completedInterviews,
    stages: dealState.stages, closed: pipeline.closed, achieved: pipeline.achieved,
    attributedEvents: Object.fromEntries(Object.entries(totals.events).filter(([, count]) => count > 0)),
    reviewedEvents: totals.imported, duplicateEventsAdded, revenueBeforeAttributionCents,
    closedWonCents: pipeline.amounts.closedWonCents, reviewedRevenueCents: totals.reviewedRevenueCents,
    committedCents: totals.committedCents, fundedCents: totals.fundedCents,
    refusals, auditEvents: audit.count, verifiedAfterRestart: true,
  };
}

try {
  data = scenario(motion);
  process.stdout.write(JSON.stringify(rehearse()) + "\n");
} catch (error) {
  const frame = error?.stack?.split("\n").find(row => /\/motion(?:-cases)?\.mjs:\d+:/u.test(row));
  const line = frame?.match(/motion(?:-cases)?\.mjs:\d+/u)?.[0];
  process.stderr.write(JSON.stringify({ simulated: true, motion, failedAt: step, call: calls, line, priorRefusals: refusals }) + "\n");
  process.exitCode = 1;
} finally {
  rmSync(home, { recursive: true, force: true });
}
