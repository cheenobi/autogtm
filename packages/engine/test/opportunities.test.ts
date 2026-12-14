// spec/engine/index.md, "Story: Qualify a deal"
// spec/engine/index.md, "Story: Qualify companies and introductions"
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Schema as S } from "effect";
import { createEmulatorControlClient } from "vibestack/emulate";
import { expect, onTestFinished, test } from "vitest";
import { agenda } from "../src/agenda.ts";
import { startBoardsEmulator } from "../src/boards-emulator.ts";
import { day } from "../src/contacts.ts";
import { reserve } from "../src/dispatch.ts";
import { Workspace } from "../src/engine.ts";
import { jobWatch } from "../src/job-watch.ts";
import { inspectOpportunity, motionExamples } from "../src/vertical.ts";

type Motion = keyof typeof motionExamples;
const date = (at: number) => new Date(at).toISOString().slice(0, 10);
const proof = S.Struct({ url: S.String, observedOn: S.String, claim: S.String });
const readSource = S.decodeUnknownSync(proof);
const evaluate = S.decodeUnknownSync(S.Struct({
  review: S.Struct({
    ready: S.Boolean, sample: S.Boolean, gaps: S.Array(S.String),
    sources: S.Array(S.Struct({ ...proof.fields, id: S.String, origin: S.String, supported: S.Boolean, current: S.Boolean })),
  }),
}));
const brief = {
  id: "studio", name: "Studio", channels: ["email"], url: "https://studio.example/",
  description: "The studio requested a trial.", markets: ["Local"], goals: ["Pilot"], audience: "Teams",
  evidence: [...new Set([...(JSON.stringify(motionExamples).match(/record:[a-z-]+/g) ?? []), "record:event", "record:referral"])],
};
const account = { id: "desk", channel: "email", sender: "desk@studio.example", postalAddress: "100 Example Plaza",
  dailyCap: 5, warmupDay: 3, risk: 0, linkFree: true, suspended: false };
const direct = { id: "direct", kind: "message", channel: "email", accountId: "desk", contactId: "guest",
  subject: "Trial details", body: "We can set up a trial. Reply STOP to opt out. 100 Example Plaza",
  source: brief.url, campaign: "pilot" };
const linked = { ...direct, opportunityId: "target" };
const job = { motion: "job", role: motionExamples.job.role, materials: motionExamples.job.materials };
const roles = { product: "buyer", job: "employer", recruit: "candidate", fundraise: "investor", gpu: "buyer" };

function setup(motion: Motion, path = ":memory:", simulated = true) {
  const workspace = new Workspace(path, simulated);
  onTestFinished(() => workspace.close());
  const { product } = workspace.create({ brief: { ...brief, motion } });
  const run = (command: string, value: unknown = {}) => workspace.run(brief.id, command, value);
  if (simulated) run("advance", { milliseconds: day + day / 2 - (workspace.now() % day) });
  const today = date(workspace.now());
  const tables = workspace.tables(brief.id);
  const add = (id: string, role = roles[motion]) => run("contact", {
    id, name: "Demo", company: "Sample", segment: "Professional", industry: "Technology", role, timeZone: "UTC",
    profiles: { email: id + "@team.example" }, sources: ["https://team.example/directory"], minor: false, banned: false,
    ...(role === "investor" ? { basis: "intro", introduction: motionExamples.fundraise.introduction?.fact } : { basis: "consent" }),
    permission: "Requested this conversation", fit: { audience: true, market: true, stage: true, size: true },
  });
  add("guest");
  run("account", account);
  function attest(source: typeof proof.Type, note = "Verified against the signed record.") {
    run("attest", { ...readSource(source), reviewer: "Operator", note });
  }
  function submit(details: unknown, id = "target", contactId = "guest") {
    return evaluate(run("opportunity", { id, contactId, details, evidence: "Reviewed scope" })).review;
  }
  function support(details: unknown, id = "target", contactId = "guest") {
    const first = submit(details, id, contactId);
    for (const row of first.sources) if (!row.supported) attest(row);
    const current = submit(details, id, contactId);
    expect(current.gaps).toEqual([]);
    return current;
  }
  function milestone(stage: string, cents = 0, details?: object) {
    const data = { id: "target", stage, cents, evidence: "Signed notes", source: { url: "record:event", observedOn: today },
      ...(details ? { details } : {}) };
    const source = readSource(run("stage-source", data));
    attest(source);
    return { ...data, source };
  }
  function approve() {
    run("draft", linked);
    const { fingerprint } = tables.actions.get(linked.id);
    run("approve", { id: linked.id, fingerprint, reviewer: "Editor" });
    return () => workspace.store.transaction(() => reserve(tables, brief.id, linked.id, workspace.now(), fingerprint));
  }
  return { workspace, tables, product, today, run, add, attest, submit, support, milestone, approve };
}

