// spec/engine/index.md, "Story: Prepare a paced campaign from sourced agent work"
import { mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { Schema as S } from "effect";
import { launchDemonstrated } from "../gen/engine.ts";
import { session } from "./assistant-tools.ts";
import { companyScout } from "./company-scout.ts";
import { day, isSuppressed } from "./contacts.ts";
import { pollMail, verifyMail } from "./correspondence.ts";
import { dashboard } from "./demo.ts";
import { Workspace } from "./engine.ts";
import { fingerprint, parse, requireThat } from "./ledger.ts";
import { sendMail, startMailEmulator } from "./mail.ts";
import { marketMap } from "./market-map.ts";
import { listOpportunities } from "./opportunities.ts";
import { outcomes } from "./outcomes.ts";
import { accountInput, amount, brief, id, label, limits, text } from "./records.ts";
import { campaignHealth } from "./spending.ts";
import { planLaunch } from "./strategy.ts";

export const launchFixture = S.Struct({
  brief, limits, account: accountInput,
  directory: S.Struct({ url: label, html: text, matchTerms: S.Array(label), titles: S.Array(label) }),
  documents: S.NonEmptyArray(S.Struct({ id, url: label, html: text, claim: label })),
  optIn: S.Struct({ email: label, source: label, permission: label, roleClaim: label }),
  pilot: S.Struct({ buyer: label, need: label, timeline: label, fit: label, payment: id, cents: amount }),
  work: S.Record(id, text),
});
type Example = typeof launchFixture.Type;
const reviewer = "launch-owner";
const contactId = "orbit-founder";
const opportunityId = "orbit-pilot";
const date = (at: number) => new Date(at).toISOString().slice(0, 10);
const campaignPreview = S.decodeUnknownSync(S.Struct({
  preview: id, eligible: S.Array(S.Struct({ packet: S.Struct({ id, opportunityId: S.optionalKey(id) }) })),
  held: S.Array(S.Struct({ reason: label })),
}));
const source = S.Struct({ url: label, observedOn: label, claim: text });

// spec/engine/index.md, "Story: Research markets and search visibility"
// spec/engine/index.md, "Story: Enrich a selected professional through Apollo"
async function sourceBuyer(w: Workspace, example: Example, segment: string) {
  const { brief, directory, documents, optIn } = example;
  const product = brief.id;
  const directoryReview = await companyScout(w, product, {
    ...directory, segment, goal: brief.goals[0], markets: brief.markets, minTerms: 1, requireMarket: true,
    selectedUrls: documents.map(row => row.url),
  });
  const [query] = directoryReview.marketMapRequests;
  const [batch] = directoryReview.researchRequests;
  requireThat(directoryReview.source.origin === "document" && query && batch, "Expected the fictional workshop directory");
  const before = marketMap(w, product, query);
  requireThat(!before.rollup.shortlisted && before.rollup.gaps === documents.length, "Directory leads alone cannot establish fit");
  for (const url of batch.urls) {
    const doc = documents.find(row => row.url === url);
    requireThat(doc, "Missing selected workshop document");
    const [row] = await w.research(product, { url, html: doc.html });
    requireThat(row.usable && row.origin === "document" && row.facts.includes(doc.claim), "Unsupported workshop evidence");
  }
  const map = marketMap(w, product, query);
  const company = map.companies.find(row => row.apolloSearch);
  requireThat(company?.apolloSearch && map.rollup.shortlisted === 1 && map.rollup.gaps === 1, "Review workshop fit");
  const document = documents.find(row => new URL(row.url).hostname === company.domain);
  requireThat(document, "Match the pilot to its selected source");
  const apollo = w.apollo(product);
  const results = await apollo.search(company.apolloSearch);
  const [match] = results;
  requireThat(results.length === 1 && !match.row.verified && !match.row.email && match.row.company === company.name &&
    match.row.title === directory.titles[0], "Select one masked founder at the shortlisted company");
  const selection = { id: match.row.id, fingerprint: match.fingerprint, reviewer, adultConfirmed: true };
  const { person } = await apollo.enrich(selection);
  const profile = apollo.contact(person.id);
  requireThat(person.verified && person.domain === company.domain && profile.company === company.name &&
    profile.title === match.row.title && profile.profiles.email === optIn.email, "Verify the exact fictional business route");
  const cached = await apollo.enrich(selection);
  requireThat(cached.cached && apollo.usage().length === 1, "Reusing an exact match must not reserve another credit");
  w.run(product, "limits", { ...example.limits, armed: false });
  w.run(product, "contact", {
    ...profile, id: contactId, role: "buyer", segment, industry: "Tool libraries", sources: [optIn.source, ...profile.sources],
    timeZone: "America/Los_Angeles", minor: false, banned: false, fit: { audience: true, market: true, stage: true, size: false },
  });
  const mapped = marketMap(w, product, query);
  return {
    company: company.name, url: document.url,
    sourcing: {
      directory: directoryReview.source.origin, leads: directoryReview.leads.length, gapsBeforeResearch: before.rollup.gaps,
      observations: map.rollup.observations, shortlisted: map.rollup.shortlisted, segmentContacts: mapped.rollup.segmentContacts,
      companies: map.companies.map(({ name, decision, matchedTerms, gaps }) => ({ name, decision, matchedTerms, gaps })),
    },
    apollo: { selected: results.length, employer: profile.company, role: profile.title,
      verifiedBusinessRoute: person.verified, basis: profile.basis, cachedRepeat: cached.cached },
  };
}

// spec/engine/index.md, "Story: Coordinate parallel agents"
function prepareReports(w: Workspace, example: Example, created: number) {
  const { brief, documents, work } = example;
  const sources = [{ id: "brief", url: brief.url, observedOn: date(created), claim: brief.description },
    ...documents.map(({ id, url, claim }) => ({ id, url, claim, observedOn: date(w.now()) }))];
  const sourceIds = sources.map(row => row.id);
  const tasks = planLaunch(brief);
  for (const task of tasks) {
    const lease = w.claim(brief.id, { agent: task.role, taskId: task.id });
    const deliverables = lease.deliverables.map(name => ({ name, content: work[name], sourceIds }));
    w.run(brief.id, "report", { taskId: task.id, token: lease.token, report: {
      status: "ready", deliverables, sources, gaps: [], nextStep: "Review the pilot evidence with the campaign owner.",
    } });
    requireThat(w.tables(brief.id).tasks.get(task.id).status === "ready", "Check the fixture evidence for " + task.id);
  }
  const template = tasks.find(task => task.channel === "email");
  requireThat(template, "Missing email work");
  return template.id;
}

// spec/engine/index.md, "Story: Qualify companies and manage introductions"
function qualifyBuyer(w: Workspace, example: Example, campaign: string, url: string, created: number) {
  const { brief, optIn, pilot } = example;
  const run = (command: string, input: unknown) => w.run(brief.id, command, input);
  const review = { id: contactId, source: optIn.source, permission: optIn.permission,
    basis: "consent", adultConfirmed: true, scope: { channel: "email", campaign } };
  const { preview } = S.decodeUnknownSync(S.Struct({ preview: id }))(run("contact-review", review));
  run("contact-review", { ...review, preview, reviewer });
  const observedOn = date(w.now());
  run("attest", { url: optIn.source, observedOn, claim: optIn.roleClaim, reviewer, note: "Checked the fictional pilot request." });
  run("attest", { url: "record:pilot-check", observedOn, claim: pilot.fit, reviewer, note: "Checked the fictional audio trial." });
  run("opportunity", { id: opportunityId, contactId, campaign, evidence: "Reviewed pilot request and trial.", details: {
    motion: "product", observedOn, buyer: { source: url, fact: pilot.buyer }, need: { source: url, fact: pilot.need },
    timeline: { source: url, fact: pilot.timeline }, fit: { source: "record:pilot-check", fact: pilot.fit, confirmed: true },
    proof: { source: brief.url, observedOn: date(created), fact: brief.description },
  } });
  requireThat(w.tables(brief.id).opportunities.get(opportunityId).ready, "Review the pilot qualification");
  return preview;
}

// spec/engine/index.md, "Story: Coordinate parallel agents"
function delegateDraft(w: Workspace, product: string, input: unknown, preview: string) {
  const offer = S.decodeUnknownSync(S.Struct({ offerId: id }))(w.run(product, "assistant-offer", { input, preview, reviewer }));
  const rpc = session(w, product);
  rpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: {
    protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "Launch rehearsal", version: "1" },
  } });
  rpc({ jsonrpc: "2.0", method: "notifications/initialized" });
  const tool = "gtm_prepare_drafts";
  const call = (id: number) => rpc({ jsonrpc: "2.0", id, method: "tools/call", params: { name: tool, arguments: offer } });
  const read = S.decodeUnknownSync(S.Struct({ result: S.Struct({ content: S.NonEmptyArray(S.Struct({ text })) }) }));
  const [result] = read(call(2)).result.content;
  const body = S.decodeUnknownSync(S.Struct({ drafts: amount, confirmed: amount, status: id, offerId: id }))(JSON.parse(result.text));
  requireThat(body.offerId === offer.offerId && body.status === "prepared" && body.confirmed === 0 && body.drafts === 1 &&
    read(call(3)).result.content[0].text === result.text, "Expected a single idempotent local draft");
  return { tool, drafts: body.drafts, confirmedByAssistant: body.confirmed };
}

