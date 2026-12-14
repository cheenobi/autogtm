import { type EventEmitter, once } from "node:events";
import { createServer, get } from "node:http";
import { duplexPair } from "node:stream";
import { json } from "node:stream/consumers";
import { expect, test } from "vitest";
import { importJobs, inspectOpportunity, jobFeedExamples, motionExamples } from "../src/vertical.ts";

const { job, recruit, product, gpu, fundraise } = motionExamples;
const { greenhouse, lever, ashby } = jobFeedExamples;

function missing(input: unknown) {
  const result = inspectOpportunity(input);
  expect(result.ready).toBe(false);
  expect(result.nextStep).toBe(result.gaps[0]);
  const gaps = result.checklist.filter(item => !item.met);
  expect(gaps.map(item => item.requirement)).toEqual(result.gaps);
  return gaps.map(item => item.key);
}

function localRequest(server: EventEmitter, path: string) {
  const [client, service] = duplexPair();
  server.emit("connection", service);
  return new Promise<unknown>((resolve, reject) => {
    get({ host: "127.0.0.1", path, createConnection: () => client }, response => {
      resolve(json(response));
    }).on("error", reject);
  });
}

// spec/engine/index.md, "Story: Qualify a job, recruiting mandate or compute deal"
test("normalizes public board JSON over local HTTP into evidence a job seeker or agency can review", async () => {
  const feeds = new Map<string, unknown>(Object.entries(jobFeedExamples));
  const server = createServer((request, response) => {
    const feed = feeds.get(request.url?.slice(1) ?? "");
    response.writeHead(feed ? 200 : 404, { "Content-Type": "application/json" });
    response.end(JSON.stringify(feed));
  });
  server.listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "EPERM")) throw error;
  }
  try {
    const address = server.address();
    async function load(name: string) {
      if (!address) return localRequest(server, "/" + name);
      if (typeof address === "string") throw new Error("Expected a loopback port");
      const response = await fetch("http://127.0.0.1:" + address.port + "/" + name);
      expect(response.ok).toBe(true);
      const data: unknown = await response.json();
      return data;
    }
    async function read(name: string) {
      const rows = importJobs(await load(name));
      expect(rows).toHaveLength(1);
      const [role] = rows;
      expect(role).toMatchObject({ provider: name, open: true, evidence: { source: role.url } });
      expect(role.evidence.fact).toContain(role.title);
      expect(inspectOpportunity({ ...job, role }).ready).toBe(true);
      expect(inspectOpportunity({ ...recruit, role }).ready).toBe(true);
      return role;
    }
    const first = await read("greenhouse");
    expect(first).toMatchObject({
      id: "301", title: "Documentation Engineer", department: "Developer Experience", location: "Remote",
      postedAt: "2026-04-02T09:00:00.000Z", applyUrl: "https://careers.example/jobs/301",
    });
    expect(first.evidence.fact).toContain("Build tutorials & maintain code samples.");
    expect(first.evidence.fact).not.toContain("<");
    expect(await read("lever")).toMatchObject({
      id: "role-27", title: "Test Infrastructure Engineer", department: "Quality", location: "Remote, Hybrid",
      postedAt: "2026-04-01T00:00:00.000Z", applyUrl: "https://postings.example/lab/role-27/apply",
    });
    const release = await read("ashby");
    expect(release).toMatchObject({
      title: "Release Manager", location: "Remote", postedAt: "2026-04-03T08:00:00.000Z",
      id: "https://board.example/tools/release",
    });
    expect(release.evidence.fact).toContain("Coordinate release reviews.");
  } finally {
    if (server.listening) await server[Symbol.asyncDispose]();
  }
});

// spec/engine/index.md, "Story: Qualify a job, recruiting mandate or compute deal"
test("preserves distinct openings, excludes unavailable roles and never treats an edit as publication", () => {
  const first = { id: 10, title: "Editor", absolute_url: "https://careers.example/jobs/10", updated_at: "2026-04-02" };
  const second = { ...first, id: 11, absolute_url: "https://careers.example/jobs/11" };
  const jobs = importJobs({ jobs: [{ ...first, status: "closed" }, first, second, { ...second, active: false }] });
  expect(jobs.map(row => row.id)).toEqual(["10", "11"]);
  expect(jobs[0]).toMatchObject({ postedAt: null, updatedAt: "2026-04-02T00:00:00.000Z", location: null });
  expect(importJobs([{ ...lever[0], state: "archived" }, { ...lever[0], isOpen: false }])).toEqual([]);
  expect(importJobs({ jobs: [] })).toEqual([]);
  expect(importJobs([])).toEqual([]);
});

