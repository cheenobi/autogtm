// spec/engine/index.md, "Story: Measure acquisition"
import { execution } from "./execution.ts";
import { adMeasurementAllowed, attributable, audienceMatch, capCharge, followUpResponse, mayReconcile, responseBase, responseBps, videoHighlight, videoPublication, videoSample } from "../gen/engine.ts";
import { measuredAsset } from "./assets.ts";
import { queue } from "./agents.ts";
import { analyticsReport } from "./analytics.ts";
import { isSuppressed } from "./contacts.ts";
import { reserved, summarizeCost } from "./dispatch.ts";
import { distributionSource } from "./distribution-check.ts";
import { fingerprint, parse, requireThat } from "./ledger.ts";
import { bookCost, latestPerformance, observedCharge, paidWire, reportingMetrics, reviewedStatement, type Measured } from "./measurements.ts";
import { acquisitions } from "./spending.ts";
import { listOpportunities } from "./opportunities.ts";
import { performance, resultInput, videoMetrics, type Action, type Tables } from "./records.ts";

export function attribute(tables: Tables, input: unknown, at: number, subject?: string) {
  const event = parse(resultInput, input);
  const old = tables.results.find(event.id);
  if (old) {
    requireThat(fingerprint(old) === fingerprint({ ...event, at: old.at }), "Conflicting event ID");
    return old;
  }
  const action = tables.actions.get(event.actionId);
  requireThat(attributable(action.packet.kind,action.state.phase === "Confirmed"), "Only confirmed actions can convert after outreach or publication");
  requireThat(!action.erased, "Cannot attach new evidence to an erased action");
  const monetary = ["sale", "refund", "commitment", "funded"].includes(event.event);
  requireThat(monetary === !!event.valueCents, "Provide positive cents only for monetary events");
  if (event.event === "refund") {
    requireThat(event.originalId, "Reference a sale for a refund");
    const sale = tables.results.get(event.originalId);
    const refunded = tables.results.list().filter(item => item.event === "refund" && item.originalId === sale.id)
      .reduce((sum, item) => sum + (item.valueCents ?? 0), 0);
    requireThat(sale.event === "sale" && sale.actionId === event.actionId &&
      refunded + (event.valueCents ?? 0) <= (sale.valueCents ?? 0), "Refund exceeds attributed sale");
  }
  if (/^[a-f0-9]{64}$/u.test(event.evidence)) {
    requireThat(!tables.outcomeKeys.find(event.evidence), "This proof has already been attributed");
    tables.outcomeKeys.put(event.evidence, { claim: fingerprint([action.packet.productId,event]) }, at, "manual proof bound");
  }
  return tables.results.put(event.id, { ...event, at, ...(subject ? { subject } : {}) }, at, event.event);
}

// spec/engine/index.md, "Story: Produce videos"
export function measure(tables: Tables, input: unknown, at: number) {
  const sample = parse(videoMetrics, input);
  const action = tables.actions.get(sample.actionId);
  requireThat(videoPublication(action.packet.kind, action.state.phase === "Confirmed", !!action.erased),
    "Invalid, stale or unpublished measurement");
  const prior = tables.video.find(sample.actionId);
  if (prior && fingerprint(prior) === fingerprint(sample)) return prior;
  const counted = sample.views !== null || sample.likes !== undefined || sample.comments !== undefined || sample.shares !== undefined;
  requireThat((counted || sample.impressions !== undefined) &&
    (sample.views !== null || (sample.completions === undefined && sample.watchSeconds === undefined)) &&
    (sample.averageViewedBps === undefined || (sample.views ?? 0) > 0) &&
    sample.observed <= at && sample.observed >= (action.verifiedAt ?? at) &&
    videoSample(action.state.phase === "Confirmed", prior?.observed ?? 0, sample.observed, sample.views ?? 0, sample.completions ?? 0),
  "Invalid, stale or unpublished measurement");
  measuredAsset(tables, action.packet, at);
  tables.samples.put(fingerprint([sample.actionId, sample.observed]), sample, at, "measurement recorded");
  return tables.video.put(sample.actionId, sample, at, "measured");
}

