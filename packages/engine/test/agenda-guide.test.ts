// spec/engine/index.md, "Story: Coordinate parallel agents"
// spec/engine/index.md, "Story: Qualify a job, recruiting mandate or compute deal"
// spec/engine/index.md, "Story: Prepare a paced campaign from sourced agent work"
import { Schema as S } from "effect";
import { expect, onTestFinished, test } from "vitest";
import { agenda } from "../src/agenda.ts";
import { Workspace } from "../src/engine.ts";
import { planLaunch } from "../src/strategy.ts";

const productId = "studio";
const segment = "private-operators";
const campaign = "private-trial";
const actor = "private-owner";
const url = "https://studio.example/";
const description = "A recorded audio walk.";
const contact = {
  id: "private-contact", name: "Hidden Reviewer", company: "Private Studios", role: "buyer", segment, timeZone: "UTC",
  profiles: { email: "review@private.example" }, sources: ["https://private.example/team"], minor: false, banned: false,
  basis: "consent", permission: "Private pilot request", fit: { audience: true, market: true, stage: true, size: true },
};
const account = { id: "private-mail", channel: "email", sender: "desk@studio.example", postalAddress: "1 Market Street",
  dailyCap: 10, warmupDay: 15, risk: 0, linkFree: false, suspended: false };
const target = { id: "pilot", name: "Pilot", outcome: "Launch", guidance: "Review the request.", roles: ["buyer"],
  stages: ["research", "launched"], requirements: [{ key: "pilot", requirement: "Verify pilot interest." }] };
const request = { id: campaign, accountId: account.id, segment, taskId: "prepare-email", deliverable: "message-preview",
  limit: 1, subject: "Review our walk" };
const source = S.Struct({ url: S.String, observedOn: S.String, claim: S.String });
const review = S.decodeUnknownSync(S.Struct({ review: S.Struct({ sources: S.Array(source) }) }));

function setup(motion = "product", split = false) {
  const w = new Workspace(":memory:");
  onTestFinished(() => w.close());
  const audiences = [{ id: segment, campaign, audience: "Local venues", hypothesis: "Venues run pilots",
    channels: ["email"], successMetric: "outcome" }];
  const { product } = w.create({ brief: {
    id: productId, name: "Studio", description, url, audience: "Operators", markets: ["East"], goals: ["Trial"],
    channels: ["email"], ...(split ? { audiences } : {}), ...(motion === "custom" ? { target } : { motion }),
  } });
  const run = (command: string, value: unknown = {}) => w.run(productId, command, value);
  run("advance", { milliseconds: 0 });
  const queue = () => agenda(w, productId);
  const find = (reason: string) => queue().items.find(row => row.reason === reason);
  const prepare = () => {
    const fact = { id: "product", url, observedOn: new Date(product.created).toISOString().slice(0, 10), claim: description };
    for (const task of planLaunch(product.brief)) {
      const { taskId, token } = w.claim(productId, { agent: actor, taskId: task.id });
      const deliverables = task.deliverables.map(name => ({ name, sourceIds: [fact.id],
        content: name === request.deliverable ? "Hello {{name}}, would you review the pilot?" : "Inspect the walk." }));
      run("report", { taskId, token, report: { status: "ready", gaps: [], sources: [fact], deliverables, nextStep: "Read privately." } });
      if (task.channel === "email") break;
    }
  };
  return { w, run, queue, find, prepare };
}

test("starts each motion with a relevant private research route and only points qualified roles to missing opportunities", () => {
  for (const [motion, first, role] of [
    ["job","job-watch","employer"], ["recruit","job-watch","candidate"], ["fundraise","fund-research","investor"],
    ["gpu","company-scout","buyer"], ["custom","company-scout","buyer"],
  ]) {
    const { run, find, w } = setup(motion);
    const before = w.store.verify();
    expect(find(first)?.next).toMatchObject({ command: "status", pointer: "/settings/brief",
      detail: { command: motion === "fundraise" ? "research" : first } });
    expect(w.store.verify()).toEqual(before);
    run("contact", { ...contact, role, ...(role === "investor" ? { basis: "intro", introduction: "Introduced privately" } : {}) });
    expect(find("opportunity-needed")?.next).toMatchObject({ command: "contacts", pointer: "/0",
      detail: { command: "opportunity", fields: ["id","contactId","details","evidence"] } });
    expect(find("campaign-preview")).toBeUndefined();
    run("stop", { contactId: contact.id, reason: "Withdrawn" });
    expect(find("opportunity-needed")).toBeUndefined();
  }
});

