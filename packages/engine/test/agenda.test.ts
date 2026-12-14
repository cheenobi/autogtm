// spec/engine/index.md, "Story: Work the operator agenda"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Schema as S } from "effect";
import { expect, onTestFinished, test } from "vitest";
import { adResults } from "../src/ad-results.ts";
import { agenda } from "../src/agenda.ts";
import { analyticsCommand } from "../src/analytics.ts";
import { registerAsset } from "../src/assets.ts";
import { day } from "../src/contacts.ts";
import { reserve } from "../src/dispatch.ts";
import { distribution } from "../src/distribution.ts";
import { Workspace } from "../src/engine.ts";
import { fingerprint } from "../src/ledger.ts";
import { socialExamples } from "../src/social-input.ts";
import { motionExamples } from "../src/vertical.ts";

const product = "private-product";
const reviewer = "private-reviewer";
const evidence = "https://private.example/notes";
const brief = { id: product, name: "Private Studio", url: "https://private.example/", description: "A private description.",
  audience: "Operators", markets: ["West"], goals: ["Review results"], channels: ["email", "x", "youtube"] };
const account = { id: "private-account", channel: "x", sender: "private-sender", dailyCap: 10, warmupDay: 10,
  risk: 0, suspended: false, linkFree: false };
const post = { id: "private-post", channel: "x", accountId: account.id, kind: "post", campaign: "private-campaign", target: "public",
  rights: "Original footage", review: reviewer, source: evidence, body: "Private generated content." };
const contact = (id: string) => ({
  id, name: "Private Person", company: "Private Company", segment: "Independents", role: "buyer",
  profiles: { email: id + "@private.example" }, sources: [evidence], basis: "consent", permission: "Private request",
  minor: false, banned: false, timeZone: "UTC", fit: { audience: true, market: true, stage: false, size: true },
});
function setup(options:object = {}) {
  const w = new Workspace(":memory:");
  onTestFinished(() => w.close());
  w.create({ brief:{ ...brief, ...options } });
  const tables = w.tables(product);
  const run = (command: string, value: unknown = {}) => w.run(product, command, value);
  run("advance", { milliseconds: 0 });
  const next = (value: unknown = {}) => agenda(w, product, value);
  const approve = (id: string) => {
    const { fingerprint } = tables.actions.get(id);
    run("approve", { id, reviewer, fingerprint });
    return fingerprint;
  };
  return { w, tables, run, next, approve };
}

test("inspects only available work, distinguishes expired leases and blocked reports, and keeps personal data out of the queue", () => {
  const { w, run, next } = setup();
  const first = next();
  expect(first.items).toContainEqual(expect.objectContaining({ reason: "roster-empty",
    next: { command: "contacts", input: {}, pointer: "", detail: { command: "roster", fields: ["contacts"] } } }));
  const available = first.items.find(item => item.reason === "available");
  expect(available?.next).toMatchObject({ command: "plan", input: {}, detail: { command: "claim", fields: ["agent","taskId"] } });
  const task = w.claim(product, { agent: "private-agent" });
  expect(task.taskId).toBe(available?.taskId);
  expect(next().taskCounts.leased).toBe(1);
  expect(next().items.some(row => row.taskId === task.taskId)).toBe(false);
  run("advance", { milliseconds: 1_800_000 });
  expect(next().items).toContainEqual(expect.objectContaining({ reason: "lease-expired", taskId: task.taskId }));
  const other = w.claim(product, { agent: "private-worker", taskId: task.taskId });
  run("report", { taskId: other.taskId, token: other.token, report: { status: "blocked", deliverables: [], sources: [],
    gaps: ["private evidence"], nextStep: "private instruction" } });
  const audit = w.store.verify();
  const result = next();
  expect(result.blockers).toContainEqual({ group: "agents", reason: "evidence-gap", count: 1 });
  expect(result.items).toContainEqual(expect.objectContaining({ reason: "evidence-gap", gaps: 1 }));
  expect(w.store.transaction(() => next())).toEqual(result);
  expect(w.store.verify()).toEqual(audit);
  expect(JSON.stringify(result)).not.toMatch(/private-|@|https:|credential|token|approve"|deliver"|run-due/i);
  expect(JSON.stringify(result)).not.toContain(other.token);
  for (const input of [{ offset: -1 }, { limit: 101 }, { limit: 0 }, { group: "other" }, { execute: true }, { id: "private" }]) {
    expect(() => next(input)).toThrow(/offset/);
  }
  expect(() => agenda(w, "other", {})).toThrow(/Unknown product/);
});