test.each(["product", "job", "recruit", "gpu", "fundraise"] as const)(
  "binds %s to one contact, exact dated evidence and the latest revision", motion => {
    const { run, add, submit, support, tables, approve } = setup(motion);
    const details = motion === "job" ? job : motionExamples[motion];
    const initial = submit(details);
    expect(initial).toMatchObject({ ready: false, sample: false });
    expect(initial.sources.some(row => row.id === "contact" && !row.supported)).toBe(true);
    expect(() => run("draft", linked)).toThrow("qualified opportunity");
    if (motion === "product") expect(run("draft", { ...direct, id: "generic" })).toMatchObject({ state: { phase: "Draft" } });
    else expect(() => run("draft", direct)).toThrow("qualified opportunity");
    const current = support(details);
    expect(current.sources.every(source => source.supported && source.current)).toBe(true);
    add("other");
    expect(() => run("draft", { ...linked, contactId: "other" })).toThrow("qualified opportunity");
    expect(() => submit(details, "target", "other")).toThrow("contact cannot change");
    const reserveOnce = approve();
    expect(tables.actions.get(linked.id).packet.opportunityHash).toMatch(/^[a-f0-9]{64}$/);
    expect(reserveOnce().state.phase).toBe("Reserved");
  },
);

test("provides a synthetic unlinked walkthrough only in a simulated ledger", () => {
  const folder = mkdtempSync(join(tmpdir(), "jobs-audit-"));
  onTestFinished(() => rmSync(folder, { recursive: true, force: true }));
  const live = setup("job", join(folder, "work.sqlite"), false);
  const data = { id: "sample", details: motionExamples.job, evidence: "Documentation" };
  expect(live.run("opportunity", data)).toMatchObject({ review: { ready: false, sample: false } });
  const demo = setup("job");
  expect(demo.run("opportunity", data)).toMatchObject({ review: { ready: true, sample: true } });
  expect(() => demo.run("draft", { ...linked, opportunityId: "sample" })).toThrow("qualified opportunity");
  expect(demo.run("opportunity", { ...data, details: { ...job, materials: { source: "record:invented", fact: "Unsupported" } } }))
    .toMatchObject({ review: { ready: false, sample: false } });
});

test("persists a closed role and the earlier qualification across database reopen", () => {
  const folder = mkdtempSync(join(tmpdir(), "job-ledger-"));
  onTestFinished(() => rmSync(folder, { recursive: true, force: true }));
  const file = join(folder, "work.sqlite");
  const { support, submit, approve, today, workspace, tables, run, milestone } = setup("job", file);
  support(job);
  const reserveOnce = approve();
  const before = tables.actions.get(linked.id);
  expect(submit({ ...job, role: { ...job.role, open: false } }).ready).toBe(false);
  expect(reserveOnce).toThrow("qualified opportunity");
  expect(tables.actions.get(linked.id)).toEqual(before);
  expect(submit({ ...job, role: { ...job.role, postedAt: date(workspace.now() + day), observedOn: today } }).ready).toBe(false);
  expect(submit({ ...job, role: { ...job.role, open: false } }).ready).toBe(false);
  const reopened = new Workspace(file);
  try {
    expect(reopened.run(brief.id, "opportunities")).toMatchObject([{ ready: false, review: { scope: "workspace" } }]);
    const history = reopened.tables(brief.id).qualifications.list();
    expect(history.map(row => row.ready)).toEqual([false, true, false, false, false]);
    expect(history.at(-1)).toMatchObject({ details: { role: { open: false } } });
    expect(reopened.store.verify().count).toBeGreaterThan(5);
  } finally { reopened.close(); }
  expect(run("stage", milestone("lost"))).toMatchObject({ stage: "lost", ready: false });
});

