// spec/engine/index.md, "Story: Find open roles"
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, get } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Schema as S } from "effect";
import { createEmulatorControlClient } from "vibestack/emulate";
import { afterEach, beforeEach, expect, it } from "vitest";
import { greenhouseRevisions } from "../../../emulators/.shared/emulators/gtm/fixtures/provider-responses.ts";
import { startBoardsEmulator } from "../src/boards-emulator.ts";
import { discoverJobs } from "../src/boards.ts";
import { day } from "../src/contacts.ts";
import { Workspace } from "../src/engine.ts";
import { jobWatch } from "../src/job-watch.ts";
import { inspectOpportunity, motionExamples } from "../src/vertical.ts";

const sample: unknown = JSON.parse(readFileSync(new URL("../../../examples/motions/watch.json", import.meta.url), "utf8"));
const product = (motion: string) => ({ brief: {
  id: motion, motion, name: "Engineering watch", description: "Review technical roles.",
  audience: "Hiring teams", url: "https://lab.example/", markets: ["Remote"], goals: ["Review a role"], channels: ["research"],
} });
const greenhouse = { employer: "Example Studio", provider: "greenhouse", board: "example" };
const scan = { op: "scan", id: "engineering" };
const initial = { ...scan, boards: [greenhouse], roles: ["Engineer"] };
const request = { op: "report", id: scan.id };
let dir: string;
let w: Workspace;
let server: Awaited<ReturnType<typeof startBoardsEmulator>>;
const original = process.env.BOARDS_BASE_URL;

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "job-watch-"));
  server = await startBoardsEmulator();
  process.env.BOARDS_BASE_URL = server.origin;
  w = new Workspace(join(dir, "simulation.sqlite"));
  w.create(product("job"));
  w.create(product("recruit"));
});

afterEach(async () => {
  if (original === undefined) delete process.env.BOARDS_BASE_URL;
  else process.env.BOARDS_BASE_URL = original;
  w.close();
  await server.close();
  rmSync(dir, { recursive: true, force: true });
});

async function view(value: unknown, productId = "job") {
  const result = await jobWatch(w, productId, value);
  if (result.op === "select") throw new Error("Expected the board report");
  return result;
}

it("keeps the same watch across restarts, groups by declared employer, and hands a single opening to qualification for review", async () => {
  const control = createEmulatorControlClient(server.origin);
  const first = await view(sample);
  expect(first.summary).toMatchObject({ boards: 3, current: 3, openings: 5, seen: 0, new: 5 });
  expect(first.employers.map(row => [row.employer, row.sources.length])).toEqual([["Example Studio", 1], ["Sample Test Lab", 2]]);
  const board = first.employers[0].sources[0];
  const role = board.openings[0];
  expect(role).toMatchObject({ title: "Documentation Engineer", change: "new", url: "https://careers.example/jobs/301",
    applyUrl: "https://careers.example/jobs/301", signals: { roles: ["Engineer"], workplaces: ["remote"] } });
  expect(role.fact).toContain("maintain code samples");
  expect(board.last.pages[0].sha256).toMatch(/^[a-f0-9]{64}$/);
  const audit = w.store.verify();
  w.close();
  w = new Workspace(join(dir, "simulation.sqlite"));
  const saved = await view(request);
  expect(saved.eventCount).toBe(5);
  expect(saved.employers).toEqual(first.employers);
  const selected = await jobWatch(w, "job", role.select);
  if (selected.op !== "select" || !selected.opportunity) throw new Error("Expected a proposal");
  expect(selected.review.ready).toBe(false);
  expect(selected.opportunity).not.toHaveProperty("campaign");
  await expect(jobWatch(w, "job", { ...role.select, campaign: "unknown" })).rejects.toThrow(/campaign/);
  expect(selected.opportunity.details).toMatchObject({ motion: "job", role: {
    title: role.title, evidence: { source: role.url, observedOn: role.observedAt.slice(0, 10), fact: role.fact },
  } });
  expect(w.store.verify()).toEqual(audit);
  expect(await control.state()).toEqual({ reads: 4 });
  expect(w.tables("job").opportunities.list()).toEqual([]);
  expect(w.run("job", "opportunity", selected.opportunity)).toMatchObject({ review: { ready: false }, row: { stage: "research" } });
  expect(await jobWatch(w, "job", role.select)).toMatchObject({ opportunity: null, existingId: selected.opportunity.id });
  const next = await view(sample);
  expect(next).toMatchObject({ eventCount: 5, changes: [], summary: { new: 0, seen: 5, changed: 0, removed: 0 } });
  await expect(jobWatch(w, "job", role.select)).rejects.toThrow(/current exact/);
  expect(w.tables("job").actions.list()).toEqual([]);
  expect(w.tables("job").contacts.list()).toEqual([]);
}, 60_000);

