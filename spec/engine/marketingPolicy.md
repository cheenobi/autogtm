# Campaign policy

## Story: Pay verified participants

> As a campaign operator, I want spend inside its caps and payouts only for
> verified work by adults, with `slop.cash` off until enabled.

### Paid participants are aged 18 to 120

Any other age cannot be hired or paid.

```quint
pure val marketingAdultAge: int = 18
pure val marketingMaxAge: int = 120

pure def adultParticipantAge(age: int): bool =
  age >= marketingAdultAge and age <= marketingMaxAge
```

### Spend stays within its per-task, daily and monthly caps

The amount is positive. Tiers 3 and 4 also need billing armed and lockdown
off. Paying through `slop.cash` needs it enabled.

```quint
pure def spendWithinCaps(
  amountCents: int,
  perTaskCapCents: int,
  dailySpentCents: int,
  dailyCapCents: int,
  monthlySpentCents: int,
  monthlyCapCents: int
): bool =
  amountCents > 0
    and amountCents <= perTaskCapCents
    and dailySpentCents >= 0
    and dailySpentCents + amountCents <= dailyCapCents
    and monthlySpentCents >= 0
    and monthlySpentCents + amountCents <= monthlyCapCents

pure def canAuthorizeSpend(
  tier: int,
  amountCents: int,
  perTaskCapCents: int,
  dailySpentCents: int,
  dailyCapCents: int,
  monthlySpentCents: int,
  monthlyCapCents: int,
  billingArmed: bool,
  lockdown: bool,
  useSlopCash: bool,
  slopCashEnabled: bool
): bool =
  spendWithinCaps(amountCents, perTaskCapCents, dailySpentCents, dailyCapCents, monthlySpentCents, monthlyCapCents)
    and (tier <= 2 or (billingArmed and not(lockdown)))
    and (not(useSlopCash) or slopCashEnabled)

pure def lawSpendRespectsCaps(
  tier: int,
  amountCents: int,
  perTaskCapCents: int,
  dailySpentCents: int,
  dailyCapCents: int,
  monthlySpentCents: int,
  monthlyCapCents: int,
  billingArmed: bool,
  lockdown: bool,
  useSlopCash: bool,
  slopCashEnabled: bool
): bool =
  canAuthorizeSpend(
    tier, amountCents, perTaskCapCents, dailySpentCents, dailyCapCents,
    monthlySpentCents, monthlyCapCents, billingArmed, lockdown, useSlopCash, slopCashEnabled
  ) implies spendWithinCaps(
    amountCents, perTaskCapCents, dailySpentCents, dailyCapCents, monthlySpentCents, monthlyCapCents
  )

pure def lawSlopCashBlockedWhenDisabled(
  tier: int,
  amountCents: int,
  perTaskCapCents: int,
  dailySpentCents: int,
  dailyCapCents: int,
  monthlySpentCents: int,
  monthlyCapCents: int,
  billingArmed: bool,
  lockdown: bool
): bool =
  not(canAuthorizeSpend(
    tier, amountCents, perTaskCapCents, dailySpentCents, dailyCapCents,
    monthlySpentCents, monthlyCapCents, billingArmed, lockdown, true, false
  ))

pure def lawLockdownBlocksTier3And4(
  tier: int,
  amountCents: int,
  perTaskCapCents: int,
  dailySpentCents: int,
  dailyCapCents: int,
  monthlySpentCents: int,
  monthlyCapCents: int,
  billingArmed: bool,
  useSlopCash: bool,
  slopCashEnabled: bool
): bool =
  (tier > 2) implies not(canAuthorizeSpend(
    tier, amountCents, perTaskCapCents, dailySpentCents, dailyCapCents,
    monthlySpentCents, monthlyCapCents, billingArmed, true, useSlopCash, slopCashEnabled
  ))

pure val tierValues = Set(0, 1, 2, 3, 4)
pure val amountCentsValues = Set(-10, 0, 100, 200, 400, 500)
pure val perTaskCapCentsValues = Set(0, 400)
pure val dailySpentCentsValues = Set(-1, 0, 300, 500)
pure val dailyCapCentsValues = Set(0, 500)
pure val monthlySpentCentsValues = Set(-1, 0, 600, 1000)
pure val monthlyCapCentsValues = Set(0, 1000)
```

### Only open-source developer bounties use slop.cash

```quint
pure def canAuthorizeTaskSpend(
  tier: int,
  amountCents: int,
  perTaskCapCents: int,
  dailySpentCents: int,
  dailyCapCents: int,
  monthlySpentCents: int,
  monthlyCapCents: int,
  billingArmed: bool,
  lockdown: bool,
  useSlopCash: bool,
  slopCashEnabled: bool,
  taskKindIsOssDev: bool
): bool =
  canAuthorizeSpend(
    tier, amountCents, perTaskCapCents, dailySpentCents, dailyCapCents,
    monthlySpentCents, monthlyCapCents, billingArmed, lockdown, useSlopCash, slopCashEnabled
  ) and (not(useSlopCash) or taskKindIsOssDev)

pure def lawConsumerTaskNeverUsesSlopCash(
  tier: int,
  amountCents: int,
  perTaskCapCents: int,
  dailySpentCents: int,
  dailyCapCents: int,
  monthlySpentCents: int,
  monthlyCapCents: int,
  billingArmed: bool,
  lockdown: bool,
  slopCashEnabled: bool
): bool =
  not(canAuthorizeTaskSpend(
    tier, amountCents, perTaskCapCents, dailySpentCents, dailyCapCents,
    monthlySpentCents, monthlyCapCents, billingArmed, lockdown, true, slopCashEnabled, false
  ))
```

### Paid human work needs complete proof from an adult in good standing

Proof carries an evidence URL, an FTC disclosure, a valid place and time, and
verified signups or a completed shift. The worker is an adult and not banned.

```quint
pure def canApproveProof(
  hasEvidenceUrl: bool,
  ftcDisclosed: bool,
  geoTimeValid: bool,
  verifiedSignupsOrShiftDone: bool,
  workerAge: int,
  workerBanned: bool
): bool =
  hasEvidenceUrl
    and ftcDisclosed
    and geoTimeValid
    and verifiedSignupsOrShiftDone
    and adultParticipantAge(workerAge)
    and not(workerBanned)

pure def lawUnderageNeverPaid(
  hasEvidenceUrl: bool,
  ftcDisclosed: bool,
  geoTimeValid: bool,
  verifiedSignupsOrShiftDone: bool,
  workerAge: int,
  workerBanned: bool
): bool =
  not(adultParticipantAge(workerAge)) implies
    not(canApproveProof(hasEvidenceUrl, ftcDisclosed, geoTimeValid, verifiedSignupsOrShiftDone, workerAge, workerBanned))

pure def lawProofRequiresEvidenceAndAdult(
  hasEvidenceUrl: bool,
  ftcDisclosed: bool,
  geoTimeValid: bool,
  verifiedSignupsOrShiftDone: bool,
  workerAge: int,
  workerBanned: bool
): bool =
  canApproveProof(hasEvidenceUrl, ftcDisclosed, geoTimeValid, verifiedSignupsOrShiftDone, workerAge, workerBanned) implies (
    hasEvidenceUrl
      and ftcDisclosed
      and geoTimeValid
      and verifiedSignupsOrShiftDone
      and adultParticipantAge(workerAge)
      and not(workerBanned)
  )

pure val workerAgeValues = Set(-1, 0, 16, 17, 18, 24, 120, 121)
```