test("preserves each qualification, requires receipts at the right milestone and cannot change the role", () => {
  const { run, support, today, milestone, tables, submit } = setup("job");
  support(job);
  expect(() => run("stage", { id: "target", stage: "applied", evidence: "Notes" })).toThrow("dated stage source");
  const applied = milestone("applied");
  expect(() => run("stage", applied)).toThrow("milestone");
  const withApplication = { ...job, application: { source: "record:application-receipt", on: today }, followUpOn: today };
  support(withApplication);
  expect(() => run("stage", applied)).toThrow("exact milestone");
  expect(run("stage", milestone("applied"))).toMatchObject({ stage: "applied", ready: true });
  const interview = milestone("interview");
  expect(() => run("stage", interview)).toThrow("milestone");
  const complete = { ...withApplication, interview: { source: "record:interview-notes", on: today } };
  support(complete);
  expect(() => run("stage", interview)).toThrow("exact milestone");
  expect(run("stage", milestone("interview", 0, complete))).toMatchObject({ stage: "interview", ready: true });
  expect(() => submit({ ...complete, role: { ...job.role, url: "https://careers.example/jobs/999" } })).toThrow("separate opportunity");
  expect(() => run("stage", { ...interview, stage: "offer" })).toThrow("exact milestone");
  expect(run("stage", milestone("offer"))).toMatchObject({ stage: "offer" });
  expect(run("stage", milestone("accepted"))).toMatchObject({ stage: "accepted" });
  expect(() => submit(complete)).toThrow("Terminal");
  expect(() => run("draft", linked)).toThrow("qualified opportunity");
  const history = tables.qualifications.list();
  expect(history.map(row => row.revision)).toEqual(history.map((_, n) => n + 1));
  expect(history.filter(row => row.milestone).map(row => row.stage)).toEqual([
    "applied", "applied", "applied", "interview", "offer", "accepted",
  ]);
  expect(run("opportunity-history", { id: "target" })).toEqual(history);
});

async function boardFixtures(context: ReturnType<typeof setup>) {
  const server = await startBoardsEmulator();
  const original = process.env.BOARDS_BASE_URL;
  process.env.BOARDS_BASE_URL = server.origin;
  onTestFinished(async () => {
    if (original === undefined) delete process.env.BOARDS_BASE_URL;
    else process.env.BOARDS_BASE_URL = original;
    await server.close();
  });
  const control = createEmulatorControlClient(server.origin);
  const { workspace } = context;
  const listing = { id: 301, title: "Documentation Engineer", absolute_url: "https://careers.example/jobs/301",
    application_deadline: new Date(workspace.now() + 5 * 3_600_000).toISOString(), content: "Build tutorials." };
  async function observe(jobs: object[], id = "primary", status = 200) {
    await control.armFault({ path: "/v1/boards/example/jobs", status, body: { jobs, meta: { total: jobs.length } } });
    const scan = await jobWatch(workspace, brief.id, { op: "scan", id, roles: [id === "primary" ? "Engineer" : "Designer"],
      boards: [{ provider: "greenhouse", board: "example", employer: "Studio" }] });
    if (scan.op !== "scan") throw new Error("Expected a scan");
    return scan.employers[0].sources[0];
  }
  return { ...context, listing, observe, control };
}

async function hiringBoard(motion: "job" | "recruit") {
  const context = await boardFixtures(setup(motion));
  const [opening] = (await context.observe([context.listing])).openings;
  const selected = await jobWatch(context.workspace, brief.id, opening.select);
  if (selected.op !== "select" || !selected.opportunity) throw new Error("Expected a watched proposal");
  const role = selected.opportunity.details.role;
  const details = { ...(motion === "job" ? job : motionExamples.recruit), role };
  return { ...context, opening, details };
}

