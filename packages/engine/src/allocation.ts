// spec/engine/index.md, "Story: Measure acquisition and guard paid distribution"
// spec/engine/marketingPolicy.md, "Story: Enforce anti-fraud payout caps, BD deal bounds, and bandit eligibility"
// spec/engine/marketingPolicy.md, "Story: Enforce brand isolation, video QA gates, BD kit verification, bandit reallocation bounds, and k-anonymous demand reporting"
import { Schema as S } from "effect";
import {
  allocationAssessment, allocationEvidence, allocationFloor, allocationGoal, allocationMature, allocationShare, allocationStopReady, allocationTrial,
  outcomeEligible, outcomeSource, outcomeValue,
} from "../gen/engine.ts";
import { banditMaxStepDeltaBps, banditStepDeltaAllowed, maxPlatformReportRisk, queuePressurePaused } from "../gen/engine__marketingPolicy.ts";
import { acquisitionOwners } from "./acquisition.ts";
import { paidChecks } from "./ad-results.ts";
import { active, identity } from "./authority.ts";
import { day, restrictedLine } from "./contacts.ts";
import { distributionCapacity, distributionSource, distributionUsage } from "./distribution-check.ts";
import type { Workspace } from "./engine.ts";
import { experimentSummary } from "./experiment.ts";
import { fingerprint, parse, requireThat } from "./ledger.ts";
import { adMeasurement, billedCents, latestPerformance, providerStop } from "./measurements.ts";
import { outcomeReview } from "./outcomes.ts";
import { closeoutChecks } from "./paid-close.ts";
import { chargeable } from "./paid-guard.ts";
import { adStatement, id, type Action, type Tables } from "./records.ts";
import { sum } from "./retention-ledger.ts";
import { currentBrief } from "./revisions.ts";
import { campaignHealth, reserved, summarizeCost } from "./spending.ts";
import { experimentFor } from "./targets.ts";

const request = S.Struct({ campaign: id });
const supported = S.is(adStatement.fields.channel);
const up = (value: number, count: number, scale = 1) =>
  Number((BigInt(value) * BigInt(scale) + BigInt(count) - 1n) / BigInt(count));

function firstParty(w: Workspace, productId: string, tables: Tables, actions: Action[], now: number, motion: string) {
  const bindings = new Map(actions.map(row => [row.packet.id, row]));
  const results = tables.results.list().toSorted((a, b) => a.at - b.at);
  const emptyThrough = new Map<string, number>();
  for (const row of tables.adReports.list()) {
    if (!row.impressions) emptyThrough.set(row.actionId, Math.max(emptyThrough.get(row.actionId) ?? 0, row.through));
  }
  const reviews = new Map<string, number>();
  for (const review of w.store.collection(productId, "outcome-review", outcomeReview).list()) {
    for (const ref of review.refs) reviews.set(ref, review.at);
  }
  const verified = new Set<string>();
  const disputed = new Set<string>();
  for (const row of results) {
    const action = bindings.get(row.actionId);
    if (!action || (!row.subject && !row.originalId)) continue;
    const { packet } = action;
    const observed = reviews.get(row.id);
    const source = /^first-party:(product|billing|hiring|finance):([a-f0-9]{64})$/u.exec(row.evidence);
    const claim = tables.outcomeKeys.find(row.id)?.claim;
    const valid = source && claim && observed !== undefined && observed >= row.at && observed <= now &&
      tables.outcomeKeys.find(source[2])?.claim === claim && row.id !== source[2] &&
      !tables.paidEvidence.claimed(source[2]) && !tables.paidEvidence.claimed(row.id) && outcomeSource(motion, source[1], row.event) &&
      outcomeValue(row.event, row.valueCents ?? 0, !!row.valueCents, !!row.originalId) &&
      outcomeEligible(packet.productId === productId && action.fingerprint === fingerprint(packet),
        !!action.reviewedBy && !!action.receipt, !!action.erased, action.verifiedAt ?? 0, row.at, now);
    const plan = packet.kind === "ad" ? distributionSource(packet)?.plan : undefined;
    const launch = plan && "begins" in plan ? plan.begins : 0;
    if (allocationEvidence(!!valid, row.at, launch, emptyThrough.get(row.actionId) ?? 0)) verified.add(row.id);
    else if (row.originalId) {
      const subject = tables.results.find(row.originalId)?.subject;
      if (subject) disputed.add(subject);
    }
  }
  const owners = acquisitionOwners(bindings, results.filter(row => verified.has(row.id)));
  const first = new Map<string, { campaign: string; channel: string; at: number; conflict: boolean }>();
  const candidates = results.flatMap(row => {
    const action = bindings.get(row.actionId);
    if (!action || !row.subject || (verified.has(row.id) && !owners.has(row.id))) return [];
    const { packet } = action;
    const item = { actionId: packet.id, subject: row.subject, event: row.event, at: row.at };
    if (!verified.has(row.id) || disputed.has(row.subject)) return [{ ...item, valid: false }];
    const previous = first.get(row.subject);
    if (!previous) first.set(row.subject, { campaign: packet.campaign, channel: packet.channel, at: row.at, conflict: false });
    else if (previous.at === row.at && (previous.campaign !== packet.campaign || previous.channel !== packet.channel)) previous.conflict = true;
    return [{ ...item, valid: true }];
  });
  return (campaign: string, channel: string, ids: Set<string>, goal: string, holds: Set<string>) => {
    const acquired = new Set<string>(), pending = new Set<string>();
    for (const item of candidates) {
      if (item.event !== goal || !ids.has(item.actionId)) continue;
      const prior = first.get(item.subject);
      if (!item.valid || prior?.conflict) holds.add("attribution-conflict");
      if (!prior || !item.valid || prior.conflict || prior.campaign !== campaign || prior.channel !== channel) continue;
      if (allocationMature(item.at, now)) acquired.add(item.subject);
      else pending.add(item.subject);
    }
    for (const key of acquired) pending.delete(key);
    return { acquired: acquired.size, immature: pending.size };
  };
}

