# Marketing campaign

AutoGTM combines the [campaign policy](./marketingPolicy.md) and
[device rules](./marketingDevice.md) with a durable work queue. Products
supply briefs and evidence. No product repository or service is needed.

## Story: Plan a launch from product evidence

> As a founder, I want my product, markets, customers, exclusions and evidence
> to shape the research, distribution and measurement work.

### Every launch needs a product, market, audience, objective and channel

An accepted plan names the product, its audience, at least one market and
one objective. A selected channel adds specialist prerequisites before work
can be reviewed.

```quint
pure def launchReady(product: str, audience: str, markets: int, goals: int, channels: int): bool =
  product != "" and audience != "" and markets > 0 and goals > 0 and channels > 0

pure def lawNoChannelNoLaunch(product: str, audience: str, markets: int, goals: int): bool =
  not(launchReady(product, audience, markets, goals, 0))
```

### Test several audience hypotheses for the same product

A brief can define independent audiences. Give each audience its own ID,
campaign, hypothesis, eligible channels and success measure. Assign channel
work to the intended audience. Keep the product, budgets, suppression and
account controls shared. Never credit one campaign with another’s results.
An existing single-audience brief continues to work.

```quint
pure def audienceMatch(expected: str, campaign: str, channelAllowed: bool): bool =
  expected != "" and expected == campaign and channelAllowed

pure def lawNoCrossAudienceCredit(expected: str, campaign: str, channelAllowed: bool): bool =
  expected == campaign or not(audienceMatch(expected, campaign, channelAllowed))

pure def lawNoUnplannedAudienceChannel(expected: str, campaign: str): bool =
  not(audienceMatch(expected, campaign, false))
```

### Review changes to the brief and its sources

Review the specific new brief in its original workspace. Keep its product,
identity and motion stable. Allow new evidence references, markets and
channels, without dropping existing accounts or bypassing active claims.
Preserve prior versions and recheck proposals before using revised evidence.
Labels on private records are opaque IDs. Keep personal data outside them.

```quint
pure def reviseBrief(exact: bool, authorized: bool, sameIdentity: bool, busy: bool, changed: bool): bool =
  exact and authorized and sameIdentity and not(busy) and changed

pure def lawNoRelabel(busy: bool, exact: bool, authorized: bool, changed: bool): bool =
  not(reviseBrief(exact, authorized, false, busy, changed))
```

## Story: Research markets and search visibility

> As a researcher, I need page observations and source links that distinguish
> observed facts from hypotheses about buyers, search ranking and AI answers.

### Evidence requires a source and at least one observed fact

An inaccessible page is an error. Neither its absence nor a recommendation
counts as evidence of a claim.

```quint
pure def hasEvidence(source: str, facts: int, failed: bool): bool =
  source != "" and facts > 0 and not(failed)

pure def lawFailedPageHasNoEvidence(source: str, facts: int): bool =
  not(hasEvidence(source, facts, true))
```

### A real public read is an explicit action

Allow offline documents and local examples without a network request.
A list of URLs requires explicit public-read intent in every workspace.
Keep dated page evidence and its origin. An unchanged refresh supports
the same claim. A failure or missing fact on the latest observation blocks
the claim until the source is verified again.

```quint
pure def mayInspect(publicRead: bool, requested: bool, paused: bool): bool =
  not(paused) and (not(publicRead) or requested)

pure def lawNoImplicitRead(paused: bool): bool =
  not(mayInspect(true, false, paused))
```

### Compare observed answers and search results under the same conditions

Record immutable query text, topic, engine, language, location and target
page. Keep dated evidence, mentions, exact citations, and failed observations
separate. Unavailable results do not enter success rates or create ranking
trends. An operator can take one question at a time to a fresh session.

```quint
pure def visibilityComparable(sameQuery: bool, previousAvailable: bool, currentAvailable: bool, previousAt: int, currentAt: int): bool =
  sameQuery and previousAvailable and currentAvailable and previousAt < currentAt

pure def lawNoTrendAcrossMissingEvidence(sameQuery: bool, previousAvailable: bool, previousAt: int, currentAt: int): bool =
  not(visibilityComparable(sameQuery, previousAvailable, false, previousAt, currentAt))
```

### Shortlist companies from current first-party observations

Use an explicit segment, a brief goal, selected brief markets, bounded job
titles and named company domains. Require a current observation of the
company name, one selected market and every required phrase. If no phrase
was requested, use the segment. A supplied document can support a rehearsal.
A live shortlist requires public page evidence. Ignore prior captures when
a refresh removes a fact. Hold contradictory or stale evidence for review.
The brief's exclusions always apply. Never merge company domains or infer
identities, contact permission or market size. A shortlist proposes one
scoped search per company and creates no contact or external request.

```quint
pure def marketEvidence(simulated: bool, page: bool, document: bool, usable: bool, freshEnough: bool): bool =
  usable and freshEnough and (page or (simulated and document))

pure def marketFit(named: bool, markets: int, required: int, matched: int, excluded: bool, conflict: bool, stale: bool): str =
  if (excluded) "excluded"
  else if (conflict) "conflict"
  else if (stale) "refresh"
  else if (named and markets > 0 and required > 0 and matched == required) "shortlist"
  else "gap"

pure def lawLiveMapNeedsPage(usable: bool, freshEnough: bool): bool =
  not(marketEvidence(false, false, true, usable, freshEnough))

pure def lawMarketHoldsBlockSearch(named: bool, markets: int, required: int, matched: int, excluded: bool, conflict: bool, stale: bool): bool =
  (marketFit(named, markets, required, matched, excluded, conflict, stale) == "shortlist") implies
    (named and markets > 0 and required > 0 and matched == required and not(excluded or conflict or stale))
```