// spec/engine/index.md, "Story: Qualify companies and manage introductions"
// spec/engine/index.md, "Story: Measure acquisition and guard paid distribution"
function progress(w: Workspace, example: Example, actionId: string) {
  const { brief, pilot } = example;
  const run = (command: string, input: unknown) => w.run(brief.id, command, input);
  function stage(stage: string, evidence: string, cents = 0) {
    run("advance", { milliseconds: 180_000 });
    const input = { id: opportunityId, stage, evidence, cents, source: { url: "record:pilot-log", observedOn: date(w.now()) } };
    const checked = parse(source, run("stage-source", input));
    run("attest", { ...checked, reviewer, note: "Checked this milestone against the fictional pilot log." });
    run("stage", { ...input, source: checked });
    return { occurredAt: w.now(), proof: fingerprint(checked) };
  }
  function closeSale() {
    const meeting = stage("meeting", "The buyer and instructor reviewed the first audio step.");
    stage("proposal", "The buyer received terms for one orientation pilot.");
    const sale = stage("won", "The pilot payment cleared.", pilot.cents);
    const action = w.tables(brief.id).actions.get(actionId);
    const link = { actionId, fingerprint: action.fingerprint };
    const events = [
      { ...link, source: "crm", ref: fingerprint(["meeting", opportunityId]), event: "meeting", ...meeting },
      { ...link, source: "billing", ref: fingerprint(["sale", pilot.payment]), event: "sale", occurredAt: sale.occurredAt,
        proof: fingerprint([pilot.payment, sale.proof, pilot.cents]), valueCents: pilot.cents, currency: "USD" },
    ];
    const batch = outcomes(w, brief.id, { events });
    requireThat(batch.op === "preview" && batch.newEvents === events.length, "Review the two first-party events");
    const commit = { events, preview: batch.preview, reviewer };
    const accepted = outcomes(w, brief.id, commit);
    const repeated = outcomes(w, brief.id, commit);
    requireThat(accepted.op === "import" && accepted.added === 2 && repeated.op === "import" && !repeated.added &&
      repeated.replay, "Attribute each first-party event once");
  }
  return { stage, closeSale };
}

