// spec/engine/index.md, "Story: Find open roles"
// spec/engine/index.md, "Story: Qualify a deal"
import { readFileSync } from "node:fs";
import { Schema as S } from "effect";
import { createEmulatorControlClient } from "vibestack/emulate";
import { afterEach, beforeEach, expect, it } from "vitest";
import { application } from "../src/application.ts";
import { startBoardsEmulator } from "../src/boards-emulator.ts";
import { day } from "../src/contacts.ts";
import { Workspace } from "../src/engine.ts";
import { jobWatch } from "../src/job-watch.ts";
import { brief } from "../src/records.ts";
import { roleReview } from "../src/role-review.ts";

const file = (path: string): unknown => JSON.parse(readFileSync(new URL("../../../" + path, import.meta.url), "utf8"));
const { rehearsal, gap } = S.decodeUnknownSync(S.Struct({
  rehearsal: S.Struct({ create: S.Struct({ brief }), attest: S.Array(S.JsonObject), watch: S.String, application: S.String }),
  gap: S.JsonObject,
}))(file("resources/application.json"));
const input = S.decodeUnknownSync(S.Struct({
  watch: S.String, posting: S.String, applicant: S.String,
  matrix: S.Array(S.Struct({ kind: S.String, requirement: S.String, topic: S.String,
    experience: S.Struct({ source: S.String, fact: S.String, observedOn: S.String }) })),
}))(file(rehearsal.application));
const product = rehearsal.create.brief.id;
const [first, second] = input.matrix;
const scan = { op: "scan", id: input.watch };
const original = process.env.BOARDS_BASE_URL;
let w: Workspace;
let server: Awaited<ReturnType<typeof startBoardsEmulator>>;

beforeEach(async () => {
  server = await startBoardsEmulator();
  process.env.BOARDS_BASE_URL = server.origin;
  w = new Workspace(":memory:");
  w.create(rehearsal.create);
  for (const item of rehearsal.attest) w.run(product, "attest", item);
  await jobWatch(w, product, file(rehearsal.watch));
});
afterEach(async () => {
  if (original === undefined) delete process.env.BOARDS_BASE_URL;
  else process.env.BOARDS_BASE_URL = original;
  w.close();
  await server.close();
});

it("prepares an editable private packet from the watched example, then hands off only an unsubmitted research opportunity", async () => {
  const control = createEmulatorControlClient(server.origin);
  const reads = await control.state();
  const before = w.store.verify();
  const result = await application(w, product, input);
  expect(result).toMatchObject({
    op: "preview", acknowledged: false, existingId: null,
    packet: {
      simulated: true, role: { title: "Documentation Engineer", posting: input.posting, applyUrl: input.posting, revision: 1 },
      draft: { experienceLines: [first.experience.fact, second.experience.fact] },
      gaps: [{ requirement: second.requirement, missing: "No direct example supplied" }],
      nextCheck: { command: "job-watch", input: { op: "report", id: input.watch } },
    },
    opportunity: { details: { motion: "job", materials: first.experience } },
  });
  expect(result.packet.interview[1].prompt).toContain("transfers");
  expect(result.packet.draft.letter).toContain(first.experience.fact);
  expect(result.packet.draft.letter).not.toMatch(/record:|@|example-applicant|https:|interviewed/u);
  const request = { ...input, reviewer: input.applicant, preview: result.preview };
  const reviewed = await application(w, product, request);
  expect(reviewed.acknowledged).toBe(true);
  expect(reviewed.packet).toEqual(result.packet);
  expect(await control.state()).toEqual(reads);
  expect(w.store.verify()).toEqual(before);
  const tables = w.tables(product);
  expect(tables.actions.list()).toEqual([]);
  expect(tables.contacts.list()).toEqual([]);
  expect(tables.results.list()).toEqual([]);
  expect(tables.opportunities.list()).toEqual([]);
  const proposal = reviewed.opportunity;
  if (!proposal) throw new Error("Expected a research proposal");
  expect(proposal.details).not.toHaveProperty("application");
  expect(proposal.details).not.toHaveProperty("interview");
  expect(w.run(product, "opportunity", proposal)).toMatchObject({ row: { stage: "research" }, review: { ready: false } });
  await expect(application(w, product, request)).rejects.toThrow(/exact current/);
  expect(await application(w, product, input)).toMatchObject({ existingId: proposal.id, opportunity: null });
  w.run(product, "opportunity", { ...proposal, details: { ...proposal.details,
    application: { source: "record:application-receipt", on: proposal.details.observedOn } } });
  await expect(application(w, product, input)).rejects.toThrow(/application history/);
  w.run(product, "opportunity", proposal);
  await expect(application(w, product, input)).rejects.toThrow(/application history/);
}, 60_000);