// spec/engine/index.md, "A hiring step needs current watch evidence and never authorizes outreach"
// spec/engine/index.md, "Story: Find open roles"
// spec/engine/index.md, "Put safety and receipts first in a read-only operator queue"
test.each(["job", "recruit"] as const)("continues a timely %s process after the posting closes without reviving outreach", async motion => {
  const { workspace, tables, run, submit, support, approve, milestone, listing, details, today, observe } = await hiringBoard(motion);
  const first = motion === "job" ? "applied" : "introduced";
  const receipt = motion === "job" ? { application: { source: "record:application-receipt", on: today } } :
    { introduction: { source: "record:referral", on: today } };
  const submitted = { ...details, ...receipt, followUpOn: today };
  run("advance", { milliseconds: Date.parse(listing.application_deadline) - workspace.now() - 1 });
  support(submitted);
  expect(run("stage", milestone(first))).toMatchObject({ stage: first, ready: true });
  const captured = tables.opportunities.get("target");
  const reserveOnce = approve();
  const messages = () => agenda(workspace, brief.id, { group: "publishing" }).items.filter(item => item.channel === "email");
  expect(messages()).toMatchObject([{ reason: "approved-review", blocked: false }]);
  run("advance", { milliseconds: 1 });
  expect(reserveOnce).toThrow("qualified opportunity");
  expect(run("opportunities")).toMatchObject([{ stage: first, ready: true, review: { progressionOnly: true } }]);
  const before = workspace.store.verify();
  expect(messages()).toMatchObject([{ reason: "context-changed", blocked: true }]);
  expect(agenda(workspace, brief.id, { group: "pipeline" }).items)
    .toContainEqual(expect.objectContaining({ reason: "hiring-follow-up", nextOn: today }));
  expect(workspace.store.verify()).toEqual(before);
  await observe([], "elsewhere");
  run("advance", { milliseconds: day });
  const tomorrow = date(workspace.now());
  const interview = { ...submitted, interview: { source: "record:interview-notes", on: tomorrow }, followUpOn: tomorrow };
  const altered = motion === "job" ? { application: { source: "record:referral", on: today } } :
    { introduction: { source: "record:application-receipt", on: today } };
  expect(submit({ ...interview, ...altered }).ready).toBe(false);
  support(interview);
  for (const stage of ["interview", "offer", "accepted"]) {
    const data = { id: "target", stage, evidence: "Signed notes", source: { url: "record:event", observedOn: tomorrow } };
    const source = readSource(run("stage-source", data));
    run("attest", { ...source, reviewer: "Operator", note: "Verified this dated receipt." });
    expect(run("stage", { ...data, source })).toMatchObject({ stage, ready: true });
    expect(reserveOnce).toThrow("qualified opportunity");
  }
  expect(tables.qualifications.list()).toContainEqual(captured);
  expect(tables.actions.get(linked.id).state).toMatchObject({ phase: "Approved", attempts: 0 });
}, 60_000);

// spec/engine/index.md, "A hiring step needs current watch evidence and never authorizes outreach"
test.each(["job", "recruit"] as const)("rejects an initial %s milestone at the deadline despite an earlier date on its receipt", async motion => {
  const { workspace, tables, run, support, milestone, listing, details, today } = await hiringBoard(motion);
  const receipt = motion === "job" ? { application: { source: "record:application-receipt", on: today } } :
    { introduction: { source: "record:referral", on: today } };
  const submitted = { ...details, ...receipt, followUpOn: today };
  support(submitted);
  const request = milestone(motion === "job" ? "applied" : "introduced", 0, submitted);
  run("advance", { milliseconds: Date.parse(listing.application_deadline) - workspace.now() });
  const before = workspace.store.verify();
  expect(() => run("stage", request)).toThrow("unsupported milestone");
  expect(() => run("draft", linked)).toThrow("qualified opportunity");
  expect(tables.opportunities.get("target").stage).toBe("research");
  expect(workspace.store.verify()).toEqual(before);
}, 60_000);

