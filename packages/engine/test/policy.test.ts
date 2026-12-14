import { expect, test } from "vitest";
import { evaluatePolicy, policyExamples } from "../src/policy.ts";

type Changes = Record<string, unknown>;

function input(kind: string, changes: Changes = {}): Changes {
  const example = policyExamples[kind];
  if (typeof example !== "object" || example === null) throw new Error(`Missing example for ${kind}`);
  return { ...example, ...changes };
}

function accepted(kind: string, changes: Changes = {}) {
  const request = input(kind, changes);
  expect(evaluatePolicy(request), JSON.stringify(request)).toEqual({ allowed: true, reasons: [] });
}

function refused(kind: string, ...cases: Changes[]) {
  for (const changes of cases) {
    const request = input(kind, changes);
    const result = evaluatePolicy(request);
    expect(result.allowed, JSON.stringify(request)).toBe(false);
    expect(result.reasons.length).toBeGreaterThan(0);
    for (const reason of result.reasons) expect(reason.trim()).not.toBe("");
  }
}

// spec/engine/marketingPolicy.md, "Story: Hire and pay only verified adult participants within campaign limits"
test("the CLI examples are complete JSON enquiries, with no fallback for missing evidence or unknown fields", () => {
  for (const [kind, example] of Object.entries(policyExamples)) {
    const request: unknown = JSON.parse(JSON.stringify(example));
    expect(request).toMatchObject({ kind });
    expect(evaluatePolicy(request), kind).toEqual({ allowed: true, reasons: [] });
    for (const key of Object.keys(input(kind))) {
      const partial = input(kind);
      delete partial[key];
      expect(() => evaluatePolicy(partial), `${kind} without ${key}`).toThrow(TypeError);
    }
  }
  for (const bad of [
    null, [], true, "payout", {}, { kind: "toString" }, { kind: "__proto__" },
    input("payout", { workerAge: "18" }), input("payout", { proofVerified: 1 }),
    input("payout", { amountCents: 100.5 }), input("payout", { hasW9: "false" }),
    input("payout", { amountCents: Number.MAX_SAFE_INTEGER + 1 }),
    input("payout", { workerAge: NaN }), input("payout", { workerAge: Infinity }),
    input("payout", { taskKind: "other" }), input("payout", { override: true }),
    input("payout", { phoneLineType: "free" }),
  ]) expect(() => evaluatePolicy(bad)).toThrow(TypeError);
});

// spec/engine/marketingPolicy.md, "Story: Hire and pay only verified adult participants within campaign limits"
test("hiring and proof require a verified adult, evidence of work and applicable releases", () => {
  accepted("hire", { workerAge: 18 });
  accepted("hire", { workerAge: 120 });
  refused("hire", { workerAge: 17 }, { workerAge: 121 }, { ageVerified: false }, { workerBanned: true });
  const shift = {
    taskKind: "street_fliering", verifiedSignups: 0, shiftDone: true, needsRelease: false, hasRelease: false,
  };
  accepted("proof", shift);
  refused("proof", { ...shift, shiftDone: false }, { ...shift, needsRelease: true },
    { taskKind: "creator_video", needsRelease: false, hasRelease: false },
    { evidenceUrl: "" }, { evidenceUrl: "https://" }, { evidenceUrl: "file:///tmp/proof" },
    { geoTimeValid: false }, { ftcDisclosed: false }, { workerAge: 12 }, { workerBanned: true });
});

// spec/engine/marketingPolicy.md, "Story: Hire and pay only verified adult participants within campaign limits"
test("spend counts daily and monthly reservations, requires billing and restricts the bounty rail", () => {
  const bounty = {
    taskKind: "oss_dev_bounty", useSlopCash: true, slopCashEnabled: true, slopCashEnvEnabled: true,
  };
  accepted("spend", bounty);
  accepted("spend", { tier: 2, billingArmed: false });
  refused("spend", { tier: 0 }, { tier: 5 }, { billingArmed: false }, { lockdown: true },
    { amountCents: 0 }, { amountCents: -1 }, { perTaskCapCents: 7499 },
    { dailyReservedCents: 2501 }, { dailyReservedCents: -1 }, { monthlyReservedCents: 10501 },
    { monthlySpentCents: -1 }, { dailySpentCents: Number.MAX_SAFE_INTEGER, dailyReservedCents: 0 },
    { ...bounty, taskKind: "agency_booking" }, { ...bounty, slopCashEnabled: false },
    { ...bounty, slopCashEnvEnabled: false });
});