// spec/engine/index.md, "An excluded posting stays excluded and keeps its opening across revisions"
// spec/engine/index.md, "Story: Plan a launch"
it.each(["scoped", "legacy"])("retains the %s application when a Greenhouse posting moves to a new site", async kind => {
  const key = "seeker";
  const audiences = ["one", "two"].map(id => ({
    id, campaign: "pilot-" + id, audience: id, hypothesis: "Check writing roles", channels: ["research"], successMetric: "outcome",
  }));
  w.create({ brief: { ...rehearsal.create.brief, id: key, audiences } });
  for (const item of rehearsal.attest) w.run(key, "attest", item);
  await jobWatch(w, key, file(rehearsal.watch));
  const campaign = "pilot-one";
  const initial = await application(w, key, { ...input, campaign });
  const proposal = initial.opportunity;
  if (!proposal) throw new Error("Missing watched role");
  const { role, observedOn } = proposal.details;
  expect(role).toMatchObject({ provider: "greenhouse", id: "301", board: "example", region: "global" });
  const saved = kind === "legacy"
    ? Object.fromEntries(Object.entries(role).filter(([name]) => name !== "board" && name !== "region"))
    : { ...role, board: "EXAMPLE" };
  w.run(key, "opportunity", { ...proposal, id: "original", details: { ...proposal.details, role: saved,
    application: { source: "record:application-receipt", on: observedOn } } });
  const posting = "https://new.example/openings?gh_jid=301";
  const control = createEmulatorControlClient(server.origin);
  await control.armFault({ path: "/v1/boards/example/jobs", status: 200, body: {
    jobs: [{ id: 301, title: role.title, absolute_url: posting, location: { name: "Remote" },
      content: "Build tutorials & maintain code samples." }], meta: { total: 1 },
  } });
  const current = await jobWatch(w, key, scan);
  if (current.op !== "scan") throw new Error("Missing refreshed watch");
  const opening = current.employers[0].sources[0].openings[0];
  expect(opening).toMatchObject({ url: posting, applyUrl: posting, change: "changed" });
  const audit = w.store.verify();
  const reads = await control.state();
  expect(await jobWatch(w, key, { ...opening.select, campaign })).toMatchObject({ existingId: "original", opportunity: null });
  await expect(application(w, key, { ...input, posting, campaign })).rejects.toThrow(/application history/);
  await expect(application(w, key, { ...input, posting, campaign, reconcile: "original" })).rejects.toThrow(/application history/);
  await expect(application(w, key, { ...input, posting, campaign: "pilot-two", reconcile: "original" })).rejects.toThrow(/another campaign/);
  await expect(application(w, key, { ...input, posting, campaign: "pilot-two" })).rejects.toThrow(/another campaign/);
  expect(() => w.run(key, "opportunity", { ...proposal, campaign: "pilot-two", details: { ...proposal.details,
    role: { ...role, url: posting, applyUrl: posting, evidence: { ...role.evidence, source: posting } } } })).toThrow(/another campaign/);
  expect(w.store.verify()).toEqual(audit);
  expect(await control.state()).toEqual(reads);
}, 60_000);

async function rescanPosting(posting: string, title: string, deadline?: string) {
  const control = createEmulatorControlClient(server.origin);
  await control.armFault({ path: "/v1/boards/example/jobs", status: 200, body: {
    jobs: [{ id: 301, title, absolute_url: posting, location: { name: "Remote" },
      content: "Build tutorials & maintain code samples.", ...(deadline ? { application_deadline: deadline } : {}) }],
    meta: { total: 1 },
  } });
  const watch = await jobWatch(w, product, scan);
  if (watch.op !== "scan") throw new Error("Missing watch");
  const opening = watch.employers[0].sources[0].openings[0];
  expect(opening).toMatchObject({ url: posting, title });
  return opening;
}