const recruitingEdits = ["shortened", "moved", "location", "description", "workplace", "unexcerpted"] as const;

// spec/engine/index.md, "Outreach needs current evidence and a ready, matched, open opportunity"
// spec/engine/index.md, "A hiring step needs current watch evidence and never authorizes outreach"
// spec/engine/index.md, "Story: Find open roles"
test.each(recruitingEdits)("invalidates a recruiter's approval for a %s posting across filters and requires a fresh qualification", async change => {
  const { workspace, tables, run, support, approve, observe, opening, listing, details, control } = await hiringBoard("recruit");
  support(details);
  const reserveOnce = approve();
  const prior = tables.opportunities.get("target");
  const approval = tables.actions.get(linked.id);
  const edits = {
    shortened: { application_deadline: new Date(workspace.now() + 3_600_000).toISOString() },
    moved: { absolute_url: "https://studio.example/jobs/301", title: "New Documentation Engineer" },
    location: { location: { name: "London" } }, description: { content: "Build production deployment tools." },
    workplace: { workplaceType: "OnSite" },
    unexcerpted: { content: listing.content + " Build " + "integration examples ".repeat(40) + "for the full team." },
  };
  const next = { ...listing, ...edits[change] };
  run("advance", { milliseconds: 1 });
  expect((await observe([next], "elsewhere")).openings).toEqual([]);
  const before = workspace.store.verify();
  expect(run("opportunities")).toMatchObject([{ ready: false, review: { gaps: [expect.stringContaining("refresh")] } }]);
  expect(reserveOnce).toThrow("qualified opportunity");
  expect(() => run("draft", { ...linked, id: "stale" })).toThrow("qualified opportunity");
  const data = { id: "target", evidence: "Checked the current terms, destination and deadline." };
  expect(() => run("opportunity", { ...data, refresh: opening.digest })).toThrow("current matching");
  expect(tables.actions.get(linked.id)).toEqual(approval);
  expect(workspace.store.verify()).toEqual(before);
  run("advance", { milliseconds: 1 });
  const [current] = (await observe([next])).openings;
  expect(current.change).toBe("changed");
  if (change === "unexcerpted" || change === "workplace") expect(current.fact).toBe(opening.fact);
  if (change === "description" || change === "location") {
    const role = { ...details.role, location: current.location, evidence: { ...details.role.evidence, fact: current.fact } };
    expect(() => run("opportunity", { ...data, details: { ...details, role } })).toThrow("separate opportunity");
  }
  const refresh = { ...data, refresh: current.digest };
  const reads = await control.state();
  expect(() => run("opportunity", { ...refresh, contactId: "other" })).toThrow();
  expect(() => run("opportunity", { ...refresh, campaign: "other" })).toThrow();
  expect(run("opportunity", refresh)).toMatchObject({ row: { ready: false, contactId: prior.contactId, stage: "research",
    details: { mandate: motionExamples.recruit.mandate, role: { title: next.title, url: next.absolute_url, applicationDeadline: next.application_deadline } } },
    review: { ready: false, nextStep: "Requalify this search using the updated role, then draft and approve a new action." } });
  expect(() => run("opportunity", refresh)).toThrow("same changed");
  expect(() => run("draft", { ...linked, id: "early" })).toThrow("qualified opportunity");
  expect(tables.qualifications.list()).toContainEqual(prior);
  expect(tables.opportunities.list()).toHaveLength(1);
  support(tables.opportunities.get("target").details);
  expect(reserveOnce).toThrow("Opportunity changed");
  run("draft", { ...linked, id: "fresh" });
  const fresh = tables.actions.get("fresh");
  run("approve", { id: "fresh", fingerprint: fresh.fingerprint, reviewer: "Editor" });
  expect(fresh.packet.opportunityHash).not.toBe(approval.packet.opportunityHash);
  const reserveFresh = () => workspace.store.transaction(() => reserve(tables, brief.id, "fresh", workspace.now(), fresh.fingerprint));
  if (change === "shortened") {
    run("advance", { milliseconds: Date.parse(next.application_deadline) - workspace.now() });
    expect(reserveFresh).toThrow("qualified opportunity");
    expect(reserveOnce).toThrow("qualified opportunity");
  } else expect(reserveFresh().state.phase).toBe("Reserved");
  expect(await control.state()).toEqual(reads);
}, 60_000);