// spec/engine/marketingPolicy.md, "Story: Hire and pay only verified adult participants within campaign limits"
// spec/engine/marketingPolicy.md, "Story: Enforce anti-fraud payout caps, BD deal bounds, and bandit eligibility"
test("a human payout must pass the proof, campaign and anti-fraud checks for the same amount", () => {
  accepted("payout");
  refused("payout", { tier: 2, billingArmed: false }, { billingArmed: false }, { lockdown: true },
    { dailyCapCents: 19999 }, { proofVerified: false }, { ageVerified: false },
    { workerAge: 17 }, { workerBanned: true }, { evidenceUrl: "missing" }, { verifiedSignups: 0 },
    { hasRelease: false }, { ftcDisclosed: false }, { geoTimeValid: false },
    { hasW9: false }, { mediaDuplicate: true }, { clusterQuarantined: true },
    { phoneLineType: "voip" }, { vestingTier: 1 }, { vestingTier: 3 });
  const result = evaluatePolicy(input("payout", { billingArmed: false, proofVerified: false, mediaDuplicate: true }));
  expect(result.reasons).toEqual([
    "Human payout requires tier 4 spending and verified proof", "Billing is disarmed or in lockdown", "Duplicate proof media",
  ]);
  expect(evaluatePolicy(input("payout", { hasW9: false })).reasons).toEqual(["Annual payout requires a verified W-9"]);
});

// spec/engine/marketingPolicy.md, "Story: Enforce anti-fraud payout caps, BD deal bounds, and bandit eligibility"
test("anti-fraud checks the vesting floor, line type and cumulative bonus and W-9 thresholds", () => {
  accepted("antiFraud", { phoneLineType: "mvno" });
  accepted("antiFraud", { vestingTier: 4, annualWorkerCents: 49800, priorLifetimeCents: 90000 });
  accepted("antiFraud", { vestingTier: 4, annualWorkerCents: 49801, hasW9: true });
  refused("antiFraud", { vestingTier: 0 }, { vestingTier: 1 }, { vestingTier: 5 }, { amountCents: 0 },
    { phoneLineType: "voip" }, { phoneLineType: "unknown" },
    { phoneLineType: "prepaid", amountCents: 201, priorLifetimeCents: 0 },
    { phoneLineType: "mvno", amountCents: 201, priorLifetimeCents: 0 },
    { priorLifetimeCents: 1801 }, { priorLifetimeCents: -1 }, { annualWorkerCents: -1 },
    { annualWorkerCents: 49801 }, { mediaDuplicate: true }, { clusterQuarantined: true });
});

// spec/engine/marketingPolicy.md, "Story: Enforce anti-fraud payout caps, BD deal bounds, and bandit eligibility"
// spec/engine/marketingPolicy.md, "Story: Enforce brand isolation, video QA gates, BD kit verification, bandit reallocation bounds, and k-anonymous demand reporting"
test("deal approval and venue activation require matching six-digit callback evidence and a signed contract", () => {
  for (const kind of ["bdDeal", "bdKit"]) {
    accepted(kind, { offeredCents: 20000, callbackPin: "012345", expectedPin: "012345" });
    refused(kind, { offeredCents: 20001 }, { offeredCents: -1 }, { contractSigned: false },
      { dtmfCallbackVerified: false }, { callbackPin: "000000" },
      { callbackPin: "1234", expectedPin: "1234" }, { callbackPin: "12X456", expectedPin: "12X456" },
      { callbackPin: "037412\n", expectedPin: "037412\n" });
    expect(() => evaluatePolicy(input(kind, { callbackPin: 123456 }))).toThrow(TypeError);
  }
  refused("bdKit", { targetStopped: true }, { targetBanned: true }, { isKnownMinor: true }, { lockdown: true });
});

// spec/engine/marketingPolicy.md, "Story: Enforce anti-fraud payout caps, BD deal bounds, and bandit eligibility"
test("campaign and sampled arm STOP checks distinguish equality from a spike that still displays as 500 bps", () => {
  for (const kind of ["stopRate", "armSpend", "bandit"]) {
    accepted(kind, { contactedCount: 20000, stoppedCount: 1000 });
    accepted(kind, { contactedCount: 0, stoppedCount: 0 });
    refused(kind, { contactedCount: 19999, stoppedCount: 1000 }, { contactedCount: 1, stoppedCount: 2 },
      { stoppedCount: -1 }, { maxStopRateBps: -1 }, { maxStopRateBps: 10001 },
      { contactedCount: Number.MAX_SAFE_INTEGER, stoppedCount: 0 });
  }
  accepted("armSpend", { cpaCents: 2000 });
  refused("armSpend", { cpaCents: 2001 }, { contactedCount: 50, stoppedCount: 3 });
  accepted("bandit", { contactedCount: 50, stoppedCount: 3 });
  refused("bandit", { contactedCount: 50, stoppedCount: 3, minStopSamples: 50 },
    { contactedCount: 50, stoppedCount: 10 }, { contactedCount: 200, stoppedCount: 11 });
});