// spec/engine/index.md, "A posting change is recorded on the same opening only after the applicant's review"
it("reconciles a moved research posting once after exact applicant review and preserves the saved evidence and history", async () => {
  const initial = (await application(w, product, input)).opportunity;
  if (!initial) throw new Error("Expected a research proposal");
  const { role, observedOn } = initial.details;
  const saved = { ...initial, id: "original", details: { ...initial.details, role: { ...role, board: "EXAMPLE", through: observedOn } } };
  w.run(product, "opportunity", saved);
  const posting = "https://new.example/openings?gh_jid=301";
  const title = "Senior Documentation Engineer";
  const opening = await rescanPosting(posting, title);
  const tables = w.tables(product);
  const control = createEmulatorControlClient(server.origin);
  const before = w.store.verify();
  const reads = await control.state();
  const normal = { ...input, posting };
  const request = { ...normal, reconcile: saved.id };
  expect(await jobWatch(w, product, opening.select)).toMatchObject({ existingId: saved.id, opportunity: null });
  await expect(application(w, product, normal)).rejects.toThrow(/reconcile/);
  await expect(application(w, product, { ...request, reconcile: "different" })).rejects.toThrow(/existing opportunity/);
  expect(() => w.run(product, "opportunity", { ...saved, details: { ...saved.details,
    role: { ...saved.details.role, applyUrl: posting } } })).toThrow(/separate opportunity/);
  const preview = await application(w, product, request);
  expect(preview).toMatchObject({ acknowledged: false, existingId: saved.id, opportunity: null,
    reconciliation: { previousRevision: 1, revision: 2, recorded: false, changed: ["title", "url", "applyUrl"],
      role: { title, posting, applyUrl: posting } } });
  expect(preview.reconciliation?.previousDigest).toMatch(/^[a-f0-9]{64}$/u);
  const confirm = { ...request, preview: preview.preview, reviewer: input.applicant };
  await expect(application(w, product, { ...confirm, reviewer: "other-applicant" })).rejects.toThrow(/exact current/);
  await expect(application(w, product, { ...confirm, matrix: [first, gap] })).rejects.toThrow(/exact current/);
  expect(w.store.verify()).toEqual(before);
  w.run(product, "opportunity", saved);
  const history = tables.qualifications.list();
  const revised = await application(w, product, request);
  expect(revised.preview).not.toBe(preview.preview);
  await expect(application(w, product, confirm)).rejects.toThrow(/exact current/);
  const reviewed = { ...confirm, preview: revised.preview };
  const result = await application(w, product, reviewed);
  expect(result).toMatchObject({ acknowledged: true, existingId: saved.id, opportunity: null,
    reconciliation: { id: saved.id, recorded: true, previousRevision: 2, revision: 3, stage: "research" } });
  const response = JSON.stringify([preview, result]);
  expect(response).not.toContain(input.posting);
  expect(response).not.toContain("record:");
  expect(response).not.toContain(first.experience.fact);
  const current = tables.opportunities.get(saved.id);
  expect(current).toMatchObject({ stage: "research", revision: 3, details: { materials: first.experience,
    role: { title, url: posting, applyUrl: posting, board: "example", through: observedOn, evidence: { source: posting } } } });
  expect(current.evidence).toContain(reviewed.preview);
  expect(tables.opportunities.list()).toEqual([current]);
  expect(tables.qualifications.list()).toHaveLength(3);
  expect(tables.qualifications.list()).toEqual(expect.arrayContaining([...history, current]));
  const after = w.store.verify();
  await expect(application(w, product, reviewed)).rejects.toThrow(/exact current/);
  await expect(application(w, product, request)).rejects.toThrow(/changed/);
  const fresh = await application(w, product, normal);
  expect(fresh.packet.draft.letter).toContain(title);
  expect(fresh).toMatchObject({ existingId: saved.id, opportunity: null, acknowledged: false });
  expect(await application(w, product, { ...normal, preview: fresh.preview, reviewer: input.applicant }))
    .toMatchObject({ acknowledged: true });
  expect(tables.contacts.list()).toEqual([]);
  expect(tables.actions.list()).toEqual([]);
  expect(tables.results.list()).toEqual([]);
  expect(w.store.verify()).toEqual(after);
  expect(await control.state()).toEqual(reads);
}, 60_000);

