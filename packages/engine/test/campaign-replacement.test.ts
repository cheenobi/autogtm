// spec/engine/index.md, "Story: Prepare a paced campaign from sourced agent work"
// spec/engine/index.md, "Story: Review one exact action before release"
import { Schema as S } from "effect";
import { expect, onTestFinished, test } from "vitest";
import { agenda } from "../src/agenda.ts";
import { reserve } from "../src/dispatch.ts";
import { Workspace } from "../src/engine.ts";
import { planLaunch } from "../src/strategy.ts";

const product = "pilot";
const segment = "guides";
const reviewer = "Studio reviewer";
const brief = { id: product, name: "Walk", url: "https://walk.example/", description: "A sound walk.",
  channels: ["email"], evidence: ["record:trial"], markets: ["East"], audience: "Venues", goals: ["Arrange a trial"],
  audiences: [{ id: segment, campaign: "spring", audience: "Guides", hypothesis: "Guides try the walk.",
    channels: ["email"], successMetric: "meeting" }] };
const account = { id: "desk", channel: "email", sender: "desk@walk.example", postalAddress: "1 Studio Lane",
  dailyCap: 12, warmupDay: 10, suspended: false, risk: 0, linkFree: true };
const request = { id: "spring", accountId: account.id, taskId: "guides.prepare-email", segment, limit: 1,
  deliverable: "message-preview", subject: "Walk trial" };
const preview = S.decodeUnknownSync(S.Struct({ preview: S.String }));
const exact = S.decodeUnknownSync(S.Struct({ id: S.String, fingerprint: S.String }));
const proposal = S.decodeUnknownSync(S.Struct({ preview: S.String, eligible: S.NonEmptyArray(S.Struct({
  contactId: S.String, packet: S.JsonObject,
})) }));
const batch = S.decodeUnknownSync(S.Struct({ drafts: S.NonEmptyArray(S.Struct({ packet: S.Struct({ id: S.String }) })) }));
type Selection = { id: string; fingerprint: string };

function setup() {
  const w = new Workspace(":memory:");
  onTestFinished(() => w.close());
  const { product: initial } = w.create({ brief });
  const tables = w.tables(product);
  const run = (command: string, input: unknown) => w.run(product, command, input);
  run("advance", { milliseconds: 0 });
  const source = { url: "record:trial", claim: "Ask about a private trial.",
    observedOn: new Date(initial.created).toISOString().slice(0, 10) };
  const attest = (note: string) => run("attest", { ...source, reviewer, note });
  const prepare = () => {
    for (const task of planLaunch(tables.products.get(product).brief)) {
      const { token, taskId } = w.claim(product, { agent: "Analyst", taskId: task.id });
      const deliverables = task.deliverables.map(name => ({ name, content: "Would you like a private trial?", sourceIds: ["pilot"] }));
      run("report", { taskId, token, report: { status: "ready", gaps: [], deliverables,
        sources: [{ ...source, id: "pilot" }], nextStep: "Review the invitation." } });
      if (task.id === request.taskId) break;
    }
  };
  const contact = (id: string) => run("contact", {
    id, name: "Guide " + id, company: "Venue", role: "buyer", segment, profiles: { email: id + "@venue.example" },
    sources: ["https://venue.example/team"], basis: "consent", permission: "Requested an outline",
    timeZone: "UTC", minor: false, banned: false, fit: { audience: true, market: true, stage: true, size: true },
  });
  const commit = (input: object) => {
    const plan = proposal(run("campaign-preview", input));
    const { drafts } = batch(run("campaign-draft", { ...input, preview: plan.preview }));
    const { id } = drafts[0].packet;
    return exact({ id, fingerprint: tables.actions.get(id).fingerprint });
  };
  const approve = (selection: Selection) => run("approve", { ...selection, reviewer });
  const cancel = ({ id }: Selection) => run("reconcile", { id, outcome: "cancelled", reviewer, evidence: "Verified no delivery" });
  const claim = ({ id, fingerprint }: Selection) => w.store.transaction(() => reserve(tables, product, id, w.now(), fingerprint));
  attest("Verified the trial.");
  prepare();
  run("account", account);
  contact("alex");
  const first = commit(request);
  return { w, run, tables, first, commit, contact, claim, prepare, approve, cancel, attest };
}