// spec/engine/index.md, "Story: Review one exact action before release"
// spec/engine/marketingPolicy.md, "Story: Send and review local-device Gmail outreach safely"
// spec/engine/index.md, "Story: Attribute responses and honor opt-outs"
async function rehearse(w: Workspace, example: Example) {
  const { brief, limits, account, optIn } = example;
  const product = brief.id;
  const audience = brief.audiences?.[0];
  requireThat(w.simulated && audience && optIn.email.endsWith(".example") && account.sender.endsWith(".example"),
    "Use only the synthetic launch in its own simulated workspace");
  const { campaign, id: segment } = audience;
  const { product: { created } } = w.create({ brief, limits });
  const run = (command: string, input: unknown) => w.run(product, command, input);
  run("advance", { milliseconds: 0 });
  run("advance", { milliseconds: day + 18 * 3_600_000 - w.now() % day });
  const tables = w.tables(product);
  const { company, url, sourcing, apollo } = await sourceBuyer(w, example, segment);
  const taskId = prepareReports(w, example, created);
  const input = { id: campaign, accountId: account.id, segment, role: "buyer", company, taskId,
    deliverable: "message-preview", subject: "Your orientation outline for {{company}}", limit: 1 };
  const preview = () => campaignPreview(run("campaign-preview", input));
  function hold(expected: string) {
    const { eligible, held } = preview();
    requireThat(!eligible.length && held.length === 1 && held[0].reason === expected, "Expected hold for " + expected);
    return held[0].reason;
  }
  run("account", account);
  const service = await startMailEmulator(account.sender);
  try {
    await verifyMail(w, product, { id: account.id, allowlist: [optIn.email] }, service);
    const beforeConsent = hold("Missing contact authorization");
    const consent = qualifyBuyer(w, example, campaign, url, created);
    const selection = preview();
    const [candidate] = selection.eligible;
    requireThat(selection.eligible.length === 1 && candidate.packet.opportunityId === opportunityId,
      "Review one qualified draft. " + (selection.held[0]?.reason ?? ""));
    const delegation = delegateDraft(w, product, input, selection.preview);
    const actionId = candidate.packet.id;
    const draft = tables.actions.get(actionId);
    requireThat(tables.actions.list().length === 1 && draft.state.phase === "Draft" && !draft.state.attempts && !draft.reviewedBy,
      "The assistant can only prepare a draft");
    const packet = { id: actionId, fingerprint: draft.fingerprint };
    const check = await sendMail(w, product, { ...packet, intent: "check" }, service);
    requireThat("contentChecked" in check && check.contentChecked && !check.sent, "Check the exact email before approval");
    run("approve", { ...packet, reviewer });
    const sent = await sendMail(w, product, { ...packet, reviewer, consent, intent: "rehearse", expectedOperational: true }, service);
    const [message] = service.messages;
    requireThat("receipt" in sent && !sent.sent && sent.simulated && sent.receipt === message.id &&
      service.calls.filter(call => call.endsWith("/messages/send")).length === 1, "Expected one verified loopback Sent copy");
    const milestones = progress(w, example, actionId);
    milestones.stage("contacted", "Checked the Sent copy of the requested orientation outline.");
    async function receive(id: string, body: string) {
      run("advance", { milliseconds: 60_000 });
      service.messages.push({ id, threadId: message.threadId, labelIds: ["INBOX"], payload: {
        mimeType: "text/plain", body: { data: Buffer.from(body).toString("base64url") },
        headers: [{ name: "From", value: optIn.email }, { name: "To", value: account.sender },
          { name: "Message-ID", value: "<" + id + "@orbit.example>" },
          { name: "In-Reply-To", value: tables.mail.get(actionId).messageId }],
      } });
      const polled = await pollMail(w, product, { id: actionId }, service);
      requireThat(!polled.review.length, "Check the reply thread");
    }
    await receive("interest", "Yes, let's meet.");
    const afterReply = hold("Review the existing conversation");
    milestones.closeSale();
    await receive("stop", "STOP");
    const afterStop = hold("Suppressed recipient");
    return {
      product, campaign, actionId, sourcing, apollo, delegation, holds: { beforeConsent, afterReply, afterStop },
      mail: { evidence: sent.evidence, sent: sent.sent, recipientDelivery: sent.recipientDelivery },
    };
  } finally {
    await service.close();
  }
}

