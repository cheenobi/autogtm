// spec/engine/index.md, "Story: Find open roles"
// spec/engine/index.md, "Story: Qualify a deal"
// spec/engine/index.md, "Story: Rehearse the plan offline"
// spec/engine/index.md, "A job search rehearsal previews one match without activity"
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { Schema as S } from "effect";
import { expect, test } from "vitest";
import { application } from "../src/application.ts";
import { Workspace } from "../src/engine.ts";
import { jobWatch } from "../src/job-watch.ts";

const execute = promisify(execFile);
const cli = fileURLToPath(new URL("../src/main.ts", import.meta.url));
const read = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
const containing = (part: string): unknown => expect.stringContaining(part);
const locate = S.decodeUnknownSync(S.Struct({
  product: S.String, db: S.String, dashboard: S.String,
  audit: S.Struct({ path: S.String, events: S.Int }),
  practice: S.Struct({ input: S.String, gapInput: S.String }),
  next: S.Struct({ argv: S.Array(S.String) }),
}));

test("compares a transferable workshop example with a gap and leaves only a private research entry", async () => {
  const root = mkdtempSync(join(tmpdir(), "job exercise-"));
  const run = (args: readonly string[], boards = "") => execute(process.execPath, [cli, ...args], {
    env: { ...process.env, BOARDS_BASE_URL: boards },
  });
  const demo = ["demo-job", "--out", root];
  try {
    await expect(run([...demo, "--live"])).rejects.toMatchObject({ code: 1 });
    await expect(run([...demo, "--db", join(root, "existing.sqlite")])).rejects.toMatchObject({ code: 1 });
    await expect(run([...demo, "@private.json"])).rejects.toMatchObject({ code: 1 });
    await expect(run(demo, "http://127.0.0.1:1")).rejects.toMatchObject({
      code: 1, stderr: containing("BOARDS_BASE_URL"),
    });
    expect(readdirSync(root)).toEqual([]);
    const { stdout } = await run(demo);
    const result: unknown = JSON.parse(stdout);
    const { product, db, dashboard, audit, practice, next } = locate(result);
    expect(result).toMatchObject({
      simulated: true, product: "sample-seeker", audit: { reopened: true },
      watch: { providers: ["greenhouse", "lever", "ashby"], openings: 5, suggestions: 1, needsReview: 2 },
      selected: { title: "Documentation Engineer", employer: "Example Studio", stage: "research" },
      preview: {
        draft: { letter: containing("workshop handout") },
        gaps: [{ requirement: "maintain code samples", missing: "No direct example supplied" }],
        interview: [{ prompt: containing("substantiate") }, { prompt: containing("transfers") }],
      },
      practice: { requirement: "maintain code samples", question: containing("support") },
    });
    for (const file of [db, dashboard, audit.path, practice.input, practice.gapInput]) {
      expect(dirname(file)).toBe(dirname(db));
      expect(statSync(file).mode & 0o077).toBe(0);
    }
    expect(readFileSync(dashboard, "utf8")).toContain("Simulation");
    expect(readFileSync(dashboard, "utf8")).toContain('data-quint="pipelineHistory"');
    for (const file of [practice.input, practice.gapInput]) {
      expect(read(file)).not.toHaveProperty("reviewer");
      expect(read(file)).not.toHaveProperty("preview");
      expect(read(file)).not.toHaveProperty("draft");
    }
    expect(next.argv).toEqual(["pnpm", "gtm", "--db", db, "application", product, "@" + practice.gapInput]);
    const replay = await run(next.argv.slice(2));
    expect(JSON.parse(replay.stdout)).toMatchObject({
      op: "preview", acknowledged: false, opportunity: null,
      packet: {
        gaps: [{ requirement: "maintain code samples", missing: "No example supplied" }],
        draft: { letter: containing("two setup tutorials") },
      },
    });
    expect(replay.stdout).not.toContain("workshop handout");
    await expect(run([...next.argv.slice(2), "--out", join(root, "packet.json")])).rejects.toMatchObject({
      code: 1, stderr: containing("Review the application"),
    });
    expect(readdirSync(root)).toHaveLength(1);
    const w = new Workspace(db);
    try {
      const tables = w.tables(product);
      expect(tables.products.get(product).limits.armed).toBe(false);
      expect(tables.attestations.list()).toHaveLength(2);
      expect(tables.opportunities.list()).toMatchObject([{ stage: "research", motion: "job", ready: false }]);
      const [row] = tables.opportunities.list();
      expect(row.details).not.toHaveProperty("application");
      expect(row.details).not.toHaveProperty("interview");
      expect(tables.qualifications.list()).toHaveLength(1);
      for (const rows of [tables.accounts, tables.contacts, tables.permissions, tables.actions, tables.replies, tables.results]) {
        expect(rows.list()).toEqual([]);
      }
      const original = await application(w, product, read(practice.input));
      expect(original).toMatchObject({ op: "preview", acknowledged: false, opportunity: null, existingId: row.id });
      expect(original.packet.draft.letter).toContain("workshop handout");
      const { role } = original.packet;
      expect(await jobWatch(w, product, { op: "report", id: role.watch })).toMatchObject({ revision: 1, eventCount: 5 });
      expect(read(audit.path)).toEqual(expect.objectContaining({
        simulated: true, product, asOf: new Date(w.now()).toISOString(), ledger: w.run(product, "audit"),
        selected: { watch: role.watch, digest: role.digest, observedAt: role.observedAt },
      }));
      expect(w.store.verify().count).toBe(audit.events);
    } finally {
      w.close();
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}, 90_000);