### A proof that needs a likeness release is approved only with one

```quint
pure def likenessReleaseOk(needsRelease: bool, hasRelease: bool): bool =
  not(needsRelease) or hasRelease

pure def canApproveCreatorProof(
  hasEvidenceUrl: bool,
  ftcDisclosed: bool,
  geoTimeValid: bool,
  verifiedSignupsOrShiftDone: bool,
  workerAge: int,
  workerBanned: bool,
  needsRelease: bool,
  hasRelease: bool
): bool =
  canApproveProof(
    hasEvidenceUrl, ftcDisclosed, geoTimeValid, verifiedSignupsOrShiftDone, workerAge, workerBanned
  ) and likenessReleaseOk(needsRelease, hasRelease)

pure def lawCreatorProofRequiresLikenessRelease(
  hasEvidenceUrl: bool,
  ftcDisclosed: bool,
  geoTimeValid: bool,
  verifiedSignupsOrShiftDone: bool,
  workerAge: int,
  workerBanned: bool
): bool =
  not(canApproveCreatorProof(
    hasEvidenceUrl, ftcDisclosed, geoTimeValid, verifiedSignupsOrShiftDone, workerAge, workerBanned, true, false
  ))
```

## Story: Cap payouts and deals

> As a campaign operator, I want bonuses, payouts, venue deals and bandit arms
> held inside anti-fraud, tax and safety limits.

### Payouts pass anti-fraud, carrier, lifetime and tax limits

A payout needs vesting tier 2 or more, a positive amount and a non-VoIP line.
Prepaid and MVNO lines get at most $2. Below tier 4, lifetime bonuses stay
within $20. Annual payouts over $500 need a W-9. Duplicate media and
quarantined clusters are refused.

```quint
pure val minPayableVestingTier: int = 2
pure val mvnoBonusCapCents: int = 200
pure val consumerLifetimeBonusCapCents: int = 2000
pure val w9AnnualThresholdCents: int = 50000

pure def antiFraudPayoutAllowed(
  vestingTier: int,
  amountCents: int,
  isPrepaidOrMvno: bool,
  isVoip: bool,
  priorLifetimeCents: int,
  annualWorkerCents: int,
  hasW9: bool,
  mediaDuplicate: bool,
  clusterQuarantined: bool
): bool =
  vestingTier >= minPayableVestingTier
    and amountCents > 0
    and priorLifetimeCents >= 0
    and annualWorkerCents >= 0
    and not(isVoip)
    and (not(isPrepaidOrMvno) or amountCents <= mvnoBonusCapCents)
    and (vestingTier >= 4 or priorLifetimeCents + amountCents <= consumerLifetimeBonusCapCents)
    and (annualWorkerCents + amountCents <= w9AnnualThresholdCents or hasW9)
    and not(mediaDuplicate)
    and not(clusterQuarantined)

pure def lawTier0AndTier1NeverPaid(
  vestingTier: int,
  amountCents: int,
  isPrepaidOrMvno: bool,
  isVoip: bool,
  priorLifetimeCents: int,
  annualWorkerCents: int,
  hasW9: bool,
  mediaDuplicate: bool,
  clusterQuarantined: bool
): bool =
  (vestingTier < minPayableVestingTier) implies not(antiFraudPayoutAllowed(
    vestingTier, amountCents, isPrepaidOrMvno, isVoip, priorLifetimeCents, annualWorkerCents, hasW9, mediaDuplicate, clusterQuarantined
  ))

pure def lawVoipNeverPaid(
  vestingTier: int,
  amountCents: int,
  isPrepaidOrMvno: bool,
  priorLifetimeCents: int,
  annualWorkerCents: int,
  hasW9: bool,
  mediaDuplicate: bool,
  clusterQuarantined: bool
): bool =
  not(antiFraudPayoutAllowed(
    vestingTier, amountCents, isPrepaidOrMvno, true, priorLifetimeCents, annualWorkerCents, hasW9, mediaDuplicate, clusterQuarantined
  ))

pure def lawMvnoBonusCappedAt200(
  vestingTier: int,
  amountCents: int,
  isVoip: bool,
  priorLifetimeCents: int,
  annualWorkerCents: int,
  hasW9: bool,
  mediaDuplicate: bool,
  clusterQuarantined: bool
): bool =
  (amountCents > mvnoBonusCapCents) implies not(antiFraudPayoutAllowed(
    vestingTier, amountCents, true, isVoip, priorLifetimeCents, annualWorkerCents, hasW9, mediaDuplicate, clusterQuarantined
  ))

pure def lawConsumerLifetimeCapNeverExceeded(
  vestingTier: int,
  amountCents: int,
  isPrepaidOrMvno: bool,
  isVoip: bool,
  priorLifetimeCents: int,
  annualWorkerCents: int,
  hasW9: bool,
  mediaDuplicate: bool,
  clusterQuarantined: bool
): bool =
  (vestingTier < 4 and priorLifetimeCents + amountCents > consumerLifetimeBonusCapCents) implies not(antiFraudPayoutAllowed(
    vestingTier, amountCents, isPrepaidOrMvno, isVoip, priorLifetimeCents, annualWorkerCents, hasW9, mediaDuplicate, clusterQuarantined
  ))

pure def lawW9RequiredOver500Usd(
  vestingTier: int,
  amountCents: int,
  isPrepaidOrMvno: bool,
  isVoip: bool,
  priorLifetimeCents: int,
  annualWorkerCents: int,
  mediaDuplicate: bool,
  clusterQuarantined: bool
): bool =
  (annualWorkerCents + amountCents > w9AnnualThresholdCents) implies not(antiFraudPayoutAllowed(
    vestingTier, amountCents, isPrepaidOrMvno, isVoip, priorLifetimeCents, annualWorkerCents, false, mediaDuplicate, clusterQuarantined
  ))

pure def lawDuplicateOrQuarantinedBlocked(
  vestingTier: int,
  amountCents: int,
  isPrepaidOrMvno: bool,
  isVoip: bool,
  priorLifetimeCents: int,
  annualWorkerCents: int,
  hasW9: bool
): bool =
  not(antiFraudPayoutAllowed(
    vestingTier, amountCents, isPrepaidOrMvno, isVoip, priorLifetimeCents, annualWorkerCents, hasW9, true, false
  )) and not(antiFraudPayoutAllowed(
    vestingTier, amountCents, isPrepaidOrMvno, isVoip, priorLifetimeCents, annualWorkerCents, hasW9, false, true
  ))

pure val vestingTierValues = Set(0, 1, 2, 3, 4)
pure val priorLifetimeCentsValues = Set(-1, 0, 1800, 2000)
pure val annualWorkerCentsValues = Set(-1, 0, 49800, 50000)
```

