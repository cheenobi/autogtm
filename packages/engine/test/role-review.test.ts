// spec/engine/index.md, "Story: Discover open roles on a public job board"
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

const file = (path: string) => {
  const value: unknown = JSON.parse(readFileSync(new URL("../../../" + path, import.meta.url), "utf8"));
  return S.decodeUnknownSync(S.JsonObject)(value);
};
const { rehearsal } = S.decodeUnknownSync(S.Struct({
  rehearsal: S.Struct({ create: S.Struct({ brief }), attest: S.Array(S.JsonObject), watch: S.String, application: S.String }),
}))(file("resources/application.json"));
const query = file("examples/motions/role-review.json");
const several = file("examples/motions/role-review-boards.json");
const product = rehearsal.create.brief.id;
const board = { employer: "Example Studio", provider: "greenhouse", board: "example" };
const scan = { op: "scan", id: "writing", boards: [board], roles: ["Engineer"] };
const path = "/v1/boards/example/jobs";
const posting = "https://careers.example/jobs/301";
const job = { id: 301, title: "Documentation Engineer", absolute_url: posting };
const original = process.env.BOARDS_BASE_URL;
let w: Workspace;
let server: Awaited<ReturnType<typeof startBoardsEmulator>>;

beforeEach(async () => {
  server = await startBoardsEmulator();
  process.env.BOARDS_BASE_URL = server.origin;
  w = new Workspace(":memory:");
  w.create(rehearsal.create);
  await jobWatch(w, product, file(rehearsal.watch));
});

afterEach(async () => {
  if (original === undefined) delete process.env.BOARDS_BASE_URL;
  else process.env.BOARDS_BASE_URL = original;
  w.close();
  await server.close();
});

// spec/engine/index.md, "Story: Qualify a job, recruiting mandate or compute deal"
it("quotes the saved description, waits for a choice and passes only its identifiers to application", async () => {
  const control = createEmulatorControlClient(server.origin);
  for (const item of rehearsal.attest) w.run(product, "attest", item);
  const audit = w.store.verify();
  const reads = await control.state();
  const result = await roleReview(w, product, query);
  expect(result.application).toBeNull();
  expect(result.boards.map(row => row.provider)).toEqual(["greenhouse", "lever", "ashby"]);
  expect(result.suggestions).toHaveLength(1);
  const [role] = result.suggestions;
  const excerpt = "Build tutorials & maintain code samples.";
  expect(role).toMatchObject({
    watch: "engineering", revision: 1, posting, employerLabel: "Example Studio",
    checks: [
      { preference: "role", field: "title", status: "matched", excerpt: job.title },
      { preference: "skill", requested: ["tutorials"], field: "description", status: "matched", excerpt },
      { preference: "skill", requested: ["code samples"], field: "description", status: "matched", excerpt },
      { preference: "workplace", field: "location", status: "matched", excerpt: "Remote" },
    ],
  });
  expect(result.needsReview.map(row => row.title)).toEqual(["Test Infrastructure Engineer", "Release Manager"]);
  expect(result.needsReview[0].checks[1]).toMatchObject({ requested: ["tutorials"], status: "unknown", excerpt: null });
  expect(JSON.stringify(result)).not.toMatch(/record:|example-applicant|I wrote|"score"|"candidate"|"applyUrl"|"fact"/u);
  const picked = await roleReview(w, product, { ...query, choose: role.digest });
  expect(picked.application).toEqual({ watch: "engineering", posting });
  expect(picked.suggestions[0].descriptionExcerpt).toBe(excerpt);
  const alternate = result.needsReview[1];
  expect((await roleReview(w, product, { ...query, choose: alternate.digest })).application)
    .toEqual({ watch: "engineering", posting: "https://jobs.ashbyhq.com/example/release" });
  const { applicant, matrix } = file(rehearsal.application);
  const prepared = await application(w, product, { ...picked.application, applicant, matrix });
  expect(prepared).toMatchObject({ op: "preview", acknowledged: false, packet: { role: { posting, digest: role.digest } } });
  expect(await control.state()).toEqual(reads);
  expect(w.store.verify()).toEqual(audit);
  expect(w.tables(product).opportunities.list()).toEqual([]);
  expect(w.tables(product).contacts.list()).toEqual([]);
  expect(w.tables(product).actions.list()).toEqual([]);
}, 60_000);