// spec/engine/index.md, "Story: Plan a launch"
// spec/engine/index.md, "An excluded posting stays excluded and keeps its opening across revisions"
it("shares board scans and binds a selected opening to its single or explicitly chosen campaign", async () => {
  const audiences = ["teams", "studios"].map(name => ({
    id: name, campaign: "pilot-" + name, audience: name, hypothesis: "Find suitable roles", channels: ["research"], successMetric: "outcome",
  }));
  w.create({ brief: { ...product("job").brief, id: "solo", audiences: audiences.slice(0, 1) } });
  const sole = (await view(initial, "solo")).employers[0].sources[0].openings[0].select;
  expect(await jobWatch(w, "solo", sole)).toMatchObject({ opportunity: { campaign: "pilot-teams" } });
  w.create({ brief: { ...product("recruit").brief, id: "agency", audiences } });
  await view(initial, "agency");
  const { select } = (await view(request, "agency")).employers[0].sources[0].openings[0];
  await expect(jobWatch(w, "agency", select)).rejects.toThrow(/campaign/);
  await expect(jobWatch(w, "agency", { ...select, campaign: "teams" })).rejects.toThrow(/campaign/);
  const choice = { ...select, campaign: "pilot-teams" };
  const selected = await jobWatch(w, "agency", choice);
  if (selected.op !== "select" || !selected.opportunity) throw new Error("Expected a recruiting proposal");
  expect(w.run("agency", "opportunity", selected.opportunity)).toMatchObject({ row: { campaign: choice.campaign, stage: "research" } });
  expect(await jobWatch(w, "agency", choice)).toMatchObject({ existingId: selected.opportunity.id, opportunity: null });
  await expect(jobWatch(w, "agency", { ...select, campaign: "pilot-studios" })).rejects.toThrow(/another campaign/);
  const { role } = selected.opportunity.details;
  const details = { motion: "recruit", role: { title: role.title, url: role.applyUrl, open: true } };
  const alias = { id: "manual", campaign: "pilot-studios", details, evidence: "Reviewed the public application route" };
  w.run("agency", "opportunity", { ...alias, id: "empty", details: { motion: "recruit" } });
  const before = w.store.verify();
  expect(() => w.run("agency", "opportunity", alias)).toThrow(/another campaign/);
  expect(() => w.run("agency", "opportunity", { ...alias, id: "empty" })).toThrow(/another campaign/);
  expect(() => w.run("agency", "opportunity", { ...alias, campaign: choice.campaign })).toThrow(/existing watched opportunity/);
  expect(w.run("agency", "opportunity-history", { id: "empty" })).toHaveLength(1);
  expect(await jobWatch(w, "agency", choice)).toMatchObject({ existingId: selected.opportunity.id, opportunity: null });
  expect(w.store.verify()).toEqual(before);
}, 60_000);