// spec/engine/marketingPolicy.md, "Story: Enforce anti-fraud payout caps, BD deal bounds, and bandit eligibility"
test("CPA ceilings follow the phase or the target multiplier rounded to cents", () => {
  for (const [cpaPhase, limit] of Object.entries({
    q1_q2_calibration: 4500, q3_q4_growth: 3500, q5_plus_steady: 2500, target: 2503,
  })) {
    const changes = { cpaPhase, targetCpaCents: 1001, maxCpaMultiplierBps: 25000 };
    accepted("bandit", { ...changes, cpaCents: limit });
    refused("bandit", { ...changes, cpaCents: limit + 1 }, { ...changes, cpaCents: -1 });
  }
  expect(() => evaluatePolicy(input("bandit", { cpaPhase: "unlimited" }))).toThrow(TypeError);
});

// spec/engine/marketingPolicy.md, "Story: Enforce agent subscription caps and the global STOP fence"
test("STOP, bans, session health, subscription limits and lockdown fence agent turns and direct sends", () => {
  accepted("agent", { turnsToday: 59 });
  accepted("outreach", { sentToday: 49 });
  for (const kind of ["agent", "outreach"]) {
    refused(kind, { targetStopped: true }, { targetBanned: true }, { lockdown: true }, { isKnownMinor: true });
  }
  refused("agent", { turnsToday: 60 }, { turnsToday: -1 }, { agentPaused: true },
    { rateLimited: true }, { sessionHealthy: false });
  refused("outreach", { sentToday: 50 }, { sentToday: -1 }, { isCraigslistChannel: true });
});

// spec/engine/marketingPolicy.md, "Story: Enforce daily LLM budgets, queue backpressure, and cross-surface contact hygiene"
test("LLM limits are inclusive, and queue limits pause new paid work as soon as they are reached", () => {
  accepted("llm");
  refused("llm", { estimatedTokens: 2001 }, { tokensUsedToday: -1 }, { estimatedTokens: -1 },
    { dailyTokenCap: 0 }, { estimatedCostMicros: 50001 }, { dailyCostCapMicros: 0 }, { costMicrosToday: -1 });
  accepted("backlog", { reviewOpen: 19, outboundWaiting: 199 });
  refused("backlog", { lineRestricted: true }, { reviewOverdue: 1 }, { reviewOverdue: -1 },
    { reviewOpen: 20 }, { outboundWaiting: 200 }, { outboundWaiting: -1 });
});

// spec/engine/marketingPolicy.md, "Story: Enforce daily LLM budgets, queue backpressure, and cross-surface contact hygiene"
test("cold contacts and operational follow-ups obey distinct limits across surfaces", () => {
  for (const kind of ["outreach", "platform", "gmailSend"]) {
    accepted(kind, { isCold: true, daysSinceCold: 14 });
    accepted(kind, { isCold: false, opTouchesToday: 2, isQuietHours: true });
    refused(kind, { isCold: true, daysSinceCold: 13 }, { isCold: true, isQuietHours: true },
      { isCold: true, coldTouches30d: 2 }, { isCold: true, unansweredCold: 2 },
      { isCold: false, opTouchesToday: 3 }, { targetStopped: true }, { isKnownMinor: true });
    expect(() => evaluatePolicy(input(kind, { cooldownAllowed: true }))).toThrow(TypeError);
  }
});

// spec/engine/marketingPolicy.md, "Story: Gate Apollo enrichment credits, 10-platform outreach risk, and out-of-network quality intake"
test("free Apollo searches still require safe contacts, and paid enrichment needs both credit budgets", () => {
  accepted("apollo");
  const search = { requestedCredits: 0, billingArmed: false };
  accepted("apollo", search);
  refused("apollo", { ...search, isSuppressed: true }, { ...search, isKnownMinor: true },
    { ...search, targetStopped: true }, { ...search, lockdown: true }, { requestedCredits: -1 },
    { billingArmed: false }, { creditsUsedToday: 49 }, { creditsUsedMonth: 999 });
});

