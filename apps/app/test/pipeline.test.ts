// spec/app/index.md, "Story: Approve messages and answer replies"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, it, onTestFinished } from "vitest";
import { sharedNodeCompileCacheDir, startConsoleBridgeServer } from "../server/console-bridge.ts";
import { createEngine } from "../server/engine-runner.ts";
import { type Audit, forgetReports } from "../server/pipeline-setup.ts";
import { createApi } from "../src/console/api.ts";
import { waitingReplies } from "../src/console/inbox.ts";
import { readPost } from "../src/console/post.ts";
import { readRoute, toInbox } from "../src/console/route.ts";
import { fieldNotes } from "./support/console-fixture.ts";
import { seedLedger } from "./support/ledger.ts";

const product = "field-notes";
const posts = {
  clear: "Target: public\nInspection notes that stay with the van.\nNeeds Legal Review: NO\n\nFirst reply: https://fieldnotes.example/demo",
  blocked: "Inspection notes that stay with the van.\nNeeds Legal Review: yes, pricing line",
  marked: "Ask us about fleets. [LEGAL confirm the price]",
};

async function open(options: { simulated?: boolean; audit?: Audit } = {}) {
  const { simulated = true, audit } = options;
  const directory = mkdtempSync(join(tmpdir(), "pipeline-"));
  const dbPath = join(directory, "ledger.sqlite");
  await seedLedger(dbPath, sharedNodeCompileCacheDir(), `
    const [path, simulated, posts] = process.argv.slice(1);
    const w = new Workspace(path, simulated === "true");
    try {
      w.create({ brief: { id: "field-notes", name: "Field Notes", url: "https://www.fieldnotes.internal/", description: "Inspection notes.",
        audience: "Fleet managers", goals: ["Review pilot"], markets: ["New York"], channels: ["x", "email"], evidence: ["https://fieldnotes.internal/"] } });
      w.run("field-notes", "account", { id: "x-main", channel: "x", sender: "fieldnotes", dailyCap: 9, warmupDay: 20, risk: 0, linkFree: true, suspended: false });
      w.run("field-notes", "account", { id: "mail", channel: "email", sender: "desk@gmail.com", postalAddress: "1 Demo Plaza", dailyCap: 9, warmupDay: 20, risk: 0, linkFree: true, suspended: false });
      for (const [id, body] of Object.entries(JSON.parse(posts))) w.run("field-notes", "draft", { id, accountId: "x-main", channel: "x", kind: "post", body,
        target: "public", source: "https://fieldnotes.internal/", campaign: "launch", rights: "Original copy.", review: "Checked." });
    } finally { w.close(); }
  `, String(simulated), JSON.stringify(posts));
  const server = await startConsoleBridgeServer({ dbPath, port: 0, audit });
  onTestFinished(async () => {
    await server.close();
    forgetReports();
    rmSync(directory, { recursive: true, force: true });
  });
  const phase = (id: string) => {
    const db = new DatabaseSync(dbPath, { readOnly: true });
    try {
      const row = db.prepare("SELECT data FROM documents WHERE scope=? AND collection='action' AND key=?").get(product, id);
      return (JSON.parse(String(row?.data)) as { state: { phase: string } }).state.phase;
    } finally {
      db.close();
    }
  };
  return { api: createApi(server.origin), phase, dbPath, origin: server.origin };
}

// spec/app/index.md, "Approval covers the text on the screen"
it("approves only the text a person saw, by name, and holds a post with an open legal line", async () => {
  const { api, phase } = await open();
  const { drafts } = await api.view(product);
  const clear = drafts.find(row => row.actionId === "clear");
  expect(drafts.filter(row => row.state === "held").map(row => [row.actionId, row.reason]).sort()).toEqual([
    ["blocked", "Settle this first: Needs Legal Review: yes, pricing line"], ["marked", "Settle this first: Ask us about fleets. [LEGAL confirm the price]"],
  ]);
  expect(clear).toMatchObject({ state: "to-approve", from: "fieldnotes", campaign: "launch", contactId: null });
  const approve = (actionId: string, body: string) => api.decide(product, { action: "approve", actionId, subject: null, body });
  await expect(approve("clear", posts.clear)).rejects.toThrow("Add your name in Setup first");
  await expect(api.name("Not A Name!")).rejects.toThrow("lowercase");
  expect(await api.name("maya")).toEqual({ operator: "maya" });
  await expect(approve("clear", posts.clear + " Edited elsewhere.")).rejects.toThrow("The text changed after you opened it");
  await expect(approve("blocked", posts.blocked)).rejects.toThrow("Settle this first");
  expect(phase("clear")).toBe("Draft");
  await approve("clear", posts.clear);
  expect(phase("clear")).toBe("Approved");
  await expect(approve("clear", posts.clear)).rejects.toThrow("not waiting for approval");
  await expect(api.decide(product, { action: "edit", actionId: "marked", opener: "Hello." })).rejects.toThrow("Skip it, then prepare a new one");
  await api.decide(product, { action: "skip", actionId: "marked", reason: "Price is not settled" });
  expect(phase("marked")).toBe("Cancelled");
  await expect(api.decide(product, { action: "skip", actionId: "missing", reason: "Gone" })).rejects.toThrow("no longer in the ledger");
}, 90_000);