it("keeps an incomplete board on hold and records each changed fact, closure and confirmed absence only once", async () => {
  const control = createEmulatorControlClient(server.origin);
  const path = "/v1/boards/example/jobs";
  const first = await view(initial);
  const take = first.employers[0].sources[0].openings[0];
  const partial = await view({ ...scan, limit: 1 });
  expect(partial).toMatchObject({ eventCount: 2, changes: [], summary: { current: 0, openings: 0, held: 2, removed: 0 } });
  expect(partial.employers[0].sources[0]).toMatchObject({ lastCompleteAt: take.observedAt, status: "held" });
  await expect(jobWatch(w, "job", take.select)).rejects.toThrow(/current exact/);
  await control.armFault({ path, status: 503, body: { private: "hidden_detail" } });
  const unavailable = await view(scan);
  expect(unavailable.summary).toMatchObject({ held: 2, removed: 0, closed: 0 });
  expect(JSON.stringify(unavailable)).not.toContain("hidden_detail");
  const current = greenhouseRevisions.promotion(take.url);
  const feed = (jobs: object[]) => control.armFault({ path, status: 200, body: { jobs, meta: { total: jobs.length } } });
  await feed([current]);
  const changed = await view(scan);
  expect(changed).toMatchObject({ eventCount: 4, summary: { openings: 1, changed: 1, removed: 1, new: 0 } });
  expect(changed.changes.find(row => row.change === "changed")?.changes).toContainEqual({
    field: "title", before: take.title, after: current.title,
  });
  expect(JSON.stringify(changed)).not.toContain("private@");
  await feed([current]);
  expect(await view(scan)).toMatchObject({ changes: [], eventCount: 4, summary: { seen: 1 } });
  await feed([{ ...current, status: "closed" }]);
  expect(await view(scan)).toMatchObject({ eventCount: 5, summary: { closed: 1, removed: 0, openings: 0 } });
  await feed([]);
  expect(await view(scan)).toMatchObject({ eventCount: 5, changes: [] });
  await feed([current]);
  const reopened = await view(scan);
  expect(reopened.summary.new).toBe(1);
  w.run("job", "advance", { milliseconds: 86_400_000 });
  expect((await view(request)).summary).toMatchObject({ held: 1, openings: 0 });
  await expect(jobWatch(w, "job", reopened.employers[0].sources[0].openings[0].select)).rejects.toThrow(/current exact/);
}, 60_000);

// spec/engine/index.md, "An excluded posting stays excluded and keeps its opening across revisions"
it("screens full descriptions before redaction, withholds prior selections and records no private content", async () => {
  const control = createEmulatorControlClient(server.origin);
  const feed = (jobs: object[]) => control.armFault({ path: "/v1/boards/example/jobs", status: 200,
    body: { jobs, meta: { total: jobs.length } } });
  const prior = await view({ ...initial, exclude: ["contract"] });
  const old = prior.employers[0].sources[0].openings[0];
  const postings = greenhouseRevisions.contracts;
  await feed(postings);
  const changed = await view(scan);
  expect(changed.summary).toMatchObject({ current: 1, openings: 0, new: 0, changed: 2, removed: 0 });
  expect(changed.changes.every(row => row.priorMatch && !row.matched)).toBe(true);
  await expect(jobWatch(w, "job", old.select)).rejects.toThrow(/current exact/);
  await feed(postings);
  expect(await view(scan)).toMatchObject({ changes: [], summary: { openings: 0 } });
  w.create({ brief: { ...product("job").brief, id: "brief-exclusion", exclusions: ["Contract"] } });
  await feed(postings);
  expect(await view(initial, "brief-exclusion")).toMatchObject({ eventCount: 0, summary: { current: 1, openings: 0 } });
  w.close();
  w = new Workspace(join(dir, "simulation.sqlite"));
  const saved = await view(request);
  expect(saved.summary.openings).toBe(0);
  const stored = w.store.db.prepare("SELECT data FROM documents").all();
  expect(JSON.stringify([changed, saved, stored])).not.toMatch(/jobs@|6123|Private excerpt|Other wording|Contract only/u);
  await feed([greenhouseRevisions.opening]);
  const eligible = await view(scan);
  expect(eligible.summary).toMatchObject({ current: 1, openings: 1, changed: 1 });
  expect(eligible.employers[0].sources[0].openings[0].fact).toContain("Build tutorials");
}, 60_000);

