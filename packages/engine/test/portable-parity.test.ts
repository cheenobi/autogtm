import { randomUUID } from "node:crypto";
import { expect, onTestFinished, test } from "vitest";
import { reserve } from "../src/dispatch.ts";
import { Workspace } from "../src/engine.ts";
import { fingerprint } from "../src/ledger.ts";
import type { draft } from "../src/records.ts";
import { SocialFlight } from "../src/social-flight.ts";

const product = "pilot";
const source = "https://venue.example/workshop";
const brief = { id: product, name: "Workshops", url: source, description: "Local events", audience: "Studios",
  markets: ["Local"], goals: ["Bookings"], channels: ["email", "linkedin", "meta-ads", "newswire"] };
const account = (channel: string, sender: string) => ({
  id: channel, channel, sender, dailyCap: 8, warmupDay: 20, suspended: false, risk: 0, linkFree: true,
});
const copy = { source, campaign: "opening", body: "Saturday workshop", rights: "Original", review: "Reviewed copy" };
const lead = { id: "guest", name: "Workshop guest", company: "Venue", segment: "Studios", role: "buyer",
  sources: [source], timeZone: "UTC", basis: "consent", permission: "Requested an invitation",
  minor: false, banned: false, fit: { audience: true, market: true, stage: true, size: true } };

function setup() {
  const w = new Workspace(":memory:");
  onTestFinished(() => w.close());
  w.create({ brief, limits: { turns: 5, sends: 10, perTask: 500, daily: 500, monthly: 500, armed: true } });
  w.create({ brief: { ...brief, id: "other" } });
  const tables = w.tables(product);
  const run = (command: string, value: unknown = {}) => w.run(product, command, value);
  function approve(input: typeof draft.Type) {
    run("draft", input);
    const decision = { id: input.id, fingerprint: tables.actions.get(input.id).fingerprint };
    run("approve", { ...decision, reviewer: "Fixture operator" });
    return decision;
  }
  const claim = (decision: ReturnType<typeof approve>, token?: string) => w.store.transaction(() =>
    reserve(tables, product, decision.id, w.now(), decision.fingerprint, token ? { token } : {}));
  return { w, tables, run, approve, claim };
}

// spec/engine/marketingPolicy.md, "Story: Enforce daily LLM budgets, queue backpressure, and cross-surface contact hygiene"
// spec/engine/index.md, "Story: Measure acquisition and guard paid distribution"
// spec/engine/index.md, "Story: Review one exact action before release"
// spec/engine/index.md, "Story: Lease a healthy account and resolve takeover"
test.each(["meta-ads", "newswire"])("a restricted messaging line pauses %s in its product only", channel => {
  const { w, tables, run, approve, claim } = setup();
  const mail = account("email", "studio@venue.example");
  const social = account("linkedin", "workshop-studio");
  const paid = account(channel, "Workshop billing");
  for (const row of [mail, social, paid]) run("account", row);
  w.run("other", "account", { ...mail, sender: "other@venue.example", suspended: true });
  const decision = approve({ ...copy, id: "buy", accountId: paid.id, channel, target: "Local venues",
    kind: channel === "newswire" ? "submit" : "ad", amountCents: 500 });
  const challenge = { id: mail.id, evidence: "Fixture login challenge" };
  run("challenge", challenge);
  expect(() => claim(decision)).toThrow("queue pressure");
  run("account", { ...social, suspended: true });
  run("resolve", { ...challenge, evidence: "Operator restored mail access" });
  expect(() => claim(decision)).toThrow("queue pressure");
  run("account", social);
  run("challenge", { ...challenge, id: paid.id });
  expect(() => claim(decision)).toThrow("unhealthy account");
  expect(tables.actions.get(decision.id).state).toEqual({ phase: "Approved", attempts: 0 });
  run("resolve", { id: paid.id, evidence: "Operator restored billing access" });
  expect(claim(decision).state).toEqual({ phase: "Reserved", attempts: 1 });
});