### A venue deal or go-live stays within budget and needs a verified callback, a signed contract and a safe contact

The offer is between zero and the venue maximum. A venue kit or go-live also
needs a safe contact.

```quint
pure def bdDealWithinBounds(
  offeredCents: int,
  maxVenueCents: int,
  callbackVerified: bool,
  contractSigned: bool
): bool =
  offeredCents >= 0
    and maxVenueCents >= 0
    and offeredCents <= maxVenueCents
    and callbackVerified
    and contractSigned

pure def lawBdDealRequiresBoundsCallbackAndContract(
  offeredCents: int,
  maxVenueCents: int,
  callbackVerified: bool,
  contractSigned: bool
): bool =
  bdDealWithinBounds(offeredCents, maxVenueCents, callbackVerified, contractSigned) implies (
    offeredCents >= 0
      and offeredCents <= maxVenueCents
      and callbackVerified
      and contractSigned
  )

pure def canShipBdKitOrGoLive(
  offeredCents: int,
  maxVenueCents: int,
  callbackVerified: bool,
  contractSigned: bool,
  contactSafe: bool
): bool =
  bdDealWithinBounds(offeredCents, maxVenueCents, callbackVerified, contractSigned)
    and contactSafe

pure def lawBdKitRequiresCallbackAndContract(
  offeredCents: int,
  maxVenueCents: int,
  callbackVerified: bool,
  contractSigned: bool,
  contactSafe: bool
): bool =
  (not(callbackVerified) or not(contractSigned) or not(contactSafe)) implies
    not(canShipBdKitOrGoLive(offeredCents, maxVenueCents, callbackVerified, contractSigned, contactSafe))

pure val offeredCentsValues = Set(-1, 0, 200, 500)
pure val maxVenueCentsValues = Set(0, 200)
```

### A bandit arm stays within its CPA and STOP-rate ceilings

The default STOP ceiling is 500 bps. The CPA ceiling tightens by phase:
4,500 cents in Q1–Q2, 3,500 in Q3–Q4 and 2,500 from Q5. Without a phase it is
the arm's target times its multiplier in basis points, rounded to cents.

```quint
pure val banditMaxStopRateBps: int = 500
pure val banditQ1Q2MaxCpaCents: int = 4500
pure val banditQ3Q4MaxCpaCents: int = 3500
pure val banditSteadyStateMaxCpaCents: int = 2500

pure def banditCpaCeiling(phase: str, targetCpaCents: int, multiplierBps: int): int =
  if (phase == "q1_q2_calibration") banditQ1Q2MaxCpaCents
  else if (phase == "q3_q4_growth") banditQ3Q4MaxCpaCents
  else if (phase == "q5_plus_steady") banditSteadyStateMaxCpaCents
  else (targetCpaCents * multiplierBps + 5000) / 10000

pure def lawCpaCeilingTightensByPhase(targetCpaCents: int, multiplierBps: int): bool =
  banditCpaCeiling("q1_q2_calibration", targetCpaCents, multiplierBps)
    > banditCpaCeiling("q3_q4_growth", targetCpaCents, multiplierBps)
  and banditCpaCeiling("q3_q4_growth", targetCpaCents, multiplierBps)
    > banditCpaCeiling("q5_plus_steady", targetCpaCents, multiplierBps)

pure def banditArmEligible(
  cpaCents: int,
  maxCpaCents: int,
  stopRateBps: int,
  maxStopRateBps: int
): bool =
  cpaCents >= 0
    and maxCpaCents >= 0
    and cpaCents <= maxCpaCents
    and stopRateBps >= 0
    and maxStopRateBps >= 0
    and stopRateBps <= maxStopRateBps

pure def lawBanditKillsHighCpaOrStopRate(
  cpaCents: int,
  maxCpaCents: int,
  stopRateBps: int,
  maxStopRateBps: int
): bool =
  (cpaCents > maxCpaCents or stopRateBps > maxStopRateBps) implies not(banditArmEligible(
    cpaCents, maxCpaCents, stopRateBps, maxStopRateBps
  ))

pure val cpaCentsValues = Set(-1, 0, 850, 2200)
pure val maxCpaCentsValues = Set(0, 2125)
pure val stopRateBpsValues = Set(-1, 0, 300, 500, 600)
pure val maxStopRateBpsValues = Set(0, 500)
```

### The STOP rate is compared exactly with its ceiling

Counts are compared before rounding, and equality stays within the ceiling. An
arm halts only after 200 contacts, or earlier when the Wilson lower bound
exceeds the ceiling.

```quint
pure val banditMinStopSamples: int = 200

pure def stopRateExceedsCeiling(contactedCount: int, stoppedCount: int, maxStopRateBps: int): bool =
  contactedCount > 0 and stoppedCount * 10000 > contactedCount * maxStopRateBps

pure def lawStopRateAtCeilingDoesNotTrigger(contactedCount: int, stoppedCount: int, maxStopRateBps: int): bool =
  (stoppedCount * 10000 == contactedCount * maxStopRateBps) implies
    not(stopRateExceedsCeiling(contactedCount, stoppedCount, maxStopRateBps))

pure def banditStopKillSampleReady(
  contactedCount: int,
  minStopSamples: int,
  wilsonLcbExceedsCeiling: bool
): bool =
  contactedCount >= minStopSamples or wilsonLcbExceedsCeiling

pure def banditStopKillTriggered(
  contactedCount: int,
  stoppedCount: int,
  maxStopRateBps: int,
  minStopSamples: int,
  wilsonLcbExceedsCeiling: bool
): bool =
  contactedCount > 0 and (
    wilsonLcbExceedsCeiling
      or (contactedCount >= minStopSamples and stopRateExceedsCeiling(contactedCount, stoppedCount, maxStopRateBps))
  )

pure def lawSmallSampleNoiseDoesNotTriggerBanditStopKill(
  contactedCount: int,
  stoppedCount: int,
  maxStopRateBps: int
): bool =
  (contactedCount < banditMinStopSamples) implies
    not(banditStopKillTriggered(contactedCount, stoppedCount, maxStopRateBps, banditMinStopSamples, false))

pure val contactedCountValues = Set(0, 20, 199, 200, 400)
pure val stoppedCountValues = Set(0, 1, 10, 11, 40)
```