export function observePerformance(tables: Tables, input: unknown, at: number) {
  const sample = parse(performance,input);
  const { actionId, observed, impressions, clicks, spentCents } = sample;
  const row = tables.actions.get(actionId);
  requireThat(!row.erased, "Cannot attach new evidence to an erased action");
  requireThat(!paidWire(row.packet), "Use paid-close for reviewed newswire invoices");
  const old = latestPerformance(tables.performance.list()).get(actionId);
  if (old && fingerprint(old) === fingerprint(sample)) return old;
  if (row.packet.kind === "ad" && distributionSource(row.packet)) {
    const reviewed = reviewedStatement(tables, row, sample);
    requireThat(adMeasurementAllowed(tables.mode.get("clock").simulated, !!row.rehearsalEstimate,
      !!(old && tables.adReports.find(old.evidence)), !!reviewed), "Use ad-results for reviewed placement statements");
  }
  requireThat(row.state.phase === "Confirmed" && ["post", "ad", "submit"].includes(row.packet.kind) &&
    observed >= (row.verifiedAt ?? at) && observed <= at && observed > (old?.observed ?? 0) &&
    (spentCents === 0 || row.packet.amountCents) && spentCents >= (row.metrics?.spentCents ?? 0),
  "Expected a fresh cumulative delivery report on a confirmed action");
  const metrics = { spentCents, impressions, clicks };
  tables.actions.put(actionId, bookCost(row, { ...row, metrics }, at, tables.adReports.find(sample.evidence)?.lastDeliveryAt), at, "performance observed");
  return tables.performance.put(fingerprint([actionId,observed]),sample,at,"performance history");
}

type Reply = ReturnType<Tables["replies"]["get"]>;

// spec/engine/index.md, "Story: Attribute replies and honor opt-outs"
// spec/engine/index.md, "Story: Measure acquisition"
export type ResponseThread = {
  verifiedAt: number; channel: string; recipient: string; bounced: boolean; held: number;
  first: Reply[]; subsequent: Reply[];
};

// spec/engine/index.md, "Count each reached recipient once"
export function responseThreads(cohort: Iterable<Action>, replies: Map<string, Reply[]>) {
  const conversations: ResponseThread[] = [];
  const repliesTo = new Map<string, Action[]>();
  const roots: Action[] = [];
  for (const row of cohort) {
    const { contactId, kind, parent } = row.packet;
    if (!row.verifiedAt || !contactId || row.state.phase !== "Confirmed") continue;
    if (kind !== "reply") roots.push(row);
    else if (parent) {
      const children = repliesTo.get(parent) ?? [];
      children.push(row);
      repliesTo.set(parent,children);
    }
  }
  function messages(id: string) {
    const all = replies.get(id) ?? [];
    const matched = all.filter(reply => !reply.review && reply.matched !== false);
    return { held:all.length - matched.length, human:matched.filter(row => row.human),
      bounced:matched.some(row => row.type === "bounce") };
  }
  for (const { packet, verifiedAt } of roots) {
    const { id, accountId, contactId, productId, channel, campaign } = packet;
    if (!verifiedAt || !contactId) continue;
    const first = messages(id);
    const reached = responseBase(true,true,first.bounced,false);
    const group: ResponseThread = { verifiedAt, channel, recipient:contactId, bounced:!reached, held:first.held,
      first:first.human, subsequent:[] };
    conversations.push(group);
    if (!reached) continue;
    const queue = [id];
    for (const parent of queue) {
      for (const { packet:answer } of repliesTo.get(parent) ?? []) {
        if (answer.contactId !== contactId || answer.accountId !== accountId || answer.channel !== channel ||
          answer.productId !== productId || answer.campaign !== campaign) continue;
        const next = messages(answer.id);
        group.held += next.held;
        if (!followUpResponse(reached,next.bounced)) continue;
        for (const human of next.human) group.subsequent.push(human);
        queue.push(answer.id);
      }
    }
  }
  return conversations;
}