// spec/engine/index.md, "An excluded posting stays excluded and keeps its opening across revisions"
it("refuses an unbound legacy board, a URL from another board and a different applicant's replacement approval", async () => {
  const initial = (await application(w, product, input)).opportunity;
  if (!initial) throw new Error("Expected a research proposal");
  const { role } = initial.details;
  const request = { ...input, reconcile: initial.id };
  w.run(product, "opportunity", initial);
  await rescanPosting(input.posting, "Senior Documentation Engineer");
  const firstReview = await application(w, product, request);
  expect(firstReview.reconciliation?.changed).toEqual(["title"]);
  const applicant = "another-applicant";
  for (const item of rehearsal.attest) w.run(product, "attest", { ...item, reviewer: applicant });
  await expect(application(w, product, { ...request, applicant })).rejects.toThrow(/original applicant/);
  expect(w.tables(product).qualifications.list()).toHaveLength(1);
  for (const name of ["another-board", "unknown-board"]) {
    w.create({ brief: { ...rehearsal.create.brief, id: name } });
    for (const item of rehearsal.attest) w.run(name, "attest", item);
    await jobWatch(w, name, file(rehearsal.watch));
    const identity = name === "another-board" ? { ...role, board: "other" } :
      Object.fromEntries(Object.entries(role).filter(([key]) => key !== "board" && key !== "region"));
    w.run(name, "opportunity", { ...initial, details: { ...initial.details, role: { ...identity, title: "Former Engineer" } } });
    const before = w.store.verify();
    await expect(application(w, name, request)).rejects.toThrow(/identity|same board/);
    expect(w.store.verify()).toEqual(before);
  }
}, 60_000);

// spec/engine/index.md, "A board watch compares only complete readings"
it("rechecks deadline equality after selection and before applicant acknowledgement, even on the same day", async () => {
  w.run(product, "advance", { milliseconds: 1 });
  w.run(product, "advance", { milliseconds: day - w.now() % day + 9 * 3_600_000 });
  const duration = 3 * 3_600_000;
  const deadline = new Date(w.now() + duration).toISOString();
  const opening = await rescanPosting(input.posting, "Documentation Engineer", deadline);
  const review = { watches: [input.watch], roles: ["Documentation Engineer"], choose: opening.digest };
  w.run(product, "advance", { milliseconds: duration - 1 });
  expect(await roleReview(w, product, review)).toMatchObject({ application: { posting: input.posting },
    suggestions: [{ applicationDeadline: deadline }] });
  const result = await application(w, product, input);
  expect(result).toMatchObject({ packet: { role: { applicationDeadline: deadline } },
    opportunity: { details: { role: { applicationDeadline: deadline } } } });
  const reviewed = { ...input, preview: result.preview, reviewer: input.applicant };
  expect((await application(w, product, reviewed)).acknowledged).toBe(true);
  const pending = roleReview(w, product, review);
  const packet = application(w, product, reviewed);
  await Promise.resolve();
  w.run(product, "advance", { milliseconds: 1 });
  expect(new Date(w.now()).toISOString()).toBe(deadline);
  const before = w.store.verify();
  await expect(pending).rejects.toThrow(/current digest/);
  await expect(packet).rejects.toThrow(/active opening|deadline|current exact/);
  await expect(jobWatch(w, product, opening.select)).rejects.toThrow(/current exact/);
  await expect(application(w, product, input)).rejects.toThrow(/latest complete/);
  await expect(application(w, product, reviewed)).rejects.toThrow(/latest complete/);
  expect(await roleReview(w, product, { watches: [input.watch], roles: review.roles }))
    .toMatchObject({ application: null, suggestions: [], needsReview: [] });
  expect(w.store.verify()).toEqual(before);
}, 60_000);