### Bandit weights move at most the step limit

Weights stay within 0 to 10,000 bps and move at most the step limit, 2,000 bps
by default.

```quint
pure val banditMaxStepDeltaBps: int = 2000

pure def banditStepDeltaAllowed(
  prevWeightBps: int,
  nextWeightBps: int,
  maxStepDeltaBps: int
): bool =
  prevWeightBps >= 0
    and prevWeightBps <= 10000
    and nextWeightBps >= 0
    and nextWeightBps <= 10000
    and maxStepDeltaBps >= 0
    and nextWeightBps - prevWeightBps <= maxStepDeltaBps
    and prevWeightBps - nextWeightBps <= maxStepDeltaBps

pure def lawBanditStepDeltaBounded(
  prevWeightBps: int,
  nextWeightBps: int,
  maxStepDeltaBps: int
): bool =
  banditStepDeltaAllowed(prevWeightBps, nextWeightBps, maxStepDeltaBps) implies (
    nextWeightBps - prevWeightBps <= maxStepDeltaBps
      and prevWeightBps - nextWeightBps <= maxStepDeltaBps
  )

pure val prevWeightBpsValues = Set(-1, 0, 2500, 5000, 10000)
pure val nextWeightBpsValues = Set(-1, 0, 2500, 4500, 7500, 10000)
pure val maxStepDeltaBpsValues = Set(-1, 0, 2000)
```

### The agency reserve unlocks from day 15 while no-shows stay at or below 15%

It applies only while the agency arm is live.

```quint
pure val banditDay15NoShowThresholdBps: int = 1500
pure val agencyReserveUnlockDay: int = 15

pure def shouldLockAgencyReserve(
  dayOfCampaign: int,
  directNoShowBps: int,
  agencyArmAlive: bool
): bool =
  agencyArmAlive and (dayOfCampaign < agencyReserveUnlockDay or directNoShowBps > banditDay15NoShowThresholdBps)

pure def lawDay15ReleasesAgencyReserveWhenNoShowLow(
  dayOfCampaign: int,
  directNoShowBps: int,
  agencyArmAlive: bool
): bool =
  (dayOfCampaign >= agencyReserveUnlockDay and directNoShowBps <= banditDay15NoShowThresholdBps) implies
    not(shouldLockAgencyReserve(dayOfCampaign, directNoShowBps, agencyArmAlive))

pure val dayOfCampaignValues = Set(1, 14, 15, 30)
pure val directNoShowBpsValues = Set(0, 1500, 1501, 3000)
```

## Story: Budget agents, models and contacts

> As an operator, I want agent turns, model calls, paid intake and contact
> touches held to daily limits, paused under backlog and stopped on STOP,
> lockdown or an unsafe contact.

### Minors, opt-outs and bans are never contacted, and cold touches cool down

Lockdown blocks all contact. A cold touch is refused in quiet hours and needs
14 days since the last one, fewer than 2 in 30 days and fewer than 2
unanswered. Follow-ups stop at 3 a day.

```quint
pure val coldCooldownDays: int = 14
pure val maxColdTouches30d: int = 2
pure val maxUnansweredCold: int = 2
pure val maxFollowUpsPerDay: int = 3

pure def contactSafetyEligible(
  isStopped: bool,
  isBanned: bool,
  isKnownMinor: bool,
  lockdown: bool
): bool =
  not(isStopped)
    and not(isBanned)
    and not(isKnownMinor)
    and not(lockdown)

pure def lawKnownMinorNeverContacted(
  isStopped: bool,
  isBanned: bool,
  lockdown: bool
): bool =
  not(contactSafetyEligible(isStopped, isBanned, true, lockdown))

pure def lawStoppedNeverContacted(
  isBanned: bool,
  isKnownMinor: bool,
  lockdown: bool
): bool =
  not(contactSafetyEligible(true, isBanned, isKnownMinor, lockdown))

pure def contactCooldownAllowed(
  isCold: bool,
  isQuietHours: bool,
  daysSinceCold: int,
  coldTouches30d: int,
  unansweredCold: int,
  followUpsToday: int
): bool =
  if (isCold) (
    not(isQuietHours)
      and daysSinceCold >= coldCooldownDays
      and coldTouches30d >= 0
      and coldTouches30d < maxColdTouches30d
      and unansweredCold >= 0
      and unansweredCold < maxUnansweredCold
  ) else (
    followUpsToday >= 0 and followUpsToday < maxFollowUpsPerDay
  )

pure def lawColdCooldownBlocksEarlyTouch(
  isQuietHours: bool,
  daysSinceCold: int,
  coldTouches30d: int,
  unansweredCold: int,
  followUpsToday: int
): bool =
  (daysSinceCold < coldCooldownDays) implies not(contactCooldownAllowed(
    true, isQuietHours, daysSinceCold, coldTouches30d, unansweredCold, followUpsToday
  ))

pure def lawUnansweredStreakStopsCold(
  isQuietHours: bool,
  daysSinceCold: int,
  coldTouches30d: int,
  unansweredCold: int,
  followUpsToday: int
): bool =
  (unansweredCold >= maxUnansweredCold) implies not(contactCooldownAllowed(
    true, isQuietHours, daysSinceCold, coldTouches30d, unansweredCold, followUpsToday
  ))

pure def lawBannedOrLockdownNeverContacted(isStopped: bool, isKnownMinor: bool): bool =
  not(contactSafetyEligible(isStopped, true, isKnownMinor, false))
    and not(contactSafetyEligible(isStopped, false, isKnownMinor, true))

pure def lawQuietHoursBlocksCold(
  daysSinceCold: int,
  coldTouches30d: int,
  unansweredCold: int,
  followUpsToday: int
): bool =
  not(contactCooldownAllowed(true, true, daysSinceCold, coldTouches30d, unansweredCold, followUpsToday))

pure def lawFollowUpCapStopsFollowUps(
  isQuietHours: bool,
  daysSinceCold: int,
  coldTouches30d: int,
  unansweredCold: int,
  followUpsToday: int
): bool =
  (followUpsToday >= maxFollowUpsPerDay) implies not(contactCooldownAllowed(
    false, isQuietHours, daysSinceCold, coldTouches30d, unansweredCold, followUpsToday
  ))

pure val daysSinceColdValues = Set(-1, 0, 7, 13, 14, 30)
pure val coldTouches30dValues = Set(-1, 0, 1, 2)
pure val unansweredColdValues = Set(-1, 0, 1, 2)
pure val followUpsTodayValues = Set(-1, 0, 2, 3)
```

