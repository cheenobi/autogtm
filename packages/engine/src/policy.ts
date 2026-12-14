import {
  canAcquireDeviceLeaseSafe,
  canDispatchDeviceStep,
  deviceBatterySafe,
  deviceLeaseDurationAndCarrierSafe,
  warmupDailyCap,
} from "../gen/engine__marketingDevice.ts";
import {
  adultParticipantAge,
  antiFraudPayoutAllowed,
  banditArmEligible,
  banditMaxStepDeltaBps,
  banditMaxStopRateBps,
  banditMinStopSamples,
  banditQ1Q2MaxCpaCents,
  banditSteadyStateMaxCpaCents,
  banditStepDeltaAllowed,
  banditStopKillSampleReady,
  banditStopKillTriggered,
  bdDealWithinBounds,
  brandsCompatibleForCampaign,
  canApproveCreatorProof,
  canAuthorizeApolloCredits,
  canAuthorizeTaskSpend,
  canDispatchAgentTurn,
  canDispatchLocalGmail,
  canDispatchPlatformTouch,
  canPromoteOutOfNetworkCandidate,
  canSendOutreach,
  canShipBdKitOrGoLive,
  canTransitionGmailReview,
  canTransitionVideoStage,
  consumerLifetimeBonusCapCents,
  contactCooldownAllowed,
  contactSafetyEligible,
  craigslistOutboundAllowed,
  effectiveGmailDailyCap,
  gmailDraftEligible,
  gmailOpeningRecoveryMinutes,
  likenessReleaseOk,
  llmBudgetWithinCaps,
  minPayableVestingTier,
  mvnoBonusCapCents,
  queuePressurePaused,
  shouldLockAgencyReserve,
  shouldSuppressFromGmailPoll,
  stopRateExceedsCeiling,
  supplyDemandCellReportable,
  w9AnnualThresholdCents,
  type GmailReviewState,
  type MarketingBrand,
  type VideoStage,
} from "../gen/engine__marketingPolicy.ts";

type Decision = { allowed: boolean; reasons: string[] };
type Checks = Record<string, boolean>;
type Fields = Record<string, unknown>;
type Scalar = number | boolean | string;
type Schema = Record<string, Scalar | readonly [string, ...string[]]>;
type Enquiry = { example: Record<string, Scalar>; evaluate: (fields: Fields) => Decision };
type Input<S extends Schema> = {
  [K in keyof S]: S[K] extends readonly string[] ? S[K][number]
    : S[K] extends number ? number : S[K] extends boolean ? boolean : string;
};

function choices<T extends string>(example: T, ...others: T[]): readonly [T, ...T[]] {
  return [example, ...others];
}