// spec/engine/index.md, "A hiring step needs current watch evidence and never authorizes outreach"
// spec/engine/index.md, "Story: Find open roles"
test("preserves approval through operational metadata, formatting and unrelated listings but never refreshes after a release attempt", async () => {
  const { workspace, run, support, approve, observe, listing, details, tables } = await hiringBoard("recruit");
  support(details);
  const reserveOnce = approve();
  const prior = tables.opportunities.get("target");
  run("advance", { milliseconds: 1 });
  const metadata = { ...listing, updated_at: new Date(workspace.now()).toISOString(), content: "<p>Build  tutorials.</p>" };
  const other = { ...listing, id: 302, absolute_url: "https://careers.example/jobs/302", title: "Design Engineer" };
  const [current] = (await observe([metadata, other])).openings;
  const request = { id: "target", evidence: "Reviewed the current role" };
  expect(() => run("opportunity", { ...request, refresh: current.digest })).toThrow("same changed");
  expect(run("opportunities")).toMatchObject([{ ready: true }]);
  expect(reserveOnce().state.phase).toBe("Reserved");
  run("advance", { milliseconds: 1 });
  const [changed] = (await observe([{ ...listing, employmentType: "Contract" }])).openings;
  expect(run("opportunities")).toMatchObject([{ ready: false }]);
  expect(() => run("opportunity", { ...request, refresh: changed.digest })).toThrow("release attempt");
  expect(tables.opportunities.get("target")).toEqual(prior);
}, 60_000);

// spec/engine/index.md, "A hiring step needs current watch evidence and never authorizes outreach"
// spec/engine/index.md, "Story: Find open roles"
test("keeps an older recruiting ledger on hold through a rescan until explicit refresh and requalification", async () => {
  const { workspace, tables, run, observe, support, listing, details, opening } = await hiringBoard("recruit");
  support(details);
  const saved = workspace.store.collection(brief.id, "job-watch", S.Json);
  const withoutProof = (value: unknown) => S.decodeUnknownSync(S.fromJsonString(S.Json))(JSON.stringify(value,
    (key, field: unknown) => key === "termsHash" ? undefined : field));
  const prior = tables.opportunities.get("target");
  const legacy = { ...prior, provenance: withoutProof(prior.provenance) };
  workspace.store.transaction(() => {
    saved.put("primary", withoutProof(saved.get("primary")), workspace.now(), "legacy watch without terms");
    tables.opportunities.put("target", legacy, workspace.now(), "legacy qualification without terms");
  });
  const review = { id: "target", evidence: "Rechecked the entire posting" };
  const before = workspace.store.verify();
  const held = await jobWatch(workspace, brief.id, { op: "report", id: "primary" });
  expect(held).toMatchObject({summary:{openings:0,held:1}});
  expect(held).toHaveProperty("employers.0.sources.0.refresh",expect.stringContaining("Rescan"));
  expect(() => run("opportunity", { ...review, refresh: opening.digest })).toThrow("current matching");
  expect(() => run("draft", linked)).toThrow("qualified opportunity");
  expect(workspace.store.verify()).toEqual(before);
  run("advance", { milliseconds: 1 });
  const [current] = (await observe([listing])).openings;
  expect(run("opportunities")).toMatchObject([{ ready: false }]);
  expect(tables.opportunities.get("target")).toEqual(legacy);
  expect(run("opportunity", { ...review, refresh: current.digest })).toMatchObject({
    row: { ready: false, contactId: prior.contactId, details: { mandate: motionExamples.recruit.mandate } },
  });
  expect(() => run("draft", linked)).toThrow("qualified opportunity");
  support(tables.opportunities.get("target").details);
  expect(run("draft", linked)).toMatchObject({ state: { phase: "Draft" } });
  expect(tables.opportunities.list()).toHaveLength(1);
}, 60_000);