### Agents and outreach stop on STOP, ban, minor, lockdown or a spent quota

An agent turn needs the agent unpaused, not rate-limited, a healthy session,
quota left today, and no STOP or lockdown. Outreach needs a safe contact and
quota left today.

```quint
pure def canDispatchAgentTurn(
  agentPaused: bool,
  rateLimited: bool,
  sessionHealthy: bool,
  turnsToday: int,
  dailyTurnCap: int,
  targetStopped: bool,
  lockdown: bool
): bool =
  not(agentPaused)
    and not(rateLimited)
    and sessionHealthy
    and turnsToday >= 0
    and turnsToday < dailyTurnCap
    and not(targetStopped)
    and not(lockdown)

pure def canSendOutreach(contactSafe: bool, sentToday: int, dailyOutreachCap: int): bool =
  contactSafe and sentToday >= 0 and sentToday < dailyOutreachCap

pure def lawStopFenceBlocksAgentAndOutreach(
  agentPaused: bool,
  rateLimited: bool,
  sessionHealthy: bool,
  turnsToday: int,
  dailyTurnCap: int,
  targetBanned: bool,
  lockdown: bool,
  sentToday: int,
  dailyOutreachCap: int
): bool =
  not(canDispatchAgentTurn(agentPaused, rateLimited, sessionHealthy, turnsToday, dailyTurnCap, true, lockdown))
    and not(canSendOutreach(contactSafetyEligible(true, targetBanned, false, lockdown), sentToday, dailyOutreachCap))

pure def lawKnownMinorNeverReceivesOutreach(
  targetStopped: bool,
  targetBanned: bool,
  lockdown: bool,
  sentToday: int,
  dailyOutreachCap: int
): bool =
  not(canSendOutreach(contactSafetyEligible(targetStopped, targetBanned, true, lockdown), sentToday, dailyOutreachCap))

pure val turnsTodayValues = Set(-1, 0, 1, 2)
pure val dailyTurnCapValues = Set(0, 2)
pure val sentTodayValues = Set(-1, 0, 1, 2)
pure val dailyOutreachCapValues = Set(0, 2)
```

### Model calls stay within daily token and cost caps

Both caps are positive. Cost is in microdollars.

```quint
pure def llmBudgetWithinCaps(
  tokensUsedToday: int,
  estimatedTokens: int,
  dailyTokenCap: int,
  costMicrosToday: int,
  estimatedCostMicros: int,
  dailyCostCapMicros: int
): bool =
  tokensUsedToday >= 0
    and estimatedTokens >= 0
    and dailyTokenCap > 0
    and tokensUsedToday + estimatedTokens <= dailyTokenCap
    and costMicrosToday >= 0
    and estimatedCostMicros >= 0
    and dailyCostCapMicros > 0
    and costMicrosToday + estimatedCostMicros <= dailyCostCapMicros

pure def lawTokenCapBlocksLlm(
  tokensUsedToday: int,
  estimatedTokens: int,
  dailyTokenCap: int,
  costMicrosToday: int,
  estimatedCostMicros: int,
  dailyCostCapMicros: int
): bool =
  (tokensUsedToday + estimatedTokens > dailyTokenCap) implies not(llmBudgetWithinCaps(
    tokensUsedToday, estimatedTokens, dailyTokenCap, costMicrosToday, estimatedCostMicros, dailyCostCapMicros
  ))

pure def lawCostCapBlocksLlm(
  tokensUsedToday: int,
  estimatedTokens: int,
  dailyTokenCap: int,
  costMicrosToday: int,
  estimatedCostMicros: int,
  dailyCostCapMicros: int
): bool =
  (costMicrosToday + estimatedCostMicros > dailyCostCapMicros) implies not(llmBudgetWithinCaps(
    tokensUsedToday, estimatedTokens, dailyTokenCap, costMicrosToday, estimatedCostMicros, dailyCostCapMicros
  ))

pure val tokensUsedTodayValues = Set(-1, 0, 800, 1000)
pure val estimatedTokensValues = Set(-1, 0, 200, 300)
pure val dailyTokenCapValues = Set(0, 1000)
pure val costMicrosTodayValues = Set(-1, 0, 400, 500)
pure val estimatedCostMicrosValues = Set(-1, 0, 100, 200)
pure val dailyCostCapMicrosValues = Set(0, 500)
```

### Paid intake pauses under queue pressure

A restricted messaging line, an overdue review, or open reviews or waiting
outbound messages at their limit pause it.

```quint
pure def queuePressurePaused(
  lineRestricted: bool,
  reviewOverdue: int,
  reviewOpen: int,
  reviewBacklogLimit: int,
  outboundWaiting: int,
  outboundBacklogLimit: int
): bool =
  lineRestricted
    or reviewOverdue > 0
    or reviewOpen >= reviewBacklogLimit
    or outboundWaiting >= outboundBacklogLimit

pure def lawLineRestrictedPausesPaid(
  reviewOverdue: int,
  reviewOpen: int,
  reviewBacklogLimit: int,
  outboundWaiting: int,
  outboundBacklogLimit: int
): bool =
  queuePressurePaused(true, reviewOverdue, reviewOpen, reviewBacklogLimit, outboundWaiting, outboundBacklogLimit)

pure def lawOverdueReviewPausesPaid(
  lineRestricted: bool,
  reviewOverdue: int,
  reviewOpen: int,
  reviewBacklogLimit: int,
  outboundWaiting: int,
  outboundBacklogLimit: int
): bool =
  (reviewOverdue > 0) implies queuePressurePaused(
    lineRestricted, reviewOverdue, reviewOpen, reviewBacklogLimit, outboundWaiting, outboundBacklogLimit
  )

pure def lawBacklogAtLimitPausesPaid(
  lineRestricted: bool,
  reviewOverdue: int,
  reviewOpen: int,
  reviewBacklogLimit: int,
  outboundWaiting: int,
  outboundBacklogLimit: int
): bool =
  (reviewOpen >= reviewBacklogLimit or outboundWaiting >= outboundBacklogLimit) implies queuePressurePaused(
    lineRestricted, reviewOverdue, reviewOpen, reviewBacklogLimit, outboundWaiting, outboundBacklogLimit
  )

pure val reviewOverdueValues = Set(0, 1, 2)
pure val reviewOpenValues = Set(0, 10, 20)
pure val reviewBacklogLimitValues = Set(10, 20)
pure val outboundWaitingValues = Set(0, 50, 100)
pure val outboundBacklogLimitValues = Set(50, 100)
```