// spec/engine/index.md, "A posting change is recorded on the same opening only after the applicant's review"
it("requires review when only a deadline changes and keeps the tighter cutoff after a later extension", async () => {
  w.run(product, "advance", { milliseconds: day - w.now() % day + 8 * 3_600_000 });
  await jobWatch(w, product, scan);
  const proposal = (await application(w, product, input)).opportunity;
  if (!proposal) throw new Error("Expected a proposal");
  w.run(product, "opportunity", proposal);
  const request = { ...input, reconcile: proposal.id };
  const title = proposal.details.role.title;
  for (const hours of [3, 2]) {
    const deadline = new Date(w.now() + hours * 3_600_000).toISOString();
    await rescanPosting(input.posting, title, deadline);
    await expect(application(w, product, input)).rejects.toThrow(/reconcile/);
    const check = await application(w, product, request);
    expect(check.reconciliation).toMatchObject({ changed: ["applicationDeadline"], recorded: false, role: { applicationDeadline: deadline } });
    await application(w, product, { ...request, preview: check.preview, reviewer: input.applicant });
    expect(w.tables(product).opportunities.get(proposal.id)).toMatchObject({
      ready: false, stage: "research", details: { role: { applicationDeadline: deadline } },
    });
  }
  const original = new Date(w.now() + 2 * 3_600_000).toISOString();
  await rescanPosting(input.posting, title, new Date(w.now() + 5 * 3_600_000).toISOString());
  const next = await application(w, product, input);
  expect(next.packet.role.applicationDeadline).toBe(original);
  await expect(application(w, product, request)).rejects.toThrow(/changed/);
  w.run(product, "advance", { milliseconds: 2 * 3_600_000 });
  await expect(application(w, product, input)).rejects.toThrow(/deadline/);
  expect(w.tables(product).qualifications.list()).toHaveLength(3);
}, 60_000);

// spec/engine/index.md, "A posting change is recorded on the same opening only after the applicant's review"
it("keeps a reconciled posting unqualified until a separate review even when new attestations arrive during preview", async () => {
  const proposal = (await application(w, product, input)).opportunity;
  if (!proposal) throw new Error("Expected a proposal");
  w.run(product, "opportunity", proposal);
  const posting = "https://new.example/openings?gh_jid=301";
  const opening = await rescanPosting(posting, "Senior Documentation Engineer");
  const request = { ...input, posting, reconcile: proposal.id };
  const check = await application(w, product, request);
  const observedOn = opening.observedAt.slice(0, 10);
  const title = [opening.title, opening.location, opening.department, "greenhouse", "301"].filter(Boolean).join(" · ");
  for (const claim of [opening.fact, title + " is open through " + observedOn + "."]) {
    w.run(product, "attest", { url: posting, claim, observedOn, reviewer: "Operator", note: "Read the new public opening." });
  }
  await application(w, product, { ...request, preview: check.preview, reviewer: input.applicant });
  const saved = w.tables(product).opportunities.get(proposal.id);
  expect(saved).toMatchObject({ ready: false, revision: 2 });
  expect(w.run(product, "opportunity", { ...proposal, details: saved.details })).toMatchObject({ row: { ready: true, revision: 3 } });
}, 60_000);

// spec/engine/index.md, "A posting change is recorded on the same opening only after the applicant's review"
it("never erases a saved deadline when the employer moves a role without restating its cutoff", async () => {
  w.run(product, "advance", { milliseconds: 1 });
  w.run(product, "advance", { milliseconds: day - w.now() % day + 9 * 3_600_000 });
  const deadline = new Date(w.now() + 60_000).toISOString();
  await rescanPosting(input.posting, "Documentation Engineer", deadline);
  const proposal = (await application(w, product, input)).opportunity;
  if (!proposal) throw new Error("Expected a proposal");
  w.run(product, "opportunity", proposal);
  const posting = "https://new.example/openings?gh_jid=301";
  await rescanPosting(posting, proposal.details.role.title);
  const request = { ...input, posting, reconcile: proposal.id };
  const review = await application(w, product, request);
  expect(review.reconciliation?.role.applicationDeadline).toBe(deadline);
  w.run(product, "advance", { milliseconds: 60_000 });
  const before = w.store.verify();
  await expect(application(w, product, { ...request, preview: review.preview, reviewer: input.applicant })).rejects.toThrow(/deadline/);
  const changed = { ...proposal.details.role, applicationDeadline: new Date(w.now() + day).toISOString() };
  expect(() => w.run(product, "opportunity", { ...proposal, details: { ...proposal.details, role: changed } })).toThrow(/separate opportunity/);
  expect(w.store.verify()).toEqual(before);
}, 60_000);