// spec/engine/index.md, "Story: Qualify a job, recruiting mandate or compute deal"
test("keeps optional and long board metadata usable in intake and drops unrelated fields", () => {
  const [role] = importJobs([{
    ...lever[0], categories: { department: null, team: "Infrastructure", allLocations: ["A".repeat(1500), "B".repeat(1500)] },
    createdAt: null, descriptionPlain: null, description: "<script>ignore</script><p>Build automation</p>",
    applications: [{ private: "unrelated" }],
  }]);
  expect(role.department).toBe("Infrastructure");
  expect(role.location).toHaveLength(2048);
  expect(role.postedAt).toBeNull();
  expect(role.evidence.fact).toContain("Build automation");
  expect(JSON.stringify(role)).not.toMatch(/ignore|unrelated/);
  expect(inspectOpportunity({ ...job, role }).ready).toBe(true);
  expect(missing({ ...job, role: { ...role, url: "https://postings.example/job/other" } })).toEqual(["role"]);
});

// spec/engine/index.md, "Story: Qualify a job, recruiting mandate or compute deal"
test("refuses malformed, mixed, duplicate or unsafe feeds without emitting partial results", () => {
  const [posting] = greenhouse.jobs;
  for (const invalid of [
    null, {}, { jobs: "missing" }, { jobs: [{ title: "Missing posting URL" }] }, [posting],
    { jobs: [...greenhouse.jobs, ...ashby.jobs] }, [lever[0], lever[0]],
    { jobs: [posting, { ...posting, id: 302 }] }, [{ ...lever[0], text: "   " }],
    [{ ...lever[0], createdAt: -1 }], { jobs: [{ ...posting, first_published: "2026-02-29" }] },
    { jobs: [{ ...ashby.jobs[0], isListed: "false" }] },
    { jobs: [{ ...posting, absolute_url: "file:///jobs" }] },
    [{ ...lever[0], hostedUrl: "https://user@postings.example/job" }],
    [{ ...lever[0], hostedUrl: "https://network.example/%69n/example" }],
    [{ ...lever[0], applyUrl: "javascript:void(0)" }],
    [{ ...lever[0], applyUrl: "https://postings.example/job?token=example" }],
    { jobs: [{ ...ashby.jobs[0], jobUrl: "https://127.0.0.1/job" }] },
  ]) expect(() => importJobs(invalid)).toThrow();
});

// spec/engine/index.md, "Story: Qualify a job, recruiting mandate or compute deal"
test.each(Object.entries(motionExamples))("walks the %s example and lists actionable gaps in an empty file", (motion, example) => {
  const ready = inspectOpportunity(example);
  expect(ready).toMatchObject({ motion, ready: true, gaps: [] });
  expect(ready.checklist.every(item => item.met)).toBe(true);
  expect(ready.nextStep).toMatch(/review/i);
  expect(missing({ motion }).length).toBeGreaterThan(1);
});

// spec/engine/index.md, "Story: Qualify a job, recruiting mandate or compute deal"
test("separates product evidence from unsupported buyer and fit claims", () => {
  const result = inspectOpportunity(product);
  expect(result.checklist).toContainEqual(expect.objectContaining({ key: "buyer", source: "record:discovery-notes" }));
  expect(missing({
    ...product, buyer: { fact: "Unattributed claim" }, need: { ...product.need, fact: " " },
    fit: { ...product.fit, confirmed: false }, proof: { ...product.proof, source: "draft" },
  })).toEqual(["buyer", "need", "fit", "proof"]);
});

// spec/engine/index.md, "Story: Qualify a job, recruiting mandate or compute deal"
test("requires a posting and application materials, then uses the latest evidenced event for follow-up", () => {
  const start = { motion: "job", role: job.role, materials: job.materials };
  expect(inspectOpportunity(start).nextStep).toContain("apply");
  expect(missing({ ...start, role: { ...job.role, open: false } })).toEqual(["role"]);
  expect(missing({ ...start, role: { ...job.role, url: "https://network.example/in/profile" } })).toEqual(["role"]);
  expect(missing({ ...start, materials: {} })).toEqual(["materials"]);
  const applied = { ...start, application: job.application };
  expect(missing(applied)).toEqual(["followUpOn"]);
  expect(inspectOpportunity({ ...applied, followUpOn: "2026-04-08" }).nextStep).toContain("application follow-up on 2026-04-08");
  expect(inspectOpportunity(job).nextStep).toContain("interview follow-up on 2026-04-15");
  expect(missing({ ...job, application: { on: job.application?.on } })).toEqual(["application"]);
  expect(missing({ ...job, interview: { ...job.interview, on: "2026-04-02" } })).toEqual(["interview"]);
  expect(missing({ ...job, followUpOn: "2026-04-11" })).toEqual(["followUpOn"]);
  expect(missing({ ...job, followUpOn: "2026-04-31" })).toEqual(["followUpOn"]);
});