export async function demoLaunch(folder: string) {
  const file = new URL("../../../examples/launch/demo-launch.json", import.meta.url);
  const example = parse(launchFixture, JSON.parse(readFileSync(file, "utf8")));
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const dir = mkdtempSync(join(resolve(folder), "launch-"));
  const db = join(dir, "simulation.sqlite");
  const { journey, audit } = await Workspace.withResearchBrowser(async browser => {
    const w = new Workspace(db, true, browser);
    try {
      const journey = await rehearse(w, example);
      return { journey, audit: w.store.verify() };
    } finally {
      w.close();
    }
  });
  const reopened = new Workspace(db);
  try {
    const { product, campaign, actionId } = journey;
    const tables = reopened.tables(product);
    const auditAfter = reopened.store.verify();
    requireThat(auditAfter.head === audit.head && auditAfter.count === audit.count, "Launch ledger changed during reopen");
    const action = tables.actions.get(actionId);
    const owner = tables.contacts.get(contactId);
    const consent = tables.permissions.get(contactId);
    const scoped = owner.basis === "consent" && owner.scope?.campaign === campaign && owner.scope.channel === "email" &&
      consent.reviewer === reviewer && action.reviewedBy === reviewer;
    const confirmed = action.state.phase === "Confirmed" && !!action.receipt && !!tables.mail.get(actionId).threadId;
    const history = tables.qualifications.list().sort((a, b) => a.updated - b.updated);
    const [deal] = listOpportunities(tables, product, reopened.now());
    const suppression = Object.keys(owner.profiles).filter(key => isSuppressed(tables, { [key]: owner.profiles[key] })).sort();
    const replies = tables.replies.list().sort((a, b) => a.at - b.at).map(row => row.type);
    const report = outcomes(reopened, product);
    requireThat(report.op === "report", "Expected a persisted cohort report");
    const { events, responders, positiveResponders, responseBps, imported, reviewedRevenueCents } = report.totals;
    const { contactedCount, stoppedCount, acquisitions, spentCents } = campaignHealth(tables, campaign);
    const credits = reopened.apollo(product).usage().filter(item => item.status === "matched").length;
    const verified = journey.apollo.verifiedBusinessRoute && credits === 1 && journey.sourcing.segmentContacts === 1;
    const won = deal.stage === "won" && deal.cents === reviewedRevenueCents && deal.cents === example.pilot.cents;
    const stopped = replies.length === 2 && replies[1] === "stop" && stoppedCount === 1 &&
      suppression.length === Object.keys(owner.profiles).length;
    requireThat(launchDemonstrated(reopened.simulated, verified, scoped, journey.delegation.drafts, action.state.attempts,
      confirmed, positiveResponders, events.meeting, events.sale, won, stopped), "Incomplete launch rehearsal");
    return {
      db, dashboard: dashboard(reopened, product, join(dir, "dashboard.html")).output,
      simulated: reopened.simulated, evidence: "Fictional workshop pilot with supplied documents and loopback services",
      ...journey, audit: { reopened: true, events: auditAfter.count },
      apollo: { ...journey.apollo, simulatedCredits: credits },
      readyReports: tables.tasks.list().filter(row => row.status === "ready").length,
      mail: { ...journey.mail, reviewed: scoped, state: action.state.phase, attempts: action.state.attempts },
      replies, suppressedRoutes: suppression,
      opportunity: { id: deal.id, stages: history.map(row => row.stage), stage: deal.stage, cents: deal.cents, readyNow: deal.ready },
      metrics: { contactedCount, responders, positiveResponders, responseBps, stoppedCount, acquisitions,
        meetings: events.meeting, sales: events.sale, imported, reviewedRevenueCents, spentCents },
    };
  } finally {
    reopened.close();
  }
}