function isRecord(value: unknown): value is Fields {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function matches<S extends Schema>(fields: Fields, schema: S): fields is Input<S> {
  return Object.keys(fields).length === Object.keys(schema).length &&
    Object.entries(schema).every(([key, sample]) => {
      const value = fields[key];
      if (!Object.hasOwn(fields, key)) return false;
      if (typeof sample === "object") return typeof value === "string" && sample.includes(value);
      if (typeof sample === "number") return Number.isSafeInteger(value);
      return typeof value === typeof sample;
    });
}

function enquiry<S extends Schema>(schema: S, check: (input: Input<S>) => Checks): Enquiry {
  const example = Object.fromEntries(Object.entries(schema).map(([key, sample]): [string, Scalar] =>
    [key, typeof sample === "object" ? sample[0] : sample],
  ));
  function evaluate(fields: Fields): Decision {
    if (!matches(fields, schema)) {
      throw new TypeError(`Expected exactly these policy fields with valid types and variants: ${Object.keys(schema).join(", ")}`);
    }
    const reasons = Object.entries(check(fields)).filter(([, passed]) => passed !== true).map(([reason]) => reason);
    return { allowed: reasons.length === 0, reasons };
  }
  return { example, evaluate };
}

// spec/engine/marketingPolicy.md, "Story: Hire and pay only verified adult participants within campaign limits"
const worker = { workerAge: 28, ageVerified: true, workerBanned: false };
const taskKind = choices("creator_video", "street_fliering", "event_activation", "agency_booking",
  "print_order", "digital_outreach", "oss_dev_bounty");
const spend = {
  taskKind, tier: 3, amountCents: 7500, perTaskCapCents: 10000,
  dailySpentCents: 10000, dailyReservedCents: 2500, dailyCapCents: 20000,
  monthlySpentCents: 82000, monthlyReservedCents: 3500, monthlyCapCents: 100000,
  billingArmed: true, lockdown: false, useSlopCash: false, slopCashEnabled: false, slopCashEnvEnabled: false,
};
const proof = {
  ...worker, taskKind, evidenceUrl: "https://evidence.example.org/launch/clip-31",
  ftcDisclosed: true, geoTimeValid: true, verifiedSignups: 3, shiftDone: false,
  needsRelease: true, hasRelease: true,
};

function hiring(p: Input<typeof worker>): Checks {
  return {
    "Worker age must be verified and adult": p.ageVerified && adultParticipantAge(p.workerAge),
    "Worker is banned": !p.workerBanned,
  };
}

function spending(p: Input<typeof spend>): Checks {
  const daily = p.dailySpentCents + p.dailyReservedCents;
  const monthly = p.monthlySpentCents + p.monthlyReservedCents;
  const valid = [p.dailySpentCents, p.dailyReservedCents, p.monthlySpentCents, p.monthlyReservedCents]
    .every(amount => amount >= 0) && Number.isSafeInteger(daily) && Number.isSafeInteger(monthly);
  if (!valid) return { "Invalid spend or reservation ledger": false };
  if (p.tier < 1 || p.tier > 4) return { "Invalid spend tier": false };
  const railEnabled = p.slopCashEnabled && p.slopCashEnvEnabled;
  const bounty = p.taskKind === "oss_dev_bounty";
  const allowed = canAuthorizeTaskSpend(
    p.tier, p.amountCents, p.perTaskCapCents, daily, p.dailyCapCents, monthly, p.monthlyCapCents,
    p.billingArmed, p.lockdown, p.useSlopCash, railEnabled, bounty,
  );
  if (!allowed) {
    if (p.useSlopCash && !bounty) return { "Only open-source developer bounties can use slop.cash": false };
    if (p.useSlopCash && !railEnabled) return { "The slop.cash rail is disabled": false };
    if (p.tier > 2 && (!p.billingArmed || p.lockdown)) return { "Billing is disarmed or in lockdown": false };
  }
  return { "Amount must be positive and fit task, daily and monthly caps including reservations": allowed };
}

function proofChecks(p: Input<typeof proof>): Checks {
  const evidence = /^https?:\/\/[^/\s]/i.test(p.evidenceUrl) && URL.canParse(p.evidenceUrl);
  const release = p.taskKind === "creator_video" || p.needsRelease;
  return {
    ...hiring(p),
    "A signed likeness release is required": likenessReleaseOk(release, p.hasRelease),
    "Proof needs valid evidence, disclosure, location, timing and completed work": p.verifiedSignups >= 0 &&
      canApproveCreatorProof(evidence, p.ftcDisclosed, p.geoTimeValid, p.verifiedSignups > 0 || p.shiftDone,
        p.workerAge, p.workerBanned, release, p.hasRelease),
  };
}

// spec/engine/marketingPolicy.md, "Story: Enforce anti-fraud payout caps, BD deal bounds, and bandit eligibility"
const fraud = {
  vestingTier: 2, amountCents: 200, phoneLineType: choices("postpaid", "prepaid", "mvno", "voip", "landline", "unknown"),
  priorLifetimeCents: 1800, annualWorkerCents: 1800, hasW9: false, mediaDuplicate: false, clusterQuarantined: false,
};

function antiFraud(p: Input<typeof fraud>): Checks {
  if (p.phoneLineType === "unknown" || p.vestingTier < 0 || p.vestingTier > 4) {
    return { "Unknown phone line or vesting tier": false };
  }
  const prepaid = p.phoneLineType === "prepaid" || p.phoneLineType === "mvno";
  const allowed = antiFraudPayoutAllowed(
    p.vestingTier, p.amountCents, prepaid, p.phoneLineType === "voip", p.priorLifetimeCents,
    p.annualWorkerCents, p.hasW9, p.mediaDuplicate, p.clusterQuarantined,
  );
  if (!allowed) {
    if (p.vestingTier < minPayableVestingTier) return { "Vesting tier is not payable": false };
    if (p.phoneLineType === "voip") return { "VoIP payouts are blocked": false };
    if (p.mediaDuplicate) return { "Duplicate proof media": false };
    if (p.clusterQuarantined) return { "Worker cluster is quarantined": false };
    if (prepaid && p.amountCents > mvnoBonusCapCents) return { "Prepaid or MVNO bonus exceeds cap": false };
    if (p.vestingTier < 4 && p.priorLifetimeCents + p.amountCents > consumerLifetimeBonusCapCents) {
      return { "Lifetime consumer bonus exceeds cap": false };
    }
    if (p.annualWorkerCents + p.amountCents > w9AnnualThresholdCents && !p.hasW9) {
      return { "Annual payout requires a verified W-9": false };
    }
  }
  return { "Invalid payout amount or prior totals": allowed };
}

const deal = {
  offeredCents: 15000, maxVenueCents: 20000, contractSigned: true,
  callbackPin: "037412", expectedPin: "037412", dtmfCallbackVerified: true,
};

function verifiedCallback(p: Input<typeof deal>): boolean {
  return p.dtmfCallbackVerified && /^[0-9]{6}$/.test(p.callbackPin) && p.callbackPin === p.expectedPin;
}

const rate = { contactedCount: 200, stoppedCount: 10, maxStopRateBps: banditMaxStopRateBps };
const maxCpaMultiplierBps = 25000;
const minCpaExposures = 100;
const defaultTargetCpaCents = 858;
const arm = {
  ...rate, minStopSamples: banditMinStopSamples, cpaCents: 3100,
  cpaPhase: choices("q3_q4_growth", "q1_q2_calibration", "q5_plus_steady", "target"),
  targetCpaCents: 1600, maxCpaMultiplierBps,
};

function validRate(p: Input<typeof rate>): boolean {
  return p.stoppedCount >= 0 && p.stoppedCount <= p.contactedCount &&
    p.maxStopRateBps >= 0 && p.maxStopRateBps <= 10000;
}

function withinStopLimit(p: Input<typeof rate>): boolean {
  return validRate(p) && !stopRateExceedsCeiling(p.contactedCount, p.stoppedCount, p.maxStopRateBps);
}

function observedBps(p: Input<typeof rate>): number {
  return p.contactedCount > 0 ? Math.floor(p.stoppedCount * 10000 / p.contactedCount) : 0;
}

function cpaCeiling(p: Input<typeof arm>): number {
  switch (p.cpaPhase) {
    case "q1_q2_calibration": return banditQ1Q2MaxCpaCents;
    case "q3_q4_growth": return 3500;
    case "q5_plus_steady": return banditSteadyStateMaxCpaCents;
    case "target": return Number((BigInt(p.targetCpaCents) * BigInt(p.maxCpaMultiplierBps) + 5000n) / 10000n);
  }
}

function wilsonLowerBound95(stops: number, contacts: number): number {
  if (contacts === 0 || stops === 0) return 0;
  const z = 1.959963984540054;
  const share = stops / contacts;
  const adjustment = z * z / contacts;
  return (share + adjustment / 2 - z * Math.sqrt((share * (1 - share) + adjustment / 4) / contacts)) /
    (1 + adjustment);
}

function bandit(p: Input<typeof arm>): Checks {
  const ceiling = cpaCeiling(p);
  if (!validRate(p) || p.minStopSamples < 0 || p.targetCpaCents < 0 ||
      p.maxCpaMultiplierBps < 0 || !Number.isSafeInteger(ceiling)) {
    return { "Invalid bandit counts or limits": false };
  }
  const early = wilsonLowerBound95(p.stoppedCount, p.contactedCount) > p.maxStopRateBps / 10000;
  const ready = banditStopKillSampleReady(p.contactedCount, p.minStopSamples, early);
  if (banditStopKillTriggered(p.contactedCount, p.stoppedCount, p.maxStopRateBps, p.minStopSamples, early)) {
    const cause = early ? "Wilson lower bound for STOP" : "Exact STOP rate";
    return { [`${cause} exceeds ${p.maxStopRateBps} bps (${p.stoppedCount}/${p.contactedCount})`]: false };
  }
  return {
    [`CPA must be between 0 and ${ceiling} cents (assessed ${p.cpaCents})`]:
      banditArmEligible(p.cpaCents, ceiling, ready ? observedBps(p) : 0, p.maxStopRateBps),
  };
}

// spec/engine/marketingPolicy.md, "Story: Enforce anti-fraud payout caps, BD deal bounds, and bandit eligibility"
// spec/engine/index.md, "Story: Measure acquisition and guard paid distribution"
export function campaignPolicy(observed: {
  contactedCount: number; stoppedCount: number; exposures: number; acquisitions: number;
  spentCents: number; ftcFailCount: number; attestedCpaCents: number | null; invalidSignals: number;
}) {
  const { contactedCount, stoppedCount, exposures, acquisitions, spentCents, ftcFailCount, attestedCpaCents } = observed;
  const unitCost = acquisitions ? spentCents / acquisitions : null;
  const cpaSampleReady = exposures >= minCpaExposures;
  const assessed = cpaSampleReady ? Math.ceil(unitCost ?? spentCents) : 0;
  const input: Input<typeof arm> = {
    contactedCount, stoppedCount, maxStopRateBps: banditMaxStopRateBps, minStopSamples: banditMinStopSamples,
    cpaPhase: "target", targetCpaCents: defaultTargetCpaCents, maxCpaMultiplierBps,
    cpaCents: Math.max(assessed, attestedCpaCents ?? 0),
  };
  const { reasons } = evaluatePolicy({ kind: "bandit", ...input });
  if (observed.invalidSignals) reasons.unshift("Invalid campaign FTC or CPA attestation");
  if (ftcFailCount > 0) reasons.unshift(`FTC disclosure failures (${ftcFailCount})`);
  return {
    allowed: reasons.length === 0, reasons, cpaCents: unitCost === null ? null : Math.round(unitCost),
    cpaSampleReady, minCpaExposures, minStopSamples: input.minStopSamples,
    assessedCpaCents: cpaSampleReady || attestedCpaCents !== null ? input.cpaCents : null, targetCpaCents: input.targetCpaCents,
    maxCpaCents: cpaCeiling(input), stopRateBps: observedBps(input), maxStopRateBps: input.maxStopRateBps,
    wilsonLowerBound95: wilsonLowerBound95(stoppedCount, contactedCount),
  };
}

// spec/engine/marketingPolicy.md, "Story: Enforce daily LLM budgets, queue backpressure, and cross-surface contact hygiene"
const queue = {
  lineRestricted: false, reviewOverdue: 0, reviewOpen: 6, reviewBacklogLimit: 20,
  outboundWaiting: 24, outboundBacklogLimit: 200,
};
const contact = { targetStopped: false, targetBanned: false, isKnownMinor: false, lockdown: false };
const touch = {
  ...contact, isCold: true, isQuietHours: false, daysSinceCold: 16,
  coldTouches30d: 1, unansweredCold: 1, opTouchesToday: 0,
};

function queuePaused(p: Input<typeof queue>): boolean {
  return p.reviewOverdue < 0 || p.reviewOpen < 0 || p.outboundWaiting < 0 ||
    queuePressurePaused(p.lineRestricted, p.reviewOverdue, p.reviewOpen, p.reviewBacklogLimit,
      p.outboundWaiting, p.outboundBacklogLimit);
}

function contactSafe(p: Input<typeof contact>): boolean {
  return contactSafetyEligible(p.targetStopped, p.targetBanned, p.isKnownMinor, p.lockdown);
}

function cooldown(p: Input<typeof touch>): boolean {
  return p.daysSinceCold >= 0 && p.coldTouches30d >= 0 && p.unansweredCold >= 0 && p.opTouchesToday >= 0 &&
    contactCooldownAllowed(p.isCold, p.isQuietHours, p.daysSinceCold, p.coldTouches30d, p.unansweredCold, p.opTouchesToday);
}

// spec/engine/marketingPolicy.md, "Story: Send and review local-device Gmail outreach safely"
const gmail = {
  ...touch, isCold: false, accountConfigured: true, needsTakeover: false, leakCheckPass: true,
  gmailWarmupDay: 6, maxCapOverride: 0, gmailSentToday: 8,
  sendEnabled: true, allowlistOnly: true, recipientAllowlisted: true,
};
const draft = {
  ...gmail, isEmail: true, isOutbound: true, expectedOperational: true,
  contactEmail: "events@example.org", draftEmail: "events@example.org",
};
const gmailStates = choices<GmailReviewState>("GmailReview", "GmailPending", "GmailOpening",
  "GmailUncertain", "GmailSent", "GmailDiscarded");

function localGmail(p: Input<typeof gmail>, send: boolean): Checks {
  const cap = effectiveGmailDailyCap(p.gmailWarmupDay, p.maxCapOverride);
  return {
    "Gmail contact cooldown is active": cooldown(p),
    "Gmail session, contact, leak check, allowlist or quota blocks dispatch": p.gmailWarmupDay >= 0 &&
      canDispatchLocalGmail(send, p.sendEnabled, p.accountConfigured, p.needsTakeover,
        p.allowlistOnly, p.recipientAllowlisted, contactSafe(p), p.leakCheckPass, p.gmailSentToday, cap),
  };
}

function gmailDraft(p: Input<typeof draft>, send = false): Checks {
  return {
    ...localGmail(p, send),
    "Review requires expected operational email": !p.isCold && gmailDraftEligible(p.isEmail, p.isOutbound, p.expectedOperational),
    "Draft must address only the selected contact": /^[^\s@,;<>]+@[^\s@,;<>]+$/.test(p.contactEmail) &&
      p.contactEmail === p.draftEmail,
  };
}

// spec/engine/marketingPolicy.md, "Story: Enforce brand isolation, video QA gates, BD kit verification, bandit reallocation bounds, and k-anonymous demand reporting"
const brands = {
  sourceBrand: choices<MarketingBrand>("BrandFriends", "BrandSlop", "BrandPeon", "BrandNtwrk"),
  targetBrand: choices<MarketingBrand>("BrandNtwrk", "BrandSlop", "BrandPeon", "BrandFriends"),
};
const stages = choices<VideoStage>("VideoQa", "VideoTrend", "VideoScript", "VideoVoiceRender",
  "VideoPublished", "VideoMeasured", "VideoKilled");

function brandChecks(p: Input<typeof brands>): Checks {
  return { "Campaign brands are isolated": brandsCompatibleForCampaign(p.sourceBrand, p.targetBrand) };
}

// spec/engine/marketingDevice.md, "Story: Protect attached phones from battery, thermal, and warm-up abuse"
const phone = {
  ...contact, deviceOnline: true, leasedByOther: false, needsTakeover: false, batteryPct: 62,
  tempC: 29, actionsToday: 10, warmupDay: 7,
};

function deviceReadings(p: Input<typeof phone>): Parameters<typeof canDispatchDeviceStep> {
  return [p.deviceOnline, p.leasedByOther, p.needsTakeover, p.batteryPct, p.tempC, p.actionsToday,
    p.warmupDay, p.lockdown, p.targetStopped];
}

function deviceChecks(p: Input<typeof phone>): Checks {
  return {
    "Contact is blocked": contactSafe(p),
    "Battery or temperature outside safe range": deviceBatterySafe(p.batteryPct, p.tempC),
    "Invalid or exhausted device quota": p.actionsToday >= 0 && p.actionsToday < warmupDailyCap(p.warmupDay),
    "Device cannot dispatch this step": canDispatchDeviceStep(...deviceReadings(p)),
  };
}

const enquiries = {
  // spec/engine/marketingPolicy.md, "Story: Hire and pay only verified adult participants within campaign limits"
  hire: enquiry(worker, hiring),
  spend: enquiry(spend, spending),
  proof: enquiry(proof, proofChecks),
  // spec/engine/marketingPolicy.md, "Story: Hire and pay only verified adult participants within campaign limits"
  // spec/engine/marketingPolicy.md, "Story: Enforce anti-fraud payout caps, BD deal bounds, and bandit eligibility"
  payout: enquiry({
    ...fraud, ...spend, ...proof, tier: 4, vestingTier: 4, proofVerified: true,
    priorLifetimeCents: 56000, annualWorkerCents: 48000, hasW9: true,
  }, p => ({
    "Human payout requires tier 4 spending and verified proof": p.tier === 4 && p.proofVerified,
    ...spending(p),
    ...proofChecks(p),
    ...antiFraud(p),
  })),
  antiFraud: enquiry(fraud, antiFraud),
  bdDeal: enquiry(deal, p => ({
    "Venue offer requires a verified six-digit callback, signed contract and sufficient budget":
      bdDealWithinBounds(p.offeredCents, p.maxVenueCents, verifiedCallback(p), p.contractSigned),
  })),
  stopRate: enquiry(rate, p => ({
    "Invalid counts or excessive campaign STOP rate": withinStopLimit(p),
  })),
  armSpend: enquiry({ ...rate, cpaCents: 1750, maxCpaCents: 2000 }, p => ({
    "Arm is ineligible for spend at this CPA or exact STOP rate": withinStopLimit(p) &&
      banditArmEligible(p.cpaCents, p.maxCpaCents, observedBps(p), p.maxStopRateBps),
  })),
  bandit: enquiry(arm, bandit),

  // spec/engine/marketingPolicy.md, "Story: Enforce agent subscription caps and the global STOP fence"
  agent: enquiry({
    ...contact, agentPaused: false, rateLimited: false, sessionHealthy: true, turnsToday: 21, dailyTurnCap: 60,
  }, p => ({
    "Agent target is blocked": contactSafe(p),
    "Agent session, quota, STOP or lockdown blocks this turn": canDispatchAgentTurn(
      p.agentPaused, p.rateLimited, p.sessionHealthy, p.turnsToday, p.dailyTurnCap, p.targetStopped, p.lockdown,
    ),
  })),
  // spec/engine/marketingPolicy.md, "Story: Enforce agent subscription caps and the global STOP fence"
  // spec/engine/marketingPolicy.md, "Story: Enforce daily LLM budgets, queue backpressure, and cross-surface contact hygiene"
  outreach: enquiry({ ...touch, sentToday: 11, dailyOutreachCap: 50, isCraigslistChannel: false }, p => ({
    "Contact is blocked": contactSafe(p),
    "Contact cooldown or quiet hours block outreach": cooldown(p),
    "Craigslist is read-only": craigslistOutboundAllowed(p.isCraigslistChannel, true),
    "Outreach is suppressed or over quota": canSendOutreach(
      p.targetStopped, p.targetBanned, p.lockdown, p.sentToday, p.dailyOutreachCap,
    ),
  })),
  llm: enquiry({
    tokensUsedToday: 8000, estimatedTokens: 2000, dailyTokenCap: 10000,
    costMicrosToday: 250000, estimatedCostMicros: 50000, dailyCostCapMicros: 300000,
  }, p => ({
    "Invalid or exhausted daily token or cost budget": llmBudgetWithinCaps(
      p.tokensUsedToday, p.estimatedTokens, p.dailyTokenCap,
      p.costMicrosToday, p.estimatedCostMicros, p.dailyCostCapMicros,
    ),
  })),
  backlog: enquiry(queue, p => ({ "Line or queue pressure pauses intake": !queuePaused(p) })),

  // spec/engine/marketingPolicy.md, "Story: Gate Apollo enrichment credits, 10-platform outreach risk, and out-of-network quality intake"
  apollo: enquiry({
    ...contact, creditsUsedToday: 48, requestedCredits: 2, dailyCreditCap: 50,
    creditsUsedMonth: 998, monthlyCreditCap: 1000, billingArmed: true, isSuppressed: false,
  }, p => ({
    "Apollo contact safety, billing or credit limit failed": canAuthorizeApolloCredits(
      p.creditsUsedToday, p.requestedCredits, p.dailyCreditCap, p.creditsUsedMonth, p.monthlyCreditCap,
      p.billingArmed, p.lockdown, p.isSuppressed || !contactSafe(p), p.isKnownMinor,
    ),
  })),
  platform: enquiry({
    ...touch, sentToday: 3, effectiveDailyCap: 8, reportRiskScore: 12, hasUnsolicitedUrl: false,
    requiresLinkFree: true, channelSuspended: false, isCraigslistChannel: false,
  }, p => ({
    "Craigslist is read-only": craigslistOutboundAllowed(p.isCraigslistChannel, true),
    "Platform safety, cooldown, quota, risk or link rules block this touch": canDispatchPlatformTouch(
      p.sentToday, p.effectiveDailyCap, p.reportRiskScore, p.hasUnsolicitedUrl, p.requiresLinkFree,
      contactSafe(p), cooldown(p), p.channelSuspended,
    ),
  })),
  intake: enquiry({
    ...contact, ...queue, statedAge: 34, ageVerified: true, qualityScore: 85,
    valueDelivered: true, explicitPositiveSignal: true, priorInviteCount: 0,
  }, p => ({
    "Candidate is ineligible for a first warm invitation": p.ageVerified && canPromoteOutOfNetworkCandidate(
      p.statedAge, p.qualityScore, p.valueDelivered, p.explicitPositiveSignal, contactSafe(p),
      queuePaused(p), p.priorInviteCount,
    ),
  })),

  // spec/engine/marketingPolicy.md, "Story: Send and review local-device Gmail outreach safely"
  gmailDraft: enquiry(draft, gmailDraft),
  gmailReview: enquiry({
    ...draft, fromState: gmailStates, toState: choices<GmailReviewState>("GmailSent", ...gmailStates),
    draftVerified: true, minutesSinceClaim: 2, partialDiscarded: false, operatorConfirmedSend: true,
  }, p => ({
    ...(p.toState === "GmailOpening" || p.toState === "GmailReview" || p.toState === "GmailSent"
      ? gmailDraft(p, p.toState === "GmailSent") : {}),
    "Invalid Gmail review transition or missing verification": p.minutesSinceClaim >= 0 && canTransitionGmailReview(
      p.fromState, p.toState, p.draftVerified, p.minutesSinceClaim >= gmailOpeningRecoveryMinutes,
      p.partialDiscarded, p.operatorConfirmedSend,
    ),
  })),
  gmailSend: enquiry(gmail, p => localGmail(p, true)),
  gmailSuppress: enquiry({
    isBounce: false, isSelfAuthor: false, isBulkNewsletter: false, isTrackedContact: true,
    hasStopKeyword: true, hasMinorSignal: false,
  }, p => ({
    "Poll item does not justify suppression": shouldSuppressFromGmailPoll(
      p.isBounce, p.isSelfAuthor, p.isBulkNewsletter, p.isTrackedContact, p.hasStopKeyword, p.hasMinorSignal,
    ),
  })),

  // spec/engine/marketingPolicy.md, "Story: Enforce brand isolation, video QA gates, BD kit verification, bandit reallocation bounds, and k-anonymous demand reporting"
  brand: enquiry(brands, brandChecks),
  video: enquiry({
    ...brands, fromStage: stages, toStage: choices<VideoStage>("VideoPublished", ...stages),
    safetyLintPass: true, qaApproved: true,
  }, p => ({
    ...brandChecks(p),
    "Video stage transition, safety lint or QA failed": canTransitionVideoStage(
      p.fromStage, p.toStage, p.safetyLintPass, p.qaApproved,
    ),
  })),
  bdKit: enquiry({ ...contact, ...deal }, p => ({
    "Venue kit or activation fails callback, contract, budget or contact safety": canShipBdKitOrGoLive(
      p.offeredCents, p.maxVenueCents, verifiedCallback(p), p.contractSigned, contactSafe(p),
    ),
  })),
  banditStep: enquiry({ prevWeightBps: 4000, nextWeightBps: 6000, maxStepDeltaBps: banditMaxStepDeltaBps }, p => ({
    "Bandit reallocation exceeds weight or step limits": banditStepDeltaAllowed(
      p.prevWeightBps, p.nextWeightBps, p.maxStepDeltaBps,
    ),
  })),
  agencyRelease: enquiry({ dayOfCampaign: 15, directNoShowBps: 1500, agencyArmAlive: true }, p => ({
    "Invalid campaign day or no-show rate": p.dayOfCampaign >= 1 && p.directNoShowBps >= 0 && p.directNoShowBps <= 10000,
    "Agency reserve is locked": !shouldLockAgencyReserve(p.dayOfCampaign, p.directNoShowBps, p.agencyArmAlive),
  })),
  report: enquiry({ adultCount: 5, includesMinor: false }, p => ({
    "Cell is too small or includes a minor": supplyDemandCellReportable(p.adultCount, p.includesMinor),
  })),
  craigslist: enquiry({ isCraigslistChannel: true, isAutomatedOutbound: false }, p => ({
    "Craigslist is read-only": craigslistOutboundAllowed(p.isCraigslistChannel, p.isAutomatedOutbound),
  })),

  // spec/engine/marketingDevice.md, "Story: Protect attached phones from battery, thermal, and warm-up abuse"
  deviceStep: enquiry(phone, deviceChecks),
  deviceLease: enquiry({ ...phone, leaseSeconds: 180, isVoipSim: false }, p => ({
    ...deviceChecks(p),
    "Invalid lease duration or VoIP SIM": deviceLeaseDurationAndCarrierSafe(p.leaseSeconds, p.isVoipSim),
    "Unsafe device lease": canAcquireDeviceLeaseSafe(...deviceReadings(p), p.leaseSeconds, p.isVoipSim),
  })),
};

const registry = new Map(Object.entries(enquiries));

export const policyExamples: Record<string, unknown> = Object.fromEntries(
  Array.from(registry, ([kind, policy]): [string, Fields] => [kind, { kind, ...policy.example }]),
);

export function evaluatePolicy(value: unknown): Decision {
  if (!isRecord(value) || !Object.hasOwn(value, "kind")) throw new TypeError("Expected a policy enquiry with a kind");
  const { kind, ...fields } = value;
  const policy = typeof kind === "string" ? registry.get(kind) : undefined;
  if (!policy) throw new TypeError("Unknown policy kind");
  try {
    return policy.evaluate(fields);
  } catch (error) {
    if (error instanceof RangeError) return { allowed: false, reasons: ["Policy arithmetic exceeds the safe integer range"] };
    throw error;
  }
}