## Story: Gate enrichment and outreach risk

> As an operator, I want match credits capped, risky platform touches
> refused, and out-of-network candidates invited at most once.

### Match credits stay within caps and contact safety

Lockdown, suppression and known minors block every call. Paid credits also
need billing armed and stay within the daily and monthly caps.

```quint
pure def matchCreditsWithinCaps(
  creditsUsedToday: int,
  requestedCredits: int,
  dailyCreditCap: int,
  creditsUsedMonth: int,
  monthlyCreditCap: int,
  billingArmed: bool
): bool =
  requestedCredits == 0 or (
    billingArmed
      and creditsUsedToday + requestedCredits <= dailyCreditCap
      and creditsUsedMonth + requestedCredits <= monthlyCreditCap
  )

pure def canAuthorizeMatchCredits(
  creditsUsedToday: int,
  requestedCredits: int,
  dailyCreditCap: int,
  creditsUsedMonth: int,
  monthlyCreditCap: int,
  billingArmed: bool,
  lockdown: bool,
  isSuppressed: bool,
  isKnownMinor: bool
): bool =
  requestedCredits >= 0
    and creditsUsedToday >= 0
    and creditsUsedMonth >= 0
    and dailyCreditCap >= 0
    and monthlyCreditCap >= 0
    and not(lockdown)
    and not(isSuppressed)
    and not(isKnownMinor)
    and matchCreditsWithinCaps(creditsUsedToday, requestedCredits, dailyCreditCap, creditsUsedMonth, monthlyCreditCap, billingArmed)

pure def lawMatchCreditsRespectCapsAndSafety(
  creditsUsedToday: int,
  requestedCredits: int,
  dailyCreditCap: int,
  creditsUsedMonth: int,
  monthlyCreditCap: int,
  billingArmed: bool,
  lockdown: bool,
  isSuppressed: bool,
  isKnownMinor: bool
): bool =
  canAuthorizeMatchCredits(
    creditsUsedToday, requestedCredits, dailyCreditCap,
    creditsUsedMonth, monthlyCreditCap, billingArmed,
    lockdown, isSuppressed, isKnownMinor
  ) implies (
    not(lockdown)
      and not(isSuppressed)
      and not(isKnownMinor)
      and matchCreditsWithinCaps(creditsUsedToday, requestedCredits, dailyCreditCap, creditsUsedMonth, monthlyCreditCap, billingArmed)
  )

pure val creditsUsedTodayValues = Set(-1, 0, 49, 50)
pure val requestedCreditsValues = Set(-1, 0, 1, 5)
pure val dailyCreditCapValues = Set(0, 50)
pure val creditsUsedMonthValues = Set(-1, 0, 999, 1000)
pure val monthlyCreditCapValues = Set(0, 1000)
```

### A platform touch refuses suspended channels, report risk above 24 and unsolicited links

It also needs a safe contact, an allowed cooldown and quota left today. Links
are refused only on link-free platforms.

```quint
pure val maxPlatformReportRisk: int = 24

pure def canDispatchPlatformTouch(
  sentToday: int,
  effectiveDailyCap: int,
  reportRiskScore: int,
  hasUnsolicitedUrl: bool,
  requiresLinkFree: bool,
  contactSafe: bool,
  cooldownAllowed: bool,
  channelSuspended: bool
): bool =
  canSendOutreach(contactSafe, sentToday, effectiveDailyCap)
    and not(channelSuspended)
    and cooldownAllowed
    and reportRiskScore >= 0
    and reportRiskScore <= maxPlatformReportRisk
    and (not(requiresLinkFree) or not(hasUnsolicitedUrl))

pure def lawHighReportRiskOrSuspendedBlocked(
  sentToday: int,
  effectiveDailyCap: int,
  reportRiskScore: int,
  hasUnsolicitedUrl: bool,
  requiresLinkFree: bool,
  contactSafe: bool,
  cooldownAllowed: bool,
  channelSuspended: bool
): bool =
  (channelSuspended or reportRiskScore > maxPlatformReportRisk or (requiresLinkFree and hasUnsolicitedUrl))
    implies not(canDispatchPlatformTouch(
      sentToday, effectiveDailyCap, reportRiskScore,
      hasUnsolicitedUrl, requiresLinkFree, contactSafe, cooldownAllowed, channelSuspended
    ))

pure val effectiveDailyCapValues = Set(0, 2, 8)
pure val reportRiskScoreValues = Set(-1, 0, 24, 25, 50)
```

### An out-of-network candidate is invited once, after value and a positive signal

The candidate is an adult scoring 70 to 100 with a safe contact, and intake is
not paused.

```quint
pure val minIntakeQualityScore: int = 70

pure def canPromoteOutOfNetworkCandidate(
  statedAge: int,
  qualityScore: int,
  valueDelivered: bool,
  explicitPositiveSignal: bool,
  contactSafe: bool,
  queuePaused: bool,
  priorInviteCount: int
): bool =
  adultParticipantAge(statedAge)
    and qualityScore >= minIntakeQualityScore
    and qualityScore <= 100
    and valueDelivered
    and explicitPositiveSignal
    and contactSafe
    and not(queuePaused)
    and priorInviteCount == 0

pure def lawIntakeRequiresAdultQualityValueAndOnceOnly(
  statedAge: int,
  qualityScore: int,
  valueDelivered: bool,
  explicitPositiveSignal: bool,
  contactSafe: bool,
  queuePaused: bool,
  priorInviteCount: int
): bool =
  canPromoteOutOfNetworkCandidate(
    statedAge, qualityScore, valueDelivered,
    explicitPositiveSignal, contactSafe, queuePaused, priorInviteCount
  ) implies (
    adultParticipantAge(statedAge)
      and qualityScore >= minIntakeQualityScore
      and valueDelivered
      and explicitPositiveSignal
      and contactSafe
      and not(queuePaused)
      and priorInviteCount == 0
  )

pure val statedAgeValues = Set(-1, 16, 17, 18, 30, 120, 121)
pure val qualityScoreValues = Set(-1, 40, 69, 70, 95, 101)
pure val priorInviteCountValues = Set(-1, 0, 1, 2)
```

## Story: Send Gmail from a device

> As an operator, I want local Gmail drafts reviewed, sends warmed up and
> capped, and my own mail never mistaken for a STOP.

### An operator reviews each expected email before local Gmail sends it

Only outbound email the recipient expects qualifies. pending → opening →
review → sent; opening → uncertain, or back to pending after five minutes;
uncertain → pending or discarded once its partial draft is discarded; pending
or review → discarded. Only an operator-confirmed review is sent.