// spec/engine/index.md, "An excluded posting stays excluded and keeps its opening across revisions"
it("keeps separate regional Lever postings distinct even when they share a board and posting ID", async () => {
  const source = { provider: "lever", board: "example", employer: "Sample Lab" };
  const list = await view({ ...initial, boards: [source, { ...source, region: "eu" }] });
  const [global, eu] = list.employers[0].sources.map(board => board.openings[0]);
  expect(global.id).toBe(eu.id);
  const saved = await jobWatch(w, "job", global.select);
  if (saved.op !== "select" || !saved.opportunity) throw new Error("Expected the global proposal");
  const proposal = saved.opportunity;
  w.run("job", "opportunity", proposal);
  const regional = await jobWatch(w, "job", eu.select);
  if (regional.op !== "select" || !regional.opportunity) throw new Error("Expected the EU proposal");
  expect(regional.opportunity.id).not.toBe(saved.opportunity.id);
  expect(regional.opportunity.details.role).toMatchObject({ provider: "lever", board: "example", region: "eu", id: eu.id });
  w.run("job", "opportunity", regional.opportunity);
  expect(w.tables("job").opportunities.list()).toHaveLength(2);
  expect(() => w.run("job", "opportunity", { ...proposal, details: { ...proposal.details,
    role: { ...proposal.details.role, region: "eu" } } })).toThrow(/another role/);
}, 60_000);

// spec/engine/index.md, "Story: Freeze and isolate products"
it("stops between boards, Lever offsets and the final commit even when another operator resumes immediately", async () => {
  const job = { ...initial, boards: [greenhouse, { ...greenhouse, provider: "lever", board: "paged" },
    { ...greenhouse, provider: "ashby" }] };
  await view(job);
  const saved = await view(request);
  const peer = new Workspace(join(dir, "simulation.sqlite"));
  const paths: string[] = [];
  let stopAt = 0;
  const gateway = createServer((incoming, outgoing) => {
    const path = incoming.url ?? "/";
    paths.push(path);
    if (paths.length === stopAt) {
      if (stopAt === 1 || stopAt === 3) {
        peer.run("job", "pause", { reason: "Pause during the scan" });
        peer.run("job", "resume", { reason: "Permit a new scan" });
      } else {
        peer.run("job", "lockdown", { reviewer: "Owner", reason: "Stop the scan" });
        peer.run("job", "unlock", { reviewer: "Owner", reason: "Permit a new scan" });
      }
    }
    if (stopAt === 3 && paths.length === stopAt) {
      outgoing.writeHead(503).end();
      return;
    }
    get(server.origin + path, response => {
      outgoing.writeHead(response.statusCode ?? 502, { "content-type": "application/json" });
      response.pipe(outgoing);
    }).once("error", () => outgoing.destroy());
  });
  try {
    gateway.listen(0, "127.0.0.1");
    await once(gateway, "listening");
    const address = gateway.address();
    if (!address || typeof address === "string") throw new Error("Missing loopback address");
    process.env.BOARDS_BASE_URL = "http://127.0.0.1:" + address.port;
    const expected = ["/v1/boards/example/jobs?content=true",
      ...[0, 50, 53].map(offset => "/v0/postings/paged?mode=json&skip=" + offset + "&limit=50"),
      "/posting-api/job-board/example"];
    for (const interrupted of [1, 2, 3, 5]) {
      paths.length = 0;
      stopAt = interrupted;
      const audit = w.store.verify();
      await expect(view(scan)).rejects.toThrow(/paused/);
      expect(paths).toEqual(expected.slice(0, interrupted));
      expect(w.store.verify().count).toBe(audit.count + 2);
      expect(await view(request)).toEqual(saved);
    }
    paths.length = 0;
    stopAt = 0;
    expect(await view(scan)).toMatchObject({ revision: 2, changes: [], summary: { current: 3 } });
    expect(paths).toEqual(expected);
  } finally {
    process.env.BOARDS_BASE_URL = server.origin;
    peer.close();
    await new Promise<void>(resolve => gateway.close(() => resolve()));
  }
}, 60_000);