test("orders local dates on either side of the date line and separates permission gaps from cross-product opt-outs", () => {
  const { w, run, next } = setup();
  w.create({ brief: { ...brief, id: "other" } });
  const zone = "Pacific/Honolulu";
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: zone }).format(w.now());
  const later = new Date(w.now() + 3 * 86_400_000).toISOString().slice(0, 10);
  run("contact", { ...contact("private-due"), timeZone: zone, nextOn: today });
  run("contact", { ...contact("private-late"), timeZone: "Pacific/Kiritimati", nextOn: today });
  run("contact", { ...contact("private-next"), nextOn: later });
  run("contact", { ...contact("private-invalid"), nextOn: "private bad date" });
  run("contact", { ...contact("private-pending"), basis: "research" });
  run("contact", { ...contact("private-expiring"), scope: { channel: "email", expiresAt: w.now() + 1 } });
  run("advance", { milliseconds: 1 });
  const rows = next({ group: "contacts" });
  expect(rows.items).toHaveLength(6);
  expect(rows.items[0]).toMatchObject({ timing: "overdue", reason: "follow-up", timeZone: "Pacific/Kiritimati",
    next: { command: "contacts", input: {}, pointer: "/1" } });
  expect(rows.items[1]).toMatchObject({ timing: "due", timeZone: zone, nextOn: today });
  expect(rows.items.at(-1)).toMatchObject({ timing: "later", nextOn: later });
  expect(rows.blockers).toContainEqual({ reason: "permission", count: 2, group: "contacts" });
  expect(rows.blockers).toContainEqual({ reason: "invalid-date", count: 1, group: "contacts" });
  const page = next({ group: "contacts", limit: 2 });
  expect(page.total).toBe(rows.items.length);
  expect(next({ group: "contacts", offset: page.nextOffset }).items).toEqual(rows.items.slice(2));
  expect(JSON.stringify(rows)).not.toMatch(/private-|@/i);
  w.run("other", "contact", contact("private-late"));
  w.run("other", "stop", { contactId: "private-late", reason: "Private refusal" });
  expect(next().items[0]).toMatchObject({ reason: "restricted", blocked: true, priority: 0 });
  expect(next({ group: "contacts" }).items.some(item => item.ref === rows.items[0].ref)).toBe(false);
  expect(agenda(w, "other", { group: "contacts" }).total).toBe(0);
  expect(next().optOutRequests).toBe(0);
});

const inbox = { ...account, channel: "email", sender: "team@studio.example", postalAddress: "1 Studio Lane" };
const letter = (id: string) => ({
  id, accountId: inbox.id, channel: inbox.channel, kind: "message", contactId: id, campaign: "private-pilot", source: evidence,
  subject: "Private invitation", body: "Private message. 1 Studio Lane. Reply STOP to opt out.",
});
function confirmed(w: Workspace, id: string, overrides: object = {}, delay = 0) {
  const run = (command: string, value: unknown) => w.run(product, command, value);
  run("contact", { ...contact(id), ...overrides });
  run("draft", letter(id));
  const tables = w.tables(product);
  const exact = tables.actions.get(id).fingerprint;
  run("approve", { id, reviewer, fingerprint: exact });
  w.store.transaction(() => reserve(tables, product, id, w.now(), exact));
  if (delay) run("advance", { milliseconds: delay });
  run("reconcile", { id, outcome: "confirmed", evidence: "private-receipt-" + id, reviewer });
}

