// spec/engine/index.md, "Story: Work the operator agenda"
import { conversationState } from "./dispatch.ts";
import { execution } from "./execution.ts";
import { readFileSync } from "node:fs";
import { Schema as S } from "effect";
import {
  agendaContact, agendaDiscovery, agendaOpportunity, agendaPriority, agendaTiming, agendaVisible, fieldAuditReminder, eligiblePermission, manualReservation, mayReconcile, motionStage, suppress,
  replyOptOut, unansweredReview, unansweredReviewAt,
} from "../gen/engine.ts";
import { maxPlatformReportRisk } from "../gen/engine__marketingPolicy.ts";
import { openCharges } from "./agent-budget.ts";
import { paidChecks } from "./ad-results.ts";
import { fieldProof } from "./field-proof.ts";
import { closeoutChecks } from "./paid-close.ts";
import { campaignDraftId, currentResearch, queue, requireCampaignEvidence, usableRead } from "./agents.ts";
import { checkTracking } from "./analytics.ts";
import { checkAsset } from "./assets.ts";
import { devicePreflight, identity } from "./authority.ts";
import { campaign } from "./campaign.ts";
import { audienceHistory, canonical, checkPermission, compatibleAudience, counted, currentFit, day, excluded, isSuppressed, ownsSender, professionalLabel, sensitiveProfessional, targetFor } from "./contacts.ts";
import { mailReviews } from "./correspondence.ts";
import { distributionEntries } from "./distribution.ts";
import type { Workspace } from "./engine.ts";
import { fingerprint, parse, requireThat } from "./ledger.ts";
import { listOpportunities, opportunityBinding } from "./opportunities.ts";
import { amount, id, label, type Action, type Contact, type Tables } from "./records.ts";
import { currentBrief } from "./revisions.ts";
import { schedule } from "./schedule.ts";
import { checkSpend, reserved } from "./spending.ts";
import { outreachTemplate } from "./strategy.ts";
import { targetStep } from "./targets.ts";
import { opportunityDetails } from "./vertical.ts";

const group = S.Literals(["safety", "receipts", "contacts", "publishing", "measurement", "pipeline", "agents", "setup"]);
const input = S.decodeUnknownOption(S.Struct({
  limit: S.optionalKey(S.Int.check(S.isBetween({ minimum: 1, maximum: 100 }))),
  offset: S.optionalKey(amount), group: S.optionalKey(group),
}), { onExcessProperty: "error" });
const guidance = S.Struct({ group, summary: label, blocked: S.Boolean });
const resource = new URL("../../../resources/agenda.json", import.meta.url);
const catalog = new Map(Object.entries(parse(S.Record(id, guidance), JSON.parse(readFileSync(resource, "utf8")))));
const citation = S.decodeUnknownOption(S.fromJsonString(S.Struct({ taskId: id, revision: id })));
export type Group = typeof group.Type;
type Account = ReturnType<Tables["accounts"]["get"]>;
type Command = "status" | "schedule" | "contacts" | "opportunities" | "plan" | "credits" | "mail-review" | "agent-usage" | "ad-results" | "paid-close" | "field-proof" | "distribution";
type Detail = { command: "action" | "history" | "performance-history" | "opportunity-history" | "roster" | "contact-review" | "claim" |
  "job-watch" | "research" | "investor-map" | "company-scout" | "market-map" | "opportunity" | "campaign-preview"; fields: string[] };
const locate = (command: Command, pointer: string, detail?: Detail) => ({ command, input: {}, pointer, ...(detail ? { detail } : {}) });
const action = (index: number) => locate("status", "/actions/" + index, { command: "action", fields: ["id"] });
const date = (at: number) => new Date(at).toISOString().slice(0, 10);
type Context = {
  channel?: string; dueAt?: number; nextOn?: string; timeZone?: string; timing?: string; taskId?: string; gaps?: number;
  account?: ReturnType<typeof locate>; segment?: ReturnType<typeof locate>; execution?: ReturnType<typeof execution>;
};
type Item = Context & typeof guidance.Type & {
  reason: string; ref: string; priority: number; next: ReturnType<typeof locate>;
};
type Add = (reason: string, key: string, next: Item["next"], context?: Context) => void;
const unhealthy = (account: Account) => account.takeover || account.suspended || !account.warmupDay || account.risk > maxPlatformReportRisk;