export function audience(threads: ResponseThread[]) {
  const recipients = new Set<string>(), responders = new Set<string>(), positive = new Set<string>();
  const humanReplySources = { gmail:0, "owner-export":0, manual:0, simulated:0, unrecorded:0 };
  let directHumanReplies = 0, followUpHumanReplies = 0, ambiguousReplies = 0, bounced = 0;
  for (const { recipient, bounced:failed, held, first, subsequent } of threads) {
    ambiguousReplies += held;
    if (failed) { bounced++; continue; }
    recipients.add(recipient);
    directHumanReplies += first.length;
    followUpHumanReplies += subsequent.length;
    for (const reply of [...first,...subsequent]) {
      humanReplySources[reply.simulated ? "simulated" : reply.origin ?? "unrecorded"]++;
      responders.add(recipient);
      if (reply.type === "positive") positive.add(recipient);
    }
  }
  const rate = responseBps(responders.size,recipients.size);
  const positiveRate = responseBps(positive.size,recipients.size);
  const reportable = recipients.size > 0 && ambiguousReplies === 0;
  return {
    delivered:recipients.size, replies:responders.size, positive:positive.size, bounced, ambiguousReplies,
    humanReplies:directHumanReplies + followUpHumanReplies, directHumanReplies, followUpHumanReplies, humanReplySources,
    responseBps:rate, positiveBps:positiveRate,
    measuredResponseBps:reportable ? rate : null, measuredPositiveBps:reportable ? positiveRate : null,
  };
}

// spec/engine/index.md, "Story: Measure acquisition"
function spending(rows: Action[], cohort: Action[], at: number, observed: Map<string, Measured | undefined>) {
  const costs = summarizeCost(rows, at);
  let budgetExposureCents = costs.held;
  for (const row of rows) {
    if (row.state.phase === "Confirmed") {
      budgetExposureCents += capCharge(row.packet.amountCents ?? 0, observedCharge(row));
    }
  }
  requireThat(Number.isSafeInteger(budgetExposureCents), "Budget exposure exceeds safe precision");
  const paid = cohort.filter(row => row.packet.amountCents);
  const observations = paid.flatMap(row => observed.get(row.packet.id)?.spentCents ?? []);
  const unmeasuredPlacements = paid.length - observations.length;
  return {
    spendCents: costs.total, reservedCents: costs.held, budgetExposureCents,
    dailyExposureCents: costs.daily, monthlyExposureCents: costs.monthly,
    measuredSpendCents: unmeasuredPlacements ? null : known(observations), unmeasuredPlacements,
  };
}

function known(values: (number | null | undefined)[]) {
  const reported = values.filter(value => value !== null && value !== undefined);
  return reported.length ? reported.reduce((sum,value) => sum + value,0) : null;
}

// spec/engine/index.md, "Story: Produce videos"
function isVideo(tables: Tables, packet: Action["packet"]) {
  return packet.asset ? tables.media.find(packet.asset)?.format.startsWith("video/") === true :
    ["youtube", "tiktok", "video"].includes(packet.channel);
}

// spec/engine/index.md, "Story: Produce videos"
function latestVideo(tables: Tables, rows: Action[], samples: (typeof videoMetrics.Type)[], at: number) {
  const actions = new Map(rows.map(row => [row.packet.id, row]));
  let latest: typeof videoMetrics.Type | undefined;
  for (const sample of samples) {
    const action = actions.get(sample.actionId);
    if (!action || action.erased) continue;
    const measured = [sample.views, sample.likes, sample.comments, sample.shares].some(value => typeof value === "number");
    if (videoHighlight(action.state.phase === "Confirmed", isVideo(tables, action.packet), measured,
      action.verifiedAt ?? 0, sample.observed, at, latest?.observed ?? 0)) latest = sample;
  }
  let reel: {observed:number; plays:number} | undefined;
  for (const action of rows) {
    if (action.erased || action.packet.channel !== "facebook" || !action.packet.assetHash) continue;
    const sample = tables.pageReels.latest.find(action.packet.id);
    if (sample && sample.receipt === action.receipt && sample.fingerprint === action.fingerprint &&
      videoHighlight(action.state.phase === "Confirmed",isVideo(tables,action.packet),true,
        action.verifiedAt ?? 0,sample.observed,at,reel?.observed ?? latest?.observed ?? 0)) reel = sample;
  }
  if (reel) return {observed:reel.observed,plays:reel.plays,views:null,likes:null,comments:null,shares:null};
  return latest ? { observed: latest.observed, views: latest.views, likes: latest.likes ?? null,
    comments: latest.comments ?? null, shares: latest.shares ?? null } : null;
}