// spec/engine/index.md, "A hiring step needs current watch evidence and never authorizes outreach"
// spec/engine/index.md, "An excluded posting stays excluded and keeps its opening across revisions"
test("holds a recruiting URL alias on conflicting, incomplete or removed observations without losing its prior record", async () => {
  const { tables, run, observe, listing, support, approve, submit } = await hiringBoard("recruit");
  const alias = { ...motionExamples.recruit, role: { title: listing.title, url: listing.absolute_url, open: true } };
  support(alias);
  const reserveOnce = approve();
  const approved = tables.opportunities.get("target");
  await observe([], "elsewhere");
  expect(reserveOnce).toThrow("qualified opportunity");
  run("advance", { milliseconds: 1 });
  await observe([listing]);
  expect(run("opportunities")).toMatchObject([{ ready: true }]);
  run("advance", { milliseconds: 1 });
  expect((await observe([], "primary", 503)).status).toBe("held");
  expect(reserveOnce).toThrow("qualified opportunity");
  run("advance", { milliseconds: 1 });
  expect((await observe([])).status).toBe("current");
  expect(reserveOnce).toThrow("qualified opportunity");
  expect(tables.opportunities.get("target")).toEqual(approved);
  expect(submit(alias).ready).toBe(false);
  expect(tables.qualifications.list()).toContainEqual(approved);
  run("advance", { milliseconds: 1 });
  const [changed] = (await observe([{ ...listing, department: "Engineering" }])).openings;
  expect(submit(alias).ready).toBe(false);
  expect(run("opportunity", { id: "target", refresh: changed.digest, evidence: "Checked revised department" }))
    .toMatchObject({ row: { ready: false, details: { role: { department: "Engineering" } } } });
}, 60_000);

// spec/engine/index.md, "Outreach needs current evidence and a ready, matched, open opportunity"
// spec/engine/index.md, "A hiring step needs current watch evidence and never authorizes outreach"
test("a former watch URL holds a pre-existing manual role and cannot authorize an old draft", async () => {
  const { tables, run, observe, listing, support, approve, submit } = await boardFixtures(setup("recruit"));
  const alias = { ...motionExamples.recruit, role: { title: listing.title, url: listing.absolute_url, open: true } };
  support(alias);
  const reserveOnce = approve();
  const legacy = tables.opportunities.get("target");
  expect(legacy.provenance).not.toHaveProperty("watch");
  await observe([listing]);
  run("advance", { milliseconds: 1 });
  expect((await observe([])).openings).toEqual([]);
  expect(run("opportunities")).toMatchObject([{ id: "target", ready: false }]);
  expect(reserveOnce).toThrow("qualified opportunity");
  expect(submit(alias).ready).toBe(false);
  const other = { ...alias, role: { ...alias.role, url: "https://studio.example/jobs/811" } };
  expect(support(other, "unrelated").ready).toBe(true);
  run("advance", { milliseconds: 1 });
  await observe([listing]);
  expect(reserveOnce).toThrow("qualified opportunity");
  support(alias);
  expect(reserveOnce).toThrow("Opportunity changed");
  expect(tables.qualifications.list()).toContainEqual(legacy);
}, 60_000);

test("rejects a revoked mandate, mismatched contact role, stale authorization and an attempted reuse after review", () => {
  const { support, submit, add, run, approve, workspace, today } = setup("recruit");
  const tomorrow = date(workspace.now() + day);
  const details = { ...motionExamples.recruit, role: { ...motionExamples.recruit.role, through: tomorrow } };
  support(details);
  const reserveOnce = approve();
  run("advance", { milliseconds: day });
  expect(run("opportunities")).toMatchObject([{ ready: false, review: { gaps: [expect.stringContaining("mandate")] } }]);
  expect(reserveOnce).toThrow("qualified opportunity");
  const updated = { ...details, observedOn: tomorrow };
  support(updated);
  expect(reserveOnce).toThrow("Opportunity changed");
  expect(submit({ ...updated, mandate: { ...details.mandate, observedOn: today, confirmed: false } }).ready).toBe(false);
  add("investor", "investor");
  expect(submit(updated, "other", "investor").ready).toBe(false);
});