function calendar(now: number) {
  const zones = new Map<string, { today: number; zone: string }>();
  return (value?: string, timeZone = "UTC"): Context => {
    if (!value) return {};
    if (!/^\d{4}-\d{2}-\d{2}$/u.test(value) || !Number.isFinite(Date.parse(value)) || date(Date.parse(value)) !== value) return {};
    let local = zones.get(timeZone);
    if (!local) {
      const format = new Intl.DateTimeFormat("sv-SE", { timeZone });
      local = { today: Date.parse(format.format(now)), zone: format.resolvedOptions().timeZone };
      zones.set(timeZone, local);
    }
    return { nextOn: value, timeZone: local.zone, timing: agendaTiming(Date.parse(value), local.today) };
  };
}

function assignment(tables: Tables, productId: string, at: number, accounts: Account[], add: Add) {
  const { tasks } = queue(tables, productId, at);
  const states = new Map<string, number>();
  const revisions = new Map<string, string>();
  const enrolled = new Set(accounts.map(account => account.channel));
  for (const [index, task] of tasks.entries()) {
    const { status, channel, id } = task;
    const count = states.get(status) ?? 0;
    states.set(status, count + 1);
    const context = { ...(!task.audienceId ? { taskId: id } : {}), ...(channel ? { channel } : {}) };
    const row = locate("plan", "/" + index);
    if (status === "ready") {
      if (task.revision) revisions.set(id, task.revision);
      if (channel && !enrolled.has(channel) && (outreachTemplate(channel) ||
        ["x","instagram","facebook","threads","youtube","tiktok","bluesky","mastodon","linkedin"].includes(channel))) {
        add("account-missing", id, locate("status", "/accountDetails"), context);
      }
    } else if ((status === "stale" || status === "paused") && !count) {
      add(status === "stale" ? "plan-changed" : "task-limit", status, row);
    } else if (status === "blocked") {
      add("evidence-gap", id, row, { ...context, gaps: task.report?.gaps.length ?? 0 });
    } else if (status === "available") {
      const last = tables.tasks.find(id);
      const expired = last?.status === "leased" && last.version === task.planVersion && last.expires <= at;
      add(expired ? "lease-expired" : "available", id, locate("plan", "/" + index,
        { command: "claim", fields: ["agent", "taskId"] }), context);
    }
  }
  return { tasks, revisions, counts: Object.fromEntries(states) };
}