// spec/engine/index.md, "Keep the same watched posting private across revisions"
// spec/engine/index.md, "Story: Qualify a job, recruiting mandate or compute deal"
it("retains a late Ashby duty across private paragraphs for review and an unsubmitted application", async () => {
  const control = createEmulatorControlClient(server.origin);
  for (const item of rehearsal.attest) w.run(product, "attest", item);
  const jobUrl = "https://jobs.ashbyhq.com/example/docs";
  const duty = "Build tutorials & maintain code samples.";
  const descriptionPlain = [
    "Our team has many offices worldwide. ".repeat(36), "What you’ll do",
    "Build a package for private@example.test.", "Use the access key opaque-fixture.",
    "Write to 123 Main Street for details.", duty, "Build an exercise with job\u0001hidden data.",
    "Use a link at https://site.example/apply.", "Applicants of every gender are welcome.",
    "Contact 6123 4567 for details.", "Read the privacy notice for candidate rights.",
  ].join("\n\n");
  const sample = { jobUrl, applyUrl: jobUrl + "/application", isListed: true, title: job.title, descriptionPlain };
  const selected = { ...scan, boards: [{ ...board, provider: "ashby" }], skills: ["tutorials", "code samples"] };
  const arm = (descriptionHtml: string) => control.armFault({ path: "/posting-api/job-board/example",
    status: 200, body: { jobs: [{ ...sample, descriptionHtml }] } });
  await arm("<p>Contact another@example.test.</p>");
  const watched = await jobWatch(w, product, selected);
  if (watched.op !== "scan") throw new Error("Missing board scan");
  const [opening] = watched.employers[0].sources[0].openings;
  expect(opening.fact).toBe(job.title + " · " + duty);
  expect(opening.signals.skills).toEqual(selected.skills);
  const reads = await control.state();
  const review = await roleReview(w, product, { watches: [scan.id], roles: ["Engineer"],
    skills: selected.skills, choose: opening.digest });
  expect(review.suggestions[0].descriptionExcerpt).toBe(duty);
  expect(review.application).toEqual({ watch: scan.id, posting: jobUrl });
  const { applicant, matrix } = file(rehearsal.application);
  const result = await application(w, product, { ...review.application, applicant, matrix });
  expect(result).toMatchObject({ op: "preview", acknowledged: false });
  expect(result.packet.draft.letter).toContain("Build tutorials");
  expect(await control.state()).toEqual(reads);
  await arm("<p>Contract only. Contact withheld@example.test.</p>");
  const excluded = await jobWatch(w, product, { ...selected, id: "filtered", exclude: ["contract"] });
  expect(excluded).toMatchObject({ summary: { current: 1, openings: 0 } });
  const stored = w.store.db.prepare("SELECT data FROM documents").all();
  expect(JSON.stringify([watched, review, result, excluded, stored])).not.toMatch(
    /opaque-fixture|private@|another@|withheld@|Main Street|6123|gender|site\.example|candidate rights|worldwide|hidden data|<p>|Contract only/u);
  expect(w.tables(product).opportunities.list()).toEqual([]);
}, 60_000);

// spec/engine/index.md, "Keep the same watched posting private across revisions"
it("keeps only literal HTML duties and refuses negated, heading-only or cross-sentence claims", async () => {
  const control = createEmulatorControlClient(server.origin);
  for (const item of rehearsal.attest) w.run(product, "attest", item);
  const content = [
    "<p>Build <strong>tutorials</strong> &amp; maintain code samples.</p>",
    "<p>Use Java. No Java required.</p><p>Experience with tutorials is not required.</p>",
    "<script>Build malicious examples.</script><p>Write <a href='mailto:x@example.test'>private letters</a>.</p>",
    "<p>Use tools with an embedded &#64; handle.</p><p>Use private details and a secret credential.</p>",
  ].join("");
  const arm = () => control.armFault({ path, status: 200, body: {
    jobs: [{ ...job, content, departments: [{ name: "Kotlin" }] }], meta: { total: 1 },
  } });
  await arm();
  const watched = await jobWatch(w, product, scan);
  if (watched.op !== "scan") throw new Error("Missing observation");
  const [opening] = watched.employers[0].sources[0].openings;
  expect(opening.fact).toContain("Build tutorials & maintain code samples.");
  expect(opening.fact).not.toMatch(/[<>\p{Cc}\p{Cf}]|malicious|private letters|embedded|credential|mailto|handle/u);
  const input = { watches: [scan.id], roles: [job.title], skills: ["Documentation", "Kotlin", "Java", "tutorials", "code samples"] };
  const reviewed = await roleReview(w, product, input);
  expect(reviewed.suggestions).toEqual([]);
  const checks = reviewed.needsReview[0].checks;
  expect(checks.map(item => item.status)).toEqual(["matched", "unknown", "unknown", "unknown", "unknown", "matched"]);
  expect(checks[3].excerpt).toBe("No Java required.");
  const applicationInput = { ...file(rehearsal.application), watch: scan.id };
  await expect(application(w, product, applicationInput)).rejects.toThrow(/attestation|requirement/);
  for (const [index, skill] of ["Documentation", "Kotlin", "Java", "tutorials", "samples Use"].entries()) {
    await arm();
    const filtered = await jobWatch(w, product, { ...scan, id: "watch-" + index, skills: [skill] });
    expect(filtered).toMatchObject({ summary: { current: 1, openings: 0 } });
  }
  const stored = w.store.db.prepare("SELECT data FROM documents").all();
  expect(JSON.stringify(stored)).not.toMatch(/malicious|private letters|embedded|credential|mailto|<strong>|<script>/u);
}, 60_000);