### Follow published bylines by topic

Use a saved public RSS or Atom document and its exact publisher URL.
Accept only that publisher's own dated stories. Keep article links, titles,
dates, topics, bylines and the revision history. Group matches by outlet
for a person to review. Never infer an address, profile or permission from
a byline. Skip unsigned work and duplicate entries.

```quint
pure def pressSource(publisherHost: str, articleHost: str, dated: int, observed: int): bool =
  publisherHost != "" and publisherHost == articleHost and dated >= 0 and dated <= observed

pure def lawNoForeignPressSource(publisherHost: str, articleHost: str, dated: int, observed: int): bool =
  (publisherHost != articleHost) implies not(pressSource(publisherHost, articleHost, dated, observed))

pure def pressBeat(bylines: int, matches: int): bool =
  bylines > 0 and matches > 0

pure def lawNoInferredByline(matches: int): bool = not(pressBeat(0, matches))

pure def lawNoUnmatchedBeat(bylines: int): bool = not(pressBeat(bylines, 0))
```

## Story: Rehearse channel actions in the browser

> As an operator, I want to run the actual browser workflow against local
> services, including rejection, takeover and loss of acknowledgement.

### Only a local simulation may submit to the rehearsal service

Browser rehearsals use loopback origins and a separate ledger. A live
handoff leaves submission to the operator in the provider interface.
Craigslist is restricted to research even during rehearsal.

```quint
import marketingPolicy as P from "./marketingPolicy"
import marketingDevice as D from "./marketingDevice"

pure def rehearse(simulated: bool, local: bool, craigslist: bool, outbound: bool): bool =
  simulated and local and P::craigslistOutboundAllowed(craigslist, outbound)

pure def lawNoLiveRehearsal(local: bool, craigslist: bool, outbound: bool): bool =
  not(rehearse(false, local, craigslist, outbound))
```

## Story: Attribute responses and honor opt-outs

> As a recipient, I want a refusal to stop contact even if a second agent
> knows me by another handle.

### Suppression follows the recipient across products and channels

Match the thread and the sender before attributing a reply. Exclude
autoresponders and delivery notifications from human reply counts.
A refusal, report, known minor, hard bounce or explicit opt-out blocks
future contact on every linked address in the workspace.

```quint
pure def suppress(kind: str): bool =
  kind == "stop" or kind == "decline" or kind == "report" or kind == "minor" or kind == "bounce"

pure def humanReply(kind: str): bool =
  kind == "positive" or kind == "neutral" or kind == "objection" or kind == "decline" or kind == "stop" or kind == "report"

pure def lawStopAlwaysSuppresses(kind: str): bool = (kind == "stop") implies suppress(kind)
```

### Retain opt-outs when a contact is forgotten

Process later replies in the same verified conversation. An orphaned
safety signal must be reviewable without counting as a matched human
response. Preserve inbound safety and receipt recovery during a pause.
On erasure remove linked contact fields, allowlist addresses, personal
comments, qualification details and mail bindings. Keep suppression hashes
and quota history. Do not repopulate erased comments from a fresh poll.

```quint
pure def mayRecover(owner: bool, healthy: bool, readOnly: bool): bool =
  owner and healthy and readOnly

pure def lawNoWriteThroughRecovery(owner: bool, healthy: bool): bool =
  not(mayRecover(owner, healthy, false))
```

## Story: Coordinate parallel agents

> As an operator, I want each agent to receive only ready work and report its
> sources before a dependent agent uses the result.

### Only the current worker may return a report for a ready task

Leases expire so a crashed worker can be replaced. A stale worker cannot
overwrite a newer report. A blocked report preserves gaps for another attempt.
Quota and lockdown checks happen before assignment.

```quint
pure def assignable(pending: bool, dependenciesReady: bool, leaseUntil: int, now: int, turns: int, cap: int, paused: bool): bool =
  pending and dependenciesReady and now >= leaseUntil
    and P::canDispatchAgentTurn(false, false, true, turns, cap, false, paused)

pure def ownsWork(holder: str, worker: str, leaseUntil: int, now: int): bool =
  holder != "" and holder == worker and now < leaseUntil

pure def lawExclusiveLease(holder: str, worker: str, leaseUntil: int, now: int): bool =
  ownsWork(holder, worker, leaseUntil, now) implies (worker == holder and now < leaseUntil)

pure def lawNoPrematureAssignment(leaseUntil: int, now: int, turns: int, cap: int): bool =
  not(assignable(true, false, leaseUntil, now, turns, cap, false))
```

### A connected assistant gets one narrow view

Expose only tasks and summaries for the selected product. Inbound remote
requests need the configured operator, client, audience, scope and an
unexpired signature. A lease belongs to its session. Only facts explicitly
shared for assistant use leave the local store. A tool cannot approve or
release work, publish, change a contact or request a paid enrichment.

```quint
pure def assistantAllowed(authenticated: bool, client: bool, audience: bool, scoped: bool, currentToken: bool): bool =
  authenticated and client and audience and scoped and currentToken

pure def lawNoForeignAssistant(authenticated: bool, client: bool, scoped: bool, currentToken: bool): bool =
  not(assistantAllowed(authenticated, client, false, scoped, currentToken))
```