// spec/engine/index.md, "Put safety and receipts first in a read-only operator queue"
test("surfaces a single private thread check fourteen days after confirmation and never treats silence as a reply", () => {
  const dir = mkdtempSync(join(tmpdir(), "agenda-threads-"));
  const path = join(dir, "private.sqlite");
  const w = new Workspace(path);
  const id = "private-first";
  const reviews = (workspace: Workspace) => agenda(workspace, product, { group: "contacts" }).items;
  try {
    w.create({ brief });
    w.run(product, "advance", { milliseconds: 0 });
    w.run(product, "account", inbox);
    confirmed(w, id, {}, day);
    const dueAt = w.now() + 14 * day;
    w.run(product, "advance", { milliseconds: 14 * day - 1 });
    expect(reviews(w)).toEqual([]);
    w.run(product, "advance", { milliseconds: 1 });
    const audit = w.store.verify();
    const due = reviews(w);
    expect(due).toMatchObject([{ reason: "thread-review", dueAt, timing: "due", blocked: false,
      next: { command: "status", pointer: "/actions/0", detail: { command: "action", fields: ["id"] } } }]);
    expect(JSON.stringify(due)).not.toMatch(/private-|@|https:|fingerprint|draft|deliver|approve/i);
    expect(reviews(w)).toEqual(due);
    expect(() => w.run(product, "draft", { ...letter(id), id: "answer", kind: "reply", parent: id })).toThrow(/human conversation/);
    expect(w.store.verify()).toEqual(audit);
    const reopened = new Workspace(path);
    try {
      expect(reviews(reopened)).toEqual(due);
      expect(reopened.tables(product).actions.list()).toHaveLength(1);
      expect(reopened.store.verify()).toEqual(audit);
    } finally { reopened.close(); }
    const run = (command: string, input: unknown) => w.run(product, command, input);
    run("advance", { milliseconds: day });
    expect(reviews(w)).toMatchObject([{ timing: "overdue", ref: due[0].ref }]);
    run("challenge", { id: inbox.id, evidence });
    expect(reviews(w)).toEqual([]);
    run("resolve", { id: inbox.id, evidence });
    run("lockdown", { reviewer, reason: "Review" });
    expect(reviews(w)).toEqual([]);
    run("unlock", { reviewer, reason: "Ready" });
    expect(reviews(w)).toMatchObject([{ ref: due[0].ref }]);
    run("reply", { id: "response", actionId: id, from: contact(id).profiles.email, body: "Can we meet next week?" });
    expect(reviews(w)).toMatchObject([{ reason: "reply", next: { pointer: "/replies/0" } }]);
    run("forget", { id });
    expect(reviews(w)).toEqual([]);
  } finally {
    w.close();
    rmSync(dir, { force: true, recursive: true });
  }
});

// spec/engine/index.md, "Put safety and receipts first in a read-only operator queue"
// spec/engine/index.md, "Story: Attribute replies and honor opt-outs"
test("keeps separate reminders for two parent messages to one person and closes only the answered parent", () => {
  const { w, tables, run, approve, next } = setup();
  run("account", inbox);
  const first = "private-first", second = "private-second";
  confirmed(w, first);
  function reserveLetter(id: string, parent?: string) {
    run("draft", { ...letter(first), id, subject: "Private question " + id, ...(parent ? { kind: "reply", parent } : {}) });
    const exact = approve(id);
    w.store.transaction(() => reserve(tables, product, id, w.now(), exact));
  }
  const confirm = (id: string) => run("reconcile", { id, outcome: "confirmed", evidence: "private-receipt-" + id, reviewer });
  const incoming = (id: string, actionId: string, body: string) => run("reply", { id, actionId, from: contact(first).profiles.email, body });
  const reminders = () => next({ group: "contacts" }).items;
  reserveLetter(second);
  confirm(second);
  incoming("private-original", first, "Can we meet next week?");
  incoming("private-other", second, "Can my team join?");
  incoming("private-newest", first, "Can we meet on Friday?");
  expect(run("status")).toMatchObject({ replies: [{ id: "private-original" }, { id: "private-other" }, { id: "private-newest" }] });
  const audit = w.store.verify();
  const open = reminders();
  expect(open).toMatchObject([
    { reason: "reply", next: { command: "status", pointer: "/replies/1" } },
    { reason: "reply", next: { command: "status", pointer: "/replies/2" } },
  ]);
  expect(open[0].ref).not.toBe(open[1].ref);
  expect(JSON.stringify(open)).not.toMatch(/private-|@|can we meet|my team/i);
  expect(w.store.verify()).toEqual(audit);
  reserveLetter("private-answer", first);
  expect(reminders()).toEqual(open);
  confirm("private-answer");
  expect(reminders()).toEqual([open[0]]);
  run("pause", { reason: "Review" });
  expect(reminders()).toEqual([]);
  run("resume", { reason: "Resume review" });
  expect(reminders()).toEqual([open[0]]);
  incoming("private-stop", first, "STOP");
  expect(reminders()).toEqual([]);
});