// spec/engine/index.md, "Keep the same watched posting private across revisions"
it("keeps contractions, examples and alternatives with their context through review and application", async () => {
  const control = createEmulatorControlClient(server.origin);
  for (const item of rehearsal.attest) w.run(product, "attest", item);
  const example = "We don't expect experience with every language, e.g. Kotlin, Swift, Go or Rust.";
  const lines = [example, "Use Python instead of Java.", "You wouldn't write Ruby here.", "Use C++ rather than Scala.",
    "You shouldn’t use Perl here.", "We haven't required Dart in this role.", "You didn't need Lua before.",
    "This role hasn't used Erlang.", "We do not require other tools, incl. Bazel and its plugins.",
    "Build tutorials &amp; maintain code samples."];
  const content = "<h3>Requirements</h3>" + lines.map(line => "<p>" + line + "</p>").join("");
  await control.armFault({ path, status: 200, body: { jobs: [{ ...job, content }], meta: { total: 1 } } });
  await jobWatch(w, product, scan);
  const uncertain = ["Kotlin", "Java", "Ruby", "Scala", "Perl", "Dart", "Lua", "Erlang", "Bazel"];
  const result = await roleReview(w, product, { watches: [scan.id], roles: [job.title], skills: [...uncertain, "tutorials"] });
  const checks = result.needsReview[0].checks;
  expect(checks[1]).toMatchObject({ status: "unknown", excerpt: example });
  expect(checks.slice(1, -1).every(item => item.status === "unknown" && !!item.excerpt)).toBe(true);
  expect(checks.at(-1)).toMatchObject({ status: "matched", excerpt: "Build tutorials & maintain code samples." });
  const packet = { ...file(rehearsal.application), watch: scan.id };
  expect(await application(w, product, packet)).toMatchObject({ op: "preview" });
  const { matrix } = file(rehearsal.application);
  if (!Array.isArray(matrix)) throw new Error("Missing fixture requirements");
  for (const requirement of ["Kotlin, Swift, Go or Rust.", "Java", "Ruby", "Scala"]) {
    await expect(application(w, product, { ...packet, matrix: [matrix[0], { kind: "gap", requirement }] }))
      .rejects.toThrow(/exact requirement/);
  }
}, 60_000);

// spec/engine/index.md, "Keep the same watched posting private across revisions"
it("keeps optional lists out of watched skills and resumes at explicit requirements", async () => {
  const control = createEmulatorControlClient(server.origin);
  const headings = ["Optional skills", "Not required but helpful", "Nice to haves:", "Nice-to-have:",
    "Bonus points:", "Preferred qualifications", "A plus", "Nice-to-have skills"];
  const content = headings.map(label => "<h3>Requirements</h3><ul><li>Experience with Go</li></ul><h3>" + label +
    "</h3><ul><li>Experience with Kotlin coroutines</li></ul>").join("") +
    "<h3>Responsibilities</h3><p>Build tutorials &amp; maintain code samples.</p>";
  const arm = () => control.armFault({ path, status: 200, body: { jobs: [{ ...job, content }], meta: { total: 1 } } });
  await arm();
  await jobWatch(w, product, scan);
  const result = await roleReview(w, product, { watches: [scan.id], roles: ["Engineer"], skills: ["Go", "Kotlin", "tutorials"] });
  expect(result.needsReview[0].checks.slice(1)).toMatchObject([
    { status: "matched", excerpt: "Experience with Go" }, { status: "unknown", excerpt: null }, { status: "matched" },
  ]);
  await arm();
  const filtered = await jobWatch(w, product, { ...scan, id: "optional-only", skills: ["Kotlin"] });
  expect(filtered).toMatchObject({ summary: { current: 1, openings: 0 } });
  expect(JSON.stringify(w.store.db.prepare("SELECT data FROM events").all())).not.toContain("Kotlin coroutines");
}, 60_000);