### An offered audience grants draft preparation only

An operator may share an exact current campaign preview with the assistant.
Share only an opaque offer ID, channel and counts. Recheck the preview,
contact standing and source evidence when creating drafts. The offer lasts
at most one hour and ends at midnight UTC or withdrawal. A repeated
request returns progress and cannot create duplicate drafts.

```quint
pure def assistantMayPrepare(available: bool, reviewed: bool, now: int, expires: int, count: int): bool =
  available and reviewed and now < expires and count > 0 and count <= 25

pure def lawWithdrawnOfferCannotDraft(reviewed: bool, now: int, expires: int, count: int): bool =
  not(assistantMayPrepare(false, reviewed, now, expires, count))
```

## Story: Qualify companies and manage introductions

> As a founder, I want to group buyers, partners, media and investors by
> company, segment and fit, and know which opportunities actually converted.

### Unknown fit earns no credit and evidence comes before outreach

Score audience fit, market match, fits for stage and deal size, and a
documented warm path separately. Two source links add at most ten points.
An identity may have several profiles. One exact recipient, a supporting
source and a documented basis are required for direct contact. Craigslist
discovery cannot supply a lead for another channel.

```quint
pure def fitPoints(audience: bool, market: bool, stage: bool, checkSize: bool, introduction: bool, sources: int): int =
  (if (audience) 25 else 0) + (if (market) 15 else 0) + (if (stage) 15 else 0)
    + (if (checkSize) 15 else 0) + (if (introduction) 20 else 0)
    + (if (sources >= 2) 10 else if (sources == 1) 5 else 0)

pure def lawScoreRange(audience: bool, market: bool, stage: bool, checkSize: bool, introduction: bool, sources: int): bool =
  fitPoints(audience, market, stage, checkSize, introduction, sources) >= 0
    and fitPoints(audience, market, stage, checkSize, introduction, sources) <= 100

pure def eligibleLead(sources: int, hasBasis: bool, hasProfile: bool, fromCraigslist: bool, blocked: bool): bool =
  sources > 0 and hasBasis and hasProfile and not(fromCraigslist) and not(blocked)

pure def lawNoCraigslistLead(sources: int, hasBasis: bool, hasProfile: bool): bool =
  not(eligibleLead(sources, hasBasis, hasProfile, true, false))
```

### Keep professional research separate from permission

Review an exact batch before import. Any conflicting route or invalid row
keeps the whole batch out. An enrichment lookup records a source. A named
operator must separately document a basis before a research contact can
be used for outreach. Do not re-enable a blocked or restricted contact.
Preserve prior routes when adding one that a person verified.

```quint
pure def contactReview(exact: bool, reviewed: bool, restricted: bool, evidence: bool, pending: bool): bool =
  exact and reviewed and not(restricted) and evidence and not(pending)

pure def lawRestrictedStaysRestricted(exact: bool, reviewed: bool, evidence: bool, pending: bool): bool =
  not(contactReview(exact, reviewed, true, evidence, pending))
```

### Separate interest from commitments and realized revenue

Introductions and meetings advance into diligence or a proposal. Soft
interest does not count toward committed capital. An opportunity may be
lost before closing. Closing requires an evidenced amount in cents.

```quint
pure def advances(priorStage: str, following: str, investor: bool, cents: int): bool =
  if (following == "lost") priorStage != "won" and priorStage != "lost" and priorStage != "committed"
  else if (priorStage == "research") following == "intro" or following == "contacted" or following == "meeting"
  else if (priorStage == "intro") following == "contacted" or following == "meeting"
  else if (priorStage == "contacted") following == "meeting"
  else if (priorStage == "meeting") (if (investor) following == "diligence" else following == "proposal")
  else if (priorStage == "diligence") investor and (following == "soft" or (following == "committed" and cents > 0))
  else if (priorStage == "soft") investor and following == "committed" and cents > 0
  else priorStage == "proposal" and not(investor) and following == "won" and cents > 0

pure def lawCommitmentsRequireValue(priorStage: str, investor: bool, cents: int): bool =
  advances(priorStage, "committed", investor, cents) implies (investor and cents > 0)
```

## Story: Review one exact action before release

> As a product owner, I want approval bound to one account, recipient,
> message, cost and product, even when several workers are active.

### Claim a reviewed action once and reconcile uncertainty

A draft needs explicit approval of its fingerprint. Before reserving a
slot or funds, the engine rechecks policy, including any late suppression,
pause, budget change or session challenge. A crash after reservation leaves
the claim pending. An operator reconciles it using evidence. A confirmed
receipt is permanent. A refused or cancelled action never dispatches.