// spec/engine/index.md, "Put safety and receipts first in a read-only operator queue"
test("lets saved dates, earlier outcomes, cross-product work and any response override derived reminders", () => {
  const { w, run, next, tables } = setup();
  run("advance", { milliseconds: day + 12 * 3_600_000 - w.now() % day });
  run("account", inbox);
  confirmed(w, "private-planned", { nextOn: new Date(w.now() + 20 * day).toISOString().slice(0, 10) });
  confirmed(w, "private-cold", { basis: "business" });
  confirmed(w, "private-expiry", { scope: { channel: "email", expiresAt: w.now() + 14 * day } });
  confirmed(w, "private-away");
  confirmed(w, "private-outcome");
  confirmed(w, "private-intro", { role: "investor", basis: "intro", introduction: "Private introduction" });
  confirmed(w, "private-elsewhere", { profiles: { email: "f.ir.st+inquiry@gmail.com" } });
  run("reply", { id: "ooo", actionId: "private-away", from: contact("private-away").profiles.email, body: "I am out of office." });
  expect(tables.replies.get("ooo").type).toBe("away");
  run("attribute", { id: "meeting", actionId: "private-outcome", event: "meeting", evidence });
  run("advance", { milliseconds: 14 * day });
  const checks = () => next({ group: "contacts" }).items.filter(item => item.reason === "thread-review");
  expect(checks()).toHaveLength(2);
  expect(next({ group: "contacts" }).items.map(item => item.reason).sort()).toEqual(["follow-up", "permission", "thread-review", "thread-review"]);
  w.create({ brief: { ...brief, id: "other" } });
  w.run("other", "account", { ...inbox, sender: "different@studio.example" });
  w.run("other", "contact", { ...contact("same"), profiles: { email: "first@googlemail.com" } });
  w.run("other", "draft", letter("same"));
  expect(checks()).toHaveLength(1);
  w.run("other", "contact", contact("private-intro"));
  w.run("other", "stop", { contactId: "private-intro", reason: "Do not contact" });
  expect(checks()).toEqual([]);
  expect(tables.actions.list()).toHaveLength(7);
});