it("separates board regions and checks location independently of remote work", async () => {
  await jobWatch(w, product, file("examples/motions/watch-eu.json"));
  const result = await roleReview(w, product, several);
  expect(result.suggestions).toHaveLength(1);
  const [eu] = result.suggestions;
  expect(eu).toMatchObject({ watch: "engineering-eu", region: "eu", posting: "https://jobs.eu.lever.co/example/role-27" });
  expect(eu.checks).toContainEqual({ preference: "location", requested: ["DE"], field: "country", status: "matched", excerpt: "DE" });
  expect(eu.checks[1].excerpt).toBe("Maintain a browser test suite and diagnose build failures.");
  expect(result.needsReview).toHaveLength(1);
  expect(result.needsReview[0]).toMatchObject({ country: "US", workplace: "remote" });
  expect(result.needsReview[0].checks[3]).toMatchObject({ status: "unknown", excerpt: null });
  const other = await roleReview(w, product, { ...several, locations: ["Germany"], workplaces: ["hybrid"] });
  expect(other.suggestions).toEqual([]);
  expect(other.needsReview).toHaveLength(2);
  for (const row of other.needsReview) {
    expect(row.checks.slice(-2).map(check => check.status)).toEqual(["unknown", "unmet"]);
    expect(row.checks.at(-1)?.excerpt).toBe("remote");
  }
  const remote = await roleReview(w, product, { ...query, roles: [job.title], locations: ["Remote"] });
  expect(remote.suggestions).toEqual([]);
  expect(remote.needsReview[0].checks.at(-2)).toMatchObject({ preference: "location", status: "unknown" });
}, 60_000);

it("never revives an older match through an overlapping watch after a partial read or closure", async () => {
  await jobWatch(w, product, scan);
  const input = { watches: ["engineering", "writing"], roles: [job.title, "Release Manager"] };
  const initial = await roleReview(w, product, input);
  expect(initial.suggestions.map(row => row.title)).toEqual([job.title, "Release Manager"]);
  const choose = initial.suggestions[0].digest;
  const selected = { ...input, watches: ["engineering"] };
  expect((await roleReview(w, product, selected)).suggestions.map(row => row.title)).toEqual([job.title, "Release Manager"]);
  const refresh = { op: "scan", id: scan.id };
  await jobWatch(w, product, { ...refresh, limit: 1 });
  const held = await roleReview(w, product, input);
  expect(held.boards.map(row => row.status)).toEqual(["superseded", "current", "current", "held"]);
  expect(held.suggestions.map(row => row.title)).toEqual(["Release Manager"]);
  expect(held.needsReview).toEqual([]);
  expect((await roleReview(w, product, selected)).suggestions.map(row => row.title)).toEqual(["Release Manager"]);
  await expect(roleReview(w, product, { ...selected, choose })).rejects.toThrow(/current digest/);
  await expect(roleReview(w, product, { ...input, choose })).rejects.toThrow(/current digest/);
  const control = createEmulatorControlClient(server.origin);
  await control.armFault({ path, status: 200, body: { jobs: [{ ...job, status: "closed" }], meta: { total: 1 } } });
  await jobWatch(w, product, refresh);
  const closed = await roleReview(w, product, { ...input, watches: ["writing", "engineering"] });
  expect(closed.suggestions.map(row => row.title)).toEqual(["Release Manager"]);
  expect(closed.needsReview).toEqual([]);
  const onlyOlder = await roleReview(w, product, selected);
  expect(onlyOlder.suggestions.map(row => row.title)).toEqual(["Release Manager"]);
  expect(onlyOlder.boards.map(row => row.status)).toEqual(["superseded", "current", "current"]);
  expect(onlyOlder.boards.every(row => row.watch === "engineering")).toBe(true);
  await expect(roleReview(w, product, { ...selected, choose })).rejects.toThrow(/current digest/);
  await jobWatch(w, product, { op: "scan", id: "engineering" });
  await expect(roleReview(w, product, { ...query, choose })).rejects.toThrow(/current digest/);
  w.run(product, "advance", { milliseconds: day });
  const reads = await control.state();
  const stale = await roleReview(w, product, input);
  expect(stale.boards.every(row => row.status === "stale")).toBe(true);
  expect(stale).toMatchObject({ suggestions: [], needsReview: [], application: null });
  expect(await control.state()).toEqual(reads);
}, 60_000);