it("commits a single revision across concurrent readers and holds an unsafe listing on its own board", async () => {
  const control = createEmulatorControlClient(server.origin);
  const results = await Promise.allSettled([view(sample), view(sample)]);
  expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
  const refusal:unknown = results.find(result => result.status === "rejected")?.reason;
  expect(refusal).toBeInstanceOf(Error);
  expect(refusal instanceof Error && refusal.message).toMatch(/Watch changed/);
  const first = await view(request);
  expect(first).toMatchObject({ revision: 1, eventCount: 5 });
  await control.armFault({ path: "/v1/boards/example/jobs", status: 200, body: { jobs: [greenhouseRevisions.unsafe], meta: { total: 1 } } });
  const held = await view(scan);
  expect(held).toMatchObject({ revision: 2, eventCount: 5, changes: [], summary: { current: 2, openings: 3, held: 2, seen: 3 } });
  expect(held.employers[0].sources[0].last.errors).toContainEqual({ page: 1, field: "unsafe posting" });
  expect(JSON.stringify(held)).not.toContain("private@");
  expect(await view(scan)).toMatchObject({ eventCount: 5, changes: [], summary: { current: 3, seen: 5 } });
}, 60_000);

it("requires explicit workplace and employment labels instead of matching title words or negated locations", async () => {
  const control = createEmulatorControlClient(server.origin);
  const jobs = [
    { title: "Contract Management Engineer", location: { name: "Remote" } },
    { title: "Platform Engineer", location: { name: "Not remote" } },
    { title: "Platform Engineer", location: { name: "Remote, Hybrid" } },
    { title: "Platform Engineer", location: { name: "Remote" }, workplaceType: "Not remote", employmentType: "Not contract" },
  ].map((row, i) => ({ ...row, id: 701 + i, absolute_url: "https://careers.example/jobs/" + (701 + i) }));
  const arm = () => control.armFault({ path: "/v1/boards/example/jobs", status: 200,
    body: { jobs, meta: { total: jobs.length } } });
  await arm();
  const remote = await view({ ...initial, workplaces: ["remote"] });
  expect(remote.employers[0].sources[0].openings.map(role => role.id)).toEqual(["701"]);
  await arm();
  const contract = await view({ ...initial, id: "contract", employment: ["contract"] });
  expect(contract.summary).toMatchObject({ current: 1, openings: 0 });
  const jobUrl = "https://jobs.ashbyhq.com/example/native";
  await control.armFault({ path: "/posting-api/job-board/example", status: 200, body: { jobs: [
    { jobUrl, applyUrl: jobUrl + "/application", title: "Platform Engineer", isListed: true,
      workplaceType: "OnSite", employmentType: "FullTime", location: "New York" },
  ] } });
  const native = await view({ ...initial, id: "native", boards: [{ ...greenhouse, provider: "ashby" }],
    workplaces: ["onsite"], employment: ["full-time"] }, "recruit");
  expect(native.employers[0].sources[0].openings).toMatchObject([{ url: jobUrl,
    signals: { employment: ["full-time"], workplaces: ["onsite"] } }]);
}, 60_000);

