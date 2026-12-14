// spec/engine/index.md, "Story: Discover open roles on a public job board"
import { createHash } from "node:crypto";
import { createEmulatorControlClient } from "vibestack/emulate";
import { expect, onTestFinished, test } from "vitest";
import { startBoardsEmulator } from "../src/boards-emulator.ts";
import { discoverJobs } from "../src/boards.ts";
import { inspectOpportunity, motionExamples } from "../src/vertical.ts";

const example = { board: "example", provider: "greenhouse" };
const path = "/v1/boards/example/jobs";
const posting = { id: 301, title: "Writer", absolute_url: "https://careers.example/jobs/301" };
const previous = { ...example, mode: "emulated", jobs: [{ id: "301" }, { id: "303" }, { id: "304" }] };

async function rehearsal() {
  const server = await startBoardsEmulator();
  onTestFinished(server.close);
  return { server, control: createEmulatorControlClient(server.origin) };
}

test("turns public listings into job and recruiting evidence without submitting an application", async () => {
  const { server, control } = await rehearsal();
  for (const provider of ["greenhouse", "lever", "ashby"]) {
    const snapshot = await discoverJobs({ ...example, provider }, server);
    expect(snapshot).toMatchObject({ provider, mode: "emulated", complete: true, errors: [], removed: [] });
    expect(snapshot.jobs).toHaveLength(provider === "ashby" ? 1 : 2);
    expect(snapshot.fetchedAt).toMatch(/Z$/);
    for (const role of snapshot.jobs) {
      expect(role.open).toBe(true);
      expect(role.evidence.source).toBe(role.url);
      expect(role.evidence.fact).toContain(role.title);
      expect(inspectOpportunity({ ...motionExamples.job, role }).ready).toBe(true);
      expect(inspectOpportunity({ ...motionExamples.recruit, role }).ready).toBe(true);
    }
    expect(JSON.stringify(snapshot)).not.toContain("unlisted");
    for (const page of snapshot.pages) {
      expect(new URL(page.url).origin).toBe(server.origin);
      const res = await fetch(page.url);
      expect(page.sha256).toBe(createHash("sha256").update(new Uint8Array(await res.arrayBuffer())).digest("hex"));
    }
  }
  expect(await control.state()).toEqual({ reads: 8 });
  expect(await control.requests()).toEqual([]);
  expect((await fetch(server.origin + path, { method: "POST" })).status).toBe(405);
});

// spec/engine/index.md, "Compare a named board watch only against its last complete reading"
test("a date-only application deadline closes exactly at midnight UTC", async () => {
  const { server, control } = await rehearsal();
  const cutoff = "2027-03-02";
  const midnight = Date.parse(cutoff);
  const list = async (at: number) => {
    await control.armFault({ path, status: 200,
      body: { jobs: [{ ...posting, application_deadline: cutoff }], meta: { total: 1 } } });
    return discoverJobs(example, server, undefined, undefined, at);
  };
  const before = await list(midnight - 1);
  expect(before).toMatchObject({ complete: true, jobs: [{ id: "301", applicationDeadline: cutoff + "T00:00:00.000Z" }] });
  expect(await list(midnight)).toMatchObject({ complete: true, closed: ["301"], jobs: [], removed: [] });
  expect(await list(midnight + 1)).toMatchObject({ complete: true, closed: ["301"], jobs: [], removed: [] });
});