it("keeps title, department, partial words and missing descriptions out of skill evidence", async () => {
  const control = createEmulatorControlClient(server.origin);
  const jobs = [
    { ...job, departments: [{ name: "Kotlin" }], location: { name: "Not remote" }, content: "Use C++ and TypeScript. No Java required." },
    { ...job, id: 302, absolute_url: "https://careers.example/jobs/302", content: "Contact private@example.test." },
    { ...job, id: 304, absolute_url: "https://careers.example/%74oken/304", content: "Use C++." },
  ];
  await control.armFault({ path, status: 200, body: { jobs, meta: { total: jobs.length } } });
  const watched = await jobWatch(w, product, scan);
  expect(watched).toMatchObject({ summary: { current: 1, openings: 2 },
    employers: [{ sources: [{ last: { withheld: 1 } }] }] });
  expect(JSON.stringify([watched, w.store.db.prepare("SELECT data FROM events").all()])).not.toContain("%74oken");
  await expect(application(w, product, { ...file(rehearsal.application), watch: scan.id, posting: jobs[2].absolute_url }))
    .rejects.toThrow(/latest complete/);
  const input = { watches: [scan.id], roles: ["engineer"], skills: ["C++", "Documentation", "Kotlin", "Script", "Java"], workplaces: ["remote"] };
  const result = await roleReview(w, product, input);
  expect(result.suggestions).toEqual([]);
  expect(result.needsReview).toHaveLength(2);
  const [first, withheld] = result.needsReview;
  expect(first.checks.map(item => item.status)).toEqual(["matched", "matched", "unknown", "unknown", "unknown", "unknown", "unknown"]);
  expect(first.checks[1].excerpt).toBe("Use C++ and TypeScript.");
  expect(first.checks[5]).toMatchObject({ status: "unknown", excerpt: "No Java required." });
  expect(JSON.stringify(result)).not.toMatch(/private@|%74oken/u);
  expect(withheld.described).toBe(false);
  await expect(roleReview(w, product, { ...input, choose: withheld.digest })).rejects.toThrow(/description/);
  expect(await roleReview(w, product, { ...input, roles: ["Engineering"] })).toMatchObject({ suggestions: [], needsReview: [] });
}, 60_000);

it("withholds ambiguous URLs and refuses pasted data, protected criteria, duplicate watches and unrecognized choices", async () => {
  await jobWatch(w, product, { ...scan, boards: [board, { ...board, board: "open" }] });
  const result = await roleReview(w, product, { ...query, watches: [scan.id] });
  expect(result).toMatchObject({ suggestions: [], needsReview: [], application: null });
  const before = w.store.verify();
  for (const change of [
    { watches: [] }, { watches: ["engineering", "engineering"] }, { watches: ["missing"] },
    { roles: [] }, { roles: ["*"] }, { roles: ["Engineer", "engineer"] }, { locations: ["citizenship"] },
    { skills: ["35 years old"] }, { roles: ["Ｆｅｍａｌｅ Engineer"] }, { locations: ["white only"] }, { skills: ["private@example.test"] },
    { workplaces: ["anywhere"] }, { applicant: "alias" }, { jobs: [job] }, { posting }, { op: "scan" },
    { choose: "f".repeat(64) }, { send: true }, { out: "roles.json" },
  ]) await expect(roleReview(w, product, { ...query, ...change })).rejects.toThrow();
  expect(w.store.verify()).toEqual(before);
}, 60_000);

// spec/engine/index.md, "Story: Freeze operations and separate product accounts"
it("refuses recruiting, cross-product watches, a pause during review and a workspace freeze", async () => {
  w.create({ brief: { ...rehearsal.create.brief, id: "agency", motion: "recruit" } });
  await expect(roleReview(w, "agency", query)).rejects.toThrow(/job-seeker/);
  w.create({ brief: { ...rehearsal.create.brief, id: "other" } });
  await expect(roleReview(w, "other", query)).rejects.toThrow(/Scan this watch first/);
  const pending = roleReview(w, product, query);
  w.run(product, "pause", { reason: "Recheck scope" });
  await expect(pending).rejects.toThrow(/changed/);
  await expect(roleReview(w, product, query)).rejects.toThrow(/active/);
  w.run(product, "resume", { reason: "Reviewed" });
  w.run(product, "lockdown", { reviewer: "operator", reason: "Stop all work" });
  await expect(roleReview(w, product, query)).rejects.toThrow(/active/);
}, 60_000);