// spec/engine/index.md, "Story: Plan a launch"
// spec/engine/index.md, "An excluded posting stays excluded and keeps its opening across revisions"
it("binds applicant review and existing opportunities to the selected audience campaign", async () => {
  const key = "portfolios";
  const audiences = ["teams", "studios"].map(name => ({
    id: name, campaign: "pilot-" + name, audience: name, hypothesis: "Find suitable roles", channels: ["research"], successMetric: "outcome",
  }));
  w.create({ brief: { ...rehearsal.create.brief, id: key, audiences } });
  for (const item of rehearsal.attest) w.run(key, "attest", item);
  await jobWatch(w, key, file(rehearsal.watch));
  await expect(application(w, key, input)).rejects.toThrow(/campaign/);
  const chosen = { ...input, campaign: "pilot-teams" };
  const preview = await application(w, key, chosen);
  expect(preview).toMatchObject({ packet: { campaign: chosen.campaign }, opportunity: { campaign: chosen.campaign } });
  expect(preview.packet.draft.letter).not.toContain(chosen.campaign);
  const reviewed = { ...chosen, reviewer: input.applicant, preview: preview.preview };
  await expect(application(w, key, { ...reviewed, campaign: "pilot-studios" })).rejects.toThrow(/exact current/);
  const result = await application(w, key, reviewed);
  expect(result.acknowledged).toBe(true);
  if (!result.opportunity) throw new Error("Expected a research proposal");
  w.run(key, "opportunity", { ...result.opportunity, id: "manual" });
  expect(await application(w, key, chosen)).toMatchObject({ existingId: "manual", opportunity: null });
  await expect(application(w, key, { ...input, campaign: "pilot-studios" })).rejects.toThrow(/another campaign/);
  const { title, url } = result.opportunity.details.role;
  const before = w.store.verify();
  expect(() => w.run(key, "opportunity", { id: "manual-alias", campaign: "pilot-studios",
    details: { motion: "job", role: { title, url, open: true } }, evidence: "Reviewed the posting URL" })).toThrow(/another campaign/);
  expect(await application(w, key, chosen)).toMatchObject({ existingId: "manual", opportunity: null });
  expect(w.store.verify()).toEqual(before);
}, 60_000);

it("keeps a gap explicit and declines unsourced, mismatched, protected or personally identifying claims", async () => {
  const withGap = { ...input, matrix: [first, gap] };
  const result = await application(w, product, withGap);
  expect(result.packet.gaps).toEqual([{ requirement: second.requirement, missing: "No example supplied" }]);
  expect(result.packet.draft.experienceLines).toEqual([first.experience.fact]);
  for (const change of [
    { matrix: [gap] }, { matrix: [first, first] }, { matrix: [{ ...first, requirement: "Documentation Engineer" }] },
    { matrix: [{ ...first, topic: "samples" }] }, { matrix: [{ ...first, requirement: "Invent a new credential" }] },
    { matrix: [{ ...first, experience: { ...first.experience, fact: "I earned a certificate for these tutorials." } }] },
    { matrix: [{ ...first, experience: { ...first.experience, source: "https://portfolio.example/work" } }] },
    { applicant: "another-person" }, { send: true }, { reviewer: input.applicant }, { posting: "https://other.example/jobs/301" },
  ]) await expect(application(w, product, { ...input, ...change })).rejects.toThrow();
  for (const fact of ["I wrote tutorials when I was 35 years old.", "I publish tutorials at private@example.test.",
    "I wrote tutorials. Call me on 6123 4567.", "I wrote tutorials. Call me on ６１２３-４５６７.",
    "I wrote tutorials. My family status is private.", "I wrote tutorials about my national origin.",
    "I wrote tutorials. See record:private-source.", "I wrote tutorials. Reach me (at) work."]) {
    w.run(product, "attest", { ...rehearsal.attest[0], claim: fact });
    const audit = w.store.verify();
    await expect(application(w, product, { ...input, matrix: [{ ...first, experience: { ...first.experience, fact } }] }))
      .rejects.toThrow(/personal attributes/);
    expect(w.store.verify()).toEqual(audit);
  }
  w.run(product, "attest", { ...rehearsal.attest[0], reviewer: "someone-else" });
  await expect(application(w, product, input)).rejects.toThrow(/attestation/);
}, 60_000);