```quint
type Phase = Draft | Approved | Reserved | Uncertain | Confirmed | Cancelled
type Dispatch = { phase: Phase, attempts: int }
pure val initial: Dispatch = { phase: Draft, attempts: 0 }

pure def canApprove(d: Dispatch, exact: bool): bool = d.phase == Draft and exact
pure def approve(d: Dispatch, exact: bool): Dispatch = { ...d, phase: Approved }

pure def canReserve(d: Dispatch, allowed: bool): bool = d.phase == Approved and allowed
pure def reserve(d: Dispatch, allowed: bool): Dispatch = { phase: Reserved, attempts: d.attempts + 1 }

pure def canLoseReceipt(d: Dispatch): bool = d.phase == Reserved
pure def loseReceipt(d: Dispatch): Dispatch = { ...d, phase: Uncertain }

pure def canConfirm(d: Dispatch, evidence: bool): bool =
  evidence and (d.phase == Reserved or d.phase == Uncertain)
pure def confirm(d: Dispatch, evidence: bool): Dispatch = { ...d, phase: Confirmed }

pure def canCancel(d: Dispatch, verified: bool): bool =
  d.phase == Draft or d.phase == Approved or (verified and (d.phase == Reserved or d.phase == Uncertain))
pure def cancel(d: Dispatch, verified: bool): Dispatch = { ...d, phase: Cancelled }

pure def alwaysOneAttempt(d: Dispatch): bool =
  if (d.phase == Draft or d.phase == Approved) d.attempts == 0
  else if (d.phase == Cancelled) d.attempts == 0 or d.attempts == 1
  else d.attempts == 1

pure def stepNoRetry(before: Dispatch, after: Dispatch): bool =
  before.attempts <= after.attempts and after.attempts <= 1

pure def sometimesRecovered(d: Dispatch): bool = d.phase == Confirmed
pure def sometimesAmbiguous(d: Dispatch): bool = d.phase == Uncertain
pure val eval_witness_sometimesRecovered = (("approve", true), ("reserve", true), "loseReceipt", ("confirm", true))
```

### Product boundaries and the contact fence apply at dispatch

Never route a campaign to another product's account. Apply recipient-local
quiet hours to cold introductions. Each new direct contact needs consent
or a reviewed business basis. Promotional outreach to investors requires
a reviewed introduction. A paused product blocks all work.

```quint
pure def sameAccount(product: str, owner: str, active: bool, paused: bool): bool =
  product != "" and product == owner and active and not(paused)

pure def lawNoCrossProductDispatch(product: str, owner: str, active: bool, paused: bool): bool =
  sameAccount(product, owner, active, paused) implies product == owner

pure def touchAllowed(stopped: bool, banned: bool, minor: bool, paused: bool, cold: bool, localHour: int,
  daysSince: int, touches: int, unanswered: int, today: int, count: int, cap: int, risk: int, link: bool, suspended: bool): bool =
  P::canDispatchPlatformTouch(count, cap, risk, link, cold,
    P::contactSafetyEligible(stopped, banned, minor, paused),
    P::contactCooldownAllowed(cold, localHour < 9 or localHour >= 18, daysSince, touches, unanswered, today), suspended)

pure def lawNoStoppedTouch(cold: bool, localHour: int, daysSince: int, touches: int, unanswered: int, today: int, count: int, cap: int, risk: int): bool =
  not(touchAllowed(true, false, false, false, cold, localHour, daysSince, touches, unanswered, today, count, cap, risk, false, false))
```

### Permission covers one route and a stated purpose

Permission to use one channel does not imply permission on another.
Default to the reviewed email when one exists. For another route use its
own explicit scope or a single, unambiguous route. SMS and WhatsApp
require consent even after an introduction. Honor campaign restrictions
and expiry at approval and at the instant of release. Apply the same
checks to individual outreach and agent-prepared audiences.

```quint
pure def permittedRoute(sameRoute: bool, samePurpose: bool, active: bool, mobile: bool, consent: bool): bool =
  sameRoute and samePurpose and active and (not(mobile) or consent)

pure def lawNoMobileThroughIntroduction(sameRoute: bool, samePurpose: bool, active: bool): bool =
  not(permittedRoute(sameRoute, samePurpose, active, true, false))
```

### A mail draft cannot serve as proof of dispatch

An approved email can be saved to an unsent file or to the verified
sender's Gmail drafts. The recipient, message ID, subject and bytes must
agree with the reviewed packet. A person sends it. Keep it reserved until
explicitly reconciled with distinct sent evidence, or mark the draft as
discarded. A reply must refer to that conversation and exact sender.
A permanent delivery failure requires a matched failed recipient.

```quint
pure def distinctSentProof(confirmed: bool, evidence: str, draftId: str, draftMessage: str, localMessage: str): bool =
  not(confirmed) or (evidence != "" and evidence != draftId and evidence != draftMessage and evidence != localMessage)

pure def lawDraftIsNeverProof(draftId: str, draftMessage: str, localMessage: str): bool =
  not(distinctSentProof(true, draftId, draftId, draftMessage, localMessage))
```

## Story: Lease a healthy account and resolve takeover

> As a channel operator, I want a security challenge to pause all further
> work until a person resolves it.

### F60 requires current telemetry, one holder and explicit resolution

Lease checks use the device warm-up schedule and expire after at most
five minutes. A browser session uses account health and the same exclusive
reservation. A challenge requires human resolution with a recorded reason.

```quint
pure def sessionReady(online: bool, busy: bool, takeover: bool, battery: int, temperature: int,
  today: int, day: int, paused: bool, stopped: bool, duration: int, voip: bool): bool =
  D::canAcquireDeviceLeaseSafe(online, busy, takeover, battery, temperature, today, day, paused, stopped, duration, voip)

pure def lawChallengeStopsSession(online: bool, busy: bool, battery: int, temperature: int, today: int, day: int, duration: int): bool =
  not(sessionReady(online, busy, true, battery, temperature, today, day, false, false, duration, false))
```

## Story: Measure acquisition and guard paid distribution