// spec/engine/index.md, "Story: Freeze operations and separate product accounts"
// spec/engine/index.md, "Story: Qualify companies and manage introductions"
// spec/engine/index.md, "Story: Attribute responses and honor opt-outs"
test("an opt-out reaches a pending invitation, a localized profile and a later import after erasure", () => {
  const { w, tables, run, approve, claim } = setup();
  run("account", account("linkedin", "workshop-studio"));
  run("contact", { ...lead, profiles: { linkedin: "https://ca.linkedin.com/in/Jos%C3%A9-Studio/?ref=fixture" } });
  const decision = approve({ ...copy, id: "invitation", accountId: "linkedin", channel: "linkedin",
    kind: "message", contactId: lead.id });
  const urn = "urn:li:person:José-Studio";
  expect(() => run("contact", { ...lead, id: "duplicate", profiles: { linkedin: urn } })).toThrow("Existing identity");
  w.run("other", "contact", { ...lead, profiles: { linkedin: urn, email: "guest@venue.example" } });
  w.run("other", "stop", { contactId: lead.id, reason: "Declined by email" });
  expect(run("contacts")).toMatchObject([{ suppressed: true }]);
  expect(() => claim(decision)).toThrow("suppressed");
  expect(tables.actions.get(decision.id).state).toEqual({ phase: "Approved", attempts: 0 });
  w.run("other", "forget", { id: lead.id });
  w.run("other", "contact", { ...lead, profiles: { linkedin: "linkedin:@josé-studio" } });
  expect(() => w.run("other", "contact-review", { id: lead.id, source, basis: "consent",
    permission: lead.permission, adultConfirmed: true })).toThrow("Suppressed");
  w.create({ brief: { ...brief, id: "excluded", exclusions: [urn] } });
  expect(() => w.run("excluded", "contact", { ...lead, profiles: { linkedin: "linkedin.com/in/jos%C3%A9-studio/" } }))
    .toThrow("Excluded by brief");
  for (const [id, slug] of [["broken", "%E0%A4%A"], ["other", "jos%C3%A9-studio%2Fother"]]) {
    run("contact", { ...lead, id, profiles: { linkedin: "https://www.linkedin.com/in/" + slug } });
    expect(run("contacts")).toContainEqual(expect.objectContaining({ id, suppressed: false }));
  }
});

// spec/engine/index.md, "Story: Freeze operations and separate product accounts"
// spec/engine/index.md, "Story: Publish reviewed social content and reconcile delivery"
// spec/engine/index.md, "Story: Attribute responses and honor opt-outs"
test("legacy URN ownership and opt-out hashes survive the upgrade without allowing account rotation", () => {
  const { w, tables, run, approve, claim } = setup();
  const publisher = { ...account("linkedin", "urn:li:person:publisher"), providerId: "memberDemo" };
  const at = w.now();
  w.store.transaction(() => {
    const key = fingerprint("linkedin:li:person:guest");
    tables.aliases.put(key, { keys: [key] }, at, "legacy route");
    tables.suppressed.put(key, { at, reason: "stop" }, at, "legacy fence");
    tables.accounts.put(publisher.id, { ...publisher, productId: product, takeover: false, created: at }, at, "legacy sender");
    for (const route of ["linkedin:li:person:publisher", "linkedin:provider:memberDemo"]) {
      tables.senders.put(fingerprint(route), { accountId: publisher.id, productId: product }, at, "legacy owner");
    }
  });
  run("contact", { ...lead, profiles: { linkedin: "https://linkedin.com/in/guest", email: "guest@venue.example" } });
  w.run("other", "contact", { ...lead, profiles: { email: "guest@venue.example" } });
  expect(w.run("other", "contacts")).toMatchObject([{ suppressed: true }]);
  expect(() => w.run("other", "account", account("linkedin", "https://uk.linkedin.com/in/%70ublisher/")))
    .toThrow("another account");
  const decision = approve({ ...copy, id: "announcement", accountId: publisher.id, channel: "linkedin",
    target: "public", kind: "post", provider: true });
  const token = randomUUID();
  claim(decision, token);
  const flight = new SocialFlight(w, product, decision, token, { originHash: fingerprint("fixture") });
  flight.checkpoint("fixture-receipt", "publishing");
  expect(tables.actions.get(decision.id)).toMatchObject({ state: { phase: "Reserved" }, providerStage: "publishing" });
});