// spec/engine/index.md, "Story: Qualify a deal"
// spec/engine/index.md, "Story: Prepare campaign drafts"
function guide(w: Workspace, tables: Tables, productId: string, at: number, add: Add,
  tasks: ReturnType<typeof queue>["tasks"], accounts: Account[], candidates: Map<string, { row: Contact; index: number }>,
  existing: ReturnType<typeof listOpportunities>, empty: boolean) {
  const { brief } = tables.products.get(productId);
  const motion = brief.target?.id ?? brief.motion ?? "product";
  const direct = brief.audiences?.some(group => group.channels.some(outreachTemplate)) ?? brief.channels.some(outreachTemplate);
  if (empty && (direct || ["job","recruit","fundraise"].includes(motion))) {
    const step = agendaDiscovery(motion, currentResearch(tables).pages.some(usableRead));
    const details = new Map<string, Detail>([
      ["job-watch", { command: "job-watch", fields: ["op","id","boards","roles", ...(w.simulated ? [] : ["intent"])] }],
      ["fund-research", { command: "research", fields: w.simulated ? ["url","html"] : ["intent","urls"] }],
      ["investor-map", { command: "investor-map", fields: ["briefRevision","goal","round","funds"] }],
      ["company-scout", { command: "company-scout", fields: ["url","segment","goal","markets","titles","html", ...(brief.audiences ? ["audienceId"] : [])] }],
      ["market-map", { command: "market-map", fields: ["segment","goal","markets","titles","companies", ...(brief.audiences ? ["audienceId"] : [])] }],
    ]);
    add(step, "discovery", locate("status", "/settings/brief", details.get(step)));
  }
  if (!direct || !candidates.size) return;
  const linked = new Set(existing.map(row => row.contactId));
  const checked = new Set<string>();
  const prepared = tasks.flatMap((task, index) => task.channel && task.status === "ready" && outreachTemplate(task.channel)
    ? [{ task, index, channel: task.channel }] : []);
  for (const { row, index } of candidates.values()) {
    const group = brief.audiences?.find(item => item.id === row.segment);
    if (brief.audiences && !group) continue;
    const key = group?.campaign ?? row.scope?.campaign ?? "local-preview";
    const allowed = (group?.channels ?? brief.channels).filter(channel => {
      if (!outreachTemplate(channel)) return false;
      try {
        checkPermission(tables, productId, row, channel, key, at);
        return !!targetFor(row, channel);
      } catch { return false; }
    });
    if (!allowed.length) continue;
    if (agendaOpportunity(motion, row.role, !!brief.target?.roles.includes(row.role), linked.has(row.id))) {
      add("opportunity-needed", row.id, locate("contacts", "/" + index, { command: "opportunity",
        fields: ["id","contactId","details","evidence", ...(group ? ["campaign"] : [])] }));
      continue;
    }
    if (checked.size >= 12) continue;
    for (const { task, channel, index: plan } of prepared) {
      if (task.audienceId !== group?.id || !allowed.includes(channel)) continue;
      for (const [account, sender] of accounts.entries()) {
        if (sender.channel !== channel || unhealthy(sender)) continue;
        const ref = fingerprint([task.id, sender.id, row.segment, key]);
        if (checked.has(ref) || checked.size >= 12) continue;
        checked.add(ref);
        const mail = channel !== "sms" && channel !== "whatsapp";
        const probe = { id: key, accountId: sender.id, segment: row.segment, taskId: task.id, limit: 1,
          deliverable: outreachTemplate(channel), ...(mail ? { subject: "Review" } : {}) };
        try {
          const { eligible } = campaign(tables, productId, probe, at, w.simulated, false);
          const first = eligible.length && candidates.get(eligible[0].contactId);
          if (!first) continue;
          add("campaign-preview", ref, locate("plan", "/" + plan, { command: "campaign-preview", fields: Object.keys(probe) }),
            { channel, account: locate("status", "/accountDetails/" + account + "/id"),
              segment: locate("contacts", "/" + first.index + "/segment") });
        } catch { continue; }
      }
    }
  }
}

function recovery(w: Workspace, productId: string, tables: Tables, actions: Action[], at: number, add: Add) {
  for (const [index, row] of actions.entries()) {
    if (row.erased || !reserved(row)) continue;
    const { packet, flight } = row;
    const waiting = !mayReconcile(flight?.until ?? 0, at, false, true);
    const mail = tables.mail.find(packet.id);
    const manual = manualReservation(row.state, !w.simulated, !flight && !mail && !packet.provider && !packet.community &&
      row.reservedAt !== undefined && row.providerSubmittedAt === undefined && row.verifiedAt === undefined &&
      !row.providerStage && !row.pendingReceipt && !row.receipt && !row.receiptHash && !row.result);
    const reason = waiting ? "in-flight" : mail && row.providerSubmittedAt !== undefined ? "mail-direct" :
      flight ? "expired-flight" :
      row.pendingReceipt && packet.provider ? "provider-pending" : mail ? "mail-handoff" : manual ? "manual-handoff" : "receipt-missing";
    add(reason, packet.id, action(index), { channel: packet.channel, execution: execution(row, w.simulated, mail),
      ...(flight ? { dueAt: flight.until, timing: agendaTiming(flight.until, at) } : {}) });
  }
  for (const [index, call] of openCharges(w, productId).entries()) {
    if (call.state === "review") add("agent-charge", call.id, locate("agent-usage", "/unresolved/" + index));
  }
  for (const [index, row] of w.apollo(productId).usage().entries()) {
    if (row.status !== "reserved" || row.reconcileAfter === undefined) continue;
    const dueAt = row.reconcileAfter;
    add(dueAt > at ? "credit-pending" : "credit-review", row.id, locate("credits", "/" + index), { dueAt, timing: agendaTiming(dueAt, at) });
  }
  const reviews = mailReviews(w, productId);
  for (const [index, row] of reviews.entries()) {
    add(suppress(row.reason) ? "suppression-review" : "mail-review", row.id, locate("mail-review", "/" + index));
  }
  return new Set(reviews.map(row => row.actionDigest));
}