// spec/engine/marketingPolicy.md, "Story: Gate Apollo enrichment credits, 10-platform outreach risk, and out-of-network quality intake"
test("platform touches check contact safety, suspension, links, quota and risk before dispatch", () => {
  accepted("platform", { reportRiskScore: 24, sentToday: 7 });
  accepted("platform", { requiresLinkFree: false, hasUnsolicitedUrl: true });
  refused("platform", { hasUnsolicitedUrl: true }, { channelSuspended: true }, { targetBanned: true },
    { reportRiskScore: 25 }, { reportRiskScore: -1 }, { sentToday: 8 }, { effectiveDailyCap: 0 },
    { lockdown: true }, { isCraigslistChannel: true });
});

// spec/engine/marketingPolicy.md, "Story: Gate Apollo enrichment credits, 10-platform outreach risk, and out-of-network quality intake"
test("a warm invite requires adult verification, value, positive signal, quality, no backlog and no earlier invite", () => {
  accepted("intake", { statedAge: 18, qualityScore: 70 });
  refused("intake", { ageVerified: false }, { statedAge: 17 }, { statedAge: 121 }, { targetStopped: true },
    { qualityScore: 69 }, { qualityScore: 101 }, { valueDelivered: false }, { explicitPositiveSignal: false },
    { priorInviteCount: 1 }, { reviewOverdue: 1 }, { lineRestricted: true }, { outboundWaiting: 200 });
});

// spec/engine/marketingPolicy.md, "Story: Send and review local-device Gmail outreach safely"
test("one expected operational draft moves through claim, review and operator confirmation", () => {
  accepted("gmailDraft", { sendEnabled: false, recipientAllowlisted: false });
  refused("gmailDraft", { expectedOperational: false }, { isCold: true }, { isOutbound: false },
    { isEmail: false }, { draftEmail: "another@example.org" }, { targetStopped: true });
  const claim = { fromState: "GmailPending", toState: "GmailOpening" };
  const verify = { fromState: "GmailOpening", toState: "GmailReview" };
  accepted("gmailReview", claim);
  accepted("gmailReview", verify);
  accepted("gmailReview", { fromState: "GmailReview", toState: "GmailSent" });
  refused("gmailReview", { ...claim, needsTakeover: true }, { ...claim, expectedOperational: false },
    { ...claim, contactEmail: "other@example.org" }, { ...verify, draftVerified: false },
    { ...verify, targetStopped: true }, { operatorConfirmedSend: false }, { fromState: "GmailPending" },
    { fromState: "GmailSent" }, { targetStopped: true }, { draftEmail: "other@example.org" },
    { gmailSentToday: 15 }, { recipientAllowlisted: false }, { leakCheckPass: false });
  accepted("gmailReview", { targetStopped: true, toState: "GmailDiscarded" });
  expect(() => evaluatePolicy(input("gmailReview", { fromState: "verified" }))).toThrow(TypeError);
});

// spec/engine/marketingPolicy.md, "Story: Send and review local-device Gmail outreach safely"
test("interrupted claims need five minutes, uncertain drafts need an actual discard before retry", () => {
  const retry = { fromState: "GmailOpening", toState: "GmailPending" };
  const uncertain = { fromState: "GmailUncertain", toState: "GmailPending" };
  accepted("gmailReview", { ...retry, minutesSinceClaim: 5 });
  accepted("gmailReview", { ...retry, toState: "GmailUncertain" });
  accepted("gmailReview", { ...uncertain, partialDiscarded: true });
  accepted("gmailReview", { ...uncertain, toState: "GmailDiscarded", partialDiscarded: true });
  refused("gmailReview", { ...retry, minutesSinceClaim: 4 }, { ...uncertain, minutesSinceClaim: 50 },
    { ...uncertain, toState: "GmailDiscarded" });
});

// spec/engine/marketingPolicy.md, "Story: Send and review local-device Gmail outreach safely"
test("Gmail send mode respects every ramp boundary, tightening overrides, account health and the allowlist", () => {
  for (const [gmailWarmupDay, cap] of [[1, 5], [3, 5], [4, 15], [7, 15], [8, 30], [14, 30], [15, 50]]) {
    accepted("gmailSend", { gmailWarmupDay, gmailSentToday: cap - 1 });
    refused("gmailSend", { gmailWarmupDay, gmailSentToday: cap, maxCapOverride: 80 });
  }
  for (const kind of ["gmailDraft", "gmailSend"]) {
    refused(kind, { accountConfigured: false }, { needsTakeover: true }, { leakCheckPass: false },
      { gmailSentToday: -1 }, { lockdown: true }, { targetBanned: true });
  }
  accepted("gmailSend", { allowlistOnly: false, recipientAllowlisted: false });
  refused("gmailSend", { maxCapOverride: 8 }, { recipientAllowlisted: false }, { sendEnabled: false });
});