> As a growth lead, I want spend and outcomes attributed to their source,
> with uncapped, ambiguous and unsafe buys refused.

### F59 counts outstanding reservations toward positive spend caps

An ad buy is a paid action on an armed product with no emergency pause.
Reserve its full cost against UTC daily and monthly caps, including
unresolved prior claims, before browser execution. For creative work,
publication needs verified rights, safety review and final approval.

```quint
pure def adAllowed(amount: int, perTask: int, today: int, daily: int, month: int, monthly: int,
  armed: bool, paused: bool, pressure: bool, rights: bool, reviewed: bool): bool =
  not(pressure) and rights and reviewed
    and P::canAuthorizeTaskSpend(3, amount, perTask, today, daily, month, monthly, armed, paused, false, false, false)

pure def lawAdRequiresBilling(amount: int, perTask: int, today: int, daily: int, month: int, monthly: int): bool =
  not(adAllowed(amount, perTask, today, daily, month, monthly, false, false, false, true, true))

pure def responseBps(responses: int, contacted: int): int =
  if (contacted <= 0 or responses <= 0) 0 else if (responses >= contacted) 10000 else (responses * 10000) / contacted

pure def lawEmptyRate(responses: int): bool = responseBps(responses, 0) == 0
```

### Count recipients once and reconcile actual spend

Compute response rate over distinct recipients of confirmed outreach,
excluding hard bounces and follow-up replies. Count a human refusal as a
reply, separately from positive interest. A manual opt-out affects the
campaign safety check without generating a reply. Count acquisitions once
per recipient or publication, excluding fully refunded sales.

Use the latest provider spend in the report when present. Charge at least
the authorized amount to the cap, even if the ad underspends. Record new
cumulative observations only for confirmed actions, strictly in time order.
Keep observed zero separate from a missing count.

```quint
pure def responseBase(confirmed: bool, hasRecipient: bool, bounced: bool, followUp: bool): bool =
  confirmed and hasRecipient and not(bounced) and not(followUp)

pure def lawBouncesAreExcluded(confirmed: bool, hasRecipient: bool, followUp: bool): bool =
  not(responseBase(confirmed, hasRecipient, true, followUp))

pure def capCharge(authorized: int, observed: int): int =
  if (observed > authorized) observed else authorized

pure def lawCapCoversDelivery(authorized: int, observed: int): bool =
  capCharge(authorized, observed) >= observed and capCharge(authorized, observed) >= authorized
```

### Separate measured engagement from private or automated fetches

Only an active, consented source can add a new open, click or web signal.
Ignore repeated or automated fetches, including recognized mail preloads
and proxies, in the engagement estimate. An image request is not proof
that a human read the message. No tracking signal qualifies a lead, grants
permission, advances an opportunity or records a sale.

```quint
pure def countSignal(consent: bool, active: bool, automated: bool, duplicate: bool): bool =
  consent and active and not(automated) and not(duplicate)

pure def lawNoProxyOpen(consent: bool, active: bool, duplicate: bool): bool =
  not(countSignal(consent, active, true, duplicate))

pure def lawNoUnconsentedSignal(active: bool, automated: bool, duplicate: bool): bool =
  not(countSignal(false, active, automated, duplicate))
```

### Authorize a bounded placement against verified claims

Require a named editorial contact or a paid distribution plan with a
verified audience, clear commercial terms and the exact reviewed budget.
Reject sensitive targeting and unsupported claims. A paid placement must
fit its quote and date window, as well as the existing spend limits.
Respect embargoes. A proposal cannot trigger payment.

```quint
pure def distributionPermitted(restricted: bool, verified: bool, amount: int, authorized: int, begins: int, ends: int, now: int): bool =
  not(restricted) and verified and amount > 0 and amount <= authorized and begins < ends and now < ends

pure def lawNoRestrictedPlacements(verified: bool, amount: int, authorized: int, begins: int, ends: int, now: int): bool =
  not(distributionPermitted(true, verified, amount, authorized, begins, ends, now))
```

## Story: Enrich a selected professional through Apollo

> As a researcher, I want to search for candidates first, then reserve
> credits for a single reviewed, relevant work profile.

### Search cannot grant permission or consume an enrichment reservation

Search results are research inputs. Before matching an ID, require a fresh
selection, an explicit decision, a non-suppressed subject and credit headroom.
No phone or personal email reveal. A failed or uncertain match consumes its
reservation until reviewed. Recheck suppression before returning a cached
record and before accepting a match. Never turn enrichment into consent.

```quint
pure def matchAllowed(selected: bool, approved: bool, dayUsed: int, dayCap: int, monthUsed: int, monthCap: int,
  armed: bool, paused: bool, blocked: bool, minor: bool): bool =
  selected and approved and P::canAuthorizeApolloCredits(dayUsed, 1, dayCap, monthUsed, monthCap, armed, paused, blocked, minor)

pure def lawNoUnapprovedMatch(dayUsed: int, dayCap: int, monthUsed: int, monthCap: int, armed: bool): bool =
  not(matchAllowed(true, false, dayUsed, dayCap, monthUsed, monthCap, armed, false, false, false))

pure def freshObservation(seen: int, now: int, window: int): bool =
  window > 0 and seen <= now and now - seen < window
```

## Story: Qualify a job, recruiting mandate or compute deal

> As a job seeker, recruiter or seller, I want a next action tied to
> evidence of an open role, hiring mandate or actual compute requirements.

### A target adapter defines what counts as a win