// spec/engine/index.md, "Put safety and receipts first in a read-only operator queue"
function soleThreads(w: Workspace, tables: Tables, productId: string, actions: Action[]) {
  const threads = new Map<string, string | null>();
  for (const { brief } of tables.products.list()) {
    const local = brief.id === productId;
    for (const { packet, state, erased } of local ? actions : w.tables(brief.id).actions.list()) {
      if (erased || !packet.contactId || state.phase === "Cancelled") continue;
      const route = fingerprint(canonical(packet.channel, packet.target));
      const key = tables.aliases.find(route)?.keys[0] ?? route;
      threads.set(key, local && !threads.has(key) ? packet.id : null);
    }
  }
  return new Set(threads.values());
}

// spec/engine/index.md, "Story: Qualify a deal"
// spec/engine/index.md, "Story: Measure acquisition"
function acquisitionQueue(w: Workspace, productId: string, tables: Tables, actions: Action[], at: number, paused: boolean, add: Add) {
  // spec/engine/index.md, "Story: Measure acquisition"
  const field = fieldProof(w, productId);
  if (field.op === "report") for (const [index, row] of field.reviews.entries()) {
    const reason = fieldAuditReminder(!!row.auditDue, row.status);
    if (reason === "none") continue;
    const dueAt = Date.parse(row.closesAt);
    add(reason, row.commitment, locate("field-proof", "/reviews/" + index),
      { channel: "partners", dueAt, timing: agendaTiming(dueAt, at) });
  }
  const monitored = new Set<string>();
  for (const [index, row] of paidChecks(w, productId, at, actions).entries()) {
    const { id, channel, gap, recommendation, ends } = row;
    monitored.add(id);
    const next = locate("ad-results", "/placements/" + index, { command: "performance-history", fields: ["id"] });
    const context = at >= ends ? { channel, dueAt: ends, timing: agendaTiming(ends, at) } : { channel };
    if (recommendation.startsWith("stop-") || recommendation === "verify-stop") {
      add("ad-" + recommendation, id, next, context);
    } else if (paused && recommendation !== "provider-stopped") add("ad-paused", id, next, context);
    if (gap !== "covered") add("ad-" + gap, id, next, context);
  }
  for (const check of closeoutChecks(tables, productId, actions)) {
    monitored.add(check.id);
    if (check.reason !== "none") add(check.reason, check.id, locate("paid-close", "/placements/" + check.index), { channel: check.channel });
  }
  return monitored;
}

function placementQueue(tables: Tables, actions: Action[], at: number, paused: boolean) {
  // spec/engine/index.md, "Story: Measure acquisition"
  const placements = new Map<string, { next: Item["next"]; reason: string }>();
  if (!paused) {
    const { entries, invalid } = distributionEntries(tables, actions, at);
    for (const [index, { row, check }] of entries.entries()) {
      if (check) placements.set(row.packet.id, { next: locate("distribution", "/actions/" + index), reason: check.reason });
    }
    for (const [index, entry] of invalid.entries()) {
      placements.set(entry.actionId, { next: locate("distribution", "/invalid/" + index), reason: "placement-held" });
    }
  }
  return placements;
}

// spec/engine/index.md, "Put safety and receipts first in a read-only operator queue"
function conversationQueue(tables: Tables, actions: Action[], add: Add) {
  const byAction = new Map(actions.map(row => [row.packet.id, row]));
  const stopped = new Set<string>();
  const replies = tables.replies.list();
  const answers = conversationState(tables, actions, replies);
  const activity = new Set(replies.map(row => row.actionId));
  const unresolved = new Map<string, number[]>();
  for (const [index, reply] of replies.entries()) {
    const original = byAction.get(reply.actionId);
    if (!original || original.erased || !original.packet.contactId) continue;
    if (reply.review) add(suppress(reply.type) ? "suppression-review" : "mail-review", reply.id, locate("status", "/replies/" + index));
    // spec/engine/index.md, "Suppression follows the recipient across products and channels"
    if (replyOptOut(reply.type, !!reply.minorOptOut, reply.matched !== false, !!reply.review)) stopped.add(original.packet.contactId);
    if (reply.matched === false || !answers.unanswered(reply.actionId, reply.id)) continue;
    const indices = unresolved.get(original.packet.contactId) ?? [];
    indices.push(index);
    unresolved.set(original.packet.contactId, indices);
  }
  for (const row of tables.optouts.list()) {
    const original = byAction.get(row.actionId);
    if (original && !original.erased && original.packet.contactId) stopped.add(original.packet.contactId);
  }
  return { stopped, answers, activity, replies, unresolved };
}