const invitation = { id: "invite", accountId: "email", channel: "email", kind: "message" as const,
  contactId: lead.id, campaign: "opening", source, body: "Workshop invitation. 1 Pilot Lane. Reply STOP to opt out." };
const email = { ...account("email", "studio@venue.example"), postalAddress: "1 Pilot Lane" };
const guest = "guest@venue.example";

// spec/engine/index.md, "Story: Qualify companies and manage introductions"
// spec/engine/index.md, "Story: Review one exact action before release"
test("Craigslist sources and mailbox routes remain research only at review, drafting and reservation", () => {
  const { run, approve, claim, tables } = setup();
  run("account", email);
  const review = { source, basis: lead.basis, permission: lead.permission, adultConfirmed: true };
  const origins = ["https://craigslist.org?post=42", "https://sfbay.craigslist.org./listing",
    "https://%63raigslist.org/listing", "https://vancouver.craigslist.ca/"];
  for (const [n, url] of [...origins, source].entries()) {
    const id = "guest-" + n;
    const route = url === source ? "guest@craigslist.org" : "guest" + n + "@venue.example";
    run("contact", { ...lead, id, profiles: { email: route }, sources: [url] });
    expect(() => run("contact-review", { id, ...review })).toThrow("Research-only source");
    expect(() => run("draft", { ...invitation, contactId: id })).toThrow("Research-only source");
  }
  run("contact", { ...lead, profiles: { email: guest }, sources: ["https://craigslist.org.venue.example/team"] });
  expect(run("contact-review", { id: lead.id, ...review })).toMatchObject({ committed: false });
  const decision = approve({ ...invitation, source: origins[0] });
  expect(() => claim(decision)).toThrow("research-only source");
  expect(tables.actions.get(decision.id).state).toEqual({ phase: "Approved", attempts: 0 });
});

// spec/engine/index.md, "Story: Attribute responses and honor opt-outs"
test.each(["I am on vacation. Please unsubscribe.", "I am out of the office. STOP."])(
  "explicit opt-outs override incidental away language in %s", body => {
    const { w, run, approve, claim } = setup();
    run("account", email);
    run("contact", { ...lead, profiles: { email: guest, linkedin: "workshop-guest" } });
    w.run("other", "contact", { ...lead, profiles: { linkedin: "@workshop-guest" } });
    const sent = approve(invitation);
    claim(sent);
    run("reconcile", { id: sent.id, outcome: "confirmed", reviewer: "Operator", evidence: "Fixture receipt" });
    const pending = approve({ ...invitation, id: "next" });
    const message = { actionId: sent.id, from: guest, body };
    for (const extra of [
      { id: "auto", headers: { "Auto-Submitted": "auto-replied" } },
      { id: "marked", subject: "Automatic reply: away" },
      { id: "quoted", body: "I am on vacation.\n> Please unsubscribe." },
      { id: "footer", body: "I am on vacation. Reply STOP to opt out." },
    ]) expect(run("reply", { ...message, ...extra })).toMatchObject({ type: "away", human: false });
    expect(run("contacts")).toMatchObject([{ suppressed: false }]);
    expect(run("reply", { ...message, id: "human", headers: { "Auto-Submitted": "no" } }))
      .toMatchObject({ type: "stop", human: true });
    expect(w.run("other", "contacts")).toMatchObject([{ suppressed: true }]);
    expect(() => claim(pending)).toThrow("suppressed");
  });