// spec/engine/index.md, "Story: Freeze and isolate products"
function reservationAlert(row: Action, at: number) {
  return mayReconcile(row.flight?.until ?? 0, at, false, true)
    ? "Reconcile " + row.packet.id + " before retrying this account"
    : "Delivery active for " + row.packet.id + ". Wait for the current attempt to finish.";
}

// spec/engine/index.md, "Story: Measure acquisition"
export function snapshot(tables: Tables, productId: string, at: number, simulated: boolean) {
  const { brief, paused:localPause } = tables.products.get(productId);
  const paused = localPause || !!tables.control.find("lockdown")?.locked;
  const all = tables.actions.list();
  const confirmed = all.filter(row => row.state.phase === "Confirmed");
  const measurement = reportingMetrics(tables);
  const observed = new Map(confirmed.map(row => [row.packet.id, measurement(row)]));
  const eligible = new Set(confirmed.filter(row => attributable(row.packet.kind,true)).map(row => row.packet.id));
  const results = tables.results.list().filter(row => eligible.has(row.actionId));
  const metrics = tables.video.list().filter(sample => {
    const row = tables.actions.get(sample.actionId);
    return videoPublication(row.packet.kind, row.state.phase === "Confirmed", !!row.erased);
  });
  const contacts = tables.contacts.list();
  const opportunities = listOpportunities(tables,productId,at);
  const outgoing = confirmed.filter(row => row.packet.contactId);
  const threads = new Map<string, Reply[]>();
  for (const reply of tables.replies.list()) {
    if (reply.at > at || !eligible.has(reply.actionId)) continue;
    const thread = threads.get(reply.actionId) ?? [];
    thread.push(reply);
    threads.set(reply.actionId, thread);
  }
  function measures(rows: Action[]) {
    const cohort = rows.filter(row => row.packet.productId === productId && row.verifiedAt && eligible.has(row.packet.id));
    return { ...audience(responseThreads(cohort, threads)), ...spending(rows, cohort, at, observed) };
  }
  const stopped = contacts.filter(row => isSuppressed(tables, row.profiles)).length;
  const value = (name: string) => results.filter(row => row.event === name).reduce((total, row) => total + (row.valueCents ?? 0), 0);
  const accounts = tables.accounts.list().map(account => ({
    id: account.id, channel: account.channel,
    status: account.takeover ? "takeover" : account.suspended ? "suspended" : paused ? "paused" : "ready",
  }));
  const tasks = queue(tables, productId, at).tasks.map(({ title, status, agent }) => ({ title, status, ...(agent ? { agent } : {}) }));
  const alertRows = all.filter(reserved).map(row => reservationAlert(row, at));
  const analytics = analyticsReport(tables,productId);
  const win = brief.target?.stages.at(-1) ??
    (brief.motion === "job" || brief.motion === "recruit" ? "accepted" : brief.motion === "fundraise" ? "committed" : "won");
  const audiences = (brief.audiences ?? []).map(experiment => {
    const { campaign, successMetric } = experiment;
    const rows = all.filter(({ packet }) =>
      audienceMatch(campaign, packet.campaign, experiment.channels.includes(packet.channel)));
    const ids = new Set(rows.map(row => row.packet.id));
    const successes = successMetric === "outcome"
      ? opportunities.filter(row => audienceMatch(campaign, row.campaign ?? "", true) && row.stage === win).length
      : results.filter(row => ids.has(row.actionId) && row.event === successMetric).length;
    return {
      id:experiment.id, audience:experiment.audience, campaign, hypothesis:experiment.hypothesis,
      successMetric, goal:successMetric === "outcome" ? brief.target?.outcome ?? win : successMetric,
      successes, ...measures(rows),
    };
  });
  return {
    product: brief.name, motion: brief.target?.name ?? brief.motion ?? "product", simulated, asOf: new Date(at).toISOString(),
    audiences, analytics,
    metricNote: "Use measuredSpendCents, measuredResponseBps and measuredPositiveBps for reporting. Paid costs use the higher of a reviewed invoice and eligible delivery costs. Ad impressions and clicks require a reviewed statement. Channel impressions and clicks sum reported observations only. Check unmeasuredPlacements for missing paid reports. Inspect ad-results for statement coverage and unbound history. Legacy spendCents uses the authorization for missing costs. Legacy responseBps and positiveBps are raw ratios. Budget exposure includes holds and the higher of authorized and measured cost per confirmed placement. Use latestVideo for a single video observation per channel and impressions for reported delivery. Legacy channel views may include impressions. Response rates combine sources. Check humanReplySources for Gmail thread reads, owner-reviewed exports, manual reports, simulations and historical replies with unrecorded origin.",
    totals: {
      sent: outgoing.length, ...measures(all), stopped,
      revenueCents: value("sale") - value("refund"), committedCents: opportunities.filter(row => row.stage === "committed").reduce((sum,row) => sum + row.cents, 0),
      fundedCents: value("funded"), acquisitions:acquisitions(tables,new Map(confirmed.map(row => [row.packet.id,row]))),
    },
    channels: brief.channels.map(channel => {
      const channelActions = all.filter(row => row.packet.channel === channel);
      const rows = channelActions.filter(row => row.state.phase === "Confirmed");
      const ids = new Set(rows.map(row => row.packet.id));
      const channelMetrics = metrics.filter(sample => ids.has(sample.actionId));
      return {
        channel, sent: rows.length, ...measures(channelActions),
        views: known(rows.map(row => channelMetrics.find(sample => sample.actionId === row.packet.id)?.views ?? observed.get(row.packet.id)?.impressions)),
        latestVideo: latestVideo(tables, rows, channelMetrics, at),
        impressions: known(rows.map(row => observed.get(row.packet.id)?.impressions)),
        clicks: known(rows.map(row => observed.get(row.packet.id)?.clicks)),
        likes: known(channelMetrics.map(row => row.likes)), comments: known(channelMetrics.map(row => row.comments)),
        shares: known(channelMetrics.map(row => row.shares)),
        conversions: acquisitions(tables,new Map(rows.map(row => [row.packet.id,row]))),
      };
    }),
    tasks, accounts,
    pipeline: [
      ...contacts.map(row => ({ company: row.company, segment: row.segment, score: row.score, stage: row.stage,
        nextStep: isSuppressed(tables, row.profiles) ? "Suppressed" : row.nextStep ?? "Review fit" })),
      ...opportunities.map(row => ({ company: row.id, segment: row.motion, score: row.ready ? 100 : 0,
        stage: row.stage, nextStep: row.review.nextStep })),
    ],
    // spec/engine/index.md, "Label each action's evidence"
    actions: all.map(row => {
      const { packet, state } = row;
      return { id: packet.id, channel: packet.channel, campaign: packet.campaign, kind: packet.kind, phase: state.phase,
        execution: execution(row, simulated, tables.mail.find(packet.id)) };
    }),
    engagement: metrics,
    videos: metrics.flatMap(row => {
      const { packet } = tables.actions.get(row.actionId);
      if (row.views === null || !isVideo(tables, packet)) return [];
      return [{ label: packet.asset ?? packet.id, channel: packet.channel, views: row.views, watchSeconds: row.watchSeconds ?? null,
        completionBps: row.completions === undefined || !row.views ? null : responseBps(row.completions, row.views) }];
    }),
    alerts: [...(paused ? ["Emergency pause active"] : []), ...alertRows,
      ...accounts.filter(account => account.status !== "ready").map(account => account.id + " requires review"),
      ...tasks.filter(task => ["blocked","stale"].includes(task.status)).map(task => task.title + " needs evidence or replanning")],
  };
}