// spec/engine/index.md, "Story: Freeze and isolate products"
it("lets anyone stop everything at once, and only a named person lift the stop", async () => {
  const { api } = await open();
  await expect(api.hold("pause", "Check the offer", product)).rejects.toThrow("Add your name");
  expect((await api.hold("lockdown", "A complaint came in")).lockdown).toMatchObject({ reviewer: "local-operator" });
  await expect(api.hold("unlock", "Checked")).rejects.toThrow("Add your name");
  await api.name("maya");
  await expect(api.decide(product, { action: "approve", actionId: "clear", subject: null, body: posts.clear })).rejects.toThrow("on hold");
  expect((await api.hold("unlock", "Checked")).lockdown).toBeNull();
  expect((await api.hold("pause", "Check the offer", product)).projects[0]).toMatchObject({ paused: true });
  await expect(api.hold("pause", " ", product)).rejects.toThrow("short reason");
}, 90_000);

// spec/app/index.md, "A domain check covers only the project's own domains"
it("checks the project's own domain on a live ledger, tells a failed lookup from a missing record, and adds a project", async () => {
  const asked: string[] = [];
  let online = false;
  const { api } = await open({ simulated: false, audit: {
    reachable: domain => { asked.push(domain); return Promise.resolve(online); },
    check: () => Promise.resolve({ grade: "C", readyForColdEmail: false, mx: { valid: true, records: [{ exchange: "mx.fieldnotes.internal" }] }, spf: { valid: false }, dmarc: { valid: false },
      dkim: { verifiedSelectors: [] }, fixes: [{ recordType: "TXT", host: "@", issue: "Add an SPF record", suggestedRecord: "v=spf1 -all" }], providerBlueprints: [] }),
  } });
  expect((await api.domains(product)).domains).toEqual([
    { domain: "fieldnotes.internal", checkable: true, note: "", report: null },
    { domain: "gmail.com", checkable: false, note: "A free mailbox. Its provider manages the records.", report: null },
  ]);
  expect(asked).toEqual([]);
  expect((await api.checkDomain(product, "fieldnotes.internal")).domains[0]?.report).toMatchObject({ state: "unknown", fixes: [] });
  online = true;
  const report = (await api.checkDomain(product, "fieldnotes.internal")).domains[0]?.report;
  expect(report).toMatchObject({ state: "fix", grade: "C", fixes: [{ record: "v=spf1 -all" }] });
  expect(report?.checks.map(row => row.state)).toEqual(["ok", "missing", "missing", "missing"]);
  await expect(api.checkDomain(product, "someone-else.com")).rejects.toThrow("only this project's own");
  expect(asked).toEqual(["fieldnotes.internal", "fieldnotes.internal"]);
  await api.create({ name: "Tide Tables", url: "https://tidetables.example", offer: "Tide charts for small ports", audience: "Harbor masters", goal: "5 pilots by June", markets: ["Lisbon"] });
  expect((await api.list()).projects.map(row => row.name).sort()).toEqual(["Field Notes", "Tide Tables"]);
}, 90_000);

// spec/engine/index.md, "Keep account profiles without their secrets"
it("saves which browser profile each account uses on a live ledger, and never a password", async () => {
  const { api } = await open({ simulated: false });
  const x = { id: "x-main", channel: "x", sender: "fieldnotes", profile: "Field Notes desk", owner: "robin", vaultItem: "Field Notes X", login: "ready" as const };
  const enrolled = { status: "ready", dailyCap: 9, warmupDay: 20 };
  expect((await api.accounts(product)).accounts.map(row => [row.id, row.login, row.profile])).toEqual([["x-main", "unknown", null], ["mail", "unknown", null]]);
  expect((await api.saveAccount(product, x)).accounts.find(row => row.id === "x-main")).toEqual({ ...x, ...enrolled });
  const linkedin = { ...x, id: "linkedin", channel: "linkedin", sender: "Field Notes page", vaultItem: null, owner: null, login: "needs-login" as const };
  expect((await api.saveAccount(product, linkedin)).accounts.find(row => row.id === "linkedin"))
    .toEqual({ ...linkedin, status: "not enrolled", dailyCap: 0, warmupDay: 0 });
  await expect(api.saveAccount(product, { ...x, vaultItem: "password: tide-table" })).rejects.toThrow("looks like a password");
  expect((await api.accounts(product)).accounts.find(row => row.id === "x-main")).toEqual({ ...x, ...enrolled });
}, 90_000);