// spec/engine/index.md, "A board watch compares only complete readings"
it("retains a normalized deadline after reopening, withholding only the expired role without inventing a closure", async () => {
  const control = createEmulatorControlClient(server.origin);
  w.run("job", "advance", { milliseconds: 1 });
  w.run("job", "advance", { milliseconds: day - w.now() % day + 9 * 3_600_000 });
  const date = new Date(w.now()).toISOString().slice(0, 10);
  const deadline = date + "T12:00:00.000Z";
  const timed = { id: 301, title: "Documentation Engineer", absolute_url: "https://careers.example/jobs/301",
    content: "Build tutorials.", application_deadline: date + "T08:00:00-04:00" };
  const other = { id: 302, title: "Deployment Engineer", absolute_url: "https://careers.example/jobs/302" };
  const feed = () => control.armFault({ path: "/v1/boards/example/jobs", status: 200,
    body: { jobs: [timed, other], meta: { total: 2 } } });
  await feed();
  const first = await view(initial);
  const [opening, untimed] = first.employers[0].sources[0].openings;
  expect(opening.applicationDeadline).toBe(deadline);
  expect(untimed.applicationDeadline).toBeNull();
  const reads = await control.state();
  w.run("job", "advance", { milliseconds: Date.parse(deadline) - w.now() - 1 });
  const chosen = await jobWatch(w, "job", opening.select);
  expect(chosen).toMatchObject({ opportunity: { details: { role: { applicationDeadline: deadline } } } });
  w.run("job", "advance", { milliseconds: 1 });
  w.close();
  w = new Workspace(join(dir, "simulation.sqlite"));
  expect(new Date(w.now()).toISOString()).toBe(deadline);
  const before = w.store.verify();
  const saved = await view(request);
  expect(saved).toMatchObject({ revision: first.revision, eventCount: first.eventCount, changes: first.changes,
    summary: { openings: 1, held: 1, closed: 0, removed: 0 } });
  expect(saved.employers[0].sources[0]).toMatchObject({ expired: 1, openings: [untimed] });
  await expect(jobWatch(w, "job", opening.select)).rejects.toThrow(/current exact/);
  expect(await jobWatch(w, "job", untimed.select)).toMatchObject({ op: "select" });
  expect(w.store.verify()).toEqual(before);
  expect(await control.state()).toEqual(reads);
  await feed();
  expect(await view(scan)).toMatchObject({ eventCount: first.eventCount + 1, summary: { closed: 1, openings: 1, removed: 0 } });
  await feed();
  expect(await view(scan)).toMatchObject({ eventCount: first.eventCount + 1, changes: [] });
}, 60_000);

// spec/engine/index.md, "A board watch compares only complete readings"
it("requires a fresh deadline check when older watches lack the field", async () => {
  const first = await view(initial);
  const saved = w.store.collection("job", "job-watch", S.Json);
  const legacy = S.decodeUnknownSync(S.fromJsonString(S.Json))(JSON.stringify(saved.get(scan.id),
    (key, value: unknown) => key === "applicationDeadline" ? undefined : value));
  w.store.transaction(() => saved.put(scan.id, legacy, w.now(), "legacy watch without deadline evidence"));
  const held = await view(request);
  expect(held.summary).toMatchObject({ openings: 0, held: 2, closed: 0 });
  expect(held.employers[0].sources[0].refresh).toMatch(/deadlines/);
  await expect(jobWatch(w, "job", first.employers[0].sources[0].openings[0].select)).rejects.toThrow(/current exact/);
  expect(await view(scan)).toMatchObject({ changes: [], summary: { openings: 2, seen: 2 } });
}, 60_000);

// spec/engine/index.md, "An excluded posting stays excluded and keeps its opening across revisions"
it("requires a new reading when a saved excerpt predates the context checks", async () => {
  const first = await view(initial);
  const opening = first.employers[0].sources[0].openings[0];
  const saved = w.store.collection("job", "job-watch", S.Json);
  const legacy = S.decodeUnknownSync(S.fromJsonString(S.Json))(JSON.stringify(saved.get(scan.id),
    (key, value: unknown) => key === "excerptVersion" || key === "withheld" ? undefined : value));
  w.store.transaction(() => saved.put(scan.id, legacy, w.now(), "legacy watch without excerpt context"));
  const held = await view(request);
  expect(held.summary).toMatchObject({ openings: 0, current: 0, held: 2 });
  expect(held.employers[0].sources[0].refresh).toMatch(/Rescan/);
  await expect(jobWatch(w, "job", opening.select)).rejects.toThrow(/current exact/);
  expect(await view(scan)).toMatchObject({ changes: [], summary: { openings: 2, current: 1, seen: 2 } });
}, 60_000);