```quint
type GmailReviewState =
  | GmailPending
  | GmailOpening
  | GmailReview
  | GmailUncertain
  | GmailSent
  | GmailDiscarded

pure val gmailOpeningRecoveryMinutes: int = 5

pure def gmailDraftEligible(isEmail: bool, isOutbound: bool, expectedOperational: bool): bool =
  isEmail and isOutbound and expectedOperational

pure def canTransitionGmailReview(
  fromState: GmailReviewState,
  toState: GmailReviewState,
  draftVerified: bool,
  recoveryElapsed: bool,
  partialDiscarded: bool,
  operatorConfirmedSend: bool
): bool =
  if (fromState == GmailPending and toState == GmailOpening) true
  else if (fromState == GmailOpening and toState == GmailReview) draftVerified
  else if (fromState == GmailOpening and toState == GmailUncertain) true
  else if (fromState == GmailOpening and toState == GmailPending) recoveryElapsed
  else if (fromState == GmailUncertain and toState == GmailPending) partialDiscarded
  else if (fromState == GmailReview and toState == GmailSent) operatorConfirmedSend
  else if (fromState == GmailPending and toState == GmailDiscarded) true
  else if (fromState == GmailReview and toState == GmailDiscarded) true
  else if (fromState == GmailUncertain and toState == GmailDiscarded) partialDiscarded
  else false

pure def lawUnconfirmedEmailCannotUseGmail(isEmail: bool, isOutbound: bool): bool =
  not(gmailDraftEligible(isEmail, isOutbound, false))

pure def lawGmailSendRequiresReviewAndConfirmation(
  fromState: GmailReviewState,
  draftVerified: bool,
  recoveryElapsed: bool,
  partialDiscarded: bool,
  operatorConfirmedSend: bool
): bool =
  canTransitionGmailReview(
    fromState, GmailSent, draftVerified, recoveryElapsed, partialDiscarded, operatorConfirmedSend
  ) implies (fromState == GmailReview and operatorConfirmedSend)

pure def lawUncertainDraftRequiresDiscardBeforeRetry(
  draftVerified: bool,
  recoveryElapsed: bool,
  operatorConfirmedSend: bool
): bool =
  not(canTransitionGmailReview(
    GmailUncertain, GmailPending, draftVerified, recoveryElapsed, false, operatorConfirmedSend
  ))
```

### Gmail warm-up caps rise from 5 to 50 sends a day

5 a day through day 3, including day 0, 15 through day 7, 30 through day 14
and 50 after. A positive override can only lower the cap.

```quint
pure val gmailWarmupHardCap: int = 50

pure def gmailWarmupDailyCap(gmailWarmupDay: int): int =
  if (gmailWarmupDay <= 3) 5
  else if (gmailWarmupDay <= 7) 15
  else if (gmailWarmupDay <= 14) 30
  else gmailWarmupHardCap

pure def effectiveGmailDailyCap(gmailWarmupDay: int, maxCapOverride: int): int =
  val staged = gmailWarmupDailyCap(gmailWarmupDay)
  if (maxCapOverride > 0 and maxCapOverride < staged) maxCapOverride else staged

pure def lawGmailWarmupMonotone(gmailDayA: int, gmailDayB: int): bool =
  (gmailDayA <= gmailDayB) implies (gmailWarmupDailyCap(gmailDayA) <= gmailWarmupDailyCap(gmailDayB))

pure def lawGmailWarmupBoundedByHardCap(gmailWarmupDay: int, maxCapOverride: int): bool =
  val cap = effectiveGmailDailyCap(gmailWarmupDay, maxCapOverride)
  cap > 0 and cap <= gmailWarmupHardCap

pure val gmailWarmupDayValues = Set(0, 1, 3, 4, 7, 8, 14, 15, 30)
pure val gmailDayAValues = gmailWarmupDayValues
pure val gmailDayBValues = gmailWarmupDayValues
pure val maxCapOverrideValues = Set(-1, 0, 3, 10, 50, 80)
```

### Local Gmail stops on takeover, a missing account, an allowlist miss or a spent cap

A draft or send needs a configured account, no takeover, a safe contact and a
passing leak check. A send also needs sending enabled, quota left today and,
under allowlist-only, a listed recipient.

```quint
pure def canDispatchLocalGmail(
  isSendMode: bool,
  sendEnabled: bool,
  accountConfigured: bool,
  needsTakeover: bool,
  allowlistOnly: bool,
  recipientAllowlisted: bool,
  contactSafe: bool,
  leakCheckPass: bool,
  gmailSentToday: int,
  gmailDailyCap: int
): bool =
  accountConfigured
    and not(needsTakeover)
    and contactSafe
    and leakCheckPass
    and gmailSentToday >= 0
    and gmailDailyCap >= 0
    and (not(isSendMode) or (
      sendEnabled
        and gmailSentToday < gmailDailyCap
        and (not(allowlistOnly) or recipientAllowlisted)
    ))

pure def lawLocalGmailTakeoverBlocksDispatch(
  isSendMode: bool,
  sendEnabled: bool,
  accountConfigured: bool,
  allowlistOnly: bool,
  recipientAllowlisted: bool,
  contactSafe: bool,
  leakCheckPass: bool,
  gmailSentToday: int,
  gmailDailyCap: int
): bool =
  not(canDispatchLocalGmail(
    isSendMode, sendEnabled, accountConfigured, true,
    allowlistOnly, recipientAllowlisted, contactSafe, leakCheckPass,
    gmailSentToday, gmailDailyCap
  ))

pure def lawLocalGmailMissingAccountBlocksDispatch(
  isSendMode: bool,
  sendEnabled: bool,
  needsTakeover: bool,
  allowlistOnly: bool,
  recipientAllowlisted: bool,
  contactSafe: bool,
  leakCheckPass: bool,
  gmailSentToday: int,
  gmailDailyCap: int
): bool =
  not(canDispatchLocalGmail(
    isSendMode, sendEnabled, false, needsTakeover,
    allowlistOnly, recipientAllowlisted, contactSafe, leakCheckPass,
    gmailSentToday, gmailDailyCap
  ))

pure def lawLocalGmailAllowlistBlocksUnlistedSend(
  sendEnabled: bool,
  accountConfigured: bool,
  needsTakeover: bool,
  contactSafe: bool,
  leakCheckPass: bool,
  gmailSentToday: int,
  gmailDailyCap: int
): bool =
  not(canDispatchLocalGmail(
    true, sendEnabled, accountConfigured, needsTakeover,
    true, false, contactSafe, leakCheckPass,
    gmailSentToday, gmailDailyCap
  ))

pure def lawLocalGmailCapBlocksSend(
  sendEnabled: bool,
  accountConfigured: bool,
  needsTakeover: bool,
  allowlistOnly: bool,
  recipientAllowlisted: bool,
  contactSafe: bool,
  leakCheckPass: bool,
  gmailSentToday: int,
  gmailDailyCap: int
): bool =
  (gmailSentToday >= gmailDailyCap) implies not(canDispatchLocalGmail(
    true, sendEnabled, accountConfigured, needsTakeover,
    allowlistOnly, recipientAllowlisted, contactSafe, leakCheckPass,
    gmailSentToday, gmailDailyCap
  ))

pure val gmailSentTodayValues = Set(-1, 0, 4, 5, 50)
pure val gmailDailyCapValues = Set(0, 5, 15, 50)
```