// spec/engine/index.md, "Story: Plan a launch from product evidence"
test("a revised split campaign replaces one reviewed cancellation without inheriting approval or replaying a send", () => {
  const { w, run, tables, first, commit, contact, claim, prepare, approve, cancel } = setup();
  approve(first);
  const change = { brief: { ...brief, goals: ["Offer a guided visit"] }, reason: "Current invitation" };
  run("brief-review", { ...change, ...preview(run("brief-review", change)), reviewer });
  expect(() => claim(first)).toThrow("brief changed");
  cancel(first);
  const old = tables.actions.get(first.id);
  const hash = w.store.activity(product).filter(entry => entry.collection === "action" && entry.key === first.id).at(-1)?.hash;
  expect(hash).toBeTruthy();
  expect(old.state).toEqual({ phase: "Cancelled", attempts: 0 });
  prepare();
  expect(run("campaign-preview", request)).toMatchObject({ eligible: [] });
  contact("bea");
  const input = { ...request, replace: first, subject: "New visit" };
  const proposal1 = proposal(run("campaign-preview", input));
  expect(proposal1.eligible.map(row => row.contactId)).toEqual(["alex"]);
  expect(() => run("draft", proposal1.eligible[0].packet)).toThrow("exact campaign preview");
  expect(() => run("campaign-draft", { ...request, replace: first, preview: proposal1.preview })).toThrow("changed");
  const second = commit(input);
  expect(second.id).not.toBe(first.id);
  expect(tables.actions.get(second.id)).toMatchObject({
    packet: { campaign: request.id, contactId: "alex", subject: input.subject, replaces: { ...first, cancellationHash: hash } },
    state: { phase: "Draft", attempts: 0 },
  });
  expect(tables.actions.get(second.id).reviewedBy).toBeUndefined();
  expect(tables.actions.get(first.id)).toEqual(old);
  expect(() => approve({ ...second, fingerprint: first.fingerprint })).toThrow();
  expect(() => claim(second)).toThrow("Unapproved");
  expect(() => run("campaign-draft", { ...input, preview: proposal1.preview })).toThrow("Another action");
  approve(second);
  claim(second);
  expect(tables.actions.get(second.id).state).toEqual({ phase: "Reserved", attempts: 1 });
  cancel(second);
  expect(() => run("campaign-preview", { ...request, replace: second })).toThrow("never entered delivery");
  const reset = { ...tables.actions.get(second.id) };
  delete reset.reservedAt;
  w.store.transaction(() => tables.actions.put(second.id, { ...reset, state: { phase: "Cancelled", attempts: 0 } },
    w.now(), "restored earlier counters"));
  expect(() => run("campaign-preview", { ...request, replace: second })).toThrow("cancellation history");
  expect(tables.actions.get(first.id)).toEqual(old);
  expect(w.store.verify().count).toBeGreaterThan(0);
});

test("checks every link in a cancellation chain and rechecks current sources at approval and release", () => {
  const { w, run, tables, first, commit, claim, approve, cancel, attest } = setup();
  expect(() => run("campaign-preview", { ...request, replace: first })).toThrow("never entered delivery");
  cancel(first);
  const input = { ...request, replace: first };
  expect(() => run("campaign-preview", { ...input, limit: 2 })).toThrow("limit of one");
  expect(() => run("campaign-preview", { ...input, replace: { ...first, fingerprint: "wrong" } })).toThrow("exact");
  run("account", { ...account, id: "other", sender: "other@walk.example" });
  expect(() => run("campaign-preview", { ...input, accountId: "other" })).toThrow("exact");
  const second = commit(input);
  cancel(second);
  expect(() => run("campaign-preview", input)).toThrow("Another action");
  const third = commit({ ...request, replace: second });
  expect(new Set([first.id, second.id, third.id]).size).toBe(3);
  expect(tables.actions.get(third.id).packet.replaces?.id).toBe(second.id);
  approve(third);
  attest("The trial scope changed.");
  const before = w.store.verify();
  expect(() => approve(third)).toThrow("Campaign evidence changed");
  expect(() => claim(third)).toThrow("Campaign evidence changed");
  expect(agenda(w, product, { group: "publishing" }).items).toMatchObject([{ reason: "context-changed" }]);
  expect(w.store.verify()).toEqual(before);
});

test("a separate campaign message prevents a second path and suppression stays effective", () => {
  const { w, run, tables, first, cancel } = setup();
  cancel(first);
  const input = { ...request, replace: first };
  const plan = preview(run("campaign-preview", input));
  run("draft", { id: "manual", accountId: account.id, channel: "email", campaign: request.id, kind: "message",
    contactId: "alex", source: brief.url, subject: "Reply", body: "Trial information. 1 Studio Lane. Reply STOP to opt out." });
  expect(() => run("campaign-draft", { ...input, ...plan })).toThrow("Another action");
  expect(tables.actions.list()).toHaveLength(2);
  const other = setup();
  other.cancel(other.first);
  const replacement = { ...request, replace: other.first };
  const prior = preview(other.run("campaign-preview", replacement));
  other.run("stop", { contactId: "alex", reason: "No more invitations" });
  expect(other.run("campaign-preview", replacement)).toMatchObject({ eligible: [], held: [{ reason: "Suppressed recipient" }] });
  expect(() => other.run("campaign-draft", { ...replacement, ...prior })).toThrow("changed");
  expect(other.tables.actions.list()).toHaveLength(1);
  expect(w.store.verify().count).toBeGreaterThan(0);
});