// spec/engine/index.md, "Share progress without delegating dispatch"
it("prepares a handoff another copy can read", async () => {
  const { api } = await open({ simulated: false });
  await api.name("maya");
  expect(await api.sync(product)).toMatchObject({ snapshot: null, handoff: null });
  const shared = await api.share(product);
  expect(shared.snapshot?.sequence).toBeGreaterThan(0);
  expect(shared.handoff).toContain('"format": "autogtm-prospect-1"');
  expect(shared.handoff).not.toContain("Inspection notes that stay");
  await expect(api.receive(product, { made: "up" })).rejects.toThrow();
}, 90_000);

it("answers in plain words when the engine hangs or breaks, instead of waiting for ever", async () => {
  const directory = mkdtempSync(join(tmpdir(), "engine-"));
  onTestFinished(() => rmSync(directory, { recursive: true, force: true }));
  const run = (source: string) => {
    const mainPath = join(directory, String(source.length) + ".mjs");
    writeFileSync(mainPath, source);
    const engine = createEngine({ mainPath, env: process.env, timeoutMs: 2000 });
    onTestFinished(() => engine.close());
    return engine;
  };
  const hung = run("setInterval(() => {}, 1000);\nexport const executeCli = () => new Promise(() => {}), formatCliError = String;");
  await expect(hung.write(["approve"])).rejects.toMatchObject({ status: 504 });
  await expect(hung.read(["status"])).rejects.toMatchObject({ status: 504 });
  await expect(run("process.stdout.write('not json');").write(["approve"])).rejects.toMatchObject({ status: 502 });
  await expect(run("process.stderr.write(JSON.stringify({ error: 'Not today' })); process.exitCode = 1;").write(["approve"])).rejects.toMatchObject({ status: 400, message: "Not today" });
}, 30_000);

// spec/app/index.md, "A next step takes a reply off the list"
it("keeps a reply on the list until a next step is newer than it", () => {
  const view = fieldNotes();
  const [message] = view.messages;
  if (!message) throw new Error("The fixture has no reply");
  const step = (at?: number) => ({ contactId: "sam", owner: "office", due: "2027-03-11", next: "Send it", status: "open" as const, ...(at === undefined ? {} : { at }) });
  expect(waitingReplies(view).map(row => row.text)).toEqual([message.text]);
  expect(waitingReplies({ ...view, followups: [step(message.at - 1)] })).toHaveLength(1);
  expect(waitingReplies({ ...view, followups: [step(message.at)] })).toHaveLength(0);
  expect(waitingReplies({ ...view, followups: [step()] })).toHaveLength(1);
  expect(waitingReplies({ ...view, messages: [], inbox: view.inbox })).toMatchObject([{ actionId: "mail-sam", text: "" }]);
});

it("splits a post from its first reply and its internal lines without losing any", () => {
  expect(readPost(posts.clear)).toEqual({ post: "Inspection notes that stay with the van.", firstReply: "https://fieldnotes.example/demo", unresolved: "",
    internal: ["Target: public", "Needs Legal Review: NO"] });
  expect(readPost(posts.marked)).toMatchObject({ post: "", unresolved: posts.marked });
  expect(readPost("Price holds until June. [LEGAL CLEAR]").unresolved).toBe("");
  expect(readPost("Depends on the weather, mostly.").internal).toEqual([]);
});

it("opens every address it writes and falls back to Today for the rest", () => {
  expect(readRoute(toInbox("field-notes", "approve", "a/b c"))).toEqual({ screen: "inbox", project: "field-notes", tab: "approve", item: "a/b c" });
  expect(readRoute("#/project/field-notes/nowhere")).toEqual({ screen: "project", project: "field-notes", section: "segments" });
  expect(readRoute("#/inbox/all/nowhere/%E0%A4%A")).toEqual({ screen: "inbox", project: "", tab: "reply", item: "" });
  expect(readRoute("#/elsewhere")).toEqual({ screen: "today" });
});