// spec/engine/marketingPolicy.md, "Story: Send and review local-device Gmail outreach safely"
test("Gmail suppression is justified by bounces or a tracked human STOP or minor signal", () => {
  accepted("gmailSuppress");
  accepted("gmailSuppress", { isBounce: true, hasStopKeyword: false, isTrackedContact: false });
  accepted("gmailSuppress", { hasStopKeyword: false, hasMinorSignal: true });
  refused("gmailSuppress", { isSelfAuthor: true }, { isBulkNewsletter: true },
    { isTrackedContact: false }, { hasStopKeyword: false });
});

// spec/engine/marketingPolicy.md, "Story: Enforce brand isolation, video QA gates, BD kit verification, bandit reallocation bounds, and k-anonymous demand reporting"
test("brand isolation applies to campaigns and video, including QA-approved material", () => {
  for (const kind of ["brand", "video"]) {
    accepted(kind, { sourceBrand: "BrandPeon", targetBrand: "BrandPeon" });
    refused(kind, { sourceBrand: "BrandSlop", targetBrand: "BrandPeon" },
      { sourceBrand: "BrandPeon", targetBrand: "BrandSlop" });
    expect(() => evaluatePolicy(input(kind, { targetBrand: "BrandUnknown" }))).toThrow(TypeError);
  }
  const render = { fromStage: "VideoScript", toStage: "VideoVoiceRender" };
  accepted("video", render);
  accepted("video", { fromStage: "VideoPublished", toStage: "VideoMeasured" });
  refused("video", { ...render, safetyLintPass: false }, { qaApproved: false }, { safetyLintPass: false },
    { fromStage: "VideoScript" }, { fromStage: "VideoKilled", toStage: "VideoScript" });
  expect(() => evaluatePolicy(input("video", { toStage: "published" }))).toThrow(TypeError);
});

// spec/engine/marketingPolicy.md, "Story: Enforce brand isolation, video QA gates, BD kit verification, bandit reallocation bounds, and k-anonymous demand reporting"
test("bandit shifts are bounded in both directions and a live agency reserve unlocks at day 15 with low no-shows", () => {
  accepted("banditStep", { nextWeightBps: 2000 });
  accepted("banditStep", { nextWeightBps: 6000 });
  refused("banditStep", { nextWeightBps: 1999 }, { nextWeightBps: 6001 },
    { prevWeightBps: 9000, nextWeightBps: 10001 }, { prevWeightBps: -1, nextWeightBps: 0 });
  accepted("agencyRelease", { dayOfCampaign: 15, directNoShowBps: 1500 });
  accepted("agencyRelease", { dayOfCampaign: 14, agencyArmAlive: false });
  refused("agencyRelease", { dayOfCampaign: 14 }, { directNoShowBps: 1501 }, { directNoShowBps: -1 });
});

// spec/engine/marketingPolicy.md, "Story: Enforce brand isolation, video QA gates, BD kit verification, bandit reallocation bounds, and k-anonymous demand reporting"
test("reports suppress small or mixed-age cells and Craigslist permits only discovery and manual preparation", () => {
  accepted("report", { adultCount: 5 });
  refused("report", { adultCount: 4 }, { adultCount: 100, includesMinor: true });
  accepted("craigslist", { isAutomatedOutbound: false });
  refused("craigslist", { isAutomatedOutbound: true });
});

// spec/engine/marketingDevice.md, "Story: Protect attached phones from battery, thermal, and warm-up abuse"
test("phone actions and leases enforce the physical envelope, ramp, STOP and human takeover", () => {
  for (const kind of ["deviceStep", "deviceLease"]) {
    accepted(kind, { batteryPct: 35, tempC: 0 });
    accepted(kind, { batteryPct: 80, tempC: 41 });
    refused(kind, { batteryPct: 34 }, { batteryPct: 81 }, { tempC: -1 }, { tempC: 42 },
      { warmupDay: 0, actionsToday: 0 }, { actionsToday: -1 }, { leasedByOther: true },
      { deviceOnline: false }, { needsTakeover: true }, { targetStopped: true }, { lockdown: true });
    for (const [warmupDay, cap] of [[1, 5], [3, 5], [4, 12], [7, 12], [8, 25], [14, 25], [15, 50], [30, 50], [31, 80]]) {
      accepted(kind, { warmupDay, actionsToday: cap - 1 });
      refused(kind, { warmupDay, actionsToday: cap });
    }
  }
  accepted("deviceLease", { leaseSeconds: 1 });
  accepted("deviceLease", { leaseSeconds: 300 });
  refused("deviceLease", { leaseSeconds: 0 }, { leaseSeconds: 301 }, { isVoipSim: true });
});