A product may select a built-in workflow or supply an adapter with its own
evidence requirements and ordered stages. The last stage is the declared
outcome. Only a ready opportunity can advance one step. A lost or completed
opportunity is terminal. A new adapter never grants permission to send.

```quint
pure def targetAdvance(ready: bool, currentIndex: int, followingIndex: int, finalIndex: int, lost: bool): bool =
  currentIndex >= 0 and currentIndex < finalIndex and
    (lost or (ready and followingIndex == currentIndex + 1))

pure def lawNoUnqualifiedWin(currentIndex: int, finalIndex: int): bool =
  not(targetAdvance(false, currentIndex, finalIndex, finalIndex, false))

pure def lawTargetWinIsFinal(ready: bool, finalIndex: int, followingIndex: int, lost: bool): bool =
  not(targetAdvance(ready, finalIndex, followingIndex, finalIndex, lost))
```

### Separate the candidate and employer path from product sales

A work profile cannot stand in for an open role. A recruiter needs an
authorized search and a relevant professional route. A compute offer needs
a documented workload, capacity, geography and terms. People decide hiring.
An opportunity can move forward only when the relevant evidence is ready.
A terminal outcome cannot be overwritten by a subsequent activity.

```quint
pure def motionStage(motion: str, priorStage: str, following: str, ready: bool, cents: int): bool =
  if (motion == "job" or motion == "recruit")
    if (following == "lost") priorStage != "accepted" and priorStage != "lost"
    else ready and (
      (priorStage == "research" and following == (if (motion == "job") "applied" else "introduced"))
      or ((priorStage == "applied" or priorStage == "introduced") and following == "interview")
      or (priorStage == "interview" and following == "offer")
      or (priorStage == "offer" and following == "accepted"))
  else (motion == "product" or motion == "fundraise" or motion == "gpu")
    and (ready or following == "lost") and advances(priorStage, following, motion == "fundraise", cents)

pure def lawNoAutomaticOffer(motion: str, priorStage: str, cents: int): bool =
  not(motionStage(motion, priorStage, "offer", false, cents))
```

### Review the current qualification before contacting a candidate or customer

Bind job, recruiting, compute and fundraising outreach to a ready
opportunity for the specific contact. Accept a source only within its
observation and validity window. Recheck dates, role, evidence and revision
when moving a deal forward or dispatching. Preserve every qualification
and milestone. A terminal opportunity cannot authorize a new introduction.

```quint
pure def currentEvidence(observed: int, today: int, through: int): bool =
  observed <= today and today <= through

pure def lawExpiredEvidenceRejected(observed: int, today: int, through: int): bool =
  (through < today) implies not(currentEvidence(observed, today, through))

pure def qualifiedOutreach(motion: str, direct: bool, linked: bool, ready: bool, matched: bool, terminal: bool): bool =
  if (linked) direct and ready and matched and not(terminal)
  else not(direct) or motion == "product"

pure def lawUnqualifiedHiringContactRejected(ready: bool, matched: bool, terminal: bool): bool =
  not(qualifiedOutreach("recruit", true, false, ready, matched, terminal))

pure def lawNeverSolicitClosedDeal(motion: str, direct: bool, ready: bool, matched: bool): bool =
  not(qualifiedOutreach(motion, direct, true, ready, matched, true))
```

## Story: Produce and track marketing videos

> As a creative lead, I want editable video variants, proof of rights and
> per-publication measurements that let me compare hooks and outcomes.

### Tie every measurement to one confirmed publication and creative

Keep cumulative video snapshots in time order. Count the latest snapshot
per publication once. Completions cannot exceed starts. Never infer
engagement, conversion or watch time from a missing measure. Store the
creative fingerprint with the approval so edits need a new review.

```quint
pure def videoSample(confirmed: bool, lastTime: int, observed: int, views: int, completions: int): bool =
  confirmed and observed > lastTime and views >= 0 and completions >= 0 and completions <= views

pure def lawUnpublishedHasNoMetrics(lastTime: int, observed: int, views: int, completions: int): bool =
  not(videoSample(false, lastTime, observed, views, completions))
```

### Preserve video and rights when adding sound

Combine one to eight licensed voice or music tracks on a local export.
Do not replace an existing track without explicit intent. Every trimmed
track fits the source and the video. Preserve every video packet. Check
the mixed output and review the new digest before using it for publication.

```quint
pure def mixAllowed(licensed: bool, tracks: int, hasAudio: bool, replaceAudio: bool, fits: bool): bool =
  licensed and tracks > 0 and tracks <= 8 and hasAudio == replaceAudio and fits

pure def lawNoUnlicensedMix(tracks: int, hasAudio: bool, replaceAudio: bool, fits: bool): bool =
  not(mixAllowed(false, tracks, hasAudio, replaceAudio, fits))
```

### Compare observed video rates under matching conditions

Group reviewed video copies by digest within a channel. Only confirmed posts
and ads count as publications. A submission receipt alone proves no release.
Keep outstanding holds separate. Distinguish measured spend from ledger spend,
which uses the confirmed authorization when delivery costs are missing. Deduct
attributed refunds from sales. Count each publication's latest sample once.
Leave an incomplete total unknown and show signed changes only between
adjacent known counts.