it("preserves native board context alongside the strict job schema and leaves recruiting authorization outstanding", async () => {
  const board = { provider: "lever", board: "example", region: "eu" };
  const native = await discoverJobs(board, server);
  expect(native.context?.[0]).toEqual({ id: "role-27", workplace: "remote", country: "DE", employment: "Full-time" });
  expect(native.jobs[0]).not.toHaveProperty("employment");
  expect(inspectOpportunity({ ...motionExamples.recruit, role: native.jobs[0] }).ready).toBe(true);
  const filter = { ...initial, boards: [{ ...board, employer: "Lab" }], roles: ["Test Infrastructure Engineer"],
    employment: ["full-time"], workplaces: ["remote"], locations: ["DE"], skills: ["browser test", "build failures"] };
  const result = await view(filter, "recruit");
  expect(result.summary).toMatchObject({ new: 1, openings: 1 });
  const role = result.employers[0].sources[0].openings[0];
  expect(role.applyUrl).toBe("https://jobs.eu.lever.co/example/role-27/apply");
  expect(role.signals).toMatchObject({ locations: ["DE"], employment: ["full-time"], skills: filter.skills });
  const proposal = await jobWatch(w, "recruit", role.select);
  if (proposal.op !== "select" || !proposal.opportunity) throw new Error("Expected a recruiting proposal");
  expect(Object.keys(proposal.opportunity.details).sort()).toEqual(["motion", "observedOn", "role"]);
  expect(proposal.review.ready).toBe(false);
  expect(proposal.review.gaps).toHaveLength(3);
  expect(w.tables("recruit").opportunities.list()).toEqual([]);
  expect((await view({ ...filter, id: "missing-skill", skills: ["browser test", "Kotlin"] }, "recruit")).summary.openings).toBe(0);
  await expect(view(request)).rejects.toThrow(/Scan this watch first/);
}, 60_000);

it("blocks public reads without intent, pasted snapshots, revised scope, sensitive criteria and paused products", async () => {
  const control = createEmulatorControlClient(server.origin);
  for (const change of [
    { roles: [] }, { roles: ["*"] }, { skills: ["age over 30"] }, { exclude: ["religion"] }, { locations: ["citizenship"] },
    { workplace: "hybrid" }, { previous: { jobs: [] } }, { jobs: [] }, { origin: server.origin }, { intent: "submit" },
    { boards: [greenhouse, greenhouse] }, { boards: [{ ...greenhouse, board: "../jobs" }] },
    { boards: [{ ...greenhouse, region: "eu" }] }, { boards: [{ ...greenhouse, provider: "other" }] },
  ]) await expect(view({ ...initial, ...change })).rejects.toThrow();
  const live = new Workspace(join(dir, "live.sqlite"), false);
  try {
    live.create(product("job"));
    await expect(jobWatch(live, "job", initial)).rejects.toThrow(/public-read intent/);
    await expect(jobWatch(live, "job", request)).rejects.toThrow(/Scan this watch first/);
  } finally { live.close(); }
  expect(await control.state()).toEqual({ reads: 0 });
  await view(initial);
  await expect(view({ ...initial, roles: ["Analyst"] })).rejects.toThrow(/new watch ID/);
  w.run("job", "pause", { reason: "Recheck scope" });
  await expect(view(scan)).rejects.toThrow(/paused/);
  expect(await control.state()).toEqual({ reads: 1 });
}, 60_000);