// spec/engine/index.md, "Story: Plan a launch"
// spec/engine/index.md, "Story: Measure acquisition"
// spec/engine/index.md, "Keep professional research separate from permission"
test("uses the selected audience for contact reminders and holds approved mail after tracking is revoked", () => {
  const audience = { id:"Independents", campaign:"pilot", audience:"Independent teams", hypothesis:"Offer a pilot",
    channels:["email"], successMetric:"activation" };
  const { w, run, next, approve } = setup({ audiences:[audience] });
  w.create({ brief:{ ...brief, id:"public", audiences:[{ ...audience, channels:["x"] }] } });
  expect(agenda(w, "public", { group:"setup" }).items).toEqual([]);
  expect(next({ group:"setup" }).items).toMatchObject([{ reason:"roster-empty" }]);
  const today = new Date(w.now()).toISOString().slice(0,10);
  run("contact", { ...contact("eligible"), nextOn:today, scope:{ channel:"email", campaign:"pilot" } });
  run("contact", { ...contact("other"), nextOn:today, scope:{ channel:"email", campaign:"unrelated" } });
  run("contact", { ...contact("outside"), nextOn:today, segment:"Other" });
  const reminders = next({ group:"contacts" });
  expect(reminders.items.filter(item => item.reason === "permission")).toMatchObject([
    { next:{ pointer:"/1" }, blocked:true, nextOn:today, timing:"due" },
  ]);
  expect(reminders.items.filter(item => item.reason === "audience-review")).toMatchObject([
    { next:{ pointer:"/2", detail:{ command:"contact-review" } }, blocked:true, nextOn:today, timing:"due" },
  ]);
  expect(reminders.items.filter(item => item.reason === "follow-up")).toMatchObject([{ next:{ pointer:"/0" } }]);
  run("account", { ...account, channel:"email", sender:"team@studio.example", postalAddress:"1 Studio Lane" });
  const tag = analyticsCommand(w, product, { operation:"issue", campaign:"pilot", actionId:"invite",
    contactId:"eligible", consent:true, evidence:"Documented pilot opt-in" });
  if (!("tracking" in tag)) throw new Error("Missing email measurement");
  run("draft", { id:"invite", channel:"email", accountId:account.id, kind:"message", subject:"Invitation",
    contactId:"eligible", body:"Pilot. 1 Studio Lane. Reply STOP to opt out.", source:evidence, campaign:"pilot", tracking:tag.tracking });
  approve("invite");
  expect(next({ group:"publishing" }).items).toMatchObject([{ reason:"approved-review" }]);
  analyticsCommand(w, product, { operation:"revoke", id:tag.id });
  const held = next({ group:"publishing" });
  expect(held.items).toMatchObject([{ reason:"route-held", blocked:true }]);
  expect(JSON.stringify(held)).not.toContain(tag.tracking.token);
});

// spec/engine/index.md, "Put safety and receipts first in a read-only operator queue"
// spec/engine/index.md, "Keep professional research separate from permission"
test("keeps overdue investor reviews ahead of undated work without authorizing an introduction or a follow-up", () => {
  const audience = { id:"Funds", campaign:"seed", audience:"Early stage funds", hypothesis:"Check mandate",
    channels:["email"], successMetric:"activation" };
  const { w, tables, run, next } = setup({ motion:"fundraise", audiences:[audience] });
  const timeZone = "Pacific/Kiritimati";
  const nextOn = new Intl.DateTimeFormat("sv-SE", { timeZone:"Pacific/Honolulu" }).format(w.now());
  const investor = (id:string) => ({ ...contact(id), role:"investor", timeZone, nextOn });
  run("contact", { ...investor("undated"), nextOn:"private invalid date" });
  run("contact", investor("review"));
  run("contact", { ...investor("held"), scope:{ channel:"email", campaign:"another" } });
  const queue = () => next({ group:"contacts" });
  const audit = w.store.verify();
  const reminders = queue();
  const overdue = { blocked:true, priority:2, timing:"overdue", timeZone, nextOn };
  expect(reminders.items).toMatchObject([
    { ...overdue, reason:"audience-review", next:{ pointer:"/1", detail:{ command:"contact-review" } } },
    { ...overdue, reason:"audience-held", next:{ pointer:"/2" } },
    { reason:"audience-review", blocked:true, priority:4 },
  ]);
  expect(reminders.items[1].next.detail).toBeUndefined();
  expect(reminders.items[2].nextOn).toBeUndefined();
  expect(JSON.stringify(reminders)).not.toMatch(/private invalid|private-|Private Person|Private Company|@|https:/iu);
  expect(w.store.verify()).toEqual(audit);
  const review = { operation:"audience", id:"review", adultConfirmed:true, segment:audience.id, campaign:audience.campaign };
  expect(() => run("contact-review", { ...review, id:"held" })).toThrow("conflicting scope");
  const { preview } = S.decodeUnknownSync(S.Struct({ preview:S.String }))(run("contact-review", review));
  expect(run("contact-review", { ...review, preview, reviewer })).toMatchObject({ committed:true, permissionChanged:false });
  expect(tables.contacts.get("review")).toMatchObject({ segment:audience.id, nextOn, timeZone, fit:{ audience:false } });
  expect(queue().items.filter(item => item.reason === "introduction")).toMatchObject([{ ...overdue }]);
  expect(queue().items.some(item => item.reason === "follow-up")).toBe(false);
  expect(tables.permissions.list()).toEqual([]);
  expect(tables.actions.list()).toEqual([]);
  run("stop", { contactId:"held", reason:"Withdrawn" });
  expect(queue().items.some(item => item.reason === "audience-held")).toBe(false);
  expect(next({ group:"safety" }).items).toContainEqual(expect.objectContaining({ reason:"restricted", blocked:true }));
  run("pause", { reason:"Review holds" });
  expect(queue().items).toEqual([]);
});