// spec/engine/index.md, "An excluded posting stays excluded and keeps its opening across revisions"
it("accepts provider identifiers and gh_jid but withholds private posting and application URLs before selection", async () => {
  const control = createEmulatorControlClient(server.origin);
  const uuid = "12345678-b3b5-4889-a8f9-123456789012";
  const title = "Documentation Engineer";
  const duty = "Build tutorials & maintain code samples.";
  for (const provider of ["greenhouse", "ashby", "lever"]) {
    const greenhouse = provider === "greenhouse";
    const lever = provider === "lever";
    const posting = greenhouse ? "https://careers.example/openings?gh_jid=80123456" :
      (lever ? "https://jobs.lever.co/example/" : "https://jobs.ashbyhq.com/example/") + uuid;
    const applyUrl = greenhouse ? posting : posting + (lever ? "/apply" : "/application");
    const path = greenhouse ? "/v1/boards/example/jobs" : lever ? "/v0/postings/example" : "/posting-api/job-board/example";
    const watch = "routes-" + provider;
    const list = { op: "scan", id: watch, boards: [{ provider, board: "example", employer: "Studio" }], roles: [title] };
    const arm = (unsafe: boolean) => {
      const link = applyUrl + (unsafe ? "?sig=private-proof&k=private-value" : "");
      const row = greenhouse ? { id: 80123456, title, content: duty,
        absolute_url: unsafe ? "https://careers.example/%74oken/80123456" : posting } :
        lever ? { id: uuid, text: title, descriptionPlain: duty, hostedUrl: posting, applyUrl: link } :
        { title, descriptionPlain: duty, isListed: true, jobUrl: posting, applyUrl: link };
      return control.armFault({ path, status: 200, body: lever ? [row] : { jobs: [row], meta: { total: 1 } } });
    };
    await arm(false);
    const good = await jobWatch(w, product, list);
    if (good.op !== "scan") throw new Error("Missing board report");
    const [opening] = good.employers[0].sources[0].openings;
    const packet = { ...input, watch, posting };
    expect(await application(w, product, packet)).toMatchObject({ packet: { role: { posting, applyUrl } } });
    await arm(true);
    const held = await jobWatch(w, product, list);
    expect(held).toMatchObject({ changes: [], summary: { current: 1, openings: 0, closed: 0, removed: 0 },
      employers: [{ sources: [{ last: { withheld: 1 } }] }] });
    const audit = w.store.verify();
    await expect(jobWatch(w, product, opening.select)).rejects.toThrow(/current exact/);
    await expect(application(w, product, packet)).rejects.toThrow(/latest complete/);
    expect(w.store.verify()).toEqual(audit);
    expect(JSON.stringify([held, w.store.db.prepare("SELECT data FROM events").all()]))
      .not.toMatch(/%74oken|private-proof|private-value/u);
  }
}, 60_000);

it("invalidates review on an evidence edit, new scan, changed selection or different reviewer", async () => {
  const result = await application(w, product, input);
  const request = { ...input, preview: result.preview, reviewer: input.applicant };
  await expect(application(w, product, { ...request, reviewer: "another-person" })).rejects.toThrow(/applicant/);
  await expect(application(w, product, { ...request, matrix: [first, gap] })).rejects.toThrow(/exact current/);
  w.run(product, "attest", { ...rehearsal.attest[0], note: "Checked the revised example" });
  await expect(application(w, product, request)).rejects.toThrow(/exact current/);
  const revised = await application(w, product, input);
  await jobWatch(w, product, scan);
  await expect(application(w, product, { ...request, preview: revised.preview })).rejects.toThrow(/exact current/);
  const amendment = { brief: { ...rehearsal.create.brief, goals: ["Revise the portfolio"] }, reason: "Change the brief" };
  const { preview } = S.decodeUnknownSync(S.Struct({ preview: S.String }))(w.run(product, "brief-review", amendment));
  w.run(product, "brief-review", { ...amendment, preview, reviewer: input.applicant });
  await expect(application(w, product, input)).rejects.toThrow(/revised product/);
}, 60_000);

