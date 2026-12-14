// spec/engine/index.md, "Story: Qualify companies and manage introductions"
import { readFileSync } from "node:fs";
import { Schema as S } from "effect";
import { expect, onTestFinished, test } from "vitest";
import { Workspace } from "../src/engine.ts";
import { prospect } from "../src/records.ts";
import { roster } from "../src/roster.ts";

const contacts = S.decodeUnknownSync(S.fromJsonString(S.Array(prospect)), { onExcessProperty: "error" })(
  readFileSync(new URL("../../../examples/launch/roster.json", import.meta.url), "utf8"),
);
const [buyer, investor, candidate, recruiter] = contacts;
const brief = {
  id: "launch", name: "Field Notes", url: "https://field.example/", description: "Audio walks through markets",
  audience: "Venues", markets: ["Queens"], goals: ["Arrange a trial"], channels: ["email"], exclusions: ["School groups"],
};
const reviewer = "Demo reviewer";

function setup() {
  const w = new Workspace(":memory:");
  onTestFinished(() => w.close());
  w.create({ brief });
  const run = (value: unknown) => roster(w, brief.id, value);
  return { w, run, tables: w.tables(brief.id) };
}

test("reviews the exact roster before adding distinct research profiles and recording the reviewer", () => {
  const { w, run, tables } = setup();
  const batch = [...contacts, buyer];
  const before = w.store.verify();
  const result = run(batch);
  expect(result).toMatchObject({ added: 0, canCommit: true, rows: [
    { row: 1, status: "new", score: 60 }, { status: "new" }, { status: "new" }, { status: "new" },
    { row: 5, status: "duplicate", id: buyer.id },
  ] });
  const { preview } = result;
  const approval = { contacts: batch, preview, reviewer };
  expect(run({ contacts: batch })).toEqual(result);
  expect(() => run({ contacts: batch, preview })).toThrow("reviewer");
  expect(() => run({ contacts: batch, reviewer })).toThrow("preview");
  expect(() => run({ ...approval, reviewer: " " })).toThrow();
  expect(() => run({ ...approval, preview: "wrong" })).toThrow("changed");
  expect(() => run({ ...approval, contacts: batch.map(row => ({ ...row, title: "Different" })) })).toThrow("changed");
  expect(tables.contacts.list()).toEqual([]);
  expect(tables.aliases.list()).toEqual([]);
  expect(w.store.verify()).toEqual(before);
  expect(run(approval).added).toBe(4);
  expect(tables.contacts.list()).toMatchObject(contacts);
  expect(tables.contacts.list().every(row => row.basis === "research" && !row.permission)).toBe(true);
  expect(tables.actions.list()).toEqual([]);
  expect(w.store.collection(brief.id, "roster", S.Json).get(preview)).toMatchObject({ reviewer, added: 4 });
  const after = w.store.verify();
  expect(() => run(approval)).toThrow("changed");
  const repeat = run(contacts);
  expect(repeat.rows.every(row => row.status === "duplicate")).toBe(true);
  expect(run({ contacts, preview: repeat.preview, reviewer }).added).toBe(0);
  expect(w.store.verify()).toEqual(after);
});

test("refuses conflicting changes, canonical aliases and bridges between identities without disclosing matches", () => {
  const { w, run, tables } = setup();
  w.run(brief.id, "contact", buyer);
  w.run(brief.id, "contact", investor);
  const batch = [
    candidate, buyer, { ...buyer, name: "Other", profiles: { email: "other@venue.example" } },
    { ...investor, basis: "consent", permission: "Changed basis" },
    { ...recruiter, profiles: { linkedin: "https://www.linkedin.com/in/noor-rivera-example/" } },
    { ...recruiter, profiles: { email: buyer.profiles.email.toUpperCase(), x: "https://twitter.com/footpath_example" } },
    { ...candidate, company: "Other" },
  ];
  const before = w.store.verify();
  const result = run(batch);
  expect(result).toMatchObject({ canCommit: false, rows: [
    { status: "new" }, { status: "duplicate" }, { status: "conflict", fields: ["name", "profiles"] },
    { status: "conflict", fields: ["basis", "permission"] }, { status: "alias" }, { status: "alias" },
    { status: "conflict", fields: ["company"] },
  ] });
  expect(JSON.stringify(result)).not.toContain(buyer.profiles.email);
  expect(() => run({ contacts: batch, preview: result.preview, reviewer })).toThrow("blocked");
  expect(tables.contacts.list()).toMatchObject([buyer, investor]);
  expect(w.store.verify()).toEqual(before);
});