test("points to a sourced product preview without embedding the private input or creating a draft", () => {
  const { w, run, find, queue, prepare } = setup();
  expect(find("company-scout")?.next.detail?.fields).toContain("titles");
  run("contact", contact);
  expect(find("campaign-preview")).toBeUndefined();
  prepare();
  expect(find("account-missing")).toBeDefined();
  run("account", account);
  const audit = w.store.verify();
  expect(find("campaign-preview")).toMatchObject({
    group: "publishing", blocked: false, channel: "email",
    account: { command: "status", pointer: "/accountDetails/0/id" }, segment: { command: "contacts", pointer: "/0/segment" },
    next: { command: "plan", detail: { command: "campaign-preview" } },
  });
  expect(find("campaign-preview")).toHaveProperty("next.detail.fields", expect.arrayContaining(Object.keys(request)));
  expect(find("opportunity-needed")).toBeUndefined();
  expect(run("campaign-preview", request)).toMatchObject({ eligible: [{ contactId: contact.id }] });
  for (const value of [segment, contact.name, account.id, actor, contact.profiles.email, description, "would you review"]) {
    expect(JSON.stringify(queue())).not.toContain(value);
  }
  expect(w.tables(productId).actions.list()).toEqual([]);
  expect(w.store.verify()).toEqual(audit);
  run("lockdown", { reason: "Freeze", reviewer: actor });
  expect(find("campaign-preview")).toBeUndefined();
  run("unlock", { reason: "Resume", reviewer: actor });
  run("account", { ...account, suspended: true });
  expect(find("account-held")).toBeDefined();
  expect(find("campaign-preview")).toBeUndefined();
});

test("holds a split custom campaign through qualification, then retires the hint on exact draft creation", () => {
  const { run, find, queue, prepare } = setup("custom", true);
  run("account", account);
  run("contact", { ...contact, scope: { channel: "email", campaign } });
  prepare();
  expect(find("opportunity-needed")?.next.detail?.fields).toContain("campaign");
  expect(find("campaign-preview")).toBeUndefined();
  const opportunity = { id: "private-pilot", contactId: contact.id, campaign, evidence: "Requested pilot",
    details: { motion: "custom", target: target.id, facts: {
      pilot: { source: url + "pilot", fact: "The venue requested a trial.", confirmed: true },
    } } };
  const result = review(run("opportunity", opportunity));
  expect(find("opportunity-needed")).toBeUndefined();
  expect(find("qualification-gap")).toBeDefined();
  expect(find("campaign-preview")).toBeUndefined();
  for (const row of result.review.sources) run("attest", { ...row, reviewer: actor, note: "Inspected evidence." });
  expect(run("opportunity", opportunity)).toMatchObject({ review: { ready: true } });
  expect(find("campaign-preview")).toBeDefined();
  expect(JSON.stringify(queue())).not.toMatch(/private-|Hidden Reviewer|Requested pilot|https:|@/u);
  const exact = { ...request, taskId: segment + ".prepare-email" };
  const { preview } = S.decodeUnknownSync(S.Struct({ preview: S.String }))(run("campaign-preview", exact));
  expect(run("campaign-draft", { ...exact, preview })).toMatchObject({ drafts: [{ packet: { opportunityId: opportunity.id } }] });
  expect(find("campaign-preview")).toBeUndefined();
  expect(find("draft-review")).toBeDefined();
});

test("avoids suggesting qualification for the wrong role, an unreviewed introduction or a conflicting scope", () => {
  for (const fields of [{ role: "partner" }, { role: "investor" },
    { role: "investor", basis: "intro", introduction: "Approved intro", scope: { channel: "email", campaign: "other" } }]) {
    const { run, find } = setup("fundraise", true);
    run("contact", { ...contact, ...fields });
    expect(find("opportunity-needed")).toBeUndefined();
    expect(find("campaign-preview")).toBeUndefined();
  }
});