export function allocation(w: Workspace, productId: string, value: unknown) {
  const { campaign } = parse(request, value);
  return w.store.transaction(() => {
    const tables = w.tables(productId);
    const now = w.now();
    const product = tables.products.get(productId);
    const { limits, brief } = product;
    const audience = experimentFor(brief, campaign);
    const actions = tables.actions.list();
    const selected = actions.filter(row => row.packet.campaign === campaign && row.state.phase !== "Cancelled");
    requireThat(audience || selected.length, "Select an existing campaign in this product");
    const channels = (audience?.channels ?? brief.channels).filter(supported).toSorted();
    const health = campaignHealth(tables, campaign, actions);
    const cost = summarizeCost(actions, now);
    const drafts = actions.filter(row => row.state.phase === "Draft");
    const pending = actions.filter(row => row.state.phase === "Draft" || row.state.phase === "Approved");
    const pendingCents = sum(pending.map(row => row.packet.amountCents ?? 0));
    const daily = Math.max(0, limits.daily - cost.daily);
    const monthly = Math.max(0, limits.monthly - cost.monthly);
    const headroomCents = Math.max(0, Math.min(daily, monthly) - pendingCents);
    const holds = new Set<string>();
    if (!active(tables, productId)) holds.add("paused");
    if (!limits.armed) holds.add("billing-disarmed");
    if (!headroomCents || !limits.perTask) holds.add("budget-exhausted");
    if (!channels.length) holds.add("no-paid-ad-channels");
    if (!health.allowed) holds.add("campaign-policy");
    if (!allocationStopReady(health.contactedCount, health.stoppedCount)) holds.add("stop-risk");
    if ((health.attestedCpaCents ?? 0) > health.targetCpaCents) holds.add("reported-cpa-above-target");
    if (queuePressurePaused(restrictedLine(tables), drafts.filter(row => row.created < now - day).length,
      drafts.length, 100, actions.filter(reserved).length, 20)) holds.add("queue-pressure");
    if (actions.some(row => row.state.phase !== "Cancelled" && chargeable(w.simulated, row.packet) && !row.packet.amountCents)) {
      holds.add("unknown-budget");
    }
    const coverage = new Map(paidChecks(w, productId, now, actions).map(row => [row.id, row]));
    const billing = new Map(closeoutChecks(tables, productId, actions).map(row => [row.id, row.reason]));
    const latest = latestPerformance(tables.performance.list());
    const used = distributionUsage(actions, now);
    const experiments = experimentSummary(w, productId).experiments;
    const credit = firstParty(w, productId, tables, actions, now, brief.target?.id ?? brief.motion ?? "product");
    const goals = new Set<string>();
    const shareCeilingBps = allocationShare(channels.length, banditMaxStepDeltaBps);
    const sliceCents = Number(BigInt(headroomCents) * BigInt(shareCeilingBps) / 10000n);
    if (channels.length && headroomCents && !sliceCents) holds.add("sub-cent-trial");
    const arms = channels.map(channel => {
      const issues = new Set<string>();
      const group = selected.filter(row => row.packet.channel === channel && row.packet.kind === "ad");
      const confirmed = group.filter(row => row.state.phase === "Confirmed");
      if (!confirmed.length) issues.add("no-confirmed-placement");
      if (group.some(reserved)) issues.add("outstanding-reservation");
      for (const entry of experiments) {
        const { plan } = entry.registration;
        if (plan.channel !== channel || (plan.campaign && plan.campaign !== campaign)) continue;
        if (entry.decision === "stop" || entry.decision === "hold") issues.add("experiment-" + entry.decision);
      }
      const objectives = new Set<string>();
      const settled = confirmed.flatMap(row => {
        const { packet, stop, invoice } = row;
        const report = coverage.get(packet.id);
        const account = tables.accounts.find(packet.accountId);
        if (!currentBrief(product, packet.briefHash)) issues.add("brief-changed");
        if (!account || identity(account) !== packet.accountHash || account.suspended || account.takeover ||
          !account.warmupDay || !account.dailyCap || account.risk > maxPlatformReportRisk) issues.add("account-review");
        if (account) {
          const capacity = distributionCapacity(used, account);
          if (!capacity.open) issues.add(capacity.outstanding ? "outstanding-reservation" : "account-capacity");
        }
        if (!w.simulated && (row.confirmation === "emulator" || packet.scenario || row.rehearsalEstimate)) {
          issues.add("rehearsal-evidence");
          return [];
        }
        if (!report) { issues.add("unbound-placement"); return []; }
        const plan = distributionSource(packet)?.plan;
        if (!plan || !("goal" in plan) || plan.campaign !== campaign) { issues.add("plan-conflict"); return []; }
        objectives.add(plan.goal);
        goals.add(plan.goal);
        const { prior } = adMeasurement(tables, row, latest.get(packet.id));
        const issue = billing.get(packet.id);
        if (issue && issue !== "none") issues.add(issue);
        if (!prior || report.gap !== "covered") issues.add("statement-" + report.gap);
        if (!stop || providerStop(row, prior) !== "verified") issues.add("verify-provider-stop");
        if (!invoice?.final || billedCents(row) === undefined) issues.add("final-bill-required");
        if (!prior || !stop || !invoice?.final || report.gap !== "covered" || issue !== "none" ||
          providerStop(row, prior) !== "verified" || billedCents(row) !== prior.mediaCents + prior.otherCents ||
          invoice.through < report.ends || prior.through < report.ends || !tables.paidEvidence.claimed(prior.proof) ||
          !tables.paidEvidence.claimed(stop.proof) || !tables.paidEvidence.claimed(invoice.proof)) {
          issues.add("incomplete-paid-evidence");
          return [];
        }
        if (!invoice.totalCents || !prior.impressions) issues.add("zero-cost-or-delivery");
        if (!allocationMature(stop.stoppedAt, now)) issues.add("immature-placement");
        return [{ cents: invoice.totalCents, impressions: prior.impressions }];
      });
      const goal = objectives.size === 1 ? [...objectives][0] : "";
      if (confirmed.length && !allocationGoal(goal, audience?.successMetric ?? "")) issues.add("acquisition-goal-required");
      const evidence = confirmed.length > 0 && settled.length === confirmed.length;
      const subjects = credit(campaign, channel, new Set(confirmed.map(row => row.packet.id)), goal, issues);
      const spentCents = evidence ? sum(settled.map(row => row.cents)) : null;
      const impressions = evidence ? sum(settled.map(row => row.impressions)) : null;
      const acquired = evidence ? subjects.acquired : null;
      const cpaCents = spentCents && acquired ? up(spentCents, acquired) : null;
      if (evidence) {
        const cause = allocationAssessment(impressions ?? 0, health.minCpaExposures, spentCents ?? 0,
          subjects.acquired, cpaCents ?? 0, health.targetCpaCents, health.maxCpaCents);
        if (cause !== "review") issues.add(cause);
      }
      const largest = settled.reduce((max, row) => Math.max(row.cents, max), 0);
      return { channel, goal: goal || null, placements: confirmed.length, settled: settled.length, impressions,
        spentCents, acquired, immature: subjects.immature, cpaCents, issues: [...issues], largest };
    });
    if (goals.size > 1) holds.add("mixed-objectives");
    const proposals = arms.map(({ largest, ...arm }) => {
      const bound = allocationTrial(!holds.size && !arm.issues.length, sliceCents, limits.perTask, largest);
      const trialCents = allocationFloor(arm.channel, bound) ? bound : 0;
      if (bound && !trialCents) arm.issues.push("below-placement-minimum");
      const trialBps = trialCents ? up(trialCents, headroomCents, 10000) : 0;
      requireThat(banditStepDeltaAllowed(0, trialBps, banditMaxStepDeltaBps), "Review the incremental step bound");
      return { ...arm, decision: trialCents ? "review" : "hold", trialCents, trialBps };
    });
    const proposedCents = sum(proposals.map(arm => arm.trialCents));
    requireThat(proposedCents <= headroomCents, "Incremental proposals exceed headroom");
    return {
      productId, campaign, asOf: now, simulated: w.simulated, authorizesSpend: false, currency: "USD",
      holds: [...holds], arms: proposals, headroomCents, shareCeilingBps, proposedCents, unallocatedCents: headroomCents - proposedCents,
      budget: { dailyCapCents: limits.daily, monthlyCapCents: limits.monthly, perTaskCents: limits.perTask,
        dailyChargedCents: cost.daily, monthlyChargedCents: cost.monthly, includedHoldsCents: cost.held, pendingCents },
      policy: { allowed: health.allowed, reasons: health.reasons, targetCpaCents: health.targetCpaCents, maxCpaCents: health.maxCpaCents,
        minimumImpressions: health.minCpaExposures, ftcFailCount: health.ftcFailCount,
        contacted: health.contactedCount, stopped: health.stoppedCount, minStopSamples: health.minStopSamples,
        stopRateBps: health.contactedCount ? up(health.stoppedCount, health.contactedCount, 10000) : null },
      note: "This trial starts at zero incremental spend. Campaigns share product headroom. Never add their proposals together. Verify every new placement independently. Historical attribution does not predict lift.",
    };
  });
}
