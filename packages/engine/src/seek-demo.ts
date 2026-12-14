// spec/engine/index.md, "Story: Find open roles"
// spec/engine/index.md, "Story: Qualify a deal"
// spec/engine/index.md, "Story: Rehearse the plan offline"
// spec/engine/index.md, "A job search rehearsal previews one match without activity"
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { Schema as S } from "effect";
import { jobRehearsal } from "../gen/engine.ts";
import { application } from "./application.ts";
import { dashboard } from "./demo.ts";
import { Workspace } from "./engine.ts";
import { jobWatch } from "./job-watch.ts";
import { parse, requireThat } from "./ledger.ts";
import { brief, id } from "./records.ts";
import { roleReview } from "./role-review.ts";
import { opportunityDetails } from "./vertical.ts";

const fixture = S.decodeUnknownSync(S.Struct({
  rehearsal: S.Struct({
    create: S.Struct({ brief }), attest: S.Array(S.JsonObject),
    watch: S.Literal("examples/motions/watch.json"), review: S.Literal("examples/motions/role-review.json"),
    application: S.Literal("examples/motions/application.json"),
  }),
  gap: S.Struct({ kind: S.Literal("gap"), requirement: S.String }),
}));
const exercise = S.Struct({
  watch: id, posting: S.Literal("https://careers.example/jobs/301"), applicant: S.Literal("example-applicant"),
  matrix: S.Array(S.JsonObject),
});

function read(path: string) {
  return parse(S.JsonObject, JSON.parse(readFileSync(new URL("../../../" + path, import.meta.url), "utf8")));
}

function write(file: string, value: unknown) {
  writeFileSync(file, JSON.stringify(value, null, 2) + "\n", { flag: "wx", mode: 0o600 });
  return file;
}

async function practice(db: string) {
  const { rehearsal, gap } = fixture(read("resources/application.json"));
  const product = rehearsal.create.brief.id;
  const sample = parse(exercise, read(rehearsal.application));
  const query = read(rehearsal.review);
  const w = new Workspace(db, true);
  try {
    w.create(rehearsal.create);
    for (const row of rehearsal.attest) w.run(product, "attest", row);
    const scan = await jobWatch(w, product, read(rehearsal.watch));
    requireThat(scan.op === "scan" && scan.simulated, "Expected a simulated board watch");
    w.run(product, "advance", { milliseconds: 0 });
    const review = await roleReview(w, product, query);
    const chosen = review.suggestions.find(row => row.watch === sample.watch && row.posting === sample.posting);
    requireThat(chosen && !review.application, "Review the sample posting before selecting it");
    const picked = await roleReview(w, product, { ...query, choose: chosen.digest });
    requireThat(picked.application?.watch === sample.watch && picked.application.posting === sample.posting,
      "The selected example no longer matches the posting");
    const input = { ...sample, ...picked.application };
    const alternate = { ...input, matrix: input.matrix.map(row => row.requirement === gap.requirement ? gap : row) };
    const first = await application(w, product, input);
    requireThat(first.op === "preview" && first.opportunity, "Expected a new research opportunity");
    w.run(product, "opportunity", first.opportunity);
    return { product, input, alternate, chosen, review, summary: scan.summary, audit: w.store.verify() };
  } finally {
    w.close();
  }
}

export async function demoJob(folder: string) {
  requireThat(!process.env.BOARDS_BASE_URL, "The job example uses built-in mock boards only. Unset BOARDS_BASE_URL.");
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const dir = mkdtempSync(join(resolve(folder), "job-"));
  const db = join(dir, "simulation.sqlite");
  const { product, input, alternate, chosen, review, summary, audit } = await practice(db);
  const w = new Workspace(db, true);
  try {
    const preview = await application(w, product, input);
    const alternative = await application(w, product, alternate);
    const { role, draft, gaps, interview, nextCheck } = preview.packet;
    const missing = alternative.packet.matrix.find(row => row.kind === "gap");
    requireThat(missing, "Expected a missing example to practice");
    const tables = w.tables(product);
    const entries = tables.opportunities.list();
    const [entry] = entries;
    const details = opportunityDetails(entry.details);
    const research = entries.length === 1 && entry.stage === "research" && !entry.contactId &&
      details.motion === "job" && !details.application && !details.interview && details.role?.url === role.posting;
    const activity = tables.accounts.list().length + tables.contacts.list().length + tables.permissions.list().length +
      tables.actions.list().length + tables.replies.list().length + tables.results.list().length;
    const providers = review.boards.filter(board => board.status === "current").map(board => board.provider);
    const builtIn = !process.env.BOARDS_BASE_URL && ["greenhouse", "lever", "ashby"].every(provider => providers.some(name => name === provider));
    const unreviewed = [preview, alternative].every(result => result.op === "preview" && !result.acknowledged &&
      result.existingId === entry.id && !result.opportunity && result.packet.role.digest === chosen.digest);
    requireThat(jobRehearsal(w.simulated, builtIn, providers.length, chosen.digest === role.digest, unreviewed, research, activity),
      "Expected one unsubmitted research opportunity with two private previews");
    const verified = w.store.verify();
    requireThat(verified.count === audit.count && verified.head === audit.head, "The job rehearsal changed on replay");
    const practiceInput = write(join(dir, "application.json"), input);
    const gapInput = write(join(dir, "gap.json"), alternate);
    const auditFile = write(join(dir, "audit.json"), {
      simulated: w.simulated, product, asOf: new Date(w.now()).toISOString(), boards: review.boards,
      selected: { watch: role.watch, digest: role.digest, observedAt: role.observedAt },
      ledger: w.run(product, "audit"),
    });
    return {
      simulated: w.simulated, product, db, dashboard: dashboard(w, product, join(dir, "dashboard.html")).output,
      audit: { path: auditFile, events: verified.count, reopened: true },
      scope: "Fictional practice only. No applicant acknowledgement, contact, submission or interview.",
      watch: { providers, openings: summary.openings, suggestions: review.suggestions.length, needsReview: review.needsReview.length },
      selected: { title: role.title, employer: role.employerLabel, observedAt: role.observedAt, stage: entry.stage },
      preview: { draft, gaps, interview, nextCheckOn: nextCheck.on },
      practice: { input: practiceInput, gapInput, requirement: missing.requirement,
        question: alternative.packet.interview.find(item => item.requirement === missing.requirement)?.prompt },
      next: { instruction: "Compare the letter with this example removed. Practice explaining the gap.",
        argv: ["pnpm", "gtm", "--db", db, "application", product, "@" + gapInput] },
    };
  } finally {
    w.close();
  }
}