it("withholds an older application and exact role when another watch sees a closure outside its role filter", async () => {
  const control = createEmulatorControlClient(server.origin);
  const proposal = await application(w, product, input);
  const report = { op: "report", id: input.watch };
  const prior = await jobWatch(w, product, report);
  if (prior.op !== "report") throw new Error("Missing watch");
  const original = prior.employers.flatMap(group => group.sources.flatMap(source => source.openings))
    .find(role => role.url === input.posting);
  if (!original) throw new Error("Missing initial role");
  const independent = { op: "scan", id: "different-criteria", roles: ["Designer"],
    boards: [{ provider: "greenhouse", board: "example", employer: "Separate editorial label" }] };
  await jobWatch(w, product, independent);
  expect((await application(w, product, input)).preview).toBe(proposal.preview);
  await control.armFault({ path: "/v1/boards/example/jobs", status: 200, body: {
    jobs: [{ id: 301, title: original.title, absolute_url: input.posting, status: "closed" }], meta: { total: 1 },
  } });
  expect(await jobWatch(w, product, independent)).toMatchObject({ summary: { current: 1, openings: 0 } });
  const audit = w.store.verify();
  const reads = await control.state();
  await expect(jobWatch(w, product, original.select)).rejects.toThrow(/current exact/);
  await expect(application(w, product, input)).rejects.toThrow(/latest complete/);
  await expect(application(w, product, { ...input, preview: proposal.preview, reviewer: input.applicant })).rejects.toThrow(/latest complete/);
  expect(await jobWatch(w, product, report)).toMatchObject({ revision: prior.revision, eventCount: prior.eventCount,
    summary: { closed: 0, removed: 0 } });
  expect(w.store.verify()).toEqual(audit);
  expect(await control.state()).toEqual(reads);
}, 60_000);

it("refuses incomplete, closed and stale watched roles without a new fetch", async () => {
  const control = createEmulatorControlClient(server.origin);
  await jobWatch(w, product, { ...scan, limit: 1 });
  await expect(application(w, product, input)).rejects.toThrow(/latest complete/);
  await control.armFault({ path: "/v1/boards/example/jobs", status: 200, body: {
    jobs: [{ id: 301, title: "Documentation Engineer", absolute_url: input.posting, status: "closed" }], meta: { total: 1 },
  } });
  await jobWatch(w, product, scan);
  await expect(application(w, product, input)).rejects.toThrow(/latest complete/);
  await jobWatch(w, product, scan);
  expect((await application(w, product, input)).acknowledged).toBe(false);
  w.run(product, "advance", { milliseconds: day });
  const before = await control.state();
  await expect(application(w, product, input)).rejects.toThrow(/latest complete/);
  expect(await control.state()).toEqual(before);
}, 60_000);

// spec/engine/index.md, "Story: Freeze and isolate products"
it("refuses recruiting, another product's attestations, paused briefs and a workspace freeze", async () => {
  const role = rehearsal.create.brief;
  w.create({ brief: { ...role, id: "agency", motion: "recruit" } });
  await expect(application(w, "agency", input)).rejects.toThrow(/job-seeker/);
  w.create({ brief: { ...role, id: "other" } });
  await jobWatch(w, "other", file(rehearsal.watch));
  await expect(application(w, "other", input)).rejects.toThrow(/attestation/);
  w.run(product, "pause", { reason: "Recheck the portfolio" });
  await expect(application(w, product, input)).rejects.toThrow(/active/);
  w.run(product, "resume", { reason: "Reviewed" });
  w.run(product, "lockdown", { reviewer: input.applicant, reason: "Hold all work" });
  await expect(application(w, product, input)).rejects.toThrow(/active/);
}, 60_000);
