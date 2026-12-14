// spec/engine/index.md, "Story: Qualify a job, recruiting mandate or compute deal"
// spec/engine/index.md, "Story: Qualify companies and manage introductions"
// spec/engine/index.md, "Story: Rehearse channel actions in the browser"
// spec/engine/index.md, "Story: Attribute responses and honor opt-outs"
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { Schema as S } from "effect";
import { openRehearsal } from "./browser.ts";
import { day } from "./contacts.ts";
import { deliver } from "./delivery.ts";
import { dashboard } from "./demo.ts";
import { Workspace } from "./engine.ts";
import { fingerprint, parse, requireThat } from "./ledger.ts";
import { listOpportunities } from "./opportunities.ts";
import { amount, id, label, role, text } from "./records.ts";
import { inspectOpportunity, motionExamples, opportunityDetails } from "./vertical.ts";

const motions = ["job", "recruit", "gpu", "product", "fundraise"] as const;
const reviewer = "Synthetic fixture operator";
const notice = "Fixture-only simulation. All permissions, attestations, approvals and outcomes are scripted. The local browser emulator supplies receipts and replies. No live messages, human decisions, payments or investments occurred.";
const script = S.Struct({
  title: label, description: label, audience: label, market: label, goal: label,
  channel: S.Literals(["email", "sales", "vc"]), role, person: label, company: label,
  domain: label.check(S.isPattern(/^[a-z0-9-]+\.example$/u)), segment: label,
  signal: label, permission: label, subject: label, message: text, next: label,
  milestones: S.NonEmptyArray(S.Struct({
    stage: id, source: label.check(S.isPattern(/^record:[a-z0-9-]+$/u)), proof: label,
    event: S.optionalKey(S.Literals(["application", "interview", "meeting", "sale", "commitment"])),
    cents: S.optionalKey(amount),
  })),
});
const fixture = S.Struct({
  scope: S.Literal("fixture-only"), job: script, recruit: script, gpu: script, product: script, fundraise: script,
});
const proof = S.Struct({ url: text, observedOn: label, claim: text });
const decision = S.decodeUnknownSync(S.Struct({ preview: id, committed: S.Boolean }));
const qualification = S.decodeUnknownSync(S.Struct({ review: S.Struct({
  ready: S.Boolean, sample: S.Boolean, gaps: S.Array(text),
  sources: S.Array(S.Struct({ ...proof.fields, id, supported: S.Boolean, current: S.Boolean })),
}) }));
const date = (time: number) => new Date(time).toISOString().slice(0, 10);
type Motion = typeof motions[number];
type Script = typeof script.Type;
type Details = ReturnType<typeof opportunityDetails>;
type Run = (command: string, value: unknown) => unknown;

function startingDetails(motion: Motion, start: number) {
  const observedOn = date(start);
  const through = date(start + 14 * day);
  const input = motionExamples[motion];
  switch (input.motion) {
    case "job":
      return opportunityDetails({ motion, observedOn, role: { ...input.role, observedOn, through }, materials: input.materials });
    case "recruit":
      return opportunityDetails({ ...input, observedOn, role: { ...input.role, observedOn, through },
        mandate: { ...input.mandate, observedOn, through } });
    case "gpu": {
      requireThat(input.request?.from, "The compute fixture needs an evaluation window");
      const shift = start + 3 * day - Date.parse(input.request.from);
      const move = (capacity: typeof input.request) => {
        requireThat(capacity?.from && capacity.through, "Missing fixture capacity dates");
        return { ...capacity, observedOn, from: date(Date.parse(capacity.from) + shift), through: date(Date.parse(capacity.through) + shift) };
      };
      return opportunityDetails({ ...input, observedOn, request: move(input.request), availability: move(input.availability) });
    }
    case "fundraise": case "product": return opportunityDetails({ ...input, observedOn });
  }
}

function eventDetails(details: Details, note: Script["milestones"][number], at: number) {
  if (details.motion !== "job" && details.motion !== "recruit") return details;
  const key = note.stage === "interview" ? "interview" : details.motion === "job" ? "application" : "introduction";
  return opportunityDetails({ ...details, [key]: { source: note.source, fact: note.proof, on: date(at), observedOn: date(at) },
    followUpOn: date(at + 2 * day) });
}

function write(file: string, data: unknown) {
  writeFileSync(file, JSON.stringify(data, null, 2) + "\n", { mode: 0o600, flag: "wx" });
  return file;
}