// spec/engine/index.md, "Import a reviewed list of professional contacts"
// spec/engine/index.md, "Put safety and receipts first in a read-only operator queue"
function missingEmployerOnly(tables: Tables, productId: string, row: Contact) {
  const { csvOrigin, ...known } = row;
  if (!csvOrigin || csvOrigin.employerDomain !== undefined || row.employerReview || excluded(tables, productId, known)) return false;
  return [row.name, row.company, row.segment, row.title, row.industry].every(field => !field ||
    (professionalLabel(field) && !sensitiveProfessional.test(field.trim().normalize("NFKC").toLowerCase().replace(/\s+/gu, " "))));
}

function snapshot(w: Workspace, productId: string, query: ReturnType<typeof input>) {
  requireThat(query._tag === "Some", "Use a group, non-negative offset and a limit of 1 to 100");
  const { group: filter, offset = 0, limit = 25 } = query.value;
  const tables = w.tables(productId);
  const product = tables.products.get(productId);
  const { brief, limits } = product;
  const motion = brief.target?.id ?? brief.motion ?? "product";
  const { paused, posts, at } = schedule(w, productId);
  const locked = tables.control.find("lockdown")?.locked ?? false;
  const dates = calendar(at);
  const items: Item[] = [];
  const groups = new Map<Group, number>();
  const blockers = new Map<string, { reason: string; group: Group; count: number }>();
  const add: Add = (reason, key, next, context = {}) => {
    const entry = catalog.get(reason);
    requireThat(entry, "Unknown queue reason");
    if (!agendaVisible(!paused, entry.group)) return;
    groups.set(entry.group, (groups.get(entry.group) ?? 0) + 1);
    if (filter && filter !== entry.group) return;
    if (entry.blocked) blockers.set(reason, { group: entry.group, reason, count: (blockers.get(reason)?.count ?? 0) + 1 });
    const priority = agendaPriority(entry.group, entry.blocked, context.timing ?? "");
    const ref = fingerprint([productId, reason, key]).slice(0, 20);
    items.push({ priority, ...entry, reason, ref, next, ...context });
  };
  if (locked) add("lockdown", "global", locate("status", "/control"));
  if (product.paused) add("paused", "product", locate("status", "/settings/paused"));
  const accounts = tables.accounts.list();
  const accountMap = new Map(accounts.map(row => [row.id, row]));
  const accountIndex = new Map(accounts.map((row, index) => [row.id, index]));
  for (const [index, account] of accounts.entries()) {
    if (unhealthy(account)) add("account-held", account.id, locate("status", "/accountDetails/" + index), { channel: account.channel });
  }
  const actions = tables.actions.list();
  const occupied = new Set<string>(), pending = new Set<string>(), attached = new Set<string>();
  const usage = new Map<string, number>();
  let direct = 0;
  for (const row of actions) {
    const { packet } = row;
    if (reserved(row)) occupied.add(packet.accountId);
    if (counted(row) && (reserved(row) || Math.floor((row.reservedAt ?? 0) / day) === Math.floor(at / day))) {
      usage.set(packet.accountId, (usage.get(packet.accountId) ?? 0) + 1);
      if (packet.contactId || packet.community) direct++;
    }
    if (row.erased || row.state.phase === "Cancelled") continue;
    if (packet.asset) attached.add(packet.asset);
    if (packet.contactId && row.state.phase !== "Confirmed") pending.add(packet.contactId);
  }
  const mailHolds = recovery(w, productId, tables, actions, at, add);
  const monitored = acquisitionQueue(w, productId, tables, actions, at, paused, add);
  const contacts = tables.contacts.list().sort((a,b) => b.score - a.score);
  const candidates = new Map<string, { row: Contact; index: number }>();
  const people = new Map(contacts.map(row => [row.id, row]));
  const restricted = new Set<string>();
  const { stopped, answers, activity, replies, unresolved } = conversationQueue(tables, actions, add);
  const audiences = new Map(brief.audiences?.map(item => [item.id, item]));
  const used = audiences.size && contacts.some(row => !audiences.has(row.segment)) ? audienceHistory(tables, actions) : undefined;
  const planned = new Set<string>();
  for (const [index, row] of contacts.entries()) {
    const { id, basis, scope } = row;
    const restrictedPerson = row.minor || row.banned || isSuppressed(tables, row.profiles);
    const withheld = restrictedPerson || excluded(tables, productId, row);
    if (withheld) restricted.add(id);
    const intro = (motion === "fundraise" || row.role === "investor") && (basis !== "intro" || !row.introduction);
    // spec/engine/index.md, "Story: Plan a launch"
    const audience = audiences.get(row.segment);
    const authorized = basis !== "research" && !!row.permission && !intro && (scope?.expiresAt === undefined || scope.expiresAt > at) &&
      eligiblePermission(w.simulated, tables.permissions.find(id)?.contactId === id, withheld) &&
      (!brief.audiences || !!audience?.channels.some(channel => {
        try {
          checkPermission(tables, productId, row, channel, audience.campaign, at);
          return !!targetFor(row, channel);
        } catch { return false; }
      }));
    const busy = pending.has(id);
    const status = agendaContact(withheld, authorized, busy, !!row.nextOn);
    const next = locate("contacts", "/" + index);
    if (status === "restricted") {
      if (row.nextOn && !busy) add("restricted", id, next);
      if (!paused && !busy && !restrictedPerson && missingEmployerOnly(tables, productId, row)) {
        add("employer-review", id, locate("contacts", "/" + index, { command: "contact-review",
          fields: ["operation","id","adultConfirmed","employerDomain","source"] }));
      }
      continue;
    }
    if (paused) continue;
    // spec/engine/index.md, "Keep professional research separate from permission"
    const indices = unresolved.get(id);
    for (const reply of indices ?? []) add("reply", replies[reply].id, locate("status", "/replies/" + reply));
    const context = dates(row.nextOn, row.timeZone);
    if (brief.audiences && !audience) {
      if (used?.(row) || !brief.audiences.some(item => compatibleAudience(row, item))) add("audience-held", id, next, context);
      else add("audience-review", id, locate("contacts", "/" + index, { command:"contact-review",
        fields:["operation","id","adultConfirmed","segment","campaign"] }), context);
      continue;
    }
    if (status === "permission") {
      add(intro ? "introduction" : "permission", id, locate("contacts", "/" + index, { command: "contact-review",
        fields: ["id","source","permission","basis","adultConfirmed","scope", ...(intro ? ["introduction"] : [])] }), context);
    } else if (row.nextOn) {
      add(!context.nextOn ? "invalid-date" : status === "held" ? "contact-busy" : "follow-up", id, next, context);
    }
    // spec/engine/index.md, "Unknown fit earns no credit and evidence comes before outreach"
    const matched = currentFit(tables, productId, row, at);
    if (!matched && !indices && !busy && (!row.fitReview || (row.fit.audience && row.fit.market))) {
      add("fit-review", id, locate("contacts", "/" + index, { command: "contact-review",
        fields: ["operation","id","adultConfirmed","fit","source"] }));
    }
    if (status === "none" && !indices && matched) candidates.set(id, { row, index });
  }
  const jobs = new Map(posts.map((row,index) => [row.id, { index, status: row.status }]));
  const work = paused ? undefined : assignment(tables, productId, at, accounts, add);
  const pipeline = new Map<string, string>();
  if (!paused) {
    const directPlan = brief.audiences?.some(audience => audience.channels.some(outreachTemplate)) ?? brief.channels.some(outreachTemplate);
    if (!contacts.length && directPlan) {
      add("roster-empty", "contacts", locate("contacts", "", { command: "roster", fields: ["contacts"] }));
    }
    const opportunities = listOpportunities(tables, productId, at);
    if (work) guide(w, tables, productId, at, add, work.tasks, accounts, candidates, opportunities,
      !contacts.length && !actions.length && !opportunities.length);
    for (const [index, row] of opportunities.entries()) {
      const open = brief.target ? targetStep(brief.target, row.stage, "lost", false) : motionStage(motion, row.stage, "lost", false, 0);
      if (!open || (row.contactId && restricted.has(row.contactId))) continue;
      // spec/engine/index.md, "A hiring step needs current watch evidence and never authorizes outreach"
      if (row.ready && !row.review.progressionOnly) pipeline.set(row.id, fingerprint(tables.opportunities.get(row.id)));
      const details = opportunityDetails(row.details);
      const context = dates("followUpOn" in details ? details.followUpOn : undefined);
      if (row.contactId && context.nextOn) planned.add(row.contactId);
      const reason = !row.ready ? "qualification-gap" : context.nextOn ? "hiring-follow-up" : "opportunity-review";
      add(reason, row.id, locate("opportunities", "/" + index, { command: "opportunity-history", fields: ["id"] }),
        { ...context, gaps: row.review.gaps.length });
    }
    for (const [index, row] of tables.creative.list().entries()) {
      if (row.stage === "VideoKilled" || attached.has(row.id)) continue;
      const ready = row.stage === "VideoQa" && row.qaApproved && row.safetyLintPass && row.qaEvidence && row.lintEvidence;
      add(ready ? "asset-available" : "asset-review", row.id, locate("status", "/creative/" + index));
    }
  }

  const placements = placementQueue(tables, actions, at, paused);

  function readiness(row: Action) {
    const { packet } = row;
    const account = accountMap.get(packet.accountId);
    if (packet.contactId && restricted.has(packet.contactId)) return "recipient-held";
    const placement = placements.get(packet.id);
    if (placement?.reason === "placement-expired") return placement.reason;
    if (!currentBrief(product, packet.briefHash)) return "brief-changed";
    if (packet.kind === "reply" && !answers.available(packet.parent, packet.id)) return "reply-changed";
    if (!account || identity(account) !== packet.accountHash || (packet.opportunityId &&
      (!pipeline.has(packet.opportunityId) || pipeline.get(packet.opportunityId) !== packet.opportunityHash))) return "context-changed";
    if (packet.contactId) {
      const contact = people.get(packet.contactId);
      if (!contact) return "route-held";
      try {
        checkPermission(tables, productId, contact, packet.channel, packet.campaign, at, packet);
        checkTracking(tables, packet, at);
        if (targetFor(contact, packet.channel) !== packet.target) return "route-held";
      } catch { return "route-held"; }
      if ((motion === "fundraise" || packet.channel === "vc" || contact.role === "investor") &&
        (contact.basis !== "intro" || !contact.introduction)) return "route-held";
      if (packet.id === campaignDraftId(productId, packet.campaign, packet.contactId, packet.replaces)) {
        const source = citation(packet.source);
        if (source._tag === "None" || work?.revisions.get(source.value.taskId) !== source.value.revision) return "context-changed";
      }
    }
    if (occupied.has(account.id)) return "account-busy";
    if (unhealthy(account) || (usage.get(account.id) ?? 0) >= account.dailyCap ||
      ((packet.contactId || packet.community) && direct >= limits.sends)) return "account-unavailable";
    if (packet.amountCents && !limits.armed) return "spend-held";
    try { checkAsset(tables, packet); } catch { return "asset-held"; }
    if (placement && placement.reason !== "current") return placement.reason;
    if (packet.amountCents && !placement) {
      try { checkSpend(tables, row, actions, at); } catch { return "spend-unavailable"; }
    }
    if (row.state.phase === "Draft" || !row.reviewedBy) return "draft-review";
    if (packet.dueAt && packet.dueAt > at) return "scheduled";
    // spec/engine/index.md, "Story: Lease a healthy account"
    const device = placement && devicePreflight(tables, account, at, occupied);
    if (device) return device;
    return jobs.get(packet.id)?.status === "due" ? "post-due" : "approved-review";
  }

  // spec/engine/index.md, "Put safety and receipts first in a read-only operator queue"
  let sole: ReturnType<typeof soleThreads> | undefined;
  function reviewThread(row: Action, index: number) {
    const { packet, verifiedAt = 0 } = row;
    const { id, contactId, channel } = packet;
    const contact = contactId && candidates.get(contactId)?.row;
    if (!contact || !row.receipt || !row.reviewedBy || !outreachTemplate(channel) || verifiedAt < (row.reservedAt ?? at) ||
      at < unansweredReviewAt(verifiedAt) || stopped.has(contact.id)) return;
    if (!sole) {
      sole = soleThreads(w, tables, productId, actions);
      for (const outcome of tables.results.list()) activity.add(outcome.actionId);
    }
    const authorized = contact.basis === "consent" || (contact.basis === "intro" && !!contact.introduction);
    if (!unansweredReview(verifiedAt, at, row.state.phase === "Confirmed", authorized, sole.has(id),
      activity.has(id) || mailHolds.has(row.fingerprint), !!contact.nextOn || planned.has(contact.id))) return;
    const account = accountMap.get(packet.accountId);
    if (!account || !ownsSender(tables, account) || devicePreflight(tables, account, at, occupied) ||
      tables.evidenceSequence("permission", contact.id) > tables.messageOrder("action", id) || readiness(row) !== "approved-review") return;
    try {
      requireCampaignEvidence(tables, packet, at);
      if (opportunityBinding(tables, productId, packet, at) !== packet.opportunityHash) return;
    } catch { return; }
    const dueAt = unansweredReviewAt(verifiedAt);
    add("thread-review", id, action(index), { channel, dueAt, timing: agendaTiming(dueAt, at) });
  }

  for (const [index, row] of actions.entries()) {
    if (row.erased || row.state.phase === "Cancelled" || reserved(row)) continue;
    const { packet } = row;
    const { id, asset, channel, dueAt } = packet;
    if (row.state.phase === "Confirmed") {
      if (!paused && packet.kind === "message") reviewThread(row, index);
      if (paused || !["post", "ad", "submit"].includes(packet.kind)) continue;
      if (!row.erased && packet.kind !== "submit" && asset && tables.media.find(asset)?.format.startsWith("video/")) {
        const sample = tables.video.find(id);
        const reel = channel === "facebook" ? tables.pageReels.latest.find(id) : undefined;
        const played = reel && reel.fingerprint === row.fingerprint && reel.receipt === row.receipt &&
          reel.observed >= (row.verifiedAt ?? at) && reel.observed <= at;
        if (!played && (!sample || sample.views === null)) add(sample ? "views-unknown" : "video-missing", id,
          locate("status", "/actions/" + index, { command: "history", fields: ["id"] }), { channel });
      }
      if (packet.amountCents && !row.metrics && !monitored.has(id)) add("performance-missing", id,
        locate("status", "/actions/" + index, { command: "performance-history", fields: ["id"] }), { channel });
      continue;
    }
    if (paused && (!packet.contactId || !restricted.has(packet.contactId))) continue;
    const job = jobs.get(id);
    const next = placements.get(id)?.next ?? (job ? locate("schedule", "/posts/" + job.index, { command: "action", fields: ["id"] }) : action(index));
    const reason = readiness(row);
    const account = reason.startsWith("device-") ? locate("status", "/accountDetails/" + accountIndex.get(packet.accountId)) : undefined;
    add(reason, id, next, { channel, execution: execution(row,w.simulated), ...(account ? { account } : {}),
      ...(dueAt ? { dueAt, timing: agendaTiming(dueAt, at) } : {}) });
  }
  const order = (item: Item) => item.dueAt ?? (item.nextOn ? Date.parse(item.nextOn) : 0);
  items.sort((a,b) => a.priority - b.priority || order(a) - order(b));
  return {
    asOf: new Date(at).toISOString(), simulated: w.simulated, motion, paused, locked,
    briefRevision: product.revision ?? 0, revisedAt: product.revised ?? null,
    restricted: restricted.size, optOutRequests: stopped.size, taskCounts: work?.counts ?? {},
    groups: Object.fromEntries(groups), blockers: [...blockers.values()], total: items.length, offset,
    items: items.slice(offset, offset + limit), nextOffset: offset + limit < items.length ? offset + limit : null,
    guidance: "Use next.command and next.input privately with this same product and ledger. Follow the JSON pointer in that report. Refresh after any change. Detail fields require manual review.",
  };
}

export function agenda(w: Workspace, productId: string, value: unknown = {}) {
  const read = () => snapshot(w, productId, input(value));
  return w.store.db.isTransaction ? read() : w.store.transaction(read);
}