test("rechecks workspace aliases, late suppression and pauses without linking speculative routes", () => {
  const { w, run, tables } = setup();
  w.create({ brief: { ...brief, id: "other" } });
  const batch = [investor, { ...recruiter, profiles: { email: recruiter.profiles.email, instagram: buyer.profiles.instagram } }];
  const approval = { contacts: batch, preview: run(batch).preview, reviewer };
  expect(() => roster(w, "other", approval)).toThrow("changed");
  w.run("other", "lockdown", { reason: "Hold", reviewer });
  expect(run(batch).canCommit).toBe(false);
  expect(() => run(approval)).toThrow("Paused");
  w.run("other", "unlock", { reason: "Resume", reviewer });
  w.run("other", "contact", buyer);
  expect(run(batch).rows[1].status).toBe("alias");
  expect(() => run(approval)).toThrow("changed");
  w.run("other", "stop", { contactId: buyer.id, reason: "Opt out" });
  const before = w.store.verify();
  const result = run(batch);
  expect(result.rows[1].status).toBe("restricted");
  expect(JSON.stringify(result)).not.toContain(buyer.id);
  expect(() => run(approval)).toThrow("changed");
  expect(() => run({ ...approval, preview: result.preview })).toThrow("blocked");
  expect(tables.contacts.list()).toEqual([]);
  expect(w.store.verify()).toEqual(before);
  expect(run([recruiter]).rows[0].status).toBe("new");
});

test("bounds input and reports contact validation failures without granting permission or writing restrictions", () => {
  const { w, run, tables } = setup();
  const before = w.store.verify();
  expect(() => run([])).toThrow("100");
  expect(() => run(Array.from({ length: 101 }, () => buyer))).toThrow("100");
  expect(() => run([{ name: "a".repeat(2_000_000) }])).toThrow("2 MB");
  const batch = [
    null, { ...buyer, extra: true }, { ...buyer, profiles: { email: "broken" } },
    { ...buyer, timeZone: "invalid" }, { ...buyer, sources: ["file:///unavailable"] },
    { ...buyer, basis: "consent" }, { ...buyer, basis: "intro", permission: "Reviewed" },
    { ...buyer, segment: "School groups" }, { ...buyer, minor: true }, { ...buyer, banned: true },
    { ...buyer, sources: Array.from({ length: 21 }, () => buyer.sources[0]) },
    { ...investor, basis: "intro", permission: "Requested meeting", introduction: "Introduced by a partner" },
  ];
  const result = run(batch);
  expect(result.rows).toMatchObject([
    { status: "invalid" }, { status: "invalid" }, { reason: "Invalid single email route" },
    { reason: "Invalid time zone" }, { status: "invalid" }, { reason: "Document the contact basis" },
    { reason: "Document the introduction" }, { reason: "Excluded by brief" }, { status: "restricted" },
    { status: "restricted" }, { status: "invalid" }, { status: "new" },
  ]);
  expect(() => run({ contacts: batch, preview: result.preview, reviewer })).toThrow("blocked");
  expect(tables.suppressed.list()).toEqual([]);
  expect(tables.aliases.list()).toEqual([]);
  expect(w.store.verify()).toEqual(before);
});

test("rolls back contacts, routes and audit entries if a later insert fails", () => {
  const { w, run, tables } = setup();
  const { preview } = run(contacts);
  const before = w.store.verify();
  w.store.db.exec(`CREATE TEMP TRIGGER reject_second BEFORE INSERT ON documents
    WHEN NEW.collection = 'contact' AND EXISTS (SELECT 1 FROM documents WHERE collection = 'contact')
    BEGIN SELECT raise(ABORT, 'Second contact refused'); END`);
  expect(() => run({ contacts, preview, reviewer })).toThrow("Second contact refused");
  expect(tables.contacts.list()).toEqual([]);
  expect(tables.aliases.list()).toEqual([]);
  expect(w.store.verify()).toEqual(before);
});