function attest(run: Run, references: Set<string>, citation: typeof proof.Type) {
  const { url, observedOn, claim } = citation;
  requireThat(references.has(url) && (url.startsWith("record:") || /^https:\/\/[a-z0-9-]+\.example\//u.test(url)),
    "The rehearsal can only review its own synthetic records");
  run("attest", { url, observedOn, claim, reviewer, note: "Scripted fixture evidence for a local simulation." });
}

function qualify(run: Run, references: Set<string>, details: Details) {
  const input = { id: "target", contactId: "recipient", details, evidence: "Synthetic qualification exercise" };
  const initial = qualification(run("opportunity", input)).review;
  requireThat(!initial.sample && initial.sources.length && initial.sources.every(row => row.current),
    "Expected a linked opportunity with dated evidence");
  for (const entry of initial.sources) if (!entry.supported) attest(run, references, entry);
  const checked = qualification(run("opportunity", input)).review;
  requireThat(checked.ready && !checked.sample && checked.sources.every(row => row.current && row.supported),
    "Synthetic requalification failed. " + checked.gaps.join(" "));
  return { gaps: initial.gaps, sources: checked.sources };
}

// spec/engine/index.md, "Story: Research markets and search visibility"
async function observe(w: Workspace, productId: string, url: string, signal: string) {
  const html = "<title>Fixture team</title><h1>Sample project needs</h1><p>" +
    signal.replaceAll("&", "&amp;").replaceAll("<", "&lt;") + "</p>";
  const [row] = await w.research(productId, { url, html });
  requireThat(row.usable && row.origin === "document" && row.facts.includes(signal), "The local team page could not be read");
  return { id: "team", url: row.url, observedOn: date(row.at), claim: signal };
}

// spec/engine/index.md, "Story: Coordinate parallel agents"
function evidenceTask(w: Workspace, productId: string, run: Run, row: Script,
  signal: Awaited<ReturnType<typeof observe>>, checked: ReturnType<typeof qualify>) {
  const task = w.claim(productId, { agent: "Scripted fixture researcher", taskId: "evidence" });
  const sources = [signal, ...checked.sources.filter(entry => entry.id !== "contact").map(({ id, url, observedOn, claim }) =>
    ({ id, url, observedOn, claim }))];
  const sourceIds = sources.map(entry => entry.id);
  const facts = sources.map(entry => entry.claim).join("\n");
  run("report", { taskId: task.taskId, token: task.token, report: {
    status: "ready", sources, gaps: [], nextStep: row.goal,
    deliverables: task.deliverables.map((name, index) => ({
      name, sourceIds, content: index ? "Synthetic evidence only.\n" + facts : row.description + "\n" + row.goal,
    })),
  } });
  requireThat(w.tables(productId).tasks.get(task.taskId).status === "ready", "Fixture evidence task requires review");
  return task.taskId;
}

function recordMilestones(w: Workspace, run: Run, references: Set<string>, initial: Details, row: Script, receipt: string) {
  let details = initial;
  return row.milestones.map((note, index) => {
    if (index) run("advance", { milliseconds: day });
    const at = w.now();
    const observedOn = date(at);
    const updated = eventDetails(details, note, at);
    if (updated !== details) qualify(run, references, updated);
    details = updated;
    const progress = { id: "target", stage: note.stage, cents: note.cents ?? 0,
      evidence: "Fixture only. " + note.proof + " Related rehearsal receipt " + receipt + ".",
      source: { url: note.source, observedOn } };
    const source = parse(proof, run("stage-source", progress));
    attest(run, references, source);
    run("stage", { ...progress, source });
    if (note.event) run("attribute", {
      id: "fixture-" + note.event, actionId: "outreach", event: note.event, evidence: source.claim,
      ...(note.cents ? { valueCents: note.cents } : {}),
    });
    return { stage: note.stage, observedOn, source: note.source, proof: note.proof, cents: note.cents ?? 0 };
  });
}

// spec/engine/index.md, "Story: Review one exact action before release"
async function perform(dir: string, browser: Awaited<ReturnType<typeof openRehearsal>>, motion: Motion, row: Script) {
  const path = join(dir, motion);
  mkdirSync(path, { mode: 0o700 });
  const db = join(path, "simulation.sqlite");
  const w = new Workspace(db, true);
  try {
    const productId = "demo-" + motion;
    const run: Run = (command, value) => w.run(productId, command, value);
    const start = w.now();
    const details = startingDetails(motion, start);
    const route = "https://" + row.domain + "/team";
    const references = new Set([route, ...row.milestones.map(note => note.source),
      ...inspectOpportunity(details, date(start)).checklist.flatMap(check => check.source ? [check.source] : [])]);
    const { tasks } = w.create({ brief: {
      id: productId, name: row.title, motion, url: "https://" + productId + ".example/",
      description: row.description, audience: row.audience, goals: [row.goal], markets: [row.market],
      channels: [row.channel], evidence: [...references],
    } });
    run("advance", { milliseconds: 0 });
    const tables = w.tables(productId);
    const signal = await observe(w, productId, route, row.signal);
    const sender = "desk@" + productId + ".example";
    const postalAddress = "100 Example Plaza, Brooklyn NY 11201";
    run("account", { id: "desk", channel: row.channel, sender, postalAddress,
      dailyCap: 1, warmupDay: 3, risk: 0, linkFree: true, suspended: false });
    run("contact", { id: "recipient", name: row.person, role: row.role, company: row.company,
      segment: row.segment, sources: [route], timeZone: "America/New_York", basis: "research", verifiedOn: date(start),
      profiles: { email: "contact@" + row.domain }, minor: false, banned: false, nextStep: row.next,
      fit: { audience: true, market: true, stage: true, size: true } });
    const permission = { id: "recipient", source: route, permission: row.permission, adultConfirmed: true,
      scope: { channel: row.channel, campaign: productId, expiresAt: start + 14 * day },
      ...(details.motion === "fundraise" ? { basis: "intro", introduction: details.introduction?.fact } : { basis: "consent" }) };
    const pending = decision(run("contact-review", permission));
    requireThat(!pending.committed, "A permission preview must leave the contact unchanged");
    const review = decision(run("contact-review", { ...permission, preview: pending.preview, reviewer }));
    requireThat(review.committed && review.preview === pending.preview, "The simulated permission review changed");
    const checked = qualify(run, references, details);
    requireThat(checked.gaps.length > 0, "A fresh fixture must first require evidence");
    const task = evidenceTask(w, productId, run, row, signal, checked);
    const opportunityHash = fingerprint(tables.opportunities.get("target"));
    run("draft", {
      id: "outreach", accountId: "desk", contactId: "recipient", channel: row.channel, campaign: productId,
      kind: "message", subject: row.subject, source: route, opportunityId: "target", scenario: "positive",
      body: "Hi " + row.person + ",\n\n" + row.message + "\n\n" + sender + " · " + postalAddress + "\nReply STOP to opt out.",
    });
    const draft = tables.actions.get("outreach");
    requireThat(draft.packet.opportunityHash === opportunityHash, "Draft must bind to the reviewed qualification");
    const exact = { id: draft.packet.id, fingerprint: draft.fingerprint };
    run("approve", { ...exact, reviewer });
    const { action } = await deliver(w, productId, { ...exact, intent: "rehearse" }, { browser });
    const receipt = action.receipt;
    requireThat(action.state.phase === "Confirmed" && receipt && receipt.startsWith("sim-"), "Missing browser rehearsal receipt for " + motion);
    const replies = tables.replies.list();
    requireThat(replies.length === 1 && replies[0].actionId === exact.id && replies[0].type === "positive"
      && replies[0].human && replies[0].matched !== false, "Expected a matched simulated reply");
    const milestones = recordMilestones(w, run, references, details, row, receipt);
    const [result] = listOpportunities(tables, productId, w.now());
    requireThat(result?.ready && result.stage === milestones.at(-1)?.stage, "Milestone did not persist");
    const chart = dashboard(w, productId, join(path, "dashboard.html"));
    const audit = write(join(path, "audit.json"), run("audit", {}));
    return {
      motion, productId, db, dashboard: chart.output, audit, ledger: w.store.verify(), totals: chart.totals,
      objective: row.goal, tasks, task, signal, company: row.company, role: row.role, channel: row.channel, permission: review.preview,
      initialGaps: checked.gaps, evidence: checked.sources.map(({ id, url, observedOn, claim }) => ({ id, url, observedOn, claim })),
      opportunityHash, action: exact, receipt, reply: { id: replies[0].id, type: replies[0].type },
      milestones, stage: result.stage, next: row.next,
    };
  } finally { w.close(); }
}

export async function demonstrateMotions(destination: string) {
  const scripts = parse(fixture, JSON.parse(readFileSync(new URL("../../../examples/motions/rehearsal.json", import.meta.url), "utf8")));
  mkdirSync(destination, { recursive: true, mode: 0o700 });
  const folder = mkdtempSync(join(resolve(destination), "motions-"));
  const browser = await openRehearsal({ namespace: "motion-demo" });
  try {
    const runs = [];
    for (const motion of motions) runs.push(await perform(folder, browser, motion, scripts[motion]));
    const guide = join(folder, "guide.json");
    const result = { simulated: true, notice, reviewer, folder, guide, runs };
    write(guide, result);
    return result;
  } finally { await browser.close(); }
}