### An inbox message suppresses a contact only on a bounce or a tracked person's STOP or minor signal

Self-sent mail, bulk newsletters and untracked senders never suppress.

```quint
pure def shouldSuppressFromGmailPoll(
  isBounce: bool,
  isSelfAuthor: bool,
  isBulkNewsletter: bool,
  isTrackedContact: bool,
  hasStopKeyword: bool,
  hasMinorSignal: bool
): bool =
  isBounce or (
    not(isSelfAuthor)
      and not(isBulkNewsletter)
      and isTrackedContact
      and (hasStopKeyword or hasMinorSignal)
  )

pure def lawTrackedStopSuppresses(isBounce: bool, hasMinorSignal: bool): bool =
  shouldSuppressFromGmailPoll(isBounce, false, false, true, true, hasMinorSignal)

pure def lawSelfSendNeverTriggersSuppression(
  isBulkNewsletter: bool,
  isTrackedContact: bool,
  hasStopKeyword: bool,
  hasMinorSignal: bool
): bool =
  not(shouldSuppressFromGmailPoll(false, true, isBulkNewsletter, isTrackedContact, hasStopKeyword, hasMinorSignal))

pure def lawBulkNewsletterNeverTriggersSuppression(
  isSelfAuthor: bool,
  isTrackedContact: bool,
  hasStopKeyword: bool,
  hasMinorSignal: bool
): bool =
  not(shouldSuppressFromGmailPoll(false, isSelfAuthor, true, isTrackedContact, hasStopKeyword, hasMinorSignal))

pure def lawUntrackedPersonalEmailNeverTriggersSuppression(
  isSelfAuthor: bool,
  isBulkNewsletter: bool,
  hasStopKeyword: bool,
  hasMinorSignal: bool
): bool =
  not(shouldSuppressFromGmailPoll(false, isSelfAuthor, isBulkNewsletter, false, hasStopKeyword, hasMinorSignal))
```

## Story: Keep brands, videos and reports safe

> As a platform operator, I want brands kept apart, videos checked before
> publishing, reports k-anonymous and Craigslist free of automated outbound.

### slop.date and peon.biz never mix

No campaign, video or cross-promotion carries one brand's signals to the
other.

```quint
type MarketingBrand = BrandSlop | BrandPeon | BrandFriends | BrandNtwrk

pure def brandsCompatibleForCampaign(sourceBrand: MarketingBrand, targetBrand: MarketingBrand): bool =
  not((sourceBrand == BrandSlop and targetBrand == BrandPeon) or (sourceBrand == BrandPeon and targetBrand == BrandSlop))

pure def lawSlopAndPeonStrictlyIsolated(
  sourceBrand: MarketingBrand,
  targetBrand: MarketingBrand
): bool =
  ((sourceBrand == BrandSlop and targetBrand == BrandPeon)
    or (sourceBrand == BrandPeon and targetBrand == BrandSlop)) implies
    not(brandsCompatibleForCampaign(sourceBrand, targetBrand))
```

### A video passes safety lint before voice and QA before publishing

A video moves trend → script → voice → QA → published → measured. QA may
send it back to script, and any stage may kill it; killed is final. Voice
needs safety lint, and publishing needs both safety lint and QA approval.

```quint
type VideoStage =
  | VideoTrend
  | VideoScript
  | VideoVoiceRender
  | VideoQa
  | VideoPublished
  | VideoMeasured
  | VideoKilled

pure def canTransitionVideoStage(
  fromStage: VideoStage,
  toStage: VideoStage,
  safetyLintPass: bool,
  qaApproved: bool
): bool =
  if (toStage == VideoKilled) fromStage != VideoKilled
  else if (fromStage == VideoTrend and toStage == VideoScript) true
  else if (fromStage == VideoScript and toStage == VideoVoiceRender) safetyLintPass
  else if (fromStage == VideoVoiceRender and toStage == VideoQa) true
  else if (fromStage == VideoQa and toStage == VideoPublished) (safetyLintPass and qaApproved)
  else if (fromStage == VideoQa and toStage == VideoScript) true
  else if (fromStage == VideoPublished and toStage == VideoMeasured) true
  else false

pure def lawVideoPublishRequiresSafetyAndQa(
  fromStage: VideoStage,
  safetyLintPass: bool,
  qaApproved: bool
): bool =
  canTransitionVideoStage(fromStage, VideoPublished, safetyLintPass, qaApproved) implies (
    fromStage == VideoQa and safetyLintPass and qaApproved
  )

pure def lawVoiceRequiresSafetyLint(qaApproved: bool): bool =
  not(canTransitionVideoStage(VideoScript, VideoVoiceRender, false, qaApproved))

pure def lawVideoKilledIsTerminal(
  toStage: VideoStage,
  safetyLintPass: bool,
  qaApproved: bool
): bool =
  not(canTransitionVideoStage(VideoKilled, toStage, safetyLintPass, qaApproved))
```

### A supply or demand cell is reported only with at least 5 adults and no minors

```quint
pure val supplyDemandKFloor: int = 5

pure def supplyDemandCellReportable(adultCount: int, includesMinor: bool): bool =
  not(includesMinor) and adultCount >= supplyDemandKFloor

pure def lawSmallOrMinorCellSuppressed(adultCount: int, includesMinor: bool): bool =
  (adultCount < supplyDemandKFloor or includesMinor) implies
    not(supplyDemandCellReportable(adultCount, includesMinor))

pure val adultCountValues = Set(-1, 0, 4, 5, 10)
```

### Craigslist gets no automated outbound

```quint
pure def craigslistOutboundAllowed(isCraigslistChannel: bool, isAutomatedOutbound: bool): bool =
  not(isCraigslistChannel and isAutomatedOutbound)

pure def lawCraigslistNeverSendsAutomatedOutbound(isAutomatedOutbound: bool): bool =
  isAutomatedOutbound implies not(craigslistOutboundAllowed(true, isAutomatedOutbound))
```