Compare completions per view or clicks per impression within the same campaign,
channel, account and audience. Paid comparisons also require matching placement
details. Require at least two distinct videos and a known pair with a positive
denominator for every copy. The latest observations must share a UTC date and
the same number of whole hours since confirmation. Pool each video's counts
before comparing the fractions. Show the highest observed rates, including
ties, without attributing the difference to the creative.

```quint
pure def creativeComparable(variants: int, copies: int, paired: int, smallestBase: int, sameWindow: bool): bool =
  variants >= 2 and copies >= variants and paired == copies and smallestBase > 0 and sameWindow

pure def lawNoCreativeRankAcrossGaps(variants: int, copies: int, paired: int, smallestBase: int, sameWindow: bool): bool =
  (paired < copies or smallestBase <= 0) implies not(creativeComparable(variants, copies, paired, smallestBase, sameWindow))
```

## Story: Publish reviewed social content and reconcile delivery

> As a social account owner, I want to publish reviewed assets at the
> scheduled time using an authorized provider and track the returned post.

### A schedule never grants approval

Release requires an approved packet for this account and channel, an
explicitly selected transport, a due date in the past or present, and a
healthy session. A draft, processing status or upload is not a published
post. Record unconfirmed outcomes for reconciliation without a second send.

```quint
pure def publishable(approved: bool, authorized: bool, healthy: bool, due: int, now: int, paused: bool): bool =
  approved and authorized and healthy and due >= 0 and due <= now and not(paused)

pure def lawFuturePostCannotPublish(due: int, now: int): bool =
  (due > now) implies not(publishable(true, true, true, due, now, false))
```

### Dispatch only reviewed publications from a schedule

A scheduled run names each post, fingerprint and delivery intent. A due
time is mandatory. A late run may execute only the approved versions in
that list, with current policy and account checks for each. Skip future
work and leave unconfirmed deliveries for reconciliation. An image or Reel URL
must resolve to the reviewed bytes on the configured media origin.
Keep contact, comment and spending decisions outside the publisher.

```quint
pure def selectedPost(post: bool, scheduled: bool, authorized: bool, exact: bool, cost: int): bool =
  post and scheduled and authorized and exact and cost == 0

pure def lawSchedulerCannotSpend(post: bool, scheduled: bool, authorized: bool, exact: bool, cost: int): bool =
  (cost > 0) implies not(selectedPost(post, scheduled, authorized, exact, cost))
```

### Respond once to a verified comment on a confirmed publication

Bind an individually reviewed reply to a single author and exact comment
revision. Refresh the bounded incoming page, apply opt-outs to all linked
routes, check eligibility and reserve the reply at most once. A partial
inbox is a reason for human review. Count these touches toward the same
product and account daily limits as direct outreach.

```quint
pure def communityEligible(confirmed: bool, complete: bool, freshComment: bool, canReply: bool, suppressed: bool, used: bool): bool =
  confirmed and complete and freshComment and canReply and not(suppressed) and not(used)

pure def lawCommunityNeverRetries(confirmed: bool, complete: bool, freshComment: bool, canReply: bool, suppressed: bool): bool =
  not(communityEligible(confirmed, complete, freshComment, canReply, suppressed, true))
```

## Story: Prepare a paced campaign from sourced agent work

> As an operator, I want to inspect a sourced template and the selected
> audience before creating any individual outreach drafts.

### Verify sources before preparing a bounded audience

Reports cite a usable observation, a supplied record or an independent
operator attestation. A bare invented link and an inaccessible page provide
no evidence. Draft creation requires a fresh preview of the same account,
sources, deliverable, audience and available capacity. Show holds for
suppression, missing permission, unresolved accounts or existing threads.
Include pending work in the pacing calculation. Batching creates drafts
only. Approval and release recheck the source and prerequisite revisions.
Keep superseded drafts cancellable. Every release still requires independent
review of the exact content.

```quint
pure def sourceBacked(observed: bool, supplied: bool, attested: bool, failed: bool): bool =
  not(failed) and (observed or supplied or attested)

pure def lawNoUnbackedSource(failed: bool): bool =
  not(sourceBacked(false, false, false, failed))

pure def campaignRoom(selected: int, requested: int, productUsed: int, productCap: int, accountUsed: int, accountCap: int): bool =
  selected >= 0 and selected < requested and productUsed >= 0 and accountUsed >= 0
    and selected + productUsed < productCap and selected + accountUsed < accountCap

pure def lawNoOverCapDrafts(selected: int, requested: int, productUsed: int, productCap: int, accountUsed: int, accountCap: int): bool =
  campaignRoom(selected, requested, productUsed, productCap, accountUsed, accountCap)
    implies (selected < requested and selected + productUsed + 1 <= productCap and selected + accountUsed + 1 <= accountCap)
```

## Story: Discover open roles on a public job board

> As a job seeker, I want to track open roles on a chosen public board
> without treating a failed or partial read as a wave of closures.

### Infer removals only after a complete observation of the same board

Only read a bounded public feed from the selected board provider. Match
published identifiers and application links. Retain explicit closures and
per-row errors separately. Compare against a snapshot of that board in
the same mode, and infer missing roles only after a clean exhaustive scan.
This action never applies to a role.

```quint
pure def observedRemoval(sameBoard: bool, complete: bool, prior: bool, present: bool, errors: int): bool =
  sameBoard and complete and prior and not(present) and errors == 0

pure def lawNoRemovalOnPartialRead(sameBoard: bool, prior: bool, present: bool, errors: int): bool =
  not(observedRemoval(sameBoard, false, prior, present, errors))
```

