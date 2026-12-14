// spec/engine/index.md, "Story: Measure acquisition and guard paid distribution"
import { audienceMatch, responseBase, responseBps, videoSample } from "../gen/engine.ts";
import { measuredAsset } from "./assets.ts";
import { queue } from "./agents.ts";
import { analyticsReport } from "./analytics.ts";
import { isSuppressed } from "./contacts.ts";
import { reserved, summarizeCost } from "./dispatch.ts";
import { fingerprint, parse, requireThat } from "./ledger.ts";
import { acquisitions } from "./spending.ts";
import { listOpportunities } from "./opportunities.ts";
import { performance, resultInput, videoMetrics, type Action, type Tables } from "./records.ts";

export function attribute(tables: Tables, input: unknown, at: number) {
  const event = parse(resultInput, input);
  const old = tables.results.find(event.id);
  if (old) {
    requireThat(fingerprint(old) === fingerprint({ ...event, at: old.at }), "Conflicting event ID");
    return old;
  }
  const action = tables.actions.get(event.actionId);
  requireThat(action.state.phase === "Confirmed", "Only confirmed actions can convert");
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
  return tables.results.put(event.id, { ...event, at }, at, event.event);
}

// spec/engine/index.md, "Story: Produce and track marketing videos"
export function measure(tables: Tables, input: unknown, at: number) {
  const sample = parse(videoMetrics, input);
  const action = tables.actions.get(sample.actionId);
  const prior = tables.video.find(sample.actionId);
  if (prior && fingerprint(prior) === fingerprint(sample)) return prior;
  const counted = sample.views !== null || sample.likes !== undefined || sample.comments !== undefined || sample.shares !== undefined;
  requireThat(counted && (sample.views !== null || (sample.completions === undefined && sample.watchSeconds === undefined)) &&
    ["post", "ad", "submit"].includes(action.packet.kind) &&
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
  const old = tables.performance.list().filter(entry => entry.actionId === actionId).at(-1);
  if (old && fingerprint(old) === fingerprint(sample)) return old;
  requireThat(row.state.phase === "Confirmed" && ["post", "ad", "submit"].includes(row.packet.kind) &&
    observed >= (row.verifiedAt ?? at) && observed <= at && observed > (old?.observed ?? 0) &&
    (spentCents === 0 || row.packet.amountCents) && spentCents >= (row.metrics?.spentCents ?? 0),
  "Expected a fresh cumulative delivery report on a confirmed action");
  const metrics = { spentCents, impressions, clicks };
  tables.actions.put(actionId, { ...row, metrics }, at, "performance observed");
  return tables.performance.put(fingerprint([actionId,observed]),sample,at,"performance history");
}

function audience(tables: Tables, rows: Action[]) {
  const replies = tables.replies.list().filter(row => row.matched !== false);
  const bounced = new Set(replies.filter(row => row.type === "bounce").map(row => row.actionId));
  const participants = new Map<string,string>();
  for (const { packet, state } of rows) {
    if (packet.contactId && responseBase(state.phase === "Confirmed", true, bounced.has(packet.id), packet.kind === "reply")) {
      participants.set(packet.id, packet.contactId);
    }
  }
  const recipients = new Set(participants.values());
  const responders = new Set<string>(), positive = new Set<string>();
  for (const reply of replies) {
    const id = participants.get(reply.actionId);
    if (!id || !reply.human) continue;
    responders.add(id);
    if (reply.type === "positive") positive.add(id);
  }
  return { delivered:recipients.size, replies:responders.size, positive:positive.size,
    bounced:rows.filter(row => bounced.has(row.packet.id)).length,
    responseBps:responseBps(responders.size, recipients.size), positiveBps:responseBps(positive.size, recipients.size) };
}

function known(values: (number | null | undefined)[]) {
  const reported = values.filter(value => value !== null && value !== undefined);
  return reported.length ? reported.reduce((sum,value) => sum + value,0) : null;
}

export function snapshot(tables: Tables, productId: string, at: number, simulated: boolean) {
  const { brief, paused:localPause } = tables.products.get(productId);
  const paused = localPause || !!tables.control.find("lockdown")?.locked;
  const all = tables.actions.list();
  const confirmed = all.filter(row => row.state.phase === "Confirmed");
  const results = tables.results.list();
  const metrics = tables.video.list();
  const contacts = tables.contacts.list();
  const opportunities = listOpportunities(tables,productId,at);
  const outgoing = confirmed.filter(row => row.packet.contactId);
  const costs = summarizeCost(all, at);
  const engagement = audience(tables,confirmed);
  const stopped = contacts.filter(row => isSuppressed(tables, row.profiles)).length;
  const value = (name: string) => results.filter(row => row.event === name).reduce((total, row) => total + (row.valueCents ?? 0), 0);
  const accounts = tables.accounts.list().map(account => ({
    id: account.id, channel: account.channel,
    status: account.takeover ? "takeover" : account.suspended ? "suspended" : paused ? "paused" : "ready",
  }));
  const tasks = queue(tables, productId, at).tasks.map(({ title, status, agent }) => ({ title, status, ...(agent ? { agent } : {}) }));
  const alertRows = all.filter(reserved).map(row => "Reconcile " + row.packet.id + " before retrying this account");
  const analytics = analyticsReport(tables,productId);
  const win = brief.target?.stages.at(-1) ??
    (brief.motion === "job" || brief.motion === "recruit" ? "accepted" : brief.motion === "fundraise" ? "committed" : "won");
  const audiences = (brief.audiences ?? []).map(experiment => {
    const { campaign, successMetric } = experiment;
    const rows = confirmed.filter(({ packet }) =>
      audienceMatch(campaign, packet.campaign, experiment.channels.includes(packet.channel)));
    const ids = new Set(rows.map(row => row.packet.id));
    const successes = successMetric === "outcome"
      ? opportunities.filter(row => audienceMatch(campaign, row.campaign ?? "", true) && row.stage === win).length
      : results.filter(row => ids.has(row.actionId) && row.event === successMetric).length;
    return {
      id:experiment.id, audience:experiment.audience, campaign, hypothesis:experiment.hypothesis,
      successMetric, goal:successMetric === "outcome" ? brief.target?.outcome ?? win : successMetric,
      successes, ...audience(tables,rows), spendCents:summarizeCost(rows,at).total,
    };
  });
  return {
    product: brief.name, motion: brief.target?.name ?? brief.motion ?? "product", simulated, asOf: new Date(at).toISOString(),
    audiences, analytics,
    totals: {
      sent: outgoing.length, ...engagement, stopped, spendCents: costs.total, reservedCents: costs.held,
      revenueCents: value("sale") - value("refund"), committedCents: opportunities.filter(row => row.stage === "committed").reduce((sum,row) => sum + row.cents, 0),
      fundedCents: value("funded"), acquisitions:acquisitions(tables,new Map(confirmed.map(row => [row.packet.id,row]))),
    },
    channels: brief.channels.map(channel => {
      const rows = confirmed.filter(row => row.packet.channel === channel);
      const ids = new Set(rows.map(row => row.packet.id));
      const channelMetrics = metrics.filter(sample => ids.has(sample.actionId));
      return {
        channel, sent: rows.length, ...audience(tables,rows),
        spendCents: summarizeCost(rows, at).total,
        views: known(rows.map(row => tables.video.find(row.packet.id)?.views ?? row.metrics?.impressions)),
        clicks: known(rows.map(row => row.metrics?.clicks)),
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
    actions: all.map(({ packet, state }) => ({ id: packet.id, channel: packet.channel, campaign: packet.campaign, kind: packet.kind, phase: state.phase })),
    engagement: metrics,
    videos: metrics.flatMap(row => {
      const { packet } = tables.actions.get(row.actionId);
      if (row.views === null || !(["youtube","tiktok","video"].includes(packet.channel) ||
        (packet.asset && tables.media.get(packet.asset).format.startsWith("video/")))) return [];
      return [{ label: packet.asset ?? packet.id, channel: packet.channel, views: row.views, watchSeconds: row.watchSeconds ?? null,
        completionBps: row.completions === undefined || !row.views ? null : responseBps(row.completions, row.views) }];
    }),
    alerts: [...(paused ? ["Emergency pause active"] : []), ...alertRows,
      ...accounts.filter(account => account.status !== "ready").map(account => account.id + " requires review"),
      ...tasks.filter(task => ["blocked","stale"].includes(task.status)).map(task => task.title + " needs evidence or replanning")],
  };
}