test("holds a scheduled post during account challenges, active attempts, timeouts and workspace freeze", () => {
  const { w, tables, run, next, approve } = setup();
  run("account", account);
  const dueAt = w.now() + 5_000;
  run("draft", { ...post, dueAt });
  const schedule = () => next({ group: "publishing" }).items[0];
  expect(schedule()).toMatchObject({ reason: "draft-review", blocked: true, next: { command: "schedule", pointer: "/posts/0" } });
  const hash = approve(post.id);
  expect(schedule()).toMatchObject({ reason: "scheduled", timing: "later", dueAt });
  run("advance", { milliseconds: 5_000 });
  expect(schedule()).toMatchObject({ reason: "post-due", timing: "due" });
  run("challenge", { id: account.id, evidence });
  expect(schedule()).toMatchObject({ reason: "account-unavailable", blocked: true });
  run("resolve", { id: account.id, evidence });
  w.store.transaction(() => reserve(tables, product, post.id, w.now(), hash, { token: "private-flight" }));
  run("draft", { ...post, id: "private-other" });
  expect(schedule()).toMatchObject({ reason: "account-busy" });
  run("lockdown", { reason: "Private freeze", reviewer });
  const frozen = next();
  expect(frozen).toMatchObject({ locked: true, paused: true, groups: { safety: 1, receipts: 1 }, total: 2 });
  expect(frozen.items.map(item => item.reason)).toEqual(["lockdown", "in-flight"]);
  expect(JSON.stringify(frozen)).not.toMatch(/private-|token|fingerprint|approve"|deliver"/i);
  expect(next({ group: "agents" }).items).toEqual([]);
  run("advance", { milliseconds: 600_000 });
  expect(next().items[1].reason).toBe("expired-flight");
  run("reconcile", { id: post.id, reviewer, outcome: "uncertain", evidence });
  expect(next().items[1].reason).toBe("receipt-missing");
  run("reconcile", { id: post.id, reviewer, outcome: "confirmed", evidence });
  expect(next().items.map(item => item.reason)).toEqual(["lockdown"]);
  run("unlock", { reviewer, reason: "Resolved" });
  run("pause", { reason: "Check again" });
  expect(next().items.map(item => item.reason)).toEqual(["paused"]);
  run("resume", { reason: "Resolved" });
  const amendment = { brief: { ...brief, goals: ["Revise the offer"] }, reason: "Private learning" };
  const { preview } = S.decodeUnknownSync(S.Struct({ preview: S.String }))(run("brief-review", amendment));
  run("brief-review", { ...amendment, reviewer, preview });
  expect(next().briefRevision).toBe(1);
  expect(schedule()).toMatchObject({ reason: "brief-changed", blocked: true });
});