## Story: Freeze operations and separate product accounts

> As an operator, I want a workspace emergency stop and one accountable
> owner for each sending identity, including aliases of the same mailbox.

### A workspace stop overrides every product and agent

A product resume cannot override workspace lockdown. Stop new research,
assignments, spend, enrichment, sessions and delivery. Keep receipt recovery,
opt-outs and evidence review available. In a live workspace only the local
operator holding its private key may change state. Record the principal
separately from a reviewer's label. Agent workers have no operator authority.

```quint
pure def operational(locked: bool, paused: bool, authorized: bool): bool =
  authorized and not(locked) and not(paused)

pure def lawGlobalStopOverridesResume(paused: bool, authorized: bool): bool =
  not(operational(true, paused, authorized))
```

### One canonical sender belongs to a single account and product

Canonicalize sender routes across account names and channels. Multiple
products cannot enroll one provider account or rotate aliases to reset
quota or bypass takeover. Keep linked recipient routes separate from
account ownership. Propagate a suppression to every previously linked
alias and any alias linked later. When erasing a recipient, preserve the
delivery and receipt fingerprints, primary keys and quota history.

```quint
pure def mayOwn(enrolled: bool, sameProduct: bool, sameId: bool): bool =
  not(enrolled) or (sameProduct and sameId)

pure def lawNoSecondOwner(sameId: bool): bool =
  not(mayOwn(true, false, sameId))

pure def aliasSuppressed(existing: bool, linked: bool, blocked: bool): bool =
  existing or (linked and blocked)

pure def lawBlockSpreads(existing: bool): bool =
  aliasSuppressed(existing, true, true)
```

### A leased device is rechecked at execution

The holder supplies its token, worker identity and a fresh reading at
dispatch. A different worker, expired lease or unsafe reading blocks the
step. Charge warm-up usage on a reserved step. A challenge invalidates
the current lease. A browser or provider session cannot bypass another
worker's device lease.

```quint
pure def deviceRelease(holder: str, worker: str, leaseUntil: int, now: int, matched: bool,
  observed: int, online: bool, battery: int, temperature: int, used: int, day: int,
  takeover: bool, paused: bool, stopped: bool): bool =
  matched and ownsWork(holder, worker, leaseUntil, now) and freshObservation(observed, now, 30000)
    and D::canDispatchDeviceStep(online, false, takeover, battery, temperature, used, day, paused, stopped)

pure def lawLeaseExpiryPreventsUse(holder: str, expiry: int, now: int, observed: int): bool =
  (expiry <= now) implies not(deviceRelease(holder, holder, expiry, now, true, observed, true, 50, 20, 0, 1, false, false, false))
```

### A reservation stays exclusive while the provider is running

Live and simulated provider calls reserve once in a transaction. A bounded
execution window protects an active request from manual cancellation. Only
the holder may finish the attempt inside that window. A handoff goes to a
person immediately. Recovery after expiry or lost acknowledgement needs a
reviewed receipt or evidence of non-delivery. Never automatically retry.

```quint
pure def mayReconcile(activeUntil: int, now: int, owns: bool, reviewed: bool): bool =
  owns or (reviewed and activeUntil <= now)

pure def lawActiveAttemptCannotBeCancelled(activeUntil: int, now: int, reviewed: bool): bool =
  (activeUntil > now) implies not(mayReconcile(activeUntil, now, false, reviewed))
```

## Story: Test the marketing plan without provider credits

> As a campaign operator, I want a disposable local box with fictional
> identities, messages, publications, purchases and measurements so I can
> exercise the launch plan without a provider account.

### A fictional account grants access only after the local challenge and consent

Start signed out. A fixture identity, second factor and app consent are
separate steps. Refusal or expiry returns to signed out. Each channel
has its own state in this run. Never request or retain a real credential,
verification code, cookie, card number or payment token. Public listings
and research are read only. Real delivery remains outside this test box.

```quint
pure def labAccess(previous: str, stepName: str): str =
  if (stepName == "deny" or stepName == "expire") "out"
  else if (previous == "out" and stepName == "login") "challenge"
  else if (previous == "challenge" and stepName == "verify") "consent"
  else if (previous == "consent" and stepName == "allow") "ready"
  else previous

pure def lawChallengeCannotGrantAccess(stepName: str): bool =
  labAccess("challenge", stepName) != "ready"
```

### Commit one reviewed fixture at a time and count simulated charges once

Review the exact local input before committing. Reject a stale review,
a disallowed operation, a stopped recipient or a second attempt. A pending
upload needs a separate creator decision. A declined checkout changes no
balance. Only a confirmed purchase can be refunded, at most once. Keep
all results synthetic, including simulated credits and worker responses.
Report the actual plan outputs and distinguish testing a local contract
from matching an independently observed provider response.

```quint
pure def labCommit(phase: str, freshReview: bool, allowed: bool, stopped: bool, used: bool): bool =
  phase == "ready" and freshReview and allowed and not(stopped) and not(used)

pure def lawNoLabReplay(phase: str, freshReview: bool, allowed: bool, stopped: bool): bool =
  not(labCommit(phase, freshReview, allowed, stopped, true))

pure def labCharge(cents: int, authorized: bool, refunded: bool): int =
  if (authorized and not(refunded) and cents > 0) cents else 0

pure def lawNoDeclinedCharge(cents: int, refunded: bool): bool =
  labCharge(cents, false, refunded) == 0
```