test("separates explicit closures, missing postings and incomplete observations", async () => {
  const { server, control } = await rehearsal();
  const all = await discoverJobs({ ...example, previous }, server);
  expect(all).toMatchObject({ complete: true, closed: ["303"], removed: ["304"] });
  expect(all.jobs.map(job => job.id)).toEqual(["301", "302"]);
  const limited = await discoverJobs({ ...example, limit: 1, previous: all }, server);
  expect(limited.jobs).toHaveLength(1);
  expect(limited).toMatchObject({ complete: false, removed: [], errors: [] });
  await control.armFault({ path, status: 200, body: { jobs: [{ ...posting, status: "closed" }], meta: { total: 1 } } });
  expect(await discoverJobs({ ...example, previous: all }, server)).toMatchObject({
    complete: true, jobs: [], closed: ["301"], removed: ["302"],
  });
  await control.armFault({ path, status: 200, body: { jobs: [], meta: { total: 0 } } });
  expect(await discoverJobs({ ...example, previous: all }, server)).toMatchObject({
    complete: true, jobs: [], closed: [], removed: ["301", "302"],
  });
});

test("pages Lever by raw offsets, preserves provenance and stops on a repeated page", async () => {
  const { server, control } = await rehearsal();
  const selection = { provider: "lever", board: "paged", region: "eu" };
  const many = await discoverJobs({ ...selection, limit: 100 }, server);
  expect(many).toMatchObject({ errors: [], complete: true });
  expect(many.jobs).toHaveLength(53);
  expect(many.pages.map(({ offset, count }) => [offset, count])).toEqual([[0, 50], [50, 3], [53, 0]]);
  expect(many.jobs[0].url).toMatch(/^https:\/\/jobs\.eu\.lever\.co\/paged\//);
  const sample = await discoverJobs({ ...selection, previous: many }, server);
  expect(sample.jobs).toHaveLength(50);
  expect(sample).toMatchObject({ complete: false, removed: [] });
  const path = "/v0/postings/paged";
  const row = { id: "first", text: "Architect", hostedUrl: "https://jobs.eu.lever.co/paged/first",
    applyUrl: "https://jobs.eu.lever.co/paged/first/apply" };
  await control.armFault({ path, status: 200, body: [{ id: "old", closed: true }, row] });
  await control.armFault({ path, status: 200, body: [row] });
  const repeated = await discoverJobs({ ...selection, previous: many }, server);
  expect(repeated.pages.map(page => page.offset)).toEqual([0, 2]);
  expect(repeated).toMatchObject({ complete: false, closed: ["old"], removed: [] });
  expect(repeated.errors.map(error => error.field)).toEqual(["id", "page"]);
  await control.armFault({ path, status: 200, body: [row] });
  await control.armFault({ path, status: 503, body: { error: "unavailable" } });
  const finalRead = await discoverJobs({ ...selection, previous: many }, server);
  expect(finalRead.pages.map(page => page.count)).toEqual([1]);
  expect(finalRead).toMatchObject({ complete: false, removed: [], errors: [{ field: "http", page: 2, status: 503 }] });
});

test("reports field errors without losing valid records or disclosing the raw payload", async () => {
  const { server, control } = await rehearsal();
  const jobs = [
    posting, { ...posting, title: "" }, { ...posting, id: 0 }, { ...posting, absolute_url: "http://127.0.0.1/301" },
    { ...posting, id: 123 }, { ...posting, status: "secret" }, { ...posting, application_deadline: "invalid" },
    { ...posting, first_published: "not a date" }, posting, { jobUrl: "https://jobs.ashbyhq.com/example/secret" },
  ];
  await control.armFault({ path, status: 200, body: { jobs, meta: { total: jobs.length } } });
  const observed = await discoverJobs({ ...example, previous }, server);
  expect(observed.jobs).toHaveLength(1);
  expect(observed).toMatchObject({ complete: false, removed: [], closed: [] });
  expect(observed.errors.map(row => row.field)).toEqual([
    "title", "id", "absolute_url", "absolute_url", "status", "application_deadline", "first_published", "id", "id",
  ]);
  expect(observed.errors[0]).toMatchObject({ page: 1, row: 2 });
  expect(JSON.stringify(observed)).not.toContain("secret");
  const jobUrl = "https://jobs.ashbyhq.com/example/one";
  const row = { title: "Security", jobUrl, applyUrl: jobUrl + "/application", isListed: true };
  await control.armFault({ path: "/posting-api/job-board/example", status: 200,
    body: { jobs: [row, { ...row, isListed: undefined }, { ...row, applyUrl: "https://example.com/other" },
      { ...row, id: "two" }, { id: "secret", isListed: false, title: "secret" }] } });
  const result = await discoverJobs({ ...example, provider: "ashby" }, server);
  expect(result.jobs.map(job => job.id)).toEqual([jobUrl]);
  expect(result.errors.map(issue => issue.field)).toEqual(["isListed", "applyUrl", "jobUrl"]);
  expect(JSON.stringify(result)).not.toContain("secret");
});

test("quarantines conflicting availability even when it appears beyond the requested limit", async () => {
  const { server, control } = await rehearsal();
  const closed = { ...posting, closed: true };
  for (const jobs of [[posting, closed], [closed, posting]]) {
    await control.armFault({ path, status: 200, body: { jobs, meta: { total: 2 } } });
    const result = await discoverJobs({ ...example, previous, limit: 1 }, server);
    expect(result).toMatchObject({ complete: false, jobs: [], closed: [], removed: [], errors: [{ row: 2, field: "id" }] });
  }
  await control.armFault({ path: "/posting-api/job-board/example", status: 200,
    body: { jobs: [{ id: "one", isListed: false }, { id: "private", isListed: false }] } });
  const ashby = { ...example, provider: "ashby" };
  const result = await discoverJobs({ ...ashby, previous: { ...ashby, mode: "emulated", jobs: [{ id: "one" }] } }, server);
  expect(result).toMatchObject({ complete: true, jobs: [], closed: ["one"], removed: [], errors: [] });
  expect(JSON.stringify(result)).not.toContain("private");
});

test("never follows redirects or interprets a missing board, failed page or partial feed as removals", async () => {
  const { server, control } = await rehearsal();
  for (const status of [301, 404, 410, 429, 503]) {
    await control.armFault({ path, status, headers: { location: server.origin + "/posting-api/job-board/example" },
      body: { error: "private diagnostic" } });
    const result = await discoverJobs({ ...example, previous }, server);
    expect(result).toMatchObject({ complete: false, removed: [], errors: [{ page: 1, field: "http", status }] });
    expect(JSON.stringify(result)).not.toContain("private diagnostic");
  }
  for (const body of [{ jobs: [] }, { jobs: [], meta: { total: 900 } }, { error: "retry", jobs: [], meta: { total: 0 } },
    { jobs: [], meta: { total: 0, hasMore: true } }, []]) {
    await control.armFault({ path, status: 200, body });
    const result = await discoverJobs({ ...example, previous }, server);
    expect(result).toMatchObject({ complete: false, removed: [] });
    expect(result.errors).toHaveLength(1);
  }
  expect(await control.state()).toEqual({ reads: 0 });
});

test("rejects unsafe choices and snapshots from other boards or modes before opening a connection", async () => {
  const { server, control } = await rehearsal();
  for (const patch of [
    { provider: "other" }, { board: "../other" }, { board: "https://example.test" }, { board: "tenant%2Fother" },
    { limit: 0 }, { limit: 1001 }, { limit: 1.5 }, { region: "eu" }, { url: server.origin }, { token: "private" },
    { previous: { ...previous, provider: "lever" } }, { previous: { ...previous, board: "other" } },
    { previous: { ...previous, mode: "live" } }, { previous: { ...previous, jobs: [{ id: "abc", provider: "ashby" }] } },
  ]) await expect(discoverJobs({ ...example, ...patch }, server)).rejects.toThrow();
  for (const origin of ["", "https://example.org", "http://localhost:8080", "http://127.0.0.1:80", server.origin + "/path",
    server.origin.replace("127.", "user@127."), server.origin + "?next=elsewhere"]) {
    await expect(discoverJobs(example, { origin })).rejects.toThrow("loopback");
  }
  expect(await control.state()).toEqual({ reads: 0 });
});