// spec/engine/index.md, "Story: Measure acquisition"
test("routes private paid coverage checks through ad-results, including daily refresh, freeze and final reconciliation", () => {
  const { w, next } = setup();
  const key = "private-sponsor";
  const channel = "google-ads";
  w.create({ brief: { ...brief, id: key, channels: [channel], evidence: [evidence] },
    limits: { turns: 50, sends: 5, armed: true, perTask: 5000, daily: 5000, monthly: 5000 } });
  const run = (command: string, value: unknown) => w.run(key, command, value);
  const advance = (milliseconds: number) => run("advance", { milliseconds });
  const start = w.now();
  const end = start + 3 * day;
  run("account", { ...account, channel });
  const source = { url: evidence, observedOn: new Date(start).toISOString().slice(0, 10) };
  const cite = (claim: string) => ({ ...source, claim });
  const plan = {
    id: "private-placement", campaign: "pilot", channel, accountId: account.id, headline: cite("Venue tours"),
    alternatives: ["Visit local markets", "Meet the guides"].map(cite),
    claims: ["Choose a local route", "Listen while you walk"].map(cite),
    market: "West", destination: evidence, category: "standard", keyword: "venue tours", match: "phrase",
    goal: "visit", currency: "USD", amountCents: 1200, authorizedCents: 1200, authorization: source, begins: start, ends: end,
  };
  const inspect = () => {
    const packet = distribution(w, key, { op: "preview", plan });
    if (packet.op !== "preview") throw new Error("Expected ad preview");
    return packet;
  };
  for (const fact of [plan.headline, ...plan.alternatives, ...plan.claims, ...inspect().required]) {
    run("attest", { ...fact, reviewer, note: "Simulated placement" });
  }
  const drafted = distribution(w, key, { op: "draft", plan, preview: inspect().preview });
  if (drafted.op !== "draft") throw new Error("Expected ad draft");
  const id = drafted.action.packet.id;
  const exact = drafted.action.fingerprint;
  run("approve", { id, reviewer, fingerprint: exact });
  w.store.transaction(() => reserve(w.tables(key), key, id, start, exact));
  run("reconcile", { id, reviewer, outcome: "confirmed", evidence: "private-ad-receipt" });
  const paid = () => agenda(w, key).items.filter(item => item.next.command === "ad-results");
  const measure = (through: number) => {
    const rows = [{
      actionId: id, fingerprint: exact, channel, receipt: fingerprint("private-ad-receipt"), level: "ad", format: "responsive-search",
      currency: "USD", runRef: fingerprint("run"), adRef: fingerprint("ad"), proof: fingerprint(["report", through]),
      from: start, through, observed: w.now(), mediaCents: 450, otherCents: 0, impressions: 200, clickKind: "clicks", clicks: 3,
    }];
    const result = adResults(w, key, { rows });
    if (result.op !== "preview") throw new Error("Expected billing preview");
    adResults(w, key, { rows, preview: result.preview, reviewer: "review-operator" });
  };
  expect(paid()).toMatchObject([{ reason: "ad-missing", group: "receipts", priority: 1, blocked: true,
    next: { command: "ad-results", pointer: "/placements/0", input: {} } }]);
  expect(agenda(w, key, { group: "measurement" }).items).toEqual([]);
  advance(1000);
  measure(w.now());
  advance(day - 1);
  expect(paid()).toEqual([]);
  advance(1);
  expect(paid()).toMatchObject([{ reason: "ad-stale", priority: 1 }]);
  run("pause", { reason: "Hold for review" });
  const before = w.store.verify();
  expect(w.store.transaction(paid)).toMatchObject([{ reason: "ad-paused", priority: 0 }, { reason: "ad-stale", priority: 1 }]);
  expect(JSON.stringify(paid())).not.toMatch(/private-|distribution-|[0-9a-f]{64}|fingerprint|claim"|approve"/iu);
  expect(next().items.some(item => item.next.command === "ad-results")).toBe(false);
  expect(w.store.verify()).toEqual(before);
  run("resume", { reason: "Reviewed" });
  measure(w.now());
  expect(paid()).toEqual([]);
  advance(end - w.now());
  expect(paid()).toMatchObject([{ reason: "ad-verify-stop", priority: 0 }, { reason: "ad-final-missing", priority: 1 }]);
  measure(end);
  expect(paid()).toMatchObject([{ reason: "ad-verify-stop", priority: 0 }]);
});