test("rechecks supported capacity and demand expiry at reservation and before booking revenue", () => {
  const { run, support, today, workspace, approve, milestone, submit } = setup("gpu");
  const details = { ...motionExamples.gpu, observedOn: today,
    request: { ...motionExamples.gpu.request, from: today, through: today },
    availability: { ...motionExamples.gpu.availability, from: today, through: today },
  };
  support(details);
  expect(submit({ ...details, request: { ...details.request, count: 3 } }).ready).toBe(false);
  support(details);
  run("stage", milestone("meeting"));
  run("stage", milestone("proposal"));
  const reserveOnce = approve();
  const close = milestone("won", 500);
  expect(() => run("stage", { ...close, cents: 9000 })).toThrow("exact milestone");
  run("advance", { milliseconds: day });
  expect(inspectOpportunity(details, date(workspace.now())).ready).toBe(false);
  expect(() => run("stage", close)).toThrow("Requalify");
  expect(reserveOnce).toThrow("qualified opportunity");
  expect(run("opportunities")).toMatchObject([{ stage: "proposal", ready: false, cents: 0 }]);
});

test("requires a reviewed investor introduction and rechecks changed attestations on approval and reservation", () => {
  const { run, submit, support, approve, tables, attest } = setup("fundraise");
  const details = motionExamples.fundraise;
  const source = support(details).sources.find(item => item.id === "introduction");
  if (!source) throw new Error("Missing introduction check");
  const reserveOnce = approve();
  run("draft", { ...linked, id: "next" });
  const { fingerprint } = tables.actions.get("next");
  attest(source, "The introduction needs another review.");
  expect(() => run("approve", { id: "next", fingerprint, reviewer: "Editor" })).toThrow("qualified opportunity");
  expect(reserveOnce).toThrow("qualified opportunity");
  const other = { ...details, introduction: { ...details.introduction, fact: "A different introduction." } };
  for (const row of submit(other).sources) if (!row.supported) attest(row);
  expect(submit(other).gaps).toContain("Match the opportunity to an eligible contact and the required role or introduction.");
});

test("honors the supplied brief, a captured fact and failed re-observation even after attestation", async () => {
  const { workspace, support, run, product, attest, approve } = setup("product");
  const url = "https://studio.example/proof";
  const [observed] = await workspace.research(brief.id, { url, html: "<p>The trial includes a working demo.</p>" });
  expect(observed.usable).toBe(true);
  const details = { ...motionExamples.product,
    buyer: { source: brief.url, observedOn: date(product.created), fact: brief.description },
    proof: { source: url, fact: observed.facts[0] },
  };
  const assessment = support(details);
  expect(assessment.sources.find(row => row.id === "buyer")?.origin).toBe("supplied");
  const source = assessment.sources.find(row => row.id === "proof");
  if (!source) throw new Error("Missing proof");
  expect(source.origin).toBe("observed");
  const reserveOnce = approve();
  await workspace.research(brief.id, { url, html: "<title>Unavailable</title>" });
  attest(source);
  expect(reserveOnce).toThrow("qualified opportunity");
  expect(run("opportunities")).toMatchObject([{ ready: false }]);
}, 60_000);

test("erases linked revisions and personal receipts without losing unrelated qualifications or shared sources", () => {
  const { run, support, add, today, milestone, tables } = setup("job");
  const applied = { ...job, application: { source: "record:application-receipt", on: today }, followUpOn: today };
  run("opportunity", { id: "target", details: job, evidence: "Early research" });
  support(applied);
  run("stage", milestone("applied"));
  add("other");
  support(job, "another", "other");
  expect(tables.attestations.list().some(row => row.claim.includes("contact guest"))).toBe(true);
  run("forget", { id: "guest" });
  expect(run("opportunity-history", { id: "target" })).toEqual([]);
  expect(run("opportunities")).toMatchObject([{ id: "another", ready: true }]);
  expect(tables.attestations.list().some(row => row.claim.includes("contact guest"))).toBe(false);
  expect(tables.attestations.list().some(row => row.url === job.role?.url)).toBe(true);
});