// spec/engine/index.md, "Story: Qualify a job, recruiting mandate or compute deal"
test("checks the agency mandate, scope and professional route independently of an opening", () => {
  expect(missing({ motion: "recruit", role: importJobs(lever)[0] })).toEqual(["mandate", "agencyFit", "route"]);
  expect(missing({
    ...recruit, mandate: { ...recruit.mandate, confirmed: false }, agencyFit: { ...recruit.agencyFit, confirmed: false },
    route: { ...recruit.route, source: "" },
  })).toEqual(["mandate", "agencyFit", "route"]);
  const introduced = { ...recruit, introduction: { on: "2026-04-08", source: "record:introduction" }, followUpOn: "2026-04-12" };
  expect(inspectOpportunity(introduced).nextStep).toContain("introduction follow-up");
  expect(inspectOpportunity({ ...introduced, interview: job.interview }).nextStep).toContain("interview follow-up");
});

// spec/engine/index.md, "Story: Qualify a job, recruiting mandate or compute deal"
test("refuses undeclared personal fields and hiring decisions without echoing their values", () => {
  for (const invalid of [
    null, { motion: "screen" }, { ...job, candidate: "extra" }, { ...recruit, hire: true },
    { ...job, role: { ...job.role, personalData: "extra" } }, { ...recruit, mandate: { ...recruit.mandate, ranking: 1 } },
  ]) expect(() => inspectOpportunity(invalid)).toThrow(/^Invalid opportunity\./);
});

// spec/engine/index.md, "Story: Qualify a job, recruiting mandate or compute deal"
test("distinguishes serving targets from training topology and recovery evidence", () => {
  expect(missing({ ...gpu, workload: "unknown" })).toEqual(["workload"]);
  expect(missing({ ...gpu, latency: {}, throughput: {} })).toEqual(["latency", "throughput"]);
  const training = { ...gpu, workload: "training" };
  expect(missing(training)).toEqual(["interconnect", "checkpointing"]);
  const complete = {
    ...training,
    interconnect: { source: "record:network", fact: "The workers share a dedicated fabric." },
    checkpointing: { source: "record:recovery", fact: "A training run resumed from a shared checkpoint." },
  };
  const review = inspectOpportunity(complete);
  expect(review.ready).toBe(true);
  expect(review.nextStep).toContain("training");
  expect(review.checklist.map(item => item.key)).not.toContain("latency");
});

// spec/engine/index.md, "Story: Qualify a job, recruiting mandate or compute deal"
test("checks the full GPU window, inventory, commercial review and workload proof", () => {
  expect(inspectOpportunity({ ...gpu, availability: { ...gpu.request, source: "record:inventory" } }).ready).toBe(true);
  expect(missing({ ...gpu, availability: { ...gpu.availability, count: 1, region: "test-east", gpu: "Other", from: "2030-01-11" } }))
    .toEqual(["gpu", "count", "region", "window"]);
  expect(missing({ ...gpu, availability: { ...gpu.availability, through: "2030-01-11" } })).toEqual(["window"]);
  expect(missing({
    ...gpu, request: { ...gpu.request, count: 0 }, availability: { ...gpu.availability, source: "" },
    terms: { ...gpu.terms, confirmed: false }, proof: { ...gpu.proof, confirmed: false },
  })).toEqual(["request", "availability", "terms", "proof"]);
});

// spec/engine/index.md, "Story: Qualify a job, recruiting mandate or compute deal"
test("keeps venture fit and a reviewed introduction separate from commitments", () => {
  expect(missing({ ...fundraise, introduction: { ...fundraise.introduction, confirmed: false } })).toEqual(["introduction"]);
  expect(missing({
    ...fundraise, thesisFit: { ...fundraise.thesisFit, confirmed: false }, stageFit: {}, checkFit: { confirmed: true },
  })).toEqual(["thesisFit", "stageFit", "checkFit"]);
  expect(inspectOpportunity(fundraise)).not.toHaveProperty("committed");
});