test("keeps a missing video sample distinct from missing views and a measured zero", () => {
  const { w, tables, run, next, approve } = setup();
  const dir = mkdtempSync(join(tmpdir(), "agenda-"));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, "private.mp4");
  writeFileSync(path, Buffer.from(socialExamples.youtube.videoBase64, "base64"));
  const asset = "private-asset";
  run("account", { ...account, channel: "youtube" });
  registerAsset(w, product, { id: asset, description: "Private video", path });
  expect(next({ group: "publishing" }).items[0].reason).toBe("asset-review");
  run("asset-review", { id: asset, stage: "VideoScript", evidence });
  run("asset-review", { id: asset, stage: "VideoVoiceRender", safetyLintPass: true, evidence });
  run("asset-review", { id: asset, stage: "VideoQa", qaApproved: true, evidence });
  expect(next({ group: "publishing" }).items[0].reason).toBe("asset-available");
  run("draft", { ...post, asset, channel: "youtube" });
  const hash = approve(post.id);
  w.store.transaction(() => reserve(tables, product, post.id, w.now(), hash));
  expect(next({ group: "measurement" }).total).toBe(0);
  run("reconcile", { id: post.id, reviewer, outcome: "confirmed", evidence });
  const metrics = () => next({ group: "measurement" });
  expect(metrics().items[0]).toMatchObject({ reason: "video-missing", next: { detail: { command: "history", fields: ["id"] } } });
  run("measure", { actionId: post.id, views: null, likes: 1, observed: w.now(), evidence });
  expect(metrics().items[0].reason).toBe("views-unknown");
  run("advance", { milliseconds: 1 });
  run("measure", { actionId: post.id, views: 0, observed: w.now(), evidence });
  expect(metrics().items).toEqual([]);
  expect(tables.samples.list()).toHaveLength(2);
});

// spec/engine/index.md, "Story: Qualify a deal"
test("keeps custom milestones open until the adapter's final stage", () => {
  const target = { id:"renewal", name:"Renewal", outcome:"Renewed", guidance:"Confirm a second booking", roles:["buyer"],
    stages:["research","won","renewed"], requirements:[{ key:"request", requirement:"Confirm the request" }] };
  const { w, run, next } = setup({ target });
  const observedOn = new Date(w.now()).toISOString().slice(0,10);
  const claim = "Renewal requested";
  run("attest", { url:evidence, observedOn, claim, reviewer, note:"Reviewed locally" });
  const id = "lead";
  const details = { motion:"custom", target:target.id, facts:{ request:{ source:evidence, fact:claim, confirmed:true } } };
  expect(run("opportunity", { id, details, evidence })).toMatchObject({ review:{ ready:true } });
  const pipeline = () => next({ group:"pipeline" });
  expect(pipeline()).toMatchObject({ motion:"renewal", items:[{ reason:"opportunity-review" }] });
  for (const stage of ["won","renewed"]) {
    const input = { id, stage, evidence:"Confirmed booking", source:{ url:evidence, observedOn } };
    const source = S.decodeUnknownSync(S.Struct({ url:S.String, observedOn:S.String, claim:S.String }))(run("stage-source", input));
    run("attest", { ...source, reviewer, note:"Checked booking" });
    run("stage", { ...input, source });
    expect(pipeline().items.map(row => row.reason)).toEqual(stage === "won" ? ["opportunity-review"] : []);
  }
});

test("uses current evidence across five motions and drops terminal opportunities", () => {
  const { w } = setup();
  for (const motion of ["product","job","recruit","fundraise","gpu"]) {
    w.create({ brief: { ...brief, id: motion, motion } });
    w.run(motion, "opportunity", { id: "private-lead", details: { motion }, evidence });
    const result = agenda(w, motion, { group: "pipeline" });
    expect(result.motion).toBe(motion);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({ reason: "qualification-gap", blocked: true,
      next: { command: "opportunities", input: {}, pointer: "/0" } });
    expect(result.items[0].gaps).toBeGreaterThan(0);
    expect(JSON.stringify(result)).not.toMatch(/private-|@|https:/i);
  }
  w.run("product", "opportunity", { id: "other", details: motionExamples.product, evidence });
  expect(agenda(w, "product", { group: "pipeline" }).items.map(item => item.reason)).toEqual(["qualification-gap", "opportunity-review"]);
  w.run("product", "stage", { id: "other", stage: "lost", evidence });
  expect(agenda(w, "product", { group: "pipeline" }).items.map(item => item.reason)).toEqual(["qualification-gap"]);
});
