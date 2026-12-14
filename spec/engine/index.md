# Marketing engine

AutoGTM runs a durable work queue under the
[campaign policy](./marketingPolicy.md) and [device safety](./marketingDevice.md).

## Story: Plan a launch

> As a founder, I want my product, markets, customers, exclusions and evidence
> to shape the research, distribution and measurement work.

### Every launch needs a product, audience, market, goal and channel

A launch is ready once it names a product and an audience and has at least
one market, goal and channel.

```quint
pure def launchReady(product: str, audience: str, markets: int, goals: int, channels: int): bool =
  product != "" and audience != "" and markets > 0 and goals > 0 and channels > 0

pure def lawNoChannelNoLaunch(product: str, audience: str, markets: int, goals: int): bool =
  not(launchReady(product, audience, markets, goals, 0))
```

### Preview a first campaign from a short offer

A launch kit proposes one pilot campaign. Research and email suit every
motion; sales suits product and GPU, SEO and AEO suit product, LinkedIn
suits recruiting and VC suits fundraising. Without a direct channel the
measure is an outcome; otherwise it is the motion's confirmed action:
interview, hire, sale, funding or meeting. A kit needs distinct markets and
a subset of its channels, and starts unarmed with zero exposure.

```quint
pure def kitChannel(motion: str, channel: str): bool =
  channel == "research" or channel == "email"
    or ((motion == "product" or motion == "gpu") and channel == "sales")
    or (motion == "product" and (channel == "seo" or channel == "aeo"))
    or (motion == "recruit" and channel == "linkedin")
    or (motion == "fundraise" and channel == "vc")

pure def kitMetric(motion: str, direct: bool): str =
  if (not(direct)) "outcome"
  else if (motion == "job") "interview"
  else if (motion == "recruit") "hire"
  else if (motion == "gpu") "sale"
  else if (motion == "fundraise") "funded"
  else "meeting"

pure def kitReady(distinct: bool, subset: bool, armed: bool, exposure: int): bool =
  distinct and subset and not(armed) and exposure == 0

pure def lawKitStartsClosed(distinct: bool, subset: bool, armed: bool, exposure: int): bool =
  kitReady(distinct, subset, armed, exposure) implies (subset and not(armed) and exposure == 0)

pure def lawKitNeedsNoOutreach(motion: str): bool =
  kitChannel(motion, "research") and kitMetric(motion, false) == "outcome"
```

### Test several audience hypotheses for the same product

Each audience has its own campaign. Work and results count only for the
campaign they were planned for, on a channel it allows. A new campaign has
no prior activity or permission, so an earlier opt-in cannot move to it.

```quint
pure def newCampaignUnused(activity: bool, permission: bool): bool =
  not(activity or permission)

pure def lawNoAudienceReassignment(activity: bool): bool =
  not(newCampaignUnused(activity, true))
```

```quint
pure def audienceMatch(expected: str, campaign: str, channelAllowed: bool): bool =
  expected != "" and expected == campaign and channelAllowed

pure def lawNoCrossAudienceCredit(expected: str, campaign: str, channelAllowed: bool): bool =
  expected == campaign or not(audienceMatch(expected, campaign, channelAllowed))

pure def lawNoUnplannedAudienceChannel(expected: str, campaign: str): bool =
  not(audienceMatch(expected, campaign, false))
```

### Review changes to the brief and its sources

A revision applies only to the exact reviewed brief, by an authorized
operator. It keeps the product's identity, must change something and is
refused while a claim is active.

```quint
pure def reviseBrief(exact: bool, authorized: bool, sameIdentity: bool, busy: bool, changed: bool): bool =
  exact and authorized and sameIdentity and not(busy) and changed

pure def lawNoRelabel(busy: bool, exact: bool, authorized: bool, changed: bool): bool =
  not(reviseBrief(exact, authorized, false, busy, changed))
```

## Story: Research markets

> As a researcher, I want page observations with sources that keep observed
> facts apart from guesses about buyers, search rank and AI answers.

### Evidence requires a source and at least one observed fact

A claim needs a source with at least one observed fact. A failed read
supports nothing.

```quint
pure def hasEvidence(source: str, facts: int, failed: bool): bool =
  source != "" and facts > 0 and not(failed)

pure def lawFailedPageHasNoEvidence(source: str, facts: int): bool =
  not(hasEvidence(source, facts, true))
```

### A real public read is an explicit action

Offline documents need no request. A public page is read only on explicit
request, and nothing is read while the product is paused.

A supplied document stays separate from page observations. An unchanged
refresh keeps a claim; a failed or factless latest read blocks it until the
source is verified again.

```quint
pure def mayInspect(publicRead: bool, requested: bool, paused: bool): bool =
  not(paused) and (not(publicRead) or requested)

pure def lawNoImplicitRead(paused: bool): bool =
  not(mayInspect(true, false, paused))
```

### Recheck every public request and retire redirected sources

Every public read needs an explicit request, an operating workspace and
the product state it started with. A pause or lockdown in between ends the
attempt, even after recovery. A batch writes only if no other batch changed
its sources meanwhile.

A page's facts count only when its recorded request and final URL match.
A redirect retires the evidence at the visited URL; a supplied document
never retires a page. Against the previous observation a claim is added,
unchanged or removed; a failed read leaves it unverified. A withdrawn fact
counts again only after a later verification.

The review flags unverified sources, unsupported citations and each open
draft or approval that relies on stale work.

Malformed or sensitive input is refused before any lookup. A page failure is
an unavailable observation and does not stop the batch. The review withholds
query strings, sensitive paths and sensitive claim text.

```quint
pure def researchPermitted(publicRead: bool, requested: bool, operating: bool, stable: bool): bool =
  stable and mayInspect(publicRead, requested, not(operating))

pure def lawResearchStop(publicRead: bool, requested: bool, stable: bool): bool =
  not(researchPermitted(publicRead, requested, false, stable))

pure def lawResearchScope(operating: bool, requested: bool, stable: bool): bool =
  researchPermitted(true, requested, operating, stable) implies
    (requested and operating and stable)

pure def researchCommit(permitted: bool, unchanged: bool): bool =
  permitted and unchanged

pure def lawResearchNoStaleWrite(permitted: bool): bool =
  not(researchCommit(permitted, false))

pure def researchSuperseded(page: bool, visited: str, destination: str): bool =
  page and visited != "" and destination != "" and visited != destination

pure def lawResearchKeepsDestination(page: bool, url: str): bool =
  not(researchSuperseded(page, url, url))

pure def lawResearchRetiresRedirect(visited: str, destination: str): bool =
  (visited != "" and destination != "" and visited != destination) implies
    researchSuperseded(true, visited, destination)

pure def lawDocumentCannotRetirePage(visited: str, destination: str): bool =
  not(researchSuperseded(false, visited, destination))

pure def researchClaimChange(prior: bool, observed: bool, available: bool, redirected: bool): str =
  if (prior and not(observed)) (if (available or redirected) "removed" else "unverified")
  else if (not(prior) and observed) "added"
  else "unchanged"

pure def lawResearchFailureDoesNotProveRemoval(prior: bool): bool =
  researchClaimChange(prior, false, false, false) != "removed"

pure def lawResearchRedirectRemovesSupport(available: bool): bool =
  researchClaimChange(true, false, available, true) == "removed"

pure def researchDraftAffected(phase: str, related: bool, stillCurrent: bool): bool =
  (phase == "Draft" or phase == "Approved") and related and not(stillCurrent)

pure def lawResearchDraftNeedsStaleWork(phase: str, related: bool, stillCurrent: bool): bool =
  researchDraftAffected(phase, related, stillCurrent) implies
    (related and not(stillCurrent) and (phase == "Draft" or phase == "Approved"))

pure def researchReviewBlocked(verified: bool, unsupported: bool, affected: int): bool =
  not(verified) or unsupported or affected > 0

pure def lawResearchReviewFlagsHolds(verified: bool, unsupported: bool, affected: int): bool =
  not(researchReviewBlocked(verified, unsupported, affected)) implies
    (verified and not(unsupported) and affected <= 0)
```

```quint
pure def researchProvenance(origin: str, requestMatches: bool, finalMatches: bool): bool =
  origin == "document" or (origin == "page" and requestMatches and finalMatches)

pure def lawNoLegacyPage(requestMatches: bool, finalMatches: bool): bool =
  researchProvenance("page", requestMatches, finalMatches) implies (requestMatches and finalMatches)

pure def researchRenewed(removedAt: int, attestedAt: int): bool =
  removedAt > 0 and removedAt < attestedAt

pure def lawWithdrawalNeedsNewVerification(removedAt: int, attestedAt: int): bool =
  attestedAt <= removedAt implies not(researchRenewed(removedAt, attestedAt))

pure def lawResearchStopCannotResume(publicRead: bool, requested: bool): bool =
  not(researchPermitted(publicRead, requested, true, false))
```

### Compare observed answers and search results under the same conditions

A trend compares two available observations of the same query, in time
order. An unavailable result makes no trend.

```quint
pure def visibilityComparable(sameQuery: bool, previousAvailable: bool, currentAvailable: bool, previousAt: int, currentAt: int): bool =
  sameQuery and previousAvailable and currentAvailable and previousAt < currentAt

pure def lawNoTrendAcrossMissingEvidence(sameQuery: bool, previousAvailable: bool, previousAt: int, currentAt: int): bool =
  not(visibilityComparable(sameQuery, previousAvailable, false, previousAt, currentAt))
```

### Review owned Search Console page exports

Import only the owner's Pages table for an active product: 1 to 1,000 rows
from a final period. A zero counts only if the owner verified it. A fresh
export may correct the latest period when it changes it; a replay changes
nothing.

Compare a page only within the same report and scope, across two final,
non-overlapping periods of equal length. Review lost clicks first, then
impressions, then click-through. A page missing from either period is
unavailable.

```quint
pure def consoleReview(active: bool, owner: bool, pages: bool, rows: int, closed: bool): bool =
  active and owner and pages and rows > 0 and rows <= 1000 and closed

pure def lawNoPropertyChart(owner: bool, rows: int): bool =
  not(consoleReview(true, owner, false, rows, true))

pure def consoleValue(reportedValue: int, verifiedZero: bool): bool =
  reportedValue > 0 or (reportedValue == 0 and verifiedZero)

pure def lawNoInferredZero(reportedValue: int): bool =
  reportedValue <= 0 implies not(consoleValue(reportedValue, false))

pure def consoleCorrection(prior: bool, supplied: bool, latest: bool, changed: bool, fresh: bool): bool =
  fresh and (if (prior) supplied and latest and changed else not(supplied))

pure def lawNoRecordedReplay(supplied: bool, latest: bool, changed: bool): bool =
  not(consoleCorrection(true, supplied, latest, changed, false))

pure def consoleComparable(sameScope: bool, finalized: bool, earlier: int, earlierEnd: int, later: int, laterEnd: int): bool =
  sameScope and finalized and earlier <= earlierEnd and earlierEnd < later and
    earlierEnd - earlier == laterEnd - later

pure def lawNoMixedSearchReports(earlier: int, earlierEnd: int, later: int, laterEnd: int): bool =
  not(consoleComparable(false, true, earlier, earlierEnd, later, laterEnd))

pure def consolePriority(paired: bool, lostClicks: bool, lostViews: bool, lostRate: bool): str =
  if (not(paired)) "unavailable"
  else if (lostClicks) "review-clicks"
  else if (lostViews) "review-impressions"
  else if (lostRate) "review-ctr"
  else "observe"

pure def lawNoTaskOnMissingPage(lostClicks: bool, lostViews: bool, lostRate: bool): bool =
  consolePriority(false, lostClicks, lostViews, lostRate) == "unavailable"
```

### Shortlist companies from current first-party observations

Evidence must be usable and fresh: a public page, or a supplied document in
a rehearsal. A company is shortlisted when it is named, in a selected market
and matches every required phrase. An exclusion, conflict or stale evidence
holds it first.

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

### Compare dated first-party signals before proposing further research

Classify each company signal, first match wins: excluded, missing, held,
stale, conflicting, withdrawn, negative, quiet, uncertain, recurring or new.
A signal is new when a comparable earlier capture lacked it, and recurring
when it appeared before. Only new and recurring signals may propose further
research.

Review one to ten company hosts and one to six literal phrases with the
brief's markets, goal and exclusions. A hold, freeze, halt or completed
award in a matching fact is contrary evidence, and repeats on one date
establish no trend. A proposal never fetches, contacts or sends anything.

```quint
pure def signalFinding(sources: int, held: bool, stale: bool, excluded: bool, positive: bool, contrary: bool, withdrawn: bool, comparable: bool, repeated: bool): str =
  if (excluded) "excluded"
  else if (sources <= 0) "missing"
  else if (held) "held"
  else if (stale) "stale"
  else if (positive and (contrary or withdrawn)) "conflicting"
  else if (withdrawn) "withdrawn"
  else if (contrary) "negative"
  else if (not(positive)) "quiet"
  else if (not(comparable)) "uncertain"
  else if (repeated) "recurring"
  else "new"

pure def signalResearch(finding: str): bool =
  finding == "new" or finding == "recurring"

pure def lawSignalNeedsFreshSupport(sources: int, held: bool, stale: bool, excluded: bool, positive: bool, contrary: bool, withdrawn: bool, comparable: bool, repeated: bool): bool =
  signalResearch(signalFinding(sources, held, stale, excluded, positive, contrary, withdrawn, comparable, repeated)) implies
    (sources > 0 and positive and comparable and not(held or stale or excluded or contrary or withdrawn))

pure def lawNewSignalNeedsBaseline(comparable: bool, repeated: bool): bool =
  (signalFinding(1, false, false, false, true, false, false, comparable, repeated) == "new") ==
    (comparable and not(repeated))
```

### Follow published bylines by topic

A story counts only from the publisher's own host, dated no later than its
observation. A beat needs a signed byline and a matching topic.

Read a saved feed or one requested public feed of at most 1,000,000 bytes
over HTTPS, following no redirects or links. Skip unsigned and duplicate
entries, and never infer an address or permission from a byline.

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

### Audit the product page and compare supplied revisions

A page's search preview is noindex, nosnippet, limited or unverified, first
match wins. An answer is missing, restricted, backed by an adjacent
reference or left for review. Between two revisions a finding is
introduced, resolved, persistent or absent.

```quint
pure def discoveryPreview(excluded: bool, withheld: bool, limited: bool): str =
  if (excluded) "noindex"
  else if (withheld) "nosnippet"
  else if (limited) "limited"
  else "unverified"

pure def discoveryAnswer(adjacent: bool, restricted: bool, linked: bool): str =
  if (not(adjacent)) "missing"
  else if (restricted) "restricted"
  else if (linked) "reference-present"
  else "review-evidence"

pure def discoveryChange(prior: bool, observed: bool): str =
  if (prior and observed) "persistent"
  else if (prior) "resolved"
  else if (observed) "introduced"
  else "absent"

pure def lawDiscoveryExclusion(withheld: bool, limited: bool): bool =
  discoveryPreview(true, withheld, limited) == "noindex"

pure def lawDiscoveryReference(adjacent: bool, restricted: bool, linked: bool): bool =
  (discoveryAnswer(adjacent, restricted, linked) == "reference-present") implies
    (adjacent and not(restricted) and linked)
```

### Scout organizations from one selected public directory

Scout one source while the product is not paused: either a supplied
document or one requested public read, on an unchanged brief and without
restricted content. An exclusion, suppression, sensitive link or conflict
holds a listing. A listing scores ten per matching description term and one
per matching market. It scores zero if held, below the minimum terms,
missing a required market, or with more than eight of either.
Keep at most sixty companies. A person selects exact retained ones: up to
ten for research or twenty for a market map.

```quint
pure def scoutSource(document: bool, requested: bool, paused: bool, stable: bool, restricted: bool): bool =
  (document != requested) and mayInspect(not(document), requested, paused) and stable and not(restricted)

pure def lawScoutSingleSource(document: bool, requested: bool, paused: bool, stable: bool, restricted: bool): bool =
  scoutSource(document, requested, paused, stable, restricted) implies
    (document != requested and not(paused) and stable and not(restricted))

pure def scoutHold(excluded: bool, suppressed: bool, sensitive: bool, conflict: bool): bool =
  excluded or suppressed or sensitive or conflict

pure def lawScoutNoSuppressedSite(excluded: bool, sensitive: bool, conflict: bool): bool =
  scoutHold(excluded, true, sensitive, conflict)

pure def scoutScore(terms: int, markets: int, minimum: int, needsMarket: bool, blocked: bool): int =
  if (blocked or minimum < 1 or terms < minimum or terms > 8 or markets < 0 or markets > 8 or (needsMarket and markets == 0)) 0
  else 10 * terms + markets

pure def lawScoutNeedsDescription(markets: int, minimum: int, needsMarket: bool, blocked: bool): bool =
  scoutScore(0, markets, minimum, needsMarket, blocked) == 0

pure def lawScoutHoldsDominate(terms: int, markets: int, minimum: int, needsMarket: bool): bool =
  scoutScore(terms, markets, minimum, needsMarket, true) == 0

pure def lawScoutScoreBound(terms: int, markets: int, minimum: int, needsMarket: bool, blocked: bool): bool =
  scoutScore(terms, markets, minimum, needsMarket, blocked) >= 0 and
    scoutScore(terms, markets, minimum, needsMarket, blocked) <= 88

pure def scoutBatch(selected: int, retained: int, exact: bool, research: bool): bool =
  exact and selected > 0 and selected <= retained and retained <= 60 and
    selected <= (if (research) 10 else 20)

pure def lawScoutRequiresSelection(retained: int, exact: bool, research: bool): bool =
  not(scoutBatch(0, retained, exact, research))

pure def lawScoutBatchBound(selected: int, retained: int, exact: bool, research: bool): bool =
  scoutBatch(selected, retained, exact, research) implies
    (exact and selected > 0 and selected <= retained and retained <= 60 and
      (if (research) selected <= 10 else selected <= 20))
```

### Review a single organization's public contact routes

A contact route must be named on the organization's own first-party page,
and be neither restricted nor stopped. A person may select only an exact,
eligible choice from the latest fresh inspection on an active brief.

Inspect one supplied document in simulation or one requested anonymous page,
without following links, running scripts or submitting forms; refuse
redirects and challenges. Return at most 24 choices and four role inboxes,
withholding personal or excluded routes. A selection within thirty days
creates no contact, permission or message.

```quint
pure def organizationRoute(named: bool, firstParty: bool, restricted: bool, stopped: bool): bool =
  named and firstParty and not(restricted or stopped)

pure def lawOrganizationRequiresEvidence(named: bool, firstParty: bool, restricted: bool, stopped: bool): bool =
  organizationRoute(named, firstParty, restricted, stopped) implies
    (named and firstParty and not(restricted) and not(stopped))

pure def organizationSelection(exact: bool, latest: bool, fresh: bool, active: bool, eligible: bool): bool =
  exact and latest and fresh and active and eligible

pure def lawOrganizationRejectsStaleSelection(exact: bool, active: bool, eligible: bool): bool =
  not(organizationSelection(exact, false, true, active, eligible)) and
    not(organizationSelection(exact, true, false, active, eligible))

pure def lawOrganizationRefusesStop(named: bool, firstParty: bool, exact: bool, latest: bool, fresh: bool, active: bool): bool =
  not(organizationSelection(exact, latest, fresh, active, organizationRoute(named, firstParty, false, true)))
```

## Story: Rehearse a channel in the browser

> As an operator, I want to run the actual browser workflow against local
> services, including rejection, takeover and loss of acknowledgement.

### Only a local simulation may submit to the rehearsal service

A rehearsal submits only in a simulation against local services. Craigslist
never sends automated outbound, even in rehearsal.

It uses fictional fixtures on a fresh loopback run, binds one confirmation
to the exact page, item and text, and refuses replays. A practice score is
no evidence of real publication, and a live handoff leaves submission to the
operator.

```quint
import marketingPolicy as P from "./marketingPolicy"
import marketingDevice as D from "./marketingDevice"

pure def rehearse(simulated: bool, local: bool, craigslist: bool, outbound: bool): bool =
  simulated and local and P::craigslistOutboundAllowed(craigslist, outbound)

pure def lawNoLiveRehearsal(local: bool, craigslist: bool, outbound: bool): bool =
  not(rehearse(false, local, craigslist, outbound))
```

## Story: Attribute replies and honor opt-outs

> As a recipient, I want a refusal to stop contact even if a second agent
> knows me by another handle.

### Suppression follows the recipient across products and channels

Positive, neutral, objecting, declining, stopping and reporting replies count
as human responses; autoresponders and delivery notices do not. A stop,
decline, abuse report, known minor or hard bounce suppresses the recipient
on every linked route. Forgetting a contact erases its personal fields,
comments, qualification details, allowlist addresses and mail bindings but
keeps suppression hashes and quota history; a later poll or import cannot
restore erased data.

```quint
pure def suppress(kind: str): bool =
  kind == "stop" or kind == "decline" or kind == "report" or kind == "minor" or kind == "bounce"

pure def humanReply(kind: str): bool =
  kind == "positive" or kind == "neutral" or kind == "objection" or kind == "decline" or kind == "stop" or kind == "report"

pure def lawStopAlwaysSuppresses(kind: str): bool = (kind == "stop") implies suppress(kind)
```

### Recovery is read-only on the product's own healthy account

Recovering replies and receipts, even during a pause, never writes and
needs the product's own healthy account. Only a reply from the single
verified recipient on the bound thread counts as a response, never a copy
or Reply-To address; bulk mail is left unread.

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

A task is assignable when it is pending, its dependencies are ready, any
earlier lease has expired and the daily turn quota and pause allow another
turn. Only the holder of an unexpired lease may report.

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

### Reserve a CLI agent call before submitting evidence

On an active product with no call awaiting review, each CLI call reserves a
positive token estimate within the daily token and cost caps. It also
reserves a positive cost, unless it runs on a confirmed fixed subscription.
Until reconciled, exposure is the larger of reserved and observed usage.

A running call stays reserved. A successful subscription call with reported
usage settles at zero; every other finished or overdue call needs review.
A review takes one unique provider record and never lowers the observed
token count.

```quint
pure def agentBudgetRoom(active: bool, clear: bool, fixedPlan: bool, confirmedPlan: bool,
    tokens: int, estimatedTokens: int, tokenCap: int, cost: int, estimatedCost: int, costCap: int): bool =
  active and clear and estimatedTokens > 0 and fixedPlan == confirmedPlan
    and (if (fixedPlan) estimatedCost == 0 else estimatedCost > 0)
    and P::llmBudgetWithinCaps(tokens, estimatedTokens, tokenCap, cost, estimatedCost, costCap)

pure def agentExposure(reservation: int, observed: int, reconciledCost: bool): int =
  if (reconciledCost or observed > reservation) observed else reservation

pure def agentUsageState(finished: bool, overdue: bool, fixedPlan: bool, successful: bool,
    reportedTokens: int, reviewed: bool): str =
  if (reviewed) "reconciled"
  else if (not(finished) and not(overdue)) "reserved"
  else if (finished and fixedPlan and successful and reportedTokens > 0) "subscription"
  else "review"

pure def agentReceiptAllowed(needsReview: bool, unique: bool, observed: int, tokens: int, micros: int): bool =
  needsReview and unique and observed >= 0 and tokens >= observed and micros >= 0

pure def lawNoMeteredZeroReservation(tokens: int, estimate: int, cap: int, cost: int, costCap: int): bool =
  not(agentBudgetRoom(true, true, false, false, tokens, estimate, cap, cost, 0, costCap))

pure def lawUnconfirmedChargeNeedsReview(successful: bool, tokens: int): bool =
  agentUsageState(true, false, false, successful, tokens, false) == "review"

pure def lawNoDuplicateAgentReceipt(observed: int, tokens: int, micros: int): bool =
  not(agentReceiptAllowed(true, false, observed, tokens, micros))
```

### A connected assistant gets one narrow view

An assistant request needs an authenticated operator, the configured client
and audience, the selected product's scope and a current token.

It sees only the selected product's tasks and summaries, each behind a
session key that hides its audience, campaign and worker token, and only
facts shared for assistant use. It cannot approve, release, publish, change
a contact or buy enrichment.

```quint
pure def assistantAllowed(authenticated: bool, client: bool, audience: bool, scoped: bool, currentToken: bool): bool =
  authenticated and client and audience and scoped and currentToken

pure def lawNoForeignAssistant(authenticated: bool, client: bool, scoped: bool, currentToken: bool): bool =
  not(assistantAllowed(authenticated, client, false, scoped, currentToken))
```

### An offered audience grants draft preparation only

The assistant may prepare drafts from a reviewed campaign preview of 1 to 25
recipients while the offer stands and has not expired.

```quint
pure def assistantMayPrepare(available: bool, reviewed: bool, now: int, expires: int, count: int): bool =
  available and reviewed and now < expires and count > 0 and count <= 25

pure def lawWithdrawnOfferCannotDraft(reviewed: bool, now: int, expires: int, count: int): bool =
  not(assistantMayPrepare(false, reviewed, now, expires, count))
```

### Review one redacted campaign proposal with ChatGPT

An operator may ask ChatGPT about one current, redacted campaign preview of
1 to 25 eligible recipients whose cited claims are shared. A claim noted
`Share claim with assistant` may also be used in assistant research;
`Proposal reviews only` limits it to proposal reviews.

Sharing needs the operator's confirmation and a sealed, still-current
proposal. Access lasts less than an hour from the preview, by both elapsed
and wall-clock time, and ends at midnight. Once opened, only that session may read and answer, once.
Expiry, or forgetting a contact in the segment, retires a pending review.

Feedback quotes the reviewed material and holds one to six revisions and
checks. An answer waits for the operator's review.

```quint
pure def chatReviewClaim(exact: bool, note: str, attested: int, now: int): bool =
  exact and note == "Share claim with assistant" and attested <= now

pure def proposalEvidence(exact: bool, note: str, attested: int, now: int): bool =
  chatReviewClaim(exact, note, attested, now) or
    (exact and note == "Proposal reviews only" and attested <= now)

pure def lawProposalDoesNotGrantResearch(exact: bool, attested: int, now: int): bool =
  not(chatReviewClaim(exact, "Proposal reviews only", attested, now))

pure def lawProposalRequiresCurrentPermission(exact: bool, note: str, attested: int, now: int): bool =
  proposalEvidence(exact, note, attested, now) implies
    (exact and attested <= now and (note == "Proposal reviews only" or note == "Share claim with assistant"))

pure def chatReviewProposal(active: bool, exact: bool, eligible: int, cited: bool, shared: bool, redacted: bool): bool =
  active and exact and eligible > 0 and eligible <= 25 and cited and shared and redacted

pure def chatReviewWindow(start: int, now: int, midnight: int, wallStart: int, wallNow: int): bool =
  now >= start and now < start + 3600000 and now < midnight
    and wallNow >= wallStart and wallNow < wallStart + 3600000

pure def chatReviewRetire(pending: bool, withinWindow: bool, forgottenSegment: bool): bool =
  pending and (not(withinWindow) or forgottenSegment)

pure def chatReviewShare(stillCurrent: bool, confirmed: bool, sealed: bool, pending: bool): bool =
  stillCurrent and confirmed and sealed and pending

pure def chatReviewAccess(stillCurrent: bool, consent: bool, sameIdentity: bool, opened: bool,
    sameSession: bool, submitting: bool, answered: bool): bool =
  stillCurrent and consent and sameIdentity and not(answered)
    and (if (opened) sameSession else not(submitting))

pure def chatReviewFeedback(quoted: bool, revisions: int, checks: int): bool =
  quoted and revisions > 0 and revisions <= 6 and checks > 0 and checks <= 6

pure def chatReviewStatus(stillCurrent: bool, consent: bool, opened: bool, answered: bool): str =
  if (answered) "awaiting-operator-review"
  else if (not(stillCurrent)) "unavailable"
  else if (opened) "opened"
  else if (consent) "shared"
  else "private"

pure def lawChatReviewNoImplicitSharing(exact: bool, note: str, attested: int, now: int): bool =
  chatReviewClaim(exact, note, attested, now) implies (exact and note == "Share claim with assistant")

pure def lawChatReviewNeedsConsent(active: bool, exact: bool, eligible: int, cited: bool, redacted: bool): bool =
  not(chatReviewProposal(active, exact, eligible, cited, false, redacted))

pure def lawChatReviewNoEdits(stillCurrent: bool, confirmed: bool, pending: bool): bool =
  not(chatReviewShare(stillCurrent, confirmed, false, pending))

pure def lawChatReviewForgetSelection(withinWindow: bool): bool =
  chatReviewRetire(true, withinWindow, true)

pure def lawChatReviewNoExtension(start: int, now: int, midnight: int, wallStart: int, wallNow: int): bool =
  chatReviewWindow(start, now, midnight, wallStart, wallNow)
    implies (now < midnight and now - start < 3600000 and wallNow - wallStart < 3600000)

pure def lawChatReviewNeedsCurrentIdentity(stillCurrent: bool, consent: bool, sameIdentity: bool,
    opened: bool, sameSession: bool, submitting: bool, answered: bool): bool =
  chatReviewAccess(stillCurrent, consent, sameIdentity, opened, sameSession, submitting, answered)
    implies (stillCurrent and consent and sameIdentity and not(answered))

pure def lawChatReviewOnlyReader(stillCurrent: bool, consent: bool, sameIdentity: bool,
    opened: bool, sameSession: bool, answered: bool): bool =
  chatReviewAccess(stillCurrent, consent, sameIdentity, opened, sameSession, true, answered)
    implies (opened and sameSession and not(answered))

pure def lawChatReviewNoInventedQuote(revisions: int, checks: int): bool =
  not(chatReviewFeedback(false, revisions, checks))

pure def lawChatReviewRemainsAdvice(stillCurrent: bool, consent: bool, opened: bool): bool =
  chatReviewStatus(stillCurrent, consent, opened, true) == "awaiting-operator-review"
```

### Put safety and receipts first in a read-only operator queue

During a freeze the queue shows only safety and receipt checks. Order:
safety, receipts, overdue, due, blocked, agent work, other work, setup, then
later work. A contact shows its restriction first, then a hold, missing
permission or a dated follow-up. A due venue audit is a receipt review.

An answer covers only the human messages recorded before it was drafted. A
later message makes an unreserved answer stale, so the message stays
visible until a newer answer is confirmed.

```quint
pure def conversationAnswered(incomingSeq: int, confirmedDraftSeq: int): bool =
  incomingSeq > 0 and confirmedDraftSeq > incomingSeq

pure def answerCurrent(draftSeq: int, lastIncoming: int): bool =
  lastIncoming > 0 and draftSeq > lastIncoming

pure def lawPendingAnswerStaysVisible(incomingSeq: int): bool =
  not(conversationAnswered(incomingSeq, 0))

pure def lawLateQuestionNeedsFreshAnswer(draftSeq: int, incomingSeq: int): bool =
  incomingSeq >= draftSeq implies
    (not(answerCurrent(draftSeq, incomingSeq)) and not(conversationAnswered(incomingSeq, draftSeq)))

pure def agendaVisible(operating: bool, category: str): bool =
  operating or category == "safety" or category == "receipts"

pure def agendaTiming(target: int, now: int): str =
  if (target < now) "overdue" else if (target == now) "due" else "later"

pure def agendaPriority(category: str, blocked: bool, timing: str): int =
  if (category == "safety") 0
  else if (category == "receipts") 1
  else if (timing == "overdue") 2
  else if (timing == "due") 3
  else if (timing == "later") 8
  else if (blocked) 4
  else if (category == "agents") 5
  else if (category == "setup") 7 else 6

pure def agendaContact(restricted: bool, authorized: bool, busy: bool, dated: bool): str =
  if (restricted) "restricted"
  else if (busy) "held"
  else if (not(authorized)) "permission"
  else if (dated) "follow-up" else "none"

pure def lawOnlyFrozenRecovery(category: str): bool =
  agendaVisible(false, category) implies (category == "safety" or category == "receipts")

pure def lawNoRestrictedFollowUp(authorized: bool, busy: bool, dated: bool): bool =
  agendaContact(true, authorized, busy, dated) == "restricted"
```

### See which products need attention in a workspace

A selection names one or more distinct, existing products, or nothing is
shown. Rank each product by safety checks, then unresolved receipts, then
its own first agenda item.

Unknown or duplicate IDs are refused whole, and ties break by product ID.
Each product shows its own response base, opportunities, measured spend,
exposure, sales and funds, never pooled, with unknowns kept unknown and no
private names or message bodies.

```quint
pure def portfolioSelection(chosen: int, distinct: int, found: int): bool =
  chosen > 0 and chosen == distinct and chosen == found

pure def portfolioPriority(safety: int, receipts: int, first: int): int =
  if (safety > 0) 0
  else if (receipts > 0) 1
  else if (first >= 2 and first <= 8) first else 9

pure def lawPortfolioRequiresExactSelection(chosen: int, distinct: int, found: int): bool =
  portfolioSelection(chosen, distinct, found) implies (distinct == found and found > 0)

pure def lawPortfolioSafetyFirst(safety: int, receipts: int, first: int): bool =
  (safety > 0) implies (portfolioPriority(safety, receipts, first) == 0)

pure def lawPortfolioReceiptsNext(safety: int, receipts: int, first: int): bool =
  (safety == 0 and receipts > 0) implies (portfolioPriority(safety, receipts, first) == 1)
```

### Point an operator from discovery to a first campaign preview

Discovery starts with a job watch for job and recruiting motions, fund
research then an investor map for fundraising, and a company scout then a
market map otherwise. Before a preview, point once to the missing
opportunity for a qualifying role: recruiter or employer for jobs, also
candidate for recruiting, buyer, customer or partner for GPUs, investor for
fundraising, the adapter's roles otherwise, and none for product sales.

```quint
pure def agendaDiscovery(motion: str, observed: bool): str =
  if (motion == "job" or motion == "recruit") "job-watch"
  else if (motion == "fundraise") (if (observed) "investor-map" else "fund-research")
  else if (observed) "market-map" else "company-scout"

pure def agendaOpportunity(motion: str, role: str, adapterRole: bool, recorded: bool): bool =
  not(recorded) and (if (motion == "product") false
    else if (motion == "job") role == "recruiter" or role == "employer"
    else if (motion == "recruit") role == "recruiter" or role == "employer" or role == "candidate"
    else if (motion == "gpu") role == "buyer" or role == "customer" or role == "partner"
    else if (motion == "fundraise") role == "investor" else adapterRole)

pure def lawNeverDuplicateOpportunity(motion: str, role: str, adapterRole: bool): bool =
  not(agendaOpportunity(motion, role, adapterRole, true))
```

### Execute one bounded campaign cycle

A cycle starts on an active product's current brief revision with the exact
reviewed plan of one to eight steps, never repeating an earlier cycle and
with no other cycle running. Each stage continues only while the product is
active, the revision is current, the lease is held and nothing has failed.

```quint
pure def cycleAdmission(active: bool, currentRevision: bool, exact: bool, unique: bool, free: bool, count: int): bool =
  active and currentRevision and exact and unique and free and count >= 1 and count <= 8

pure def cycleCanContinue(active: bool, currentRevision: bool, held: bool, clean: bool): bool =
  active and currentRevision and held and clean

pure def lawNoAutomaticReplay(active: bool, currentRevision: bool, exact: bool, free: bool, count: int): bool =
  not(cycleAdmission(active, currentRevision, exact, false, free, count))

pure def lawFaultHoldsCycle(active: bool, currentRevision: bool, held: bool): bool =
  not(cycleCanContinue(active, currentRevision, held, false))

pure def lawStoppedCycleCannotProceed(currentRevision: bool, held: bool, clean: bool): bool =
  not(cycleCanContinue(false, currentRevision, held, clean))
```

## Story: Qualify companies and introductions

> As a founder, I want to group buyers, partners, media and investors by
> company, segment and fit, and know which opportunities actually converted.

### Unknown fit earns no credit and evidence comes before outreach

Fit scores audience 25, market 15, stage 15, deal size 15 and a warm
introduction 20, plus 5 for one source or 10 for two; unknown fit scores
nothing. A lead needs a source, a documented basis and a profile, must not
be blocked, and never comes from Craigslist.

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

A research contact becomes usable for outreach only when a named reviewer
documents a basis on the exact preview, with no pending action. A
restricted contact stays restricted.

```quint
pure def contactReview(exact: bool, reviewed: bool, restricted: bool, evidence: bool, pending: bool): bool =
  exact and reviewed and not(restricted) and evidence and not(pending)

pure def lawRestrictedStaysRestricted(exact: bool, reviewed: bool, evidence: bool, pending: bool): bool =
  not(contactReview(exact, reviewed, true, evidence, pending))
```

### Separate interest from commitments and realized revenue

An opportunity moves forward from research to introduction, contact and
meeting, and may skip ahead. After a meeting, investors go to diligence,
then optionally soft interest, then a commitment; others go to a proposal,
then a win. A commitment or win needs a positive amount in cents. Any
opportunity not yet won, committed or lost may be lost.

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

### Import a reviewed list of professional contacts

A reviewed CSV imports whole or not at all: at least one eligible row, no
rejected row, a fresh observation and a ready roster.

Each row needs an adult professional review, an evidence URL, employer,
role, time zone, segment and a personal professional route, observed in the
last 30 days. Import records research contacts of unknown fit; an exact
retry adds nothing and restores no erased data, and permission needs a
separate review.

```quint
pure def prospectBatch(eligible: int, rejected: int, fresh: bool, rosterReady: bool): bool =
  eligible > 0 and rejected == 0 and fresh and rosterReady

pure def lawNoPartialProspectImport(eligible: int, rejected: int, fresh: bool, rosterReady: bool): bool =
  (rejected > 0 or not(fresh) or not(rosterReady)) implies
    not(prospectBatch(eligible, rejected, fresh, rosterReady))
```

## Story: Review an action before release

> As a product owner, I want approval bound to one account, recipient,
> message, cost and product, even when several workers are active.

### Claim a reviewed action once and reconcile uncertainty

An exact draft is approved, then reserved once when policy allows. A
reserved action whose receipt is lost becomes uncertain. Evidence confirms
a reserved or uncertain action. A draft or approved action can be
cancelled; a reserved or uncertain one only with verified non-delivery.
Each action is attempted at most once.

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

### Identify the execution route and evidence for each action

Each action's evidence label is, first match wins: withheld once erased,
cancelled, check provider history while reserved or uncertain, awaiting
release before confirmation, then a human attestation, or the source
recorded at confirmation: a Gmail Sent copy, a provider receipt, a browser
rehearsal, operator evidence, or source unrecorded. A simulation shows a
simulated Sent copy or an emulated receipt instead.

A provider receipt comes only from a service channel: X, Instagram,
Facebook, Bluesky, Mastodon, YouTube, TikTok, Threads, LinkedIn or
Pinterest, never Craigslist or Hacker News. A social receipt is trusted
only when confirmed, not erased and never promoted by a later metrics read.
Review commands for field evidence, provider stops, invoices and ad trials
grant no authority.

```quint
pure def socialReceiptTrusted(phase: str, receipt: bool, erased: bool, promoted: bool): bool =
  phase == "Confirmed" and receipt and not(erased) and not(promoted)

pure def lawNoHistoricalMetricsProof(phase: str, receipt: bool, erased: bool): bool =
  not(socialReceiptTrusted(phase, receipt, erased, true))

pure def lawProviderReceiptMustSurvive(phase: str, receipt: bool, erased: bool, promoted: bool): bool =
  socialReceiptTrusted(phase, receipt, erased, promoted) implies
    (phase == "Confirmed" and receipt and not(erased))

pure def serviceChannel(network: str): bool =
  network == "x" or network == "instagram" or network == "facebook" or
  network == "bluesky" or network == "mastodon" or network == "youtube" or
  network == "tiktok" or network == "threads" or network == "linkedin" or
  network == "pinterest"

pure def confirmationOrigin(sentCopy: bool, service: bool, localBrowser: bool): str =
  if (sentCopy) "sent"
  else if (service) "provider"
  else if (localBrowser) "emulator"
  else "operator"

pure def evidenceLabel(simulated: bool, phase: str, erased: bool, attestation: bool, signal: str): str =
  if (erased) "Withheld"
  else if (phase == "Cancelled") "Cancelled"
  else if (phase == "Reserved" or phase == "Uncertain") "Check provider history"
  else if (phase != "Confirmed") "Awaiting release"
  else if (attestation) "Human attestation"
  else if (signal == "sent") (if (simulated) "Simulated Sent copy" else "Gmail Sent copy")
  else if (signal == "provider") (if (simulated) "Emulated receipt" else "Provider receipt")
  else if (signal == "emulator" and simulated) "Browser rehearsal"
  else if (signal == "operator") "Operator evidence"
  else "Source unrecorded"

pure def lawNoAutomaticReadOnlyPost(network: str): bool =
  (network == "craigslist" or network == "hackernews") implies not(serviceChannel(network))

pure def lawExplicitReceiptSource(sentCopy: bool, service: bool, localBrowser: bool): bool =
  (confirmationOrigin(sentCopy, service, localBrowser) == "provider") implies service

pure def lawSimulationStaysDistinct(phase: str, attestation: bool, signal: str): bool =
  evidenceLabel(true, phase, false, attestation, signal) != "Provider receipt" and
  evidenceLabel(true, phase, false, attestation, signal) != "Gmail Sent copy"

pure def lawReceiptNeedsConfirmation(phase: str, simulated: bool, signal: str): bool =
  (evidenceLabel(simulated, phase, false, false, signal) == "Provider receipt") implies
    (phase == "Confirmed" and not(simulated) and signal == "provider")

pure def lawRetainHumanMediaCredit(simulated: bool, signal: str): bool =
  evidenceLabel(simulated, "Confirmed", false, true, signal) == "Human attestation"
```

### Review a reserved packet in a private browser

A private browser review opens only for the exact, supervised reservation
of a healthy account, with its one attempt. A live manual reservation is
distinct from an uncertain delivery. Copying and opening the publisher wait
until the operator finds no earlier submission and checks identity and
rights; the publisher opens once per view, and neither records a delivery.

A click copies reviewed text or opens a fixed publisher URL without packet
data. Checks are repeated on each interaction, never renew the reservation
and reset on reopening. The result is confirmed only with a matching
receipt, cancelled only with verified non-delivery, and otherwise uncertain.

```quint
pure def handoffAvailable(d: Dispatch, exact: bool, supervised: bool, healthy: bool): bool =
  d.phase == Reserved and d.attempts == 1 and exact and supervised and healthy
```

```quint
pure def manualReservation(d: Dispatch, live: bool, manual: bool): bool =
  live and manual and d.phase == Reserved and d.attempts == 1

pure def handoffProceed(inspection: str, identityChecked: bool, rightsChecked: bool, opened: bool): bool =
  inspection == "absent" and identityChecked and rightsChecked and not(opened)

pure def lawUncertainIsNotAManualReservation(d: Dispatch, live: bool, manual: bool): bool =
  (d.phase == Uncertain) implies not(manualReservation(d, live, manual))

pure def lawHandoffNeedsFreshInspection(inspection: str, opened: bool): bool =
  handoffProceed(inspection, true, true, opened) implies (inspection == "absent" and not(opened))

pure def lawHandoffNeedsBothChecks(identityChecked: bool, rightsChecked: bool): bool =
  handoffProceed("absent", identityChecked, rightsChecked, false) implies (identityChecked and rightsChecked)
```

### Product boundaries and the contact fence apply at dispatch

A campaign uses only an active account of its own, unpaused product. Each
touch passes the contact fence: never a stopped, banned or minor contact,
never on a suspended channel, and within the cooldowns, daily cap and
report-risk limit. A cold touch is sent only from 9:00 to 18:00 in the
recipient's time and carries no unsolicited link.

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

Live outreach needs a permission review for this person, and brief
exclusions always apply. Permission covers its own route and purpose while
active. SMS and WhatsApp also need consent, even after an introduction.

```quint
pure def eligiblePermission(simulated: bool, reviewed: bool, excluded: bool): bool =
  not(excluded) and (simulated or reviewed)

pure def lawCheckLivePermission(excluded: bool): bool =
  not(eligiblePermission(false, false, excluded))

pure def permittedRoute(sameRoute: bool, samePurpose: bool, active: bool, mobile: bool, consent: bool): bool =
  sameRoute and samePurpose and active and (not(mobile) or consent)

pure def lawNoMobileThroughIntroduction(sameRoute: bool, samePurpose: bool, active: bool): bool =
  not(permittedRoute(sameRoute, samePurpose, active, true, false))
```

### A mail draft cannot serve as proof of dispatch

A saved draft is confirmed only by sent evidence that differs from the
draft and local message identifiers.

```quint
pure def distinctSentProof(confirmed: bool, evidence: str, draftId: str, draftMessage: str, localMessage: str): bool =
  not(confirmed) or (evidence != "" and evidence != draftId and evidence != draftMessage and evidence != localMessage)

pure def lawDraftIsNeverProof(draftId: str, draftMessage: str, localMessage: str): bool =
  not(distinctSentProof(true, draftId, draftId, draftMessage, localMessage))
```

### Release one expected email with verified consent

A direct send needs approval of the exact packet, the operator's
confirmation that it is expected, active opt-in, a permission review, an
allowlisted recipient and the current revision. It is confirmed only by a
unique Gmail Sent copy of the same packet, found through the provider's
acknowledgement or the original Message-ID.

The email is new, unscheduled plain text from the enrolled address, with a
clear sender, postal address and STOP instructions, and never sent by
schedule, agent or batch. The submission is never retried: a lost or
ambiguous outcome stays charged and uncertain, and recovery only reads
Gmail. A Sent copy does not prove delivery.

```quint
pure def directMail(approved: bool, exact: bool, expected: bool, consent: bool,
  reviewed: bool, listed: bool, currentRevision: bool): bool =
  approved and exact and expected and consent and reviewed and listed and currentRevision

pure def lawDirectMailNeedsConsent(approved: bool, exact: bool, expected: bool,
  reviewed: bool, listed: bool, currentRevision: bool): bool =
  not(directMail(approved, exact, expected, false, reviewed, listed, currentRevision))

pure def sentMail(acknowledged: bool, originalId: bool, sent: bool, unique: bool, samePacket: bool): bool =
  (acknowledged or originalId) and sent and unique and samePacket

pure def lawSentMailNeedsEvidence(acknowledged: bool, originalId: bool, sent: bool, unique: bool, samePacket: bool): bool =
  sentMail(acknowledged, originalId, sent, unique, samePacket) implies
    ((acknowledged or originalId) and sent and unique and samePacket)
```

## Story: Lease a healthy account

> As a channel operator, I want a security challenge to pause all further
> work until a person resolves it.

### A session needs a safe device lease and no challenge

A session needs a device lease: online, not held by another, safe battery
and temperature, under the warm-up cap, no lockdown or STOPped target, no
VoIP SIM, and a lease of 1 to 300 seconds. A takeover challenge blocks it.
Only a human resolution with a recorded reason clears a challenge.

```quint
pure def sessionReady(online: bool, busy: bool, takeover: bool, battery: int, temperature: int,
  today: int, day: int, paused: bool, stopped: bool, duration: int, voip: bool): bool =
  D::canAcquireDeviceLeaseSafe(online, busy, takeover, battery, temperature, today, day, paused, stopped, duration, voip)

pure def lawChallengeStopsSession(online: bool, busy: bool, battery: int, temperature: int, today: int, day: int, duration: int): bool =
  not(sessionReady(online, busy, true, battery, temperature, today, day, false, false, duration, false))
```

### Bind an inventory device to one product and one active session

A live account leases only through its enrolled physical device, with the
matching inventory key and the same product; only a simulated account may
go without one. A device is free only with no lease, pending dispatch or
unresolved hold on any of its accounts. Its warm-up day is the reported
day, capped by the attested day plus the days since enrollment, so a new
account cannot advance it.

```quint
pure def handsetBound(simulated: bool, physical: bool, enrolledUnit: bool, sameUnit: bool, sameBrand: bool): bool =
  if (enrolledUnit) physical and sameUnit and sameBrand
  else simulated and sameUnit

pure def handsetFree(held: bool, pending: bool, needsHelp: bool): bool =
  not(held) and not(pending) and not(needsHelp)

pure def handsetDay(initialDay: int, firstDay: int, utcDay: int, reportedDay: int): int =
  if (utcDay < firstDay) 0
  else if (initialDay + utcDay - firstDay < reportedDay) initialDay + utcDay - firstDay
  else reportedDay

pure def lawLivePhoneNeedsBinding(physical: bool, sameUnit: bool, sameBrand: bool): bool =
  not(handsetBound(false, physical, false, sameUnit, sameBrand))

pure def lawCannotShareHandsetAcrossBrands(simulated: bool, physical: bool, sameUnit: bool): bool =
  not(handsetBound(simulated, physical, true, sameUnit, false))

pure def lawHoldBlocksSiblingLease(pending: bool, needsHelp: bool): bool =
  not(handsetFree(true, pending, needsHelp))

pure def lawNewAccountCannotAdvanceRamp(initialDay: int, firstDay: int, utcDay: int, reportedDay: int): bool =
  (utcDay >= firstDay) implies handsetDay(initialDay, firstDay, utcDay, reportedDay) <= initialDay + utcDay - firstDay
```

### Hold challenged accounts until resolved

A challenge holds the account, whatever its pending actions. Only a held
account can be resolved.

A challenge also ends device access. Resolution and publication checks are
separate operator actions.

```quint
pure def holdAccount(challenge: bool, alreadyHeld: bool): bool =
  challenge or alreadyHeld

pure def lawNoResolutionWithoutChallenge(challenge: bool): bool =
  not(challenge) implies not(holdAccount(challenge, false))
```

## Story: Measure acquisition

> As a growth lead, I want spend and outcomes attributed to their source,
> with uncapped, ambiguous and unsafe buys refused.

### An ad buy needs billing, cap room, rights and review

An ad is a tier-3 spend: a positive amount within the per-task cap and the
remaining UTC daily and monthly caps, with spent amounts including
outstanding reservations, on an armed workspace without lockdown. It also
needs cleared rights, a safety review and no queue pressure on the product.

```quint
pure def adAllowed(amount: int, perTask: int, today: int, daily: int, month: int, monthly: int,
  armed: bool, paused: bool, pressure: bool, rights: bool, reviewed: bool): bool =
  not(pressure) and rights and reviewed
    and P::canAuthorizeTaskSpend(3, amount, perTask, today, daily, month, monthly, armed, paused, false, false, false)

pure def lawAdRequiresBilling(amount: int, perTask: int, today: int, daily: int, month: int, monthly: int): bool =
  not(adAllowed(amount, perTask, today, daily, month, monthly, false, false, false, true, true))
```

### Count recipients once and reconcile actual spend

A recipient enters the response base only for confirmed outreach that
reached a recipient, did not hard-bounce and is not a follow-up. The
response rate is responses per recipient in that base in basis points, at
most 10,000, and zero when nobody was contacted or nobody responded. A
placement charges its caps the greater of its authorized and observed cost.

A human refusal counts as a response; automated notices and manual opt-outs
do not. The dashboard withholds rates when the base is empty or a reply is
ambiguous. Measured spend sums each confirmed paid placement's latest
cumulative report, zero included, and is unknown until every one reports.
Budget exposure includes open reservations and uncertain attempts.

```quint
pure def responseBase(confirmed: bool, hasRecipient: bool, bounced: bool, followUp: bool): bool =
  confirmed and hasRecipient and not(bounced) and not(followUp)

pure def lawBouncesAreExcluded(confirmed: bool, hasRecipient: bool, followUp: bool): bool =
  not(responseBase(confirmed, hasRecipient, true, followUp))

pure def responseBps(responses: int, contacted: int): int =
  if (contacted <= 0 or responses <= 0) 0 else if (responses >= contacted) 10000 else (responses * 10000) / contacted

pure def lawEmptyRate(responses: int): bool = responseBps(responses, 0) == 0

pure def capCharge(authorized: int, observed: int): int =
  if (observed > authorized) observed else authorized

pure def lawCapCoversDelivery(authorized: int, observed: int): bool =
  capCharge(authorized, observed) >= observed and capCharge(authorized, observed) >= authorized
```

### Ignore automated and unconsented engagement

An open, click or web signal counts only from an active, consented source,
and never when it is automated, such as a mail proxy fetch, or repeated.

```quint
pure def countSignal(consent: bool, active: bool, automated: bool, duplicate: bool): bool =
  consent and active and not(automated) and not(duplicate)

pure def lawNoProxyOpen(consent: bool, active: bool, duplicate: bool): bool =
  not(countSignal(consent, active, true, duplicate))

pure def lawNoUnconsentedSignal(active: bool, automated: bool, duplicate: bool): bool =
  not(countSignal(false, active, automated, duplicate))
```

### Credit only confirmed outreach and review live paid placements

Only a confirmed message, reply, comment, post, submission or ad can earn a
conversion; research and other internal work cannot. A live paid placement
needs its reviewed distribution plan.

```quint
pure def attributable(kind: str, confirmed: bool): bool =
  confirmed and (kind == "message" or kind == "reply" or kind == "comment"
    or kind == "post" or kind == "submit" or kind == "ad")

pure def placementRequired(simulated: bool, paid: bool, reviewed: bool): bool =
  simulated or not(paid) or reviewed

pure def lawNoAcquisitionFromResearch(confirmed: bool): bool =
  not(attributable("research", confirmed))

pure def lawLivePaidReview(paid: bool): bool = paid implies not(placementRequired(false, paid, false))
```

### Treat a live newswire as a paid placement

A live newswire action is either research or a submission with a positive
quote. A positive amount, an ad, or any live newswire action other than
research is a paid placement and needs a reviewed plan.

```quint
pure def newswireBudget(simulated: bool, channel: str, kind: str, cents: int): bool =
  simulated or channel != "newswire" or kind == "research" or (kind == "submit" and cents > 0)

pure def paidPlacement(simulated: bool, channel: str, kind: str, cents: int): bool =
  cents > 0 or kind == "ad" or (not(simulated) and channel == "newswire" and kind != "research")

pure def lawNoFreeWire(cents: int): bool =
  cents <= 0 implies not(newswireBudget(false, "newswire", "submit", cents))

pure def lawNoUnreviewedWire(kind: str, cents: int): bool =
  kind != "research" implies not(placementRequired(false, paidPlacement(false, "newswire", kind, cents), false))
```

### Keep paid reservations until submission and billing are checked

A Reserved or Uncertain paid placement stays held. Releasing it needs a
check of the exact reservation, made after its latest attempt and not in the
future, showing it was never submitted and never billed, backed by distinct
evidence digests that no earlier claim used. Only a simulated browser's own
refusal can end its attempt without that check.

```quint
pure def heldPlacement(d: Dispatch, paid: bool): bool =
  paid and (d.phase == Reserved or d.phase == Uncertain)

pure def rehearsalRefusal(simulated: bool, owned: bool, supplied: bool): bool =
  simulated and owned and not(supplied)

pure def nonSubmissionCurrent(exact: bool, neverSubmitted: bool, neverBilled: bool, latest: int, checked: int, nowAt: int): bool =
  exact and neverSubmitted and neverBilled and latest <= checked and checked <= nowAt

pure def paidEvidenceAvailable(count: int, distinctCount: int, occupied: bool): bool =
  count > 0 and distinctCount == count and not(occupied)

pure def lawNoRehearsalReleaseInLive(owned: bool, supplied: bool): bool =
  not(rehearsalRefusal(false, owned, supplied))

pure def lawPaidHoldsUntilChecked(neverSubmitted: bool, neverBilled: bool, latest: int, checked: int, nowAt: int): bool =
  nonSubmissionCurrent(true, neverSubmitted, neverBilled, latest, checked, nowAt)
    implies (neverSubmitted and neverBilled and checked >= latest and checked <= nowAt)

pure def lawNoPaidEvidenceReplay(count: int, distinctCount: int): bool =
  not(paidEvidenceAvailable(count, distinctCount, true))
```

### Authorize a bounded placement against verified claims

A placement needs verified claims and no restricted targeting. Its amount is
positive and within the authorized budget, and its window starts before it
ends and has not ended.

```quint
pure def distributionPermitted(restricted: bool, verified: bool, amount: int, authorized: int, begins: int, ends: int, now: int): bool =
  not(restricted) and verified and amount > 0 and amount <= authorized and begins < ends and now < ends

pure def lawNoRestrictedPlacements(verified: bool, amount: int, authorized: int, begins: int, ends: int, now: int): bool =
  not(distributionPermitted(true, verified, amount, authorized, begins, ends, now))
```

### Review a preregistered growth experiment

Register the exact control and variant on an active product before the
window starts. A guardrail rate above its ceiling stops the experiment at
once. Otherwise it holds until the window closes, the data is complete and
both arms reach the minimum sample. A non-randomized comparison is only
descriptive, and a randomized one goes to review only with verified
assignment.

Compare the lift interval with the registered minimum: it meets the minimum,
falls below control, falls below the minimum, or is inconclusive.

```quint
pure def experimentRegistration(exact: bool, active: bool, now: int, begins: int, ends: int): bool =
  exact and active and now < begins and begins < ends

pure def experimentHarm(events: int, eligible: int, ceilingBps: int): bool =
  eligible > 0 and events * 10000 > eligible * ceilingBps

pure def experimentDecision(breach: bool, closed: bool, complete: bool, control: int, treatment: int,
  minimum: int, randomized: bool, verified: bool): str =
  if (breach) "stop"
  else if (not(closed) or not(complete) or minimum <= 0 or control < minimum or treatment < minimum) "hold"
  else if (not(randomized)) "descriptive"
  else if (verified) "review"
  else "hold"

pure def experimentComparison(lowBps: int, highBps: int, minimumBps: int): str =
  if (lowBps > highBps or minimumBps <= 0) "unknown"
  else if (lowBps >= minimumBps) "meets-minimum"
  else if (highBps < 0) "below-control"
  else if (highBps < minimumBps) "below-minimum"
  else "inconclusive"

pure def lawExperimentStopsForHarm(closed: bool, complete: bool, control: int, treatment: int,
  minimum: int, randomized: bool, verified: bool): bool =
  experimentDecision(true, closed, complete, control, treatment, minimum, randomized, verified) == "stop"

pure def lawExperimentNeedsClosedWindow(complete: bool, control: int, treatment: int,
  minimum: int, randomized: bool, verified: bool): bool =
  experimentDecision(false, false, complete, control, treatment, minimum, randomized, verified) == "hold"

pure def lawNoUnverifiedIncrementality(closed: bool, complete: bool, control: int, treatment: int,
  minimum: int, randomized: bool): bool =
  experimentDecision(false, closed, complete, control, treatment, minimum, randomized, false) != "review"
```

### Review first-party outcomes against confirmed delivery

Each source reports only its own outcomes: product events from the product,
meetings from the CRM, sales and refunds from billing, hiring stages for job
and recruiting work, and commitments and funding for a fundraise. An outcome
counts only on an exact, confirmed, unerased action, after its verification
and not in the future. Sales, refunds, commitments and funding carry
positive USD cents and other outcomes carry none. A refund belongs to its
sale, follows it and never takes the refunded total above it.

Credit an acquisition to the direct contact, else to an identified
first-party subject, else to the converting publication when no subject was
observed at all. A subject never duplicates a direct contact, and a retained
or referral subject needs consent.

```quint
pure def subjectReturn(eventName: str): bool = eventName == "retained" or eventName == "referral"

pure def outcomeSubject(eventName: str, direct: bool, consent: bool): bool =
  not(direct) and (eventName == "signup" or eventName == "activation" or
    eventName == "sale" or eventName == "hire" or eventName == "funded" or
    (subjectReturn(eventName) and consent))

pure def lawReturnSubjectConsent(eventName: str, direct: bool): bool =
  subjectReturn(eventName) implies not(outcomeSubject(eventName, direct, false))

pure def lawNoDuplicateDirectSubject(eventName: str, consent: bool): bool =
  not(outcomeSubject(eventName, true, consent))

pure def acquisitionBasis(direct: bool, identified: bool, anyKnown: bool): str =
  if (direct) "contact" else if (identified) "subject" else if (anyKnown) "unresolved" else "publication"

pure def lawNoExtraAnonymousCredit(direct: bool): bool =
  acquisitionBasis(direct, false, true) != "publication"

pure def lawContactsStayDistinct(identified: bool, anyKnown: bool): bool =
  acquisitionBasis(true, identified, anyKnown) == "contact"

pure def outcomeSource(motion: str, origin: str, outcomeName: str): bool =
  if (origin == "product") outcomeName == "visit" or outcomeName == "signup" or outcomeName == "activation"
    or outcomeName == "retained" or outcomeName == "referral" or outcomeName == "citation"
  else if (origin == "crm") outcomeName == "meeting"
  else if (origin == "billing") outcomeName == "sale" or outcomeName == "refund"
  else if (origin == "hiring") (motion == "job" or motion == "recruit")
    and (outcomeName == "application" or outcomeName == "interview" or outcomeName == "offer" or outcomeName == "hire")
  else origin == "finance" and motion == "fundraise" and (outcomeName == "commitment" or outcomeName == "funded")

pure def outcomeEligible(exact: bool, confirmed: bool, erased: bool, verified: int, occurred: int, now: int): bool =
  exact and confirmed and not(erased) and verified > 0 and verified < occurred and occurred <= now

pure def outcomeValue(outcomeName: str, cents: int, usd: bool, linked: bool): bool =
  (linked == (outcomeName == "refund")) and
    (if (outcomeName == "sale" or outcomeName == "refund" or outcomeName == "commitment" or outcomeName == "funded")
      usd and cents > 0 else not(usd) and cents == 0)

pure def outcomeRefund(sameSale: bool, sold: int, refunded: int, amount: int, saleAt: int, occurred: int): bool =
  sameSale and saleAt <= occurred and amount > 0 and refunded >= 0 and refunded + amount <= sold

pure def lawNoBackdatedConversion(verified: int, occurred: int, now: int): bool =
  occurred <= verified implies not(outcomeEligible(true, true, false, verified, occurred, now))

pure def lawNoExcessRefund(sold: int, refunded: int, amount: int, saleAt: int, occurred: int): bool =
  outcomeRefund(true, sold, refunded, amount, saleAt, occurred) implies refunded + amount <= sold
```

### Measure returns and repeat purchases after reviewed signups

A cohort window is outside the measure when unauthorized or empty, then
pending, open, and mature once closed. A later signal counts only in the
same campaign and strictly after signup. A reviewed export covers a signup
only if it spans the signup through the window's close, and certifies
coverage only for an active product with registrations, no gaps and 1 to 366
days.

With mature windows, verify coverage first, then wait for the minimum
sample, then investigate a shortfall against the goal, review refunds or
compare cohorts.

A cohort starts at each identity's earliest reviewed first-party signup,
never joined by publication, device or time alone. Returns are measured on
day 7, 30 or 90, and a repeat buyer needs two distinct purchase times.
Missing evidence never proves inactivity, and results are aggregate, never
personal or causal.

```quint
pure def retentionWindow(opens: int, closes: int, now: int, authorized: bool): str =
  if (not(authorized) or opens >= closes) "outside"
  else if (now < opens) "pending"
  else if (now < closes) "open"
  else "mature"

pure def lawOnlyClosedRetentionWindow(opens: int, closes: int, now: int, authorized: bool): bool =
  (retentionWindow(opens, closes, now, authorized) == "mature") implies
    (authorized and opens < closes and closes <= now)

pure def retentionCovered(begins: int, ends: int, joined: int, closes: int): bool =
  begins <= joined and joined < closes and closes <= ends

pure def lawNoPartialRetentionExport(begins: int, ends: int, joined: int, closes: int): bool =
  (begins > joined or ends < closes) implies not(retentionCovered(begins, ends, joined, closes))

pure def retentionSignal(sameCampaign: bool, joined: int, occurred: int): bool =
  sameCampaign and joined < occurred

pure def lawNoEarlyReturn(sameCampaign: bool, joined: int, occurred: int): bool =
  occurred <= joined implies not(retentionSignal(sameCampaign, joined, occurred))

pure def retentionReview(active: bool, registrations: int, gaps: int, days: int): bool =
  active and registrations > 0 and gaps == 0 and days > 0 and days <= 366

pure def lawIncompleteExportOnHold(active: bool, registrations: int, gaps: int, days: int): bool =
  (gaps > 0) implies not(retentionReview(active, registrations, gaps, days))

pure def retentionDecision(mature: int, complete: bool, enough: bool, belowGoal: bool, refunds: bool): str =
  if (mature <= 0) "wait-for-window"
  else if (not(complete)) "verify-coverage"
  else if (not(enough)) "wait-for-sample"
  else if (belowGoal) "investigate-gap"
  else if (refunds) "review-refunds"
  else "compare-cohorts"

pure def lawNoGapClaimWithoutCoverage(mature: int, enough: bool, belowGoal: bool, refunds: bool): bool =
  retentionDecision(mature, false, enough, belowGoal, refunds) != "investigate-gap"
```

### Reconcile cumulative paid placement reports

A report runs from launch to a time within the flight, no earlier than the
last report, and is observed after verification and the previous observation
and not in the future. Cumulative media cost, extra cost, views and clicks
never fall, and clicks need views.

Spend above the ceiling recommends a stop over the cap, and spend at the
ceiling a stop at the cap. Otherwise recommend a stop over budget, verify an
ended flight's stop, hold missing data for review, or monitor. Clicks per
view are reported in basis points.

```quint
pure def adReportWindow(launch: int, finish: int, verified: int, startAt: int, through: int, observed: int, nowAt: int, priorEnd: int, priorObservation: int): bool =
  startAt == launch and through > launch and through <= finish and through >= priorEnd and
    observed >= through and observed >= verified and observed > priorObservation and observed <= nowAt

pure def adReportTotals(media: int, extra: int, views: int, clicks: int, oldMedia: int, oldExtra: int, oldViews: int, oldClicks: int): bool =
  media >= oldMedia and extra >= oldExtra and views >= oldViews and clicks >= oldClicks and
    (views > 0 or clicks == 0)

pure def adReportStop(spent: int, ceiling: int, overBudget: bool, ended: bool, missing: bool): str =
  if (spent > ceiling) "stop-over-cap"
  else if (spent == ceiling) "stop-at-cap"
  else if (overBudget) "stop-over-budget"
  else if (ended) "verify-stop"
  else if (missing) "hold-for-review"
  else "monitor"

pure def adClickBps(clicks: int, views: int): int =
  if (views <= 0) 0 else (clicks * 10000) / views

pure def lawAdOverspendVisible(spent: int, ceiling: int, overBudget: bool, ended: bool, missing: bool): bool =
  (spent > ceiling) implies (adReportStop(spent, ceiling, overBudget, ended, missing) == "stop-over-cap")

pure def lawAdNoRegressingClicks(media: int, views: int, clicks: int, prior: int): bool =
  (clicks < prior) implies not(adReportTotals(media, 0, views, clicks, 0, 0, 0, prior))
```

### Keep browser estimates separate from paid statements

A distribution ad's measurements count only when bound to a reviewed
statement. A browser estimate exists only for a simulated, confirmed
placement with a matching receipt and audit. An unreviewed manual
measurement is allowed only in simulation, for an ad with no estimate and no
statement binding.

A browser estimate is kept for comparison and never supplies measured cost,
impressions or clicks. The first reviewed statement records its full
cumulative amount and later ones only the increase. Unbound observations
stay out of reports and decisions, and missing paid reports are counted by
channel.

```quint
pure def measurementEligible(distributionAd: bool, statementBound: bool): bool =
  not(distributionAd) or statementBound

pure def lawUnboundAdExcluded(statementBound: bool): bool =
  measurementEligible(true, statementBound) == statementBound

pure def browserAdEstimate(simulated: bool, placement: bool, confirmed: bool, matched: bool, audited: bool): bool =
  simulated and placement and confirmed and matched and audited

pure def adMeasurementAllowed(simulated: bool, estimated: bool, bound: bool, reviewed: bool): bool =
  reviewed or (simulated and not(estimated) and not(bound))

pure def lawNoLiveBrowserEstimate(placement: bool, confirmed: bool, matched: bool, audited: bool): bool =
  not(browserAdEstimate(false, placement, confirmed, matched, audited))

pure def lawNoManualPaidOverride(simulated: bool, estimated: bool, bound: bool): bool =
  (estimated or bound or not(simulated)) implies not(adMeasurementAllowed(simulated, estimated, bound, false))
```

### An ad receipt belongs to one placement

Confirming a distribution ad claims a receipt that is unclaimed and
unbilled. A statement may report only against a receipt already claimed by
the same owner.

The claim and the confirmation commit together. A conflict keeps the
outstanding attempt and its exposure, and a refusal never shows another
product's receipt.

```quint
pure def adReceiptAllowed(reporting: bool, occupied: bool, sameOwner: bool, billed: bool): bool =
  if (reporting) occupied and sameOwner
  else not(occupied) and not(billed)

pure def lawNoDuplicateAdConfirmation(sameOwner: bool, billed: bool): bool =
  not(adReceiptAllowed(false, true, sameOwner, billed))

pure def lawNoForeignAdStatement(occupied: bool, billed: bool): bool =
  not(adReceiptAllowed(true, occupied, false, billed))

pure def lawNoReassignedAdBill(occupied: bool, sameOwner: bool): bool =
  not(adReceiptAllowed(false, occupied, sameOwner, true))
```

### Reconcile a provider stop and the final bill for a paid placement

A stop or billing check follows the confirmation and the covered period,
comes after the previous check and is not in the future. Each cumulative
invoice keeps or raises its amount and coverage, stays final once final,
changes something, and is positive for a wire. A cost increase books only
the excess over the authorization and earlier costs, so no overrun is
charged twice.

A stopped ad needs coverage through its stop; otherwise coverage runs to the
latest of the scheduled end, the stop and the last delivery. A recorded last
delivery lies within the covered flight and not before earlier evidence.
Coverage past the stop or higher totals reopen a verified stop. Review
issues come in order: wrong owner, reopened stop, overrun, discrepancy, then
a missing invoice for a wire or a stopped ad.

```quint
pure def paidObservation(confirmedAt: int, covered: int, checked: int, previous: int, nowAt: int): bool =
  confirmedAt > 0 and covered > 0 and checked >= confirmedAt and checked >= covered and
    checked > previous and checked <= nowAt

pure def invoiceProgress(wire: bool, cents: int, priorCost: int, priorThrough: int,
    through: int, isFinal: bool, wasFinal: bool): bool =
  cents >= priorCost and through >= priorThrough and (not(wire) or cents > 0) and
    (not(wasFinal) or isFinal) and
    (through > priorThrough or cents > priorCost or (isFinal and not(wasFinal)))

pure def newlyExposed(authorized: int, beforeCost: int, afterCost: int): int =
  capCharge(capCharge(authorized, beforeCost), afterCost) - capCharge(authorized, beforeCost)

pure def requiredCoverage(finish: int, stopAt: int, deliveredAt: int, isStopped: bool): int =
  if (isStopped) stopAt else capCharge(capCharge(finish, stopAt), deliveredAt)

pure def validDelivery(launch: int, through: int, deliveredAt: int, lastKnown: int): bool =
  deliveredAt == 0 or (deliveredAt >= launch and deliveredAt <= through and deliveredAt >= lastKnown)

pure def lawNoRepeatCharge(authorized: int, beforeCost: int, afterCost: int): bool =
  (afterCost <= beforeCost or afterCost <= authorized) implies newlyExposed(authorized, beforeCost, afterCost) == 0

pure def lawExposureReconciles(authorized: int, beforeCost: int, afterCost: int): bool =
  afterCost >= beforeCost implies capCharge(authorized, beforeCost) + newlyExposed(authorized, beforeCost, afterCost) == capCharge(authorized, afterCost)

pure def lawStopCovered(finish: int, stopAt: int, deliveredAt: int, isStopped: bool): bool =
  requiredCoverage(finish, stopAt, deliveredAt, isStopped) >= stopAt

pure def lawNoInventedDelivery(launch: int, through: int, deliveredAt: int, lastKnown: int): bool =
  validDelivery(launch, through, deliveredAt, lastKnown) and deliveredAt > 0 implies (deliveredAt <= through and deliveredAt >= lastKnown)

pure def paidStopState(stoppedAt: int, through: int, higher: bool): str =
  if (stoppedAt <= 0) "unverified"
  else if (through > stoppedAt or higher) "reopened" else "verified"

pure def paidReviewIssue(wire: bool, owner: bool, exceeded: bool, stopped: str,
    discrepant: bool, hasBill: bool): str =
  if (not(owner)) "payment-owner"
  else if (stopped == "reopened") "payment-reopened"
  else if (exceeded) "payment-overrun"
  else if (discrepant) "payment-difference"
  else if ((wire or stopped == "verified") and not(hasBill)) "payment-invoice"
  else "none"

pure def lawNoFuturePaidObservation(confirmedAt: int, covered: int, checked: int, previous: int, nowAt: int): bool =
  paidObservation(confirmedAt, covered, checked, previous, nowAt) implies (confirmedAt <= checked and covered <= checked and checked <= nowAt)

pure def lawWireRequiresAPositiveCharge(cents: int, priorCost: int, priorThrough: int, through: int, isFinal: bool, wasFinal: bool): bool =
  invoiceProgress(true, cents, priorCost, priorThrough, through, isFinal, wasFinal) implies (cents > 0 and cents >= priorCost)

pure def lawReopenAfterExtraDelivery(stoppedAt: int, through: int, higher: bool): bool =
  paidStopState(stoppedAt, through, higher) == "verified" implies (stoppedAt > 0 and through <= stoppedAt and not(higher))

pure def lawNoBillingWithoutOwner(wire: bool, exceeded: bool, stopped: str, discrepant: bool, hasBill: bool): bool =
  paidReviewIssue(wire, false, exceeded, stopped, discrepant, hasBill) == "payment-owner"
```

### Correct an ad delivery time without recounting spend

An ad statement or cumulative ad invoice with unchanged coverage, amounts,
counts and finality may establish a previously unknown last delivery or
move it strictly later. Require a new proof and a fresh observation within
the existing time checks. Compare the actual delivery time against the
latest known across both sources, from launch through the covered end
inclusive. A later check time, a new proof or an omitted, equal or earlier
delivery time alone cannot establish progress. This exception does not
apply to a newswire invoice. Preserve every ordinary billing, coverage,
performance and finality check.

A delivery exactly at the verified stop keeps that stop. A later delivery
reopens the review without adding a second charge, impression or click.
Bind the preview to the placement's latest known delivery. An exact replay
adds nothing and cannot reopen a subsequently verified stop.

```quint
pure def deliveryProgress(launch: int, through: int, deliveredAt: int, lastKnown: int): bool =
  deliveredAt > 0 and deliveredAt > lastKnown and validDelivery(launch, through, deliveredAt, lastKnown)

pure def invoiceDelivery(wire: bool, cents: int, priorCost: int, priorThrough: int, through: int,
    isFinal: bool, wasFinal: bool, later: bool): bool =
  not(wire) and priorThrough > 0 and through == priorThrough and cents >= 0 and cents == priorCost and
    isFinal == wasFinal and later

pure def lawNoDuplicateDelivery(launch: int, through: int, deliveredAt: int, lastKnown: int): bool =
  deliveryProgress(launch, through, deliveredAt, lastKnown) implies
    (deliveredAt > lastKnown and deliveredAt >= launch and deliveredAt <= through)

pure def lawNoRebillingForTiming(wire: bool, cents: int, priorCost: int, priorThrough: int, through: int,
    isFinal: bool, wasFinal: bool, later: bool, authorized: int): bool =
  invoiceDelivery(wire, cents, priorCost, priorThrough, through, isFinal, wasFinal, later) implies
    (not(wire) and later and through == priorThrough and isFinal == wasFinal and cents == priorCost and
      newlyExposed(authorized, priorCost, cents) == 0)
```

### Review field evidence without releasing funds

A local operator can inspect one creator video, street shift or venue
placement for a selected campaign, brief revision and explicitly
consenting adult contact. Require a matching audience when configured,
a separately reviewed permission for this exact channel and campaign,
an active product and workspace, a healthy campaign and no exclusion,
ban or global stop. Check those conditions again when recording and
reporting. Never grant a permission, contact anyone, activate a venue,
ship a kit, authorize money, or count a signup or placement as a result.

Apply the F59 proof gates to the verified adult age range, evidence URL,
disclosure, time and location checks, completed work or verified signups
and required releases. Verify both endpoints of the certified inclusive
18 through 120 range against the F59 adult gate without collecting an
individual age. A creator also needs a product-owned video at passing
safety and QA review, a signed commercial release and reviewed spoken,
visual and native disclosures. A venue needs a signed contract, a unique
placement marker, a separate successful business callback receipt and
a nonnegative offer within both the reviewed venue ceiling and current
per-task ceiling. A positive offer also requires armed limits and room
in the daily and monthly budgets including outstanding commitments.
Compare the full pool of unexpired field offers, drafts and approvals
with both caps. Count each offer once even when held. An offer consumes
room for another provisional field review until its deadline. It is not a
reservation, expense or permission to spend. Actual placements still
require their own authorization and receipts.
Apply the F59 deal and kit predicates only as evidence
screens. No PIN, personal document, phone, location, proof URL or media
payload belongs in the field ledger. A creator observation must follow
the video's QA approval or coincide with it. Preserve the date of the
approval through later publication and measurement. A new QA decision
requires a fresh review. Accept direct TikTok, YouTube, Instagram,
Threads, X and Facebook video links by recognized post path. For those
links, bind evidence by platform and media identifier across aliases
and changing handles. Permit the video ID as the sole query on a
YouTube watch URL. Require other proof links to be unsigned public
permalinks without queries, credentials or fragments. Never fetch an
evidence link in a field review.

Require exact dated operator attestations for the complete evidence
commitment and, for a venue, a separately reviewed six-digit DTMF
confirmation receipt. Require distinct attester and reviewer aliases,
with a different attester for the callback. These are local operator
statements, without independent provider or identity verification.
Bind the preview to current inputs, mode, permission, review evidence
and workspace history. Reject stale changes, mismatched modes,
conflicting assignments or reused evidence across the workspace.
An identical review replay adds no history. A replaced attestation
invalidates its earlier approval even if the text is unchanged. Only an
exact new preview of the same original packet inside its review window
may renew that decision. Keep evidence claimed and the earlier history
intact. Bind the participant through the reviewed permission document and
its revision. Erasing permission breaks the link. Reusing a contact ID
cannot attach a prior receipt. Omit standalone hashes of short contact IDs
or reviewer aliases from the receipts. Keep the rehearsal separate.
Require the observation after permission and within the current brief.
Close review at midnight UTC fourteen days after the observation's UTC
date. Keep historical reviews visible, showing holds when their guards
no longer pass and highlighting venues due for a manual follow-up audit.

```quint
pure def fieldDeadline(observedDay: int): int = observedDay + 14

pure def fieldOpen(dueOn: int, today: int): bool = today < dueOn

pure def fieldWindow(observedAt: int, authorizedAt: int, now: int, observedDay: int, today: int): bool =
  observedAt >= authorizedAt and observedAt <= now and observedDay <= today and fieldOpen(fieldDeadline(observedDay), today)

pure def fieldConsent(operating: bool, healthy: bool, scoped: bool, adult: bool, restricted: bool, sameAudience: bool): bool =
  operating and healthy and scoped and adult and not(restricted) and sameAudience

pure def fieldCreator(approvedVideo: bool, signedRelease: bool, spoken: bool, visible: bool, nativeLabel: bool): bool =
  approvedVideo and signedRelease and spoken and visible and nativeLabel

pure def fieldOffer(cents: int, perTask: int, armed: bool, dailyLeft: int, monthlyLeft: int): bool =
  cents == 0 or (armed and cents > 0 and cents <= perTask and cents <= dailyLeft and cents <= monthlyLeft)

pure def fieldDecision(exact: bool, separate: bool, fresh: bool, safe: bool, supported: bool, unclaimed: bool): bool =
  exact and separate and fresh and safe and supported and unclaimed

pure def fieldStatus(guarded: bool, venue: bool, observedDay: int, today: int): str =
  if (not(guarded)) "held"
  else if (today >= fieldDeadline(observedDay)) (if (venue) "audit-due" else "expired")
  else "reviewed"

pure def lawFieldReviewNeedsIndependentEvidence(fresh: bool, safe: bool, supported: bool, unclaimed: bool): bool =
  not(fieldDecision(true, false, fresh, safe, supported, unclaimed)) and
  not(fieldDecision(false, true, fresh, safe, supported, unclaimed))

pure def lawFieldStopAlwaysHolds(operating: bool, healthy: bool, scoped: bool, adult: bool, sameAudience: bool): bool =
  not(fieldConsent(operating, healthy, scoped, adult, true, sameAudience))

pure def lawFieldDeadlineCloses(observedAt: int, authorizedAt: int, now: int, observedDay: int): bool =
  not(fieldWindow(observedAt, authorizedAt, now, observedDay, observedDay + 14)) and
  fieldStatus(true, true, observedDay, observedDay + 14) == "audit-due"

pure def lawNoDuplicateFieldClaim(exact: bool, separate: bool, fresh: bool, safe: bool, supported: bool): bool =
  not(fieldDecision(exact, separate, fresh, safe, supported, false))

pure def lawFieldOfferHonorsOtherWork(cents: int, perTask: int, allowance: int, existing: int): bool =
  (cents > 0 and fieldOffer(cents, perTask, true, allowance - existing, allowance - existing))
    implies cents + existing <= allowance

pure def lawNoDisarmedFieldOffer(cents: int, perTask: int, dailyLeft: int, monthlyLeft: int): bool =
  fieldOffer(cents, perTask, false, dailyLeft, monthlyLeft) implies cents == 0
```

### Close a due venue audit with separate evidence

After the review window closes, allow one private follow-up per venue.
Check the exact original commitment and all current product, contact and
evidence holds. Only accept a dated observation from the audit deadline
onward and within fourteen UTC dates of the follow-up. Require a new,
unclaimed evidence digest and a separate attester for the observation.
Bind the review to the current ledger and exact observation. An identical
replay writes nothing. Do not use an audit as permission to contact,
activate, charge, ship or count a conversion. A local observation that
a marker was seen or removed establishes no independent provider result.
Reopen the hold if evidence changes. Within the follow-up window the
same observation may be reviewed again under a new attestation. Retain
the earlier review in the audit history. Other work cannot be audited as
a venue. A completed audit never clears an independent restriction.

```quint
pure def fieldAuditReady(venue: bool, exact: bool, supported: bool, observedAt: int, deadline: int, nowAt: int): bool =
  venue and exact and supported and observedAt >= deadline and observedAt <= nowAt

pure def fieldAuditStatus(initialStatus: str, recorded: bool, supported: bool): str =
  if (not(recorded) or initialStatus != "audit-due") initialStatus
  else if (supported) "audited" else "held"

pure def fieldAuditReminder(due: bool, status: str): str =
  if (not(due) or status == "audited") "none"
  else if (status == "audit-due") "venue-audit" else "venue-audit-held"

pure def lawVenueCannotCloseBeforeDeadline(venue: bool, observedAt: int, deadline: int, nowAt: int): bool =
  (not(venue) or observedAt < deadline or observedAt > nowAt) implies
    not(fieldAuditReady(venue, true, true, observedAt, deadline, nowAt))

pure def lawAuditCannotLiftHold(recorded: bool, supported: bool): bool =
  fieldAuditStatus("held", recorded, supported) == "held"

pure def lawAuditRequiresSupportingEvidence(supported: bool): bool =
  (fieldAuditStatus("audit-due", true, supported) == "audited") == supported
```

### Review a bounded incremental campaign trial

A trial measures signups, activations or sales matching the campaign's goal
and credits an outcome only after 14 days. STOPs must stay below 3% of
contacted recipients. Credit needs independently reviewed evidence dated
from launch and after any reviewed interval with no impressions. A trial
needs a free account slot: nothing outstanding and under the daily limit.

The assessment needs the minimum impressions and a mature acquisition, then
flags more acquisitions than impressions, missing cost, cost per acquisition
over the hard limit, or above target.

Each paid channel gets an equal share of 70% of the headroom, at most the
step bound. A ready proposal is the smallest of that share, the per-task cap
and the largest verified placement; otherwise it is zero. LinkedIn needs at
least $100, TikTok more than $50, and other channels any positive amount.

```quint
pure def allocationEvidence(independent: bool, occurred: int, launch: int, emptyThrough: int): bool =
  independent and occurred >= launch and occurred > emptyThrough

pure def lawTrialNeedsCredibleDelivery(independent: bool, occurred: int, launch: int, emptyThrough: int): bool =
  (not(independent) or occurred < launch or occurred <= emptyThrough) implies
    not(allocationEvidence(independent, occurred, launch, emptyThrough))

pure def allocationSlot(outstanding: bool, inUse: int, dailyLimit: int): bool =
  not(outstanding) and inUse >= 0 and inUse < dailyLimit

pure def lawTrialHonorsAccountCapacity(outstanding: bool, inUse: int, dailyLimit: int): bool =
  (outstanding or inUse >= dailyLimit) implies not(allocationSlot(outstanding, inUse, dailyLimit))

pure def allocationMature(occurred: int, nowAt: int): bool =
  occurred > 0 and nowAt - occurred >= 1209600000

pure def allocationGoal(goal: str, expected: str): bool =
  (goal == "signup" or goal == "activation" or goal == "sale") and (expected == "" or expected == goal)

pure def allocationStopReady(contacted: int, stopped: int): bool =
  contacted >= 0 and stopped >= 0 and (stopped == 0 or stopped * 100 < contacted * 3)

pure def allocationAssessment(impressions: int, minimum: int, cents: int, acquired: int,
    unitCost: int, target: int, ceiling: int): str =
  if (impressions < minimum) "insufficient-impressions"
  else if (acquired <= 0) "no-mature-acquisitions"
  else if (acquired > impressions) "review-attribution"
  else if (cents <= 0 or unitCost <= 0) "review-cost"
  else if (unitCost > ceiling) "cpa-over-limit"
  else if (unitCost > target) "cpa-above-target"
  else "review"

pure def allocationShare(channels: int, maxStep: int): int =
  if (channels <= 0 or maxStep <= 0) 0
  else if (7000 / channels < maxStep) 7000 / channels else maxStep

pure def allocationTrial(ready: bool, portion: int, perTask: int, largest: int): int =
  if (not(ready) or portion <= 0 or perTask <= 0 or largest <= 0) 0
  else if (portion <= perTask and portion <= largest) portion
  else if (perTask <= largest) perTask else largest

pure def allocationFloor(channel: str, cents: int): bool =
  if (channel == "linkedin-ads") cents >= 10000
  else if (channel == "tiktok-ads") cents > 5000 else cents > 0

pure def lawAllocationNoPrematureCredit(occurred: int, nowAt: int): bool =
  allocationMature(occurred, nowAt) implies nowAt >= occurred + 1209600000

pure def lawAllocationNoStoppedTrial(contacted: int, stopped: int): bool =
  (contacted > 0 and stopped * 100 >= contacted * 3) implies not(allocationStopReady(contacted, stopped))

pure def lawAllocationStepBound(channels: int, maxStep: int): bool =
  maxStep >= 0 implies allocationShare(channels, maxStep) <= maxStep

pure def lawAllocationHold(portion: int, perTask: int, largest: int): bool =
  allocationTrial(false, portion, perTask, largest) == 0

pure def lawAllocationBounded(ready: bool, portion: int, perTask: int, largest: int): bool =
  allocationTrial(ready, portion, perTask, largest) > 0 implies
    (ready and allocationTrial(ready, portion, perTask, largest) <= portion
      and allocationTrial(ready, portion, perTask, largest) <= perTask
      and allocationTrial(ready, portion, perTask, largest) <= largest)
```

### Check the placement device before offering a handoff

A due device placement is held when the device is unavailable or its shared
daily warm-up quota is spent. Without a lease it asks for one; with one it
asks the holder for a fresh reading.

```quint
pure def placementDevice(leased: bool, available: bool, used: int, level: int): str =
  if (not(available) or used < 0 or used >= D::warmupDailyCap(level)) "device-held"
  else if (not(leased)) "device-lease"
  else "device-reading"

pure def lawNoPlacementWithoutLease(available: bool, used: int, level: int): bool =
  placementDevice(false, available, used, level) != "device-reading"

pure def lawSharedDeviceQuotaHolds(leased: bool, available: bool, used: int, level: int): bool =
  used >= D::warmupDailyCap(level) implies placementDevice(leased, available, used, level) == "device-held"
```

### Check the current placement before suggesting release

A pending placement expires once its deadline passes and is held when it no
longer matches the approved packet. Only a current placement may be
suggested for release.

The agenda points to the private distribution report and shows no audience,
copy or money. For a paid ad the operator checks the provider's preview,
stop and charges; no local check verifies them, and none reserves or
operates an account.

```quint
pure def placementReadiness(timed: bool, deadline: int, nowAt: int, exact: bool): str =
  if (timed and nowAt >= deadline) "placement-expired"
  else if (not(exact)) "placement-held"
  else "current"

pure def lawExpiredPlacementHeld(deadline: int, nowAt: int, exact: bool): bool =
  nowAt >= deadline implies placementReadiness(true, deadline, nowAt, exact) == "placement-expired"

pure def lawChangedPlacementHeld(timed: bool, deadline: int, nowAt: int): bool =
  placementReadiness(timed, deadline, nowAt, false) != "current"
```

### Show each paid ad's report coverage

Coverage is, first match wins: manual; covered through the flight; final
statement missing once the flight ends; missing with no report; stale a day
after the last report; otherwise covered.

```quint
pure def adCoverageGap(through: int, finish: int, nowAt: int, manual: bool): str =
  if (manual) "manual"
  else if (through >= finish) "covered"
  else if (nowAt >= finish) "final-missing"
  else if (through <= 0) "missing"
  else if (nowAt - through >= 86400000) "stale"
  else "covered"

pure def lawAdFinalGap(through: int, finish: int, nowAt: int): bool =
  (through < finish and finish <= nowAt) implies (adCoverageGap(through, finish, nowAt, false) == "final-missing")
```

## Story: Enrich a contact

> As a researcher, I want to search for candidates first, then reserve
> credits for a single reviewed, relevant work profile.

### A match needs an approved selection and credit room

Matching a profile spends one credit. It needs a selected search result, an
approved decision, room in the daily and monthly credit caps, an armed
workspace without lockdown, and a subject who is neither suppressed nor a
known minor. An observation is fresh only within its window.

```quint
pure def matchAllowed(selected: bool, approved: bool, dayUsed: int, dayCap: int, monthUsed: int, monthCap: int,
  armed: bool, paused: bool, blocked: bool, minor: bool): bool =
  selected and approved and P::canAuthorizeApolloCredits(dayUsed, 1, dayCap, monthUsed, monthCap, armed, paused, blocked, minor)

pure def lawNoUnapprovedMatch(dayUsed: int, dayCap: int, monthUsed: int, monthCap: int, armed: bool): bool =
  not(matchAllowed(true, false, dayUsed, dayCap, monthUsed, monthCap, armed, false, false, false))

pure def freshObservation(seen: int, now: int, window: int): bool =
  window > 0 and seen <= now and now - seen < window
```

### A match must keep the selected employer

A matched profile must be in scope, name the selected employer and match the
expected domain when one is given. A changed employer invalidates the match.

```quint
pure def apolloEmployer(selected: str, observed: str, expectedDomain: str, actualDomain: str, inScope: bool): bool =
  inScope and selected != "" and selected == observed and (expectedDomain == "" or expectedDomain == actualDomain)

pure def lawApolloRejectsEmployerChange(selected: str, observed: str, expectedDomain: str, actualDomain: str): bool =
  (selected != observed or (expectedDomain != "" and expectedDomain != actualDomain))
    implies not(apolloEmployer(selected, observed, expectedDomain, actualDomain, true))
```

## Story: Qualify a deal

> As a job seeker, recruiter or seller, I want a next action tied to
> evidence of an open role, hiring mandate or actual compute requirements.

### A target adapter defines what counts as a win

An adapter's stages end in its declared outcome. A ready opportunity
advances one stage at a time, and any open one may be lost. Nothing moves
past the final stage.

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

When ready, a job moves from research to applied and a recruiting mandate
from research to introduced, then both go to interview, offer and accepted.
Any stage but accepted or lost may be lost. Product, fundraising and compute
deals follow the sales stages when ready. Nothing reaches an offer without
readiness.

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

Evidence counts from its observation date through its expiry. Direct
outreach linked to an opportunity needs that opportunity ready, matched to
the contact and not closed. Only product outreach may be direct without a
linked opportunity.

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

Before qualification, an initial application or introduction, drafting,
approval and reservation, check the latest authoritative board evidence
for a watched job or recruiting mandate. Use the product, provider,
case-insensitive board, region and posting ID. Include matching URL aliases
and retain their board and posting digests with the qualification.
A former watch event matching a legacy URL can only hold an unbound
role for review. Historical links cannot authorize a new contact.
Compare all selections for that board, including readings with different
role filters. Hold missing, stale, incomplete, contradictory, withheld
or excluded postings. Require the same title, posting and application
destination. A new, earlier cutoff invalidates the previous review
immediately. A later reading cannot extend the saved deadline. A held
reading never deletes an earlier qualification.

A verified initial application or introduction recorded for a watched
role or a role with a documented deadline, before the exclusive cutoff,
can support subsequent evidenced milestones on the same
opportunity, contact, campaign, role and receipt. Use the recorded instant
and historical opening and mandate validity only for that process. Check
the current attestations and later event chronology. A backdated receipt
or a research revision alone cannot establish a timely submission. Never
use this historical exception to qualify outreach or a new submission.
A validity window on a standalone qualification is not a posting deadline.
Require fresh evidence when such a window ends.

For an unsubmitted recruiting search the operator can refresh the
opportunity by its ID, the exact digest of a current selected opening
and a review note. Require the same scoped posting and unexpired saved
bounds. Retain contact, campaign, stage, mandate, other details and
history. Decline after an attempted release or introduction. An approved
unsent draft does not block repair. Append one unqualified revision.
Require independent requalification and new review before dispatch.
No historical action authorization transfers to a refreshed opening.

```quint
pure def hiringWatchReady(bound: bool, authoritative: bool, present: bool, sameRoute: bool, cutoffCovered: bool): bool =
  not(bound) or (authoritative and present and sameRoute and cutoffCovered)

pure def hiringProcessRecorded(outbound: bool, verified: bool, sameReceipt: bool, onTime: bool, recordedAt: int, nowAt: int): bool =
  not(outbound) and verified and sameReceipt and onTime and recordedAt <= nowAt

pure def recruitingRefresh(research: bool, attempted: bool, samePosting: bool, exactReading: bool, unexpired: bool, changed: bool): bool =
  research and not(attempted) and samePosting and exactReading and unexpired and changed

pure def lawHeldWatchCannotAuthorize(present: bool, sameRoute: bool, cutoffCovered: bool): bool =
  not(hiringWatchReady(true, false, present, sameRoute, cutoffCovered))

pure def lawChangedHiringRouteRequiresReview(authoritative: bool, present: bool, sameRoute: bool, cutoffCovered: bool): bool =
  hiringWatchReady(true, authoritative, present, sameRoute, cutoffCovered) implies (sameRoute and cutoffCovered)

pure def lawHiringHistoryNeverAuthorizesOutreach(verified: bool, sameReceipt: bool, onTime: bool, recordedAt: int, nowAt: int): bool =
  not(hiringProcessRecorded(true, verified, sameReceipt, onTime, recordedAt, nowAt))

pure def lawLateHiringReceiptCannotResume(verified: bool, sameReceipt: bool, recordedAt: int, nowAt: int): bool =
  not(hiringProcessRecorded(false, verified, sameReceipt, false, recordedAt, nowAt))

pure def lawRecruitingRefreshRequiresSelection(research: bool, attempted: bool, samePosting: bool, exactReading: bool, unexpired: bool, changed: bool): bool =
  recruitingRefresh(research, attempted, samePosting, exactReading, unexpired, changed) implies
    (research and not(attempted) and samePosting and exactReading and unexpired and changed)
```

### Inspect pipeline progress from stored opportunities

A date filter keeps opportunities whose known opening date falls in the
range. Reach uses only histories that start in research at revision one, not
in the future, and record every revision in order up to the current one. An
opportunity at its goal or lost is closed; a review in place is not
progress; otherwise it is open, lost or advanced. Dated work is past, today,
within seven days or later.

Only product and compute deals carry sales value (wins, sales and refunds),
and only fundraising carries capital (commitments and funding). Hiring and
custom outcomes carry none. A monetary event counts only on a bound,
confirmed, unerased outreach action with a receipt, occurring after
verification and not in the future.

```quint
pure def pipelineWindow(filtered: bool, known: bool, opened: int, begin: int, endExclusive: int): bool =
  not(filtered) or (known and begin <= opened and opened < endExclusive)

pure def lawPipelineNeedsOpening(opened: int, begin: int, endExclusive: int): bool =
  not(pipelineWindow(true, false, opened, begin, endExclusive))

pure def pipelineStart(initialStage: str, revision: int, recorded: int, now: int): bool =
  initialStage == "research" and revision == 1 and recorded <= now

pure def lawPipelineNoLegacyStart(initialStage: str, recorded: int, now: int): bool =
  not(pipelineStart(initialStage, 0, recorded, now))

pure def pipelineHistory(started: bool, revision: int, entries: int, ordered: bool, tipMatches: bool): bool =
  started and revision > 0 and entries == revision and ordered and tipMatches

pure def lawPipelineNoMissingRevisions(revision: int, entries: int): bool =
  entries < revision implies not(pipelineHistory(true, revision, entries, true, true))

pure def pipelineMovement(stage: str, following: str, goal: str): str =
  if (stage == goal or stage == "lost") "closed"
  else if (following == stage) "review"
  else if (following == "") "open"
  else if (following == "lost") "lost" else "advanced"

pure def lawPipelineReviewIsNotProgress(stage: str, goal: str): bool =
  (stage != goal and stage != "lost") implies pipelineMovement(stage, stage, goal) == "review"

pure def lawPipelineGoalIsClosed(goal: str, following: str): bool =
  pipelineMovement(goal, following, goal) == "closed"

pure def pipelineDate(daysAway: int): str =
  if (daysAway < 0) "past" else if (daysAway == 0) "today"
  else if (daysAway <= 7) "soon" else "later"

pure def lawPipelineNearDate(daysAway: int): bool =
  pipelineDate(daysAway) == "soon" implies (daysAway > 0 and daysAway <= 7)
```

```quint
pure def pipelineValue(motion: str, kind: str): bool =
  if (motion == "product" or motion == "gpu") kind == "won" or kind == "sale" or kind == "refund"
  else motion == "fundraise" and (kind == "committed" or kind == "commitment" or kind == "funded")

pure def lawPipelineNoSoftValue(motion: str): bool =
  not(pipelineValue(motion, "soft"))

pure def lawPipelineNoHiringValue(kind: str): bool =
  not(pipelineValue("job", kind) or pipelineValue("recruit", kind) or pipelineValue("custom", kind))

pure def lawPipelineNoCapitalAsSales(kind: str): bool =
  pipelineValue("fundraise", kind) implies not(pipelineValue("product", kind) or pipelineValue("gpu", kind))

pure def pipelineCredit(bound: bool, kind: str, confirmed: bool, erased: bool, receipt: bool,
  verified: int, occurred: int, now: int): bool =
  bound and attributable(kind, confirmed) and not(erased) and receipt
    and verified > 0 and verified <= occurred and occurred <= now

pure def lawPipelineNoUnboundCredit(kind: str, verified: int, occurred: int, now: int): bool =
  not(pipelineCredit(false, kind, true, false, true, verified, occurred, now))

pure def lawPipelineNoErasedCredit(kind: str, verified: int, occurred: int, now: int): bool =
  not(pipelineCredit(true, kind, true, true, true, verified, occurred, now))
```

### Shortlist funds from current, reviewed mandates

A fund is shortlisted only when it is named, covers at least one target
geography, matches sector, stage and check size, and is not excluded,
conflicting, stale or held.

Review up to 20 funds with one to four first-party HTTPS pages each,
captured within 30 days by default and at most 90. Fit comes only from
visible mandate statements, never a fund name or past deal. The shortlist
creates no opportunity, contact or investment advice.

```quint
pure def investorCandidate(named: bool, geographies: int, sector: bool, stage: bool, checkFit: bool,
  excluded: bool, conflict: bool, stale: bool, held: bool): bool =
  not(held) and marketFit(named, geographies, 3,
    (if (sector) 1 else 0) + (if (stage) 1 else 0) + (if (checkFit) 1 else 0),
    excluded, conflict, stale) == "shortlist"

pure def lawInvestorCandidateNeedsEvidence(named: bool, geographies: int, sector: bool, stage: bool, checkFit: bool,
  excluded: bool, conflict: bool, stale: bool, held: bool): bool =
  investorCandidate(named, geographies, sector, stage, checkFit, excluded, conflict, stale, held) implies
    (named and geographies > 0 and sector and stage and checkFit and not(excluded or conflict or stale or held))
```

## Story: Produce videos

> As a creative lead, I want editable video variants, proof of rights and
> per-publication measurements that let me compare hooks and outcomes.

### Tie every measurement to one confirmed publication and creative

Only a confirmed, unerased post or ad publishes a video; a submission does
not. A provider publication on YouTube or TikTok, or a video on Instagram or
X, needs a provider receipt. A measurement needs a confirmed publication,
follows the previous one and never has more completions than views.

```quint
pure def videoPublication(kind: str, confirmed: bool, erased: bool): bool =
  confirmed and not(erased) and (kind == "post" or kind == "ad")

pure def lawSubmissionIsNotVideoPublication(confirmed: bool, erased: bool): bool =
  not(videoPublication("submit", confirmed, erased))

pure def videoReceiptRequired(provider: bool, channel: str, hasVideo: bool): bool =
  provider and (channel == "youtube" or channel == "tiktok" or
    (hasVideo and (channel == "instagram" or channel == "x")))

pure def lawCreatorNeedsProviderProof(hasVideo: bool): bool =
  videoReceiptRequired(true, "youtube", hasVideo) and videoReceiptRequired(true, "tiktok", hasVideo)
```

```quint
pure def videoSample(confirmed: bool, lastTime: int, observed: int, views: int, completions: int): bool =
  confirmed and observed > lastTime and views >= 0 and completions >= 0 and completions <= views

pure def lawUnpublishedHasNoMetrics(lastTime: int, observed: int, views: int, completions: int): bool =
  not(videoSample(false, lastTime, observed, views, completions))
```

### Import creator measurements for one reviewed campaign

An import holds 1 to 25 distinct publications from an operating product and
is committed by a named reviewer on the exact preview. Each reading is
observed after verification and the previous reading and not in the future.
Without views it carries no playback, completions or watch time; watch time
and average viewing need positive views.

```quint
pure def insightObservation(verified: int, lastTime: int, observed: int, at: int, hasViews: bool, views: int,
    completed: int, watched: int, average: bool, playback: bool, counted: bool): bool =
  counted and verified > 0 and observed >= verified and observed <= at and
  videoSample(true, lastTime, observed, views, completed) and watched >= 0 and
  (hasViews or (not(playback) and views == 0 and completed == 0 and watched == 0)) and
  (views > 0 or (watched == 0 and not(average)))

pure def insightBatch(sizeOfBatch: int, publications: int, operating: bool, named: bool, exact: bool): bool =
  sizeOfBatch >= 1 and sizeOfBatch <= 25 and publications == sizeOfBatch and operating and named and exact

pure def lawCreatorExportNeedsExactSelection(sizeOfBatch: int, publications: int, operating: bool, named: bool, exact: bool): bool =
  (sizeOfBatch != publications or not(operating) or not(named) or not(exact))
    implies not(insightBatch(sizeOfBatch, publications, operating, named, exact))
```

### Require provider confirmation for Page Reel insight imports

Only a provider-confirmed Page Reel that was not locally attested can import
insights.

Its video ID comes from the exact verified receipt, and a locally attested
Reel refuses both preview and commit.

```quint
pure def pageReelInsightImport(providerConfirmed: bool, locallyAttested: bool): bool =
  providerConfirmed and not(locallyAttested)

pure def lawPageReelLocalProofCannotImport(providerConfirmed: bool, locallyAttested: bool): bool =
  not(pageReelInsightImport(providerConfirmed, true)) and
  not(pageReelInsightImport(false, locallyAttested)) and pageReelInsightImport(true, false)
```

### Preserve video and rights when adding sound

Mix 1 to 8 licensed tracks that fit the video. A video with sound needs an
explicit request to replace it, and a silent video cannot request one.

```quint
pure def mixAllowed(licensed: bool, tracks: int, hasAudio: bool, replaceAudio: bool, fits: bool): bool =
  licensed and tracks > 0 and tracks <= 8 and hasAudio == replaceAudio and fits

pure def lawNoUnlicensedMix(tracks: int, hasAudio: bool, replaceAudio: bool, fits: bool): bool =
  not(mixAllowed(false, tracks, hasAudio, replaceAudio, fits))
```

### Compare observed video rates under matching conditions

Rank creatives only with at least two videos, a known rate with a positive
base for every copy, and observations from the same window.

Compare completions per view or clicks per impression within one campaign,
channel, account and audience, with matching placement for paid copies. The
window is the same UTC date and the same whole hours since confirmation.
Ties are shown together, and no difference is credited to the creative.

```quint
pure def creativeComparable(variants: int, copies: int, paired: int, smallestBase: int, sameWindow: bool): bool =
  variants >= 2 and copies >= variants and paired == copies and smallestBase > 0 and sameWindow

pure def lawNoCreativeRankAcrossGaps(variants: int, copies: int, paired: int, smallestBase: int, sameWindow: bool): bool =
  (paired < copies or smallestBase <= 0) implies not(creativeComparable(variants, copies, paired, smallestBase, sameWindow))
```

### Review sourced script excerpts before creating editable cuts

A video brief needs an operating product, the current brief revision,
sourced excerpts, and 1 to 12 cuts, one per hook. Writing files needs a
reviewer's approval of the exact preview.

Each factual line must match a cited fact on the product host from the last
thirty days. Private material, a declined task or a pause stops the review.
Rendering, rights, spending and publication stay separate.

```quint
pure def videoBriefAllowed(operating: bool, currentRevision: bool, sourced: bool, cuts: int, hooks: int,
  writing: bool, reviewed: bool, exact: bool): bool =
  operating and currentRevision and sourced and cuts > 0 and cuts <= 12 and cuts == hooks
    and (not(writing) or (reviewed and exact))

pure def lawOnlyReviewedVideoBriefWrites(operating: bool, currentRevision: bool, sourced: bool, cuts: int,
  hooks: int, reviewed: bool, exact: bool): bool =
  videoBriefAllowed(operating, currentRevision, sourced, cuts, hooks, true, reviewed, exact) implies
    (operating and currentRevision and sourced and cuts > 0 and cuts <= 12 and cuts == hooks and reviewed and exact)
```

### Assemble a silent reel from original product shots

A reel has 1 to 8 licensed shots that fit and lasts a whole number of
seconds from 1 to 60. Each shot lasts at most 60 seconds, trims only video,
and fades in and out by at most half a second each, leaving time outside the
fades. The first shot does not fade in.

```quint
pure def montageWindow(first: bool, video: bool, trimMs: int, durationMs: int, fadeInMs: int, fadeOutMs: int): bool =
  trimMs >= 0 and (video or trimMs == 0) and durationMs <= 60000
    and (not(first) or fadeInMs == 0) and fadeInMs >= 0 and fadeInMs <= 500
    and fadeOutMs >= 0 and fadeOutMs <= 500 and fadeInMs + fadeOutMs < durationMs

pure def montageAllowed(licensed: bool, shots: int, fits: bool, lengthMs: int, seconds: int): bool =
  licensed and shots > 0 and shots <= 8 and fits and seconds >= 1 and seconds <= 60
    and lengthMs == seconds * 1000

pure def lawEachShotHasSoloTime(first: bool, video: bool, trimMs: int, durationMs: int, fadeInMs: int, fadeOutMs: int): bool =
  montageWindow(first, video, trimMs, durationMs, fadeInMs, fadeOutMs) implies
    (durationMs - fadeInMs - fadeOutMs > 0 and (video or trimMs == 0))

pure def lawOnlyBoundedOriginalReels(licensed: bool, shots: int, fits: bool, lengthMs: int, seconds: int): bool =
  montageAllowed(licensed, shots, fits, lengthMs, seconds) implies
    (licensed and fits and shots > 0 and shots <= 8 and lengthMs >= 1000 and lengthMs <= 60000)
```

### Bind production to reviewed originals and a fresh edit

Production needs an operating product, the current revision and media that
fits the edit. Rendering needs a reviewer's approval of the exact preview.

Each original shot and audio file is hashed with its rights, and a preview
writes nothing. The rendered MP4 is registered with its manifest and leaves
safety and QA unapproved; production never authorizes spending or
publication.

```quint
pure def productionAllowed(operating: bool, currentRevision: bool, fits: bool,
  writing: bool, reviewed: bool, exact: bool): bool =
  operating and currentRevision and fits and (not(writing) or (reviewed and exact))

pure def lawFreshReviewedProduction(operating: bool, currentRevision: bool, fits: bool,
  reviewed: bool, exact: bool): bool =
  productionAllowed(operating, currentRevision, fits, true, reviewed, exact) implies
    (operating and currentRevision and fits and reviewed and exact)
```

### Show a recent video observation for each measured channel

Each channel shows its latest measured observation of a confirmed video,
taken between confirmation and the snapshot.

Unknown counters stay distinct from zero. Views are never pooled or ranked
across channels, nor replaced by impressions.

```quint
pure def videoHighlight(confirmed: bool, video: bool, measured: bool, verifiedAt: int, observed: int, asOf: int, previous: int): bool =
  confirmed and video and measured and verifiedAt > 0 and observed >= verifiedAt and observed <= asOf and observed >= previous

pure def lawVideoHighlightNeedsObservation(confirmed: bool, video: bool, measured: bool, verifiedAt: int, observed: int, asOf: int, previous: int): bool =
  videoHighlight(confirmed, video, measured, verifiedAt, observed, asOf, previous) implies
    (confirmed and video and measured and observed >= verifiedAt and observed <= asOf and observed >= previous)
```

## Story: Publish social posts

> As a social account owner, I want to publish reviewed assets at the
> scheduled time using an authorized provider and track the returned post.

### A schedule never grants approval

A post publishes only when it is approved, authorized, healthy, due and not
paused.

A draft, processing status or upload is not a published post, and an
unconfirmed outcome is reconciled without a second send. A rehearsal never
makes a private upload public.

```quint
pure def publishable(approved: bool, authorized: bool, healthy: bool, due: int, now: int, paused: bool): bool =
  approved and authorized and healthy and due >= 0 and due <= now and not(paused)

pure def lawFuturePostCannotPublish(due: int, now: int): bool =
  (due > now) implies not(publishable(true, true, true, due, now, false))
```

### Respect the member's control of professional posts

Every release needs the exact previewed copy. Outside simulation, a member's
professional post is shared only interactively by its author and never on a
schedule.

```quint
pure def memberRelease(simulated: bool, professional: bool, scheduled: bool, interactive: bool, exact: bool): bool =
  exact and (simulated or not(professional) or (interactive and not(scheduled)))

pure def lawProtectProfessionalMember(scheduled: bool, exact: bool): bool =
  not(memberRelease(false, true, scheduled, false, exact))
```

### Choose one original image Pin

A Pin needs an original image, a board, a destination link, a title of 1 to
100 characters, alternative text of 1 to 500 and a description of 1 to 800.

Each Pin, scheduled or not, needs the owner's approval of one fresh,
owner-created image with its rights and checksum, and the product's exact
HTTPS page. Publication is confirmed only by reading back the same Pin, and
a lost result is never retried.

```quint
pure def pinEligible(original: bool, image: bool, board: bool, destination: bool,
  titleLength: int, altLength: int, descriptionLength: int): bool =
  original and image and board and destination and
  titleLength > 0 and titleLength <= 100 and altLength > 0 and altLength <= 500 and
  descriptionLength > 0 and descriptionLength <= 800

pure def lawPinRequiresOriginal(image: bool, board: bool, destination: bool,
  titleLength: int, altLength: int, descriptionLength: int): bool =
  not(pinEligible(false, image, board, destination, titleLength, altLength, descriptionLength))
```

### Prepare a release around one reviewed video

A release has 1 to 9 posts, one per channel with its own caption, and at
least one video but no more videos than posts. It needs review of the exact
preview.

```quint
pure def releaseReady(posts: int, channels: int, captions: int, videos: int, reviewed: bool, exact: bool): bool =
  posts > 0 and posts <= 9 and posts == channels and posts == captions and videos > 0 and videos <= posts and reviewed and exact

pure def lawNoUnreviewedRelease(posts: int, channels: int, captions: int, videos: int, exact: bool): bool =
  not(releaseReady(posts, channels, captions, videos, false, exact))

pure def lawNoDuplicateDestination(posts: int, channels: int, captions: int, videos: int): bool =
  (channels != posts) implies not(releaseReady(posts, channels, captions, videos, true, true))
```

### Dispatch only reviewed publications from a schedule

A scheduled run releases only the exact, authorized posts it names, and
never spends money.

A late run skips future work and leaves unconfirmed deliveries for
reconciliation. Media must resolve to the reviewed bytes on the configured
origin.

```quint
pure def selectedPost(post: bool, scheduled: bool, authorized: bool, exact: bool, cost: int): bool =
  post and scheduled and authorized and exact and cost == 0

pure def lawSchedulerCannotSpend(post: bool, scheduled: bool, authorized: bool, exact: bool, cost: int): bool =
  (cost > 0) implies not(selectedPost(post, scheduled, authorized, exact, cost))
```

### Respond once to a verified comment on a confirmed publication

Reply once to a fresh comment on a confirmed publication, only after a
complete inbox read, where replies are allowed and the author is not
suppressed.

```quint
pure def communityEligible(confirmed: bool, complete: bool, freshComment: bool, canReply: bool, suppressed: bool, used: bool): bool =
  confirmed and complete and freshComment and canReply and not(suppressed) and not(used)

pure def lawCommunityNeverRetries(confirmed: bool, complete: bool, freshComment: bool, canReply: bool, suppressed: bool): bool =
  not(communityEligible(confirmed, complete, freshComment, canReply, suppressed, true))
```

### Triage owner exports without dispatching a response

Triage only the owner's confirmed post, published in one attempt with a
provider receipt, from a complete export.

An imported comment is new, a conflict, a duplicate, stale when older than
what was seen, or an edit; a different revision at the same time is a
conflict. Its status is its resolution, else suppressed, conflict, held,
unavailable when automated or already answered, or pending. Only a pending
item can be resolved, or a conflict dismissed, once, at a time after it was
observed and not in the future.

```quint
pure def triagePost(d: Dispatch, owned: bool, provider: bool, partial: bool): bool =
  d.phase == Confirmed and d.attempts == 1 and owned and provider and not(partial)

pure def triageRevision(existsBefore: bool, conflict: bool, identical: bool, priorEdit: int, incoming: int,
    priorRead: int, observed: int): str =
  if (not(existsBefore)) "new"
  else if (conflict) "conflict"
  else if (identical) "duplicate"
  else if (incoming < priorEdit or observed < priorRead) "stale"
  else if (incoming == priorEdit or observed == priorRead) "conflict"
  else "edit"

pure def triageStatus(resolution: str, conflict: bool, blocked: bool, held: bool, human: bool, unanswered: bool): str =
  if (resolution != "") resolution
  else if (blocked) "suppressed"
  else if (conflict) "conflict"
  else if (held) "held"
  else if (not(human) or not(unanswered)) "unavailable"
  else "pending"

pure def triageResolution(status: str, held: bool, resolved: bool, observed: int, occurred: int, now: int, dismissal: bool): bool =
  not(held) and not(resolved) and observed <= occurred and occurred <= now and
    (status == "pending" or (status == "conflict" and dismissal))

pure def lawConflictingCommentsCannotBeAnswered(observed: int, occurred: int, now: int): bool =
  not(triageResolution("conflict", false, false, observed, occurred, now, false))

pure def lawTriageRequiresPublication(d: Dispatch, owned: bool, provider: bool, partial: bool): bool =
  triagePost(d, owned, provider, partial) implies (owned and provider and not(partial) and d.phase == Confirmed)

pure def lawOlderCommentsNeverReplace(priorEdit: int, incoming: int, priorRead: int, observed: int): bool =
  (incoming <= priorEdit or observed <= priorRead) implies
    (triageRevision(true, false, false, priorEdit, incoming, priorRead, observed) != "edit")

pure def lawBlockedCommentsCannotInviteAResponse(conflict: bool, held: bool, human: bool, unanswered: bool): bool =
  triageStatus("", conflict, true, held, human, unanswered) != "pending"

pure def lawAnsweredCommentsRemainClosed(conflict: bool, blocked: bool, held: bool): bool =
  triageStatus("responded", conflict, blocked, held, true, true) == "responded"
```

### Verify a single original video on X

An X video is an original, reviewed MP4 for a public post. It is attached
once, after processing, from the exact upload on the current account.

A live release also needs the user's grant and X video opt-in. The post is
confirmed only when a fresh read matches the author, caption, time window
and sole video. An upload or failed processing is never a post, and an
uncertain creation is reconciled before anything else.

```quint
pure def xVideoEligible(original: bool, mp4: bool, publicPost: bool, reviewed: bool): bool =
  original and mp4 and publicPost and reviewed
pure def xVideoReady(processed: bool, exactUpload: bool, currentAccount: bool, attempted: bool): bool =
  processed and exactUpload and currentAccount and not(attempted)

pure def lawOnlyOriginalXVideo(mp4: bool, publicPost: bool, reviewed: bool): bool =
  not(xVideoEligible(false, mp4, publicPost, reviewed))

pure def lawNoXCreationReplay(processed: bool, exactUpload: bool, currentAccount: bool): bool =
  not(xVideoReady(processed, exactUpload, currentAccount, true))
```

### Recover a publication with independent evidence

An unresolved publication settles only on an exact provider readback from
YouTube, TikTok, Threads, Pinterest or LinkedIn, of an original X video, or
of an Instagram Reel or photo. Counters alone confirm nothing. A recovery
candidate needs a supplied media ID that matches any known one; an upload
alone is not proof.

Intent is recorded just before the publish request. Recovering an
unacknowledged post needs the action ID, unchanged fingerprint, provider
post ID and reviewer. An owner's attestation of a re-uploaded X file is
recorded as human-attested, never as provider proof.

```quint
pure def socialRecoveryProof(network: str, originalVideo: bool, reel: bool, photo: bool): bool =
  network == "youtube" or network == "tiktok" or network == "threads" or
  network == "pinterest" or network == "linkedin" or
  (network == "x" and originalVideo) or (network == "instagram" and (reel or photo))

pure def lawSocialCountersCannotConfirm(network: str, reel: bool, photo: bool): bool =
  (network == "x" or network == "facebook" or network == "mastodon" or network == "bluesky") implies
    not(socialRecoveryProof(network, false, reel, photo))

pure def lawInstagramNeedsMediaReadback(originalVideo: bool): bool =
  not(socialRecoveryProof("instagram", originalVideo, false, false))

pure def candidateMatches(uploadOnly: bool, knownMedia: str, suppliedMedia: str): bool =
  not(uploadOnly) and suppliedMedia != "" and (knownMedia == "" or knownMedia == suppliedMedia)

pure def lawUploadIsNotProof(knownMedia: str, suppliedMedia: str): bool =
  not(candidateMatches(true, knownMedia, suppliedMedia))

pure def lawCannotSwitchPublication(knownMedia: str, suppliedMedia: str): bool =
  (knownMedia != "" and knownMedia != suppliedMedia) implies
    not(candidateMatches(false, knownMedia, suppliedMedia))
```

### Verify YouTube uploads and TikTok creator inbox publications

Checkpoint the exact request: TikTok at upload, YouTube at candidate. A
YouTube candidate is uploaded or processed on the same channel. A receipt
arriving after the deadline keeps its single attempt. A publication time
falls between one minute before submission and one minute after now.

YouTube is published when processed with the requested public or unlisted
visibility, never private, and the exact video, channel, request and time.
TikTok is published when complete with exactly one public ID.

```quint
pure def youtubeCandidate(status: str, sameOwner: bool): bool =
  sameOwner and (status == "uploaded" or status == "processed")

pure def lateCreatorReceipt(started: bool, deadline: int, now: int, uncertain: bool,
  released: bool, attempts: int): bool =
  started and deadline > 0 and deadline <= now and uncertain and released and attempts == 1

pure def creatorCheckpoint(channel: str, stage: str, exact: bool): bool =
  exact and ((channel == "youtube" and stage == "candidate") or
    (channel == "tiktok" and stage == "upload"))

pure def creatorTime(submitted: int, published: int, now: int): bool =
  submitted > 0 and published > 0 and submitted <= now + 60000 and
  published >= submitted - 60000 and published <= now + 60000

pure def youtubePublished(status: str, requested: str, observed: str,
  exactVideo: bool, exactOwner: bool, exactRequest: bool, timely: bool): bool =
  status == "processed" and (requested == "public" or requested == "unlisted") and
  observed == requested and exactVideo and exactOwner and exactRequest and timely

pure def tiktokPublished(status: str, publicIds: int): bool =
  status == "PUBLISH_COMPLETE" and publicIds == 1

pure def lawYouTubeCandidateNeedsOwner(status: str): bool =
  not(youtubeCandidate(status, false))

pure def lawLateCreatorReceiptKeepsOneAttempt(started: bool, deadline: int, now: int,
  uncertain: bool, released: bool, attempts: int): bool =
  lateCreatorReceipt(started, deadline, now, uncertain, released, attempts) implies
    (started and deadline <= now and uncertain and released and attempts == 1)

pure def lawCreatorRequiresOriginalCheckpoint(channel: str, stage: str): bool =
  not(creatorCheckpoint(channel, stage, false))

pure def lawCreatorRolesStaySeparate(exact: bool): bool =
  not(creatorCheckpoint("youtube", "upload", exact)) and
  not(creatorCheckpoint("tiktok", "candidate", exact))

pure def lawCreatorTimeBound(submitted: int, published: int, now: int): bool =
  creatorTime(submitted, published, now) implies
    (published >= submitted - 60000 and published <= now + 60000)

pure def lawYouTubePrivateNeverPublishes(status: str, observed: str): bool =
  not(youtubePublished(status, "private", observed, true, true, true, true))

pure def lawYouTubeNeedsExactReadback(status: str, requested: str, observed: str,
  exactVideo: bool, exactOwner: bool, exactRequest: bool, timely: bool): bool =
  youtubePublished(status, requested, observed, exactVideo, exactOwner, exactRequest, timely) implies
    (status == "processed" and requested == observed and observed != "private" and
      exactVideo and exactOwner and exactRequest and timely)

pure def lawTikTokNeedsSinglePublicPost(status: str, publicIds: int): bool =
  tiktokPublished(status, publicIds) implies (status == "PUBLISH_COMPLETE" and publicIds == 1)
```

### Publish one original Facebook Page Reel and verify its lifetime plays

A Page Reel is an original, reviewed public MP4 with rights. With opt-in,
approval and the exact claim it makes three writes in order, each once:
start, upload, finish.

It is confirmed by an acknowledged finish, a read of the exact video showing
it ready and published, and its Reel insight. It must be created between one
minute before and 24 hours after submission, and not after now plus one
minute. Plays are sampled only after confirmation, each sample newer than
the last, and zero counts.

```quint
pure def pageReelEligible(original: bool, mp4: bool, publicPost: bool, rights: bool, reviewed: bool): bool =
  original and mp4 and publicPost and rights and reviewed

pure def pageReelWrite(prior: str, requested: str, optedIn: bool, approved: bool, exactClaim: bool): bool =
  optedIn and approved and exactClaim and (
    (prior == "reserved" and requested == "starting") or
    (prior == "started" and requested == "uploading") or
    (prior == "uploaded" and requested == "finishing")
  )

pure def pageReelTime(submitted: int, created: int, now: int): bool =
  submitted > 0 and created > 0 and submitted <= now + 60000 and
  created >= submitted - 60000 and created <= submitted + 86400000 and created <= now + 60000

pure def pageReelPublished(videoStatus: str, publishingPhase: str, publishStatus: str): bool =
  videoStatus == "ready" and publishingPhase == "complete" and publishStatus == "published"

pure def pageReelConfirmed(acknowledged: bool, exactVideo: bool, published: bool, reelInsight: bool): bool =
  acknowledged and exactVideo and published and reelInsight

pure def pageReelSample(confirmed: bool, prior: int, observed: int, plays: int): bool =
  confirmed and observed > prior and plays >= 0 and plays <= 9007199254740991

pure def lawPageReelNeedsOriginalAndReview(original: bool, mp4: bool, publicPost: bool, rights: bool, reviewed: bool): bool =
  pageReelEligible(original, mp4, publicPost, rights, reviewed) implies (original and rights and reviewed)

pure def lawPageReelOnlyOnApproval(prior: str, requested: str, optedIn: bool, approved: bool, exactClaim: bool): bool =
  pageReelWrite(prior, requested, optedIn, approved, exactClaim) implies (optedIn and approved and exactClaim)

pure def lawPageReelNeverReissues(requested: str): bool =
  not(pageReelWrite("starting", requested, true, true, true)) and
  not(pageReelWrite("uploading", requested, true, true, true)) and
  not(pageReelWrite("finishing", requested, true, true, true)) and
  not(pageReelWrite("acknowledged", requested, true, true, true))

pure def lawPageReelFinishFollowsUpload(prior: str): bool =
  pageReelWrite(prior, "finishing", true, true, true) implies (prior == "uploaded")

pure def lawPageReelTimeBound(submitted: int, created: int, now: int): bool =
  pageReelTime(submitted, created, now) implies
    (created >= submitted - 60000 and created <= submitted + 86400000 and created <= now + 60000)

pure def lawPageReelMissingAckStaysPending(exactVideo: bool, published: bool, reelInsight: bool): bool =
  not(pageReelConfirmed(false, exactVideo, published, reelInsight))

pure def lawPageReelNeedsExplicitPublication(phase: str, status: str): bool =
  pageReelPublished("ready", phase, status) implies (phase == "complete" and status == "published")

pure def lawPageReelReadyIsInsufficient(acknowledged: bool, exactVideo: bool, reelInsight: bool): bool =
  not(pageReelConfirmed(acknowledged, exactVideo, false, reelInsight))

pure def lawPageReelRequiresSpecificEvidence(acknowledged: bool, published: bool): bool =
  not(pageReelConfirmed(acknowledged, true, published, false)) and
  not(pageReelConfirmed(acknowledged, false, published, true))

pure def lawPageReelCountsOnlyAfterConfirmation(prior: int, observed: int, plays: int): bool =
  not(pageReelSample(false, prior, observed, plays))

pure def lawPageReelAcceptsObservedZero(prior: int, observed: int): bool =
  (observed > prior) implies pageReelSample(true, prior, observed, 0)
```

### Resolve a missing Page Reel acknowledgement without replay

An uncertain or taken-over Page Reel keeps its checkpoint receipt. A
published Reel cannot be cancelled, and the same Page, file and caption are
not published again. A Reel identity is used once.

An operator may attest a lost finish only for an uncertain, finishing,
exactly matched, published Reel that is not held or resolved. That
attestation is local, never provider confirmation. On an authenticated
request, a 401, a provider challenge or a 403 outside insights is an account
challenge.

```quint
pure def pageReelPendingReceipt(decisionCode: str, checkpoint: str): str =
  if (decisionCode == "uncertain" or decisionCode == "takeover") checkpoint else ""

pure def pageReelDispositionAllowed(decisionCode: str, published: bool): bool =
  decisionCode != "cancelled" or not(published)

pure def pageReelDuplicate(published: bool, samePage: bool, sameFile: bool, sameCaption: bool): bool =
  published and samePage and sameFile and sameCaption

pure def pageReelAttributionAllowed(reel: bool, reelReceipt: bool, taken: bool): bool =
  (reel or not(reelReceipt)) and not(taken)

pure def pageReelCanAttest(uncertain: bool, stage: str, exact: bool, published: bool,
  held: bool, resolved: bool, eligible: bool, reviewed: bool): bool =
  uncertain and stage == "finishing" and exact and published and not(held) and
    not(resolved) and eligible and reviewed

pure def pageReelChallenge(authenticated: bool, status: int, insights: bool, challenged: bool): bool =
  authenticated and (status == 401 or challenged or (status == 403 and not(insights)))

pure def lawPageReelNeverDropsPending(decisionCode: str, checkpoint: str): bool =
  (decisionCode == "uncertain" or decisionCode == "takeover") implies
    (pageReelPendingReceipt(decisionCode, checkpoint) == checkpoint)

pure def lawPageReelPublishedCannotBeCancelled(decisionCode: str): bool =
  pageReelDispositionAllowed(decisionCode, true) implies decisionCode != "cancelled"

pure def lawPageReelBlocksPublishedCopy(published: bool): bool =
  published implies pageReelDuplicate(published, true, true, true)

pure def lawPageReelIdentityUsedOnce(reel: bool, reelReceipt: bool): bool =
  not(pageReelAttributionAllowed(reel, reelReceipt, true))

pure def lawPageReelAttestationIsLocal(uncertain: bool, stage: str, exact: bool, published: bool,
  held: bool, resolved: bool, eligible: bool, reviewed: bool): bool =
  pageReelCanAttest(uncertain, stage, exact, published, held, resolved, eligible, reviewed) implies
    (not(pageReelConfirmed(stage == "acknowledged", exact, published, true)) and
      uncertain and stage == "finishing" and exact and published and not(held) and not(resolved) and
      eligible and reviewed)

pure def lawPageReelChallengeSurvivesReadback(insights: bool, status: int): bool =
  pageReelChallenge(true, 401, insights, false) and pageReelChallenge(true, status, insights, true)

pure def lawPageReelInsightDenialNeedsChallenge(challenged: bool): bool =
  pageReelChallenge(true, 403, true, challenged) == challenged

pure def lawPageReelHealthIsNotAuthority(status: int, challenged: bool): bool =
  not(pageReelChallenge(false, status, false, challenged))
```

### Bound each Page Reel request and distinguish missing proof from conflicting identity

Each request may take 30 seconds live or 5 seconds locally, plus 1 ms per
started 64 bytes live or 1,024 bytes locally of an upload up to 16 MiB. It
never takes more than the flight's remaining time less 5 seconds, and
nothing if that is gone. A transfer counts only when the reported phases are
complete and at most one byte count is reported, equal to the file size.

A different video, Page, caption or digest, or a changed time, is a
conflict. A match needs the same video and Page, a complete transfer and a
published state within the window. A live read needs the exact caption and
no digests; a local read needs the media digest and either the caption or
its digest. Anything else waits.

```quint
pure def pageReelCallMs(local: bool, uploadBytes: int): int =
  if (uploadBytes < 0 or uploadBytes > 16777216) 0
  else if (local) 5000 + (uploadBytes + 1023) / 1024
  else 30000 + (uploadBytes + 63) / 64

pure def pageReelFlightMs(budget: int, remaining: int): int =
  if (budget <= 0 or remaining <= 5000) 0
  else if (budget > remaining - 5000) remaining - 5000
  else budget

pure def pageReelTransfer(upload: str, processing: str, reported: int, alternate: int, fileBytes: int): bool =
  (upload == "" or upload == "complete") and (processing == "" or processing == "complete") and
  ((reported == -1 and alternate == -1) or
    (upload == "complete" and ((reported == fileBytes and alternate == -1) or
      (reported == -1 and alternate == fileBytes))))

pure def pageReelReadback(local: bool, video: str, owner: str, caption: str, copyHash: str,
  mediaHash: str, changedTime: bool, within: bool, transfer: bool, published: bool): str =
  if (video == "different" or owner == "different" or caption == "different" or
      copyHash == "different" or mediaHash == "different" or changedTime) "conflict"
  else if (video == "same" and owner == "same" and within and transfer and published and
      ((caption == "same" and copyHash == "missing") or
        (local and caption == "missing" and copyHash == "same")) and
      ((local and mediaHash == "same") or (not(local) and mediaHash == "missing"))) "matched"
  else "waiting"

pure def lawPageReelBudgetsFitFlight(fileBytes: int): bool =
  (fileBytes >= 24 and fileBytes <= 16777216) implies
    (pageReelCallMs(false, fileBytes) > 30000 and
      8 * pageReelCallMs(false, 0) + pageReelCallMs(false, fileBytes) + 5000 <= 600000 and
      pageReelCallMs(true, fileBytes) > 5000 and
      8 * pageReelCallMs(true, 0) + pageReelCallMs(true, fileBytes) + 5000 <= 600000)

pure def lawPageReelCallCannotExtendFlight(budget: int, remaining: int): bool =
  pageReelFlightMs(budget, remaining) == 0 or
    (pageReelFlightMs(budget, remaining) > 0 and pageReelFlightMs(budget, remaining) <= budget and
      pageReelFlightMs(budget, remaining) + 5000 <= remaining)

pure def lawPageReelFlightKeepsAvailableBudget(budget: int, remaining: int): bool =
  (budget > 0 and remaining > 5000) implies
    (pageReelFlightMs(budget, remaining) > 0 and
      (pageReelFlightMs(budget, remaining) == budget or pageReelFlightMs(budget, remaining) == remaining - 5000))

pure def lawPageReelNoPartialTransfer(upload: str, processing: str, reported: int, alternate: int, fileBytes: int): bool =
  pageReelTransfer(upload, processing, reported, alternate, fileBytes) implies
    ((reported == -1 or reported == fileBytes) and (alternate == -1 or alternate == fileBytes) and
      (reported == -1 or alternate == -1) and (upload == "" or upload == "complete") and
      (processing == "" or processing == "complete"))

pure def lawPageReelOnlyIdentityConflicts(local: bool, video: str, owner: str, caption: str, copyHash: str,
  mediaHash: str, changedTime: bool, within: bool, transfer: bool, published: bool): bool =
  (pageReelReadback(local, video, owner, caption, copyHash, mediaHash, changedTime, within, transfer, published) == "conflict") ==
    (video == "different" or owner == "different" or caption == "different" or
      copyHash == "different" or mediaHash == "different" or changedTime)

pure def lawPageReelMissingCaptionWaits(local: bool, within: bool, transfer: bool, published: bool): bool =
  pageReelReadback(local, "same", "same", "missing", "missing", "missing", false, within, transfer, published) == "waiting" and
  pageReelReadback(true, "same", "same", "missing", "missing", "same", false, within, transfer, published) == "waiting"

pure def lawPageReelMatchNeedsFullProof(local: bool, video: str, owner: str, caption: str, copyHash: str,
  mediaHash: str, changedTime: bool, within: bool, transfer: bool, published: bool): bool =
  (pageReelReadback(local, video, owner, caption, copyHash, mediaHash, changedTime, within, transfer, published) == "matched") implies
    (video == "same" and owner == "same" and not(changedTime) and within and transfer and published and
      ((caption == "same" and copyHash == "missing") or (local and caption == "missing" and copyHash == "same")) and
      ((local and mediaHash == "same") or (not(local) and mediaHash == "missing")))

pure def lawPageReelExactReadMatches(local: bool): bool =
  pageReelReadback(false, "same", "same", "same", "missing", "missing", false, true, true, true) == "matched" and
  pageReelReadback(true, "same", "same", "missing", "same", "same", false, true, true, true) == "matched" and
  pageReelReadback(local, "same", "same", "different", "missing", "missing", false, true, false, false) == "conflict"
```

## Story: Prepare campaign drafts

> As an operator, I want to inspect a sourced template and the selected
> audience before any outreach draft is created.

### Verify sources before preparing a bounded audience

A source counts when observed, supplied or attested and not failed; outside
simulation only a read page counts as observed. Each draft must fit the
requested size and the product and account caps. A campaign mail footer
needs email consent scoped to this campaign.

```quint
pure def campaignMailFooter(email: bool, consent: bool, matched: bool): bool =
  email and consent and matched

pure def lawCampaignFooterNeedsScope(email: bool, consent: bool): bool =
  not(campaignMailFooter(email, consent, false))

pure def observedOrigin(simulated: bool, origin: str): bool = simulated or origin == "page"

pure def lawDocumentIsNotAPublicRead(simulated: bool): bool =
  observedOrigin(simulated, "document") == simulated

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

### Replace only a cancelled, undelivered draft

A predecessor qualifies when it is cancelled with no attempts, untouched by
delivery, reviewed, in scope and intact. A replacement is a single draft
linked to exactly that predecessor with its exact fingerprint.

It keeps the same product, campaign, sender, channel and contact and a
current sourced template. Any other action for that contact in the campaign
blocks it, and the replacement needs a fresh preview and its own approval.

```quint
pure def campaignPredecessor(cancelled: bool, attempts: int, untouched: bool, reviewed: bool,
    scoped: bool, intact: bool): bool =
  cancelled and attempts == 0 and untouched and reviewed and scoped and intact

pure def campaignReplacement(single: bool, previous: int, linked: int, exact: bool): bool =
  single and previous > 0 and previous == linked and exact

pure def lawNoCampaignRetryAfterAttempt(attempts: int, untouched: bool, reviewed: bool,
    scoped: bool, intact: bool): bool =
  attempts > 0 implies not(campaignPredecessor(true, attempts, untouched, reviewed, scoped, intact))

pure def lawReviewBeforeReplacement(untouched: bool, scoped: bool, intact: bool): bool =
  not(campaignPredecessor(true, 0, untouched, false, scoped, intact))

pure def lawNoCampaignFork(single: bool, previous: int, linked: int, exact: bool): bool =
  previous > linked implies not(campaignReplacement(single, previous, linked, exact))
```

### Rehearse one sale through an opt-out

In a simulation, one verified, reviewed draft is sent once and confirmed,
earns one positive reply, one meeting and one sale, wins the deal and then
honors STOP.

It runs on a new simulated ledger with fictional data and local providers.
Success is reported only after reopening the same ledger, and the figures
prove no real demand, revenue or permission.

```quint
pure def launchDemonstrated(simulated: bool, verified: bool, reviewed: bool, drafts: int, attempts: int,
    confirmed: bool, positives: int, meetings: int, sales: int, won: bool, stopped: bool): bool =
  simulated and verified and reviewed and drafts == 1 and attempts == 1 and confirmed and
    positives == 1 and meetings == 1 and sales == 1 and won and stopped

pure def lawLaunchRequiresOneReviewedRehearsal(simulated: bool, reviewed: bool, attempts: int, stopped: bool): bool =
  launchDemonstrated(simulated, true, reviewed, 1, attempts, true, 1, 1, 1, true, stopped)
    implies (simulated and reviewed and attempts == 1 and stopped)

pure def lawLaunchRequiresOnePaidOutcome(sales: int, won: bool): bool =
  launchDemonstrated(true, true, true, 1, 1, true, 1, 1, sales, won, true) implies (sales == 1 and won)
```

## Story: Find open roles

> As a job seeker, I want to track open roles on a chosen public board
> without treating a failed or partial read as a wave of closures.

### Infer removals only after a complete observation of the same board

A role is removed only when a complete, error-free read of the same board no
longer shows it.

On Lever, advance by the number of public rows received. Only an empty
page establishes exhaustion. Bound each live page to 30 seconds and the
whole paginated read to 90 seconds, 25 pages and 32 MiB. Withhold a
partial result on timeout, a failed final page or an incomplete capture.
Do not issue a second attempt automatically.

```quint
pure def observedRemoval(sameBoard: bool, complete: bool, prior: bool, present: bool, errors: int): bool =
  sameBoard and complete and prior and not(present) and errors == 0

pure def lawNoRemovalOnPartialRead(sameBoard: bool, prior: bool, present: bool, errors: int): bool =
  not(observedRemoval(sameBoard, false, prior, present, errors))
```

### Compare a named board watch only against its last complete reading

An incomplete read holds the watch. A complete read marks each posting
closed or removed, absent, new, seen or changed. A posting matches when it
is fresh, fits the role, workplace, location, contract and skills, and is
not excluded.

A workplace or employment filter matches only an explicit label. A partial
read keeps the previous baseline. A pause or lockdown during a read ends the
attempt and leaves the watch unchanged. A match only proposes an unqualified
opportunity for human review, without judging a person's eligibility.

Keep a supplied application deadline as an absolute UTC timestamp on the
watched posting. A date alone begins at midnight UTC. Record an absent
deadline separately from a legacy reading that did not check one.
A known deadline is exclusive. At or after that instant withhold the
opening on every read, including after reopening the workspace, at
selection, when finishing role review and before preparing, acknowledging
or exporting an application. Check the selected research revision again
before changing it. Show the current deadline with the role. Do not infer
a closure event merely from opening an old report. Require a fresh board
observation for a legacy reading without this check.

```quint
pure def vacancyOpen(checked: bool, timed: bool, deadline: int, nowAt: int): bool =
  checked and (not(timed) or nowAt < deadline)

pure def lawVacancyDeadlineIsExclusive(checked: bool, deadline: int, nowAt: int): bool =
  nowAt >= deadline implies not(vacancyOpen(checked, true, deadline, nowAt))

pure def lawUncheckedDeadlineNeedsRefresh(timed: bool, deadline: int, nowAt: int): bool =
  not(vacancyOpen(false, timed, deadline, nowAt))

pure def watchChange(complete: bool, prior: bool, present: bool, closed: bool, same: bool): str =
  if (not(complete)) "held"
  else if (observedRemoval(true, complete, prior, present, 0)) (if (closed) "closed" else "removed")
  else if (not(present)) "absent"
  else if (not(prior)) "new"
  else if (same) "seen" else "changed"

pure def watchMatch(fresh: bool, role: bool, place: bool, location: bool, contract: bool, skills: bool, excluded: bool): bool =
  fresh and role and place and location and contract and skills and not(excluded)

pure def lawWatchNeedsExplicitTerms(place: bool, contract: bool): bool =
  watchMatch(true, true, place, true, contract, true, false) implies (place and contract)

pure def lawIncompleteWatchHolds(prior: bool, present: bool, closed: bool, same: bool): bool =
  watchChange(false, prior, present, closed, same) == "held"
```

### Compare watched openings against a job seeker's preferences

Role review is for an operating job search with safe input. A board is held
if incomplete, stale if not current, and superseded if a newer reading
exists; otherwise it is current. A preference is matched only by a certain
quote, unmet by contrary text, and otherwise unknown.

A posting is shown only from a current board, once, safely and with a
matching title: as a suggestion without gaps, otherwise for review. The
applicant chooses exactly one described posting.

```quint
pure def roleReviewAllowed(motion: str, operating: bool, safe: bool): bool =
  motion == "job" and operating and safe

pure def roleReviewBoard(complete: bool, boardCurrent: bool, latest: bool): str =
  if (not(complete)) "held"
  else if (not(boardCurrent)) "stale"
  else if (not(latest)) "superseded"
  else "current"

pure def roleReviewFinding(quoted: bool, contrary: bool, uncertain: bool): str =
  if (not(quoted) or uncertain) "unknown"
  else if (contrary) "unmet" else "matched"

pure def lawUncertainRoleTextCannotMatch(quoted: bool, contrary: bool): bool =
  roleReviewFinding(quoted, contrary, true) == "unknown"

pure def roleReviewResult(boardCurrent: bool, unique: bool, safe: bool, title: bool, gaps: int): str =
  if (not(boardCurrent and unique and safe and title)) "omit"
  else if (gaps == 0) "suggestion" else "review"

pure def roleReviewChoice(matches: int, described: bool): bool =
  matches == 1 and described

pure def lawRoleReviewOnlyForSeekers(motion: str, operating: bool, safe: bool): bool =
  roleReviewAllowed(motion, operating, safe) implies (motion == "job" and operating and safe)

pure def lawRoleReviewHoldsOldBoards(complete: bool, boardCurrent: bool, latest: bool): bool =
  (roleReviewBoard(complete, boardCurrent, latest) == "current") implies (complete and boardCurrent and latest)

pure def lawSupersededBoardCannotSuggest(complete: bool, boardCurrent: bool): bool =
  roleReviewBoard(complete, boardCurrent, false) != "current"

pure def lawRoleReviewNeedsQuote(quoted: bool, contrary: bool, uncertain: bool): bool =
  (roleReviewFinding(quoted, contrary, uncertain) == "matched") implies
    (quoted and not(contrary or uncertain))

pure def lawRoleReviewNeedsEvidence(boardCurrent: bool, unique: bool, safe: bool, title: bool, gaps: int): bool =
  (roleReviewResult(boardCurrent, unique, safe, title, gaps) != "omit") implies
    (boardCurrent and unique and safe and title)

pure def lawRoleReviewSeparatesGaps(gaps: int): bool =
  (gaps > 0) implies (roleReviewResult(true, true, true, true, gaps) == "review")

pure def lawRoleReviewNeedsChoice(matches: int, described: bool): bool =
  roleReviewChoice(matches, described) implies (matches == 1 and described)
```

### Keep the same watched posting private across revisions

A posting passes only if it was checked when exclusions apply and is not
excluded, so redaction cannot undo an exclusion. It stays the same opening
when already linked, or when its ID matches on the same board or on one
without board data.

Exclusions are checked against the full description before any shortening.
An excerpt is at most 600 characters of complete public role sentences from
one description. Title, location and department never prove a skill, and a
possibly negated skill stays unknown. Posting and application links must
pass the public HTTPS check. A new URL, title or employer label never
creates a new opening or moves it between campaigns.

```quint
pure def watchScreen(required: bool, checked: bool, excluded: bool): bool =
  (not(required) or checked) and not(excluded)

pure def watchSameOpening(linked: bool, sameId: bool, sameBoard: bool, unknownBoard: bool): bool =
  linked or (sameId and (sameBoard or unknownBoard))

pure def lawWatchExclusionSurvivesRedaction(required: bool, checked: bool): bool =
  not(watchScreen(required, checked, true))

pure def lawWatchPostingSurvivesMove(linked: bool): bool =
  watchSameOpening(linked, true, true, false)
```

### Prepare a private application from a watched opening

Evidence is a direct or transferable example quoted from the posting and
anchored in approved experience, or a quoted gap that claims no experience.
An application needs one available opening in an operating job search and at
least one example. Export needs the applicant's approval of the exact
preview.

When a public posting URL, application URL or title changes, or a posting
gains an earlier or previously unknown deadline, require the applicant
to name the existing research opportunity explicitly for reconciliation.
Keep the earlier known cutoff when a board omits or extends it.
Require its exact provider, known case-insensitive board, region and
posting identifier, the same product and campaign and a unique current
watch selection. A URL alone cannot prove identity. Keep the existing
opportunity ID, contact, campaign, stage, approved materials and all
qualification history. Do not change an expired, closed, ambiguous,
submitted, interviewed or otherwise pursued opportunity.

Preview the current public posting, changed fields and prior revision
digest. Never expose previous or private links in this review. Bind
the preview to the applicant, approved evidence, brief, watch, revised
public facts and exact saved revision. Only the same applicant's matching
acknowledgement can append one rechecked research qualification. A
replay cannot write again. An ordinary application review remains
read-only. Reconciliation cannot export a packet, grant outreach
permission, submit an application or contact anyone. Always save the
revised research record as unqualified, even if all supporting claims
became verified during preview. Require separate qualification and
prepare a fresh application after reconciling.

```quint
pure def earlierPostingDeadline(hasSaved: bool, savedAt: int, hasNew: bool, observedAt: int): bool =
  hasNew and (not(hasSaved) or observedAt < savedAt)

pure def lawRetainEarlierCutoff(savedAt: int, observedAt: int): bool =
  observedAt >= savedAt implies not(earlierPostingDeadline(true, savedAt, true, observedAt))

pure def lawReviewNewCutoff(observedAt: int): bool =
  earlierPostingDeadline(false, 0, true, observedAt)

pure def postingReconciliation(sameOpening: bool, sameScope: bool, research: bool, pursued: bool, currentProof: bool, changed: bool, reviewed: bool): str =
  if (not(sameOpening and sameScope and research and currentProof and changed) or pursued) "refuse"
  else if (reviewed) "record"
  else "preview"

pure def lawPostingRevisionRequiresReview(sameOpening: bool, sameScope: bool, research: bool, pursued: bool, currentProof: bool, changed: bool, reviewed: bool): bool =
  (postingReconciliation(sameOpening, sameScope, research, pursued, currentProof, changed, reviewed) == "record") implies
    (sameOpening and sameScope and research and not(pursued) and currentProof and changed and reviewed)

pure def lawPursuedPostingCannotMove(reviewed: bool): bool =
  postingReconciliation(true, true, true, true, true, true, reviewed) == "refuse"

pure def applicationEvidence(kind: str, quoted: bool, anchored: bool, approved: bool): bool =
  if (kind == "gap") quoted and not(approved)
  else quoted and (kind == "direct" or kind == "transferable") and anchored and approved

pure def applicationReady(job: bool, operating: bool, matches: int, available: bool, examples: int): bool =
  job and operating and matches == 1 and available and examples > 0

pure def applicationExport(ready: bool, owner: bool, exact: bool): bool =
  ready and owner and exact

pure def lawApplicationNeedsExamples(job: bool, operating: bool, matches: int, available: bool): bool =
  not(applicationReady(job, operating, matches, available, 0))

pure def lawApplicationNeedsReview(ready: bool, owner: bool, exact: bool): bool =
  applicationExport(ready, owner, exact) implies (ready and owner and exact)
```

### Rehearse one job search without applying

In a simulation, the built-in fixtures read three fresh boards, match the
sample posting and show a preview with a single research entry, creating no
activity.

```quint
pure def jobRehearsal(simulated: bool, builtIn: bool, freshBoards: int, matched: bool,
    previewOnly: bool, researchOnly: bool, activity: int): bool =
  simulated and builtIn and freshBoards == 3 and matched and previewOnly and researchOnly and activity == 0

pure def lawJobRehearsalIsPrivate(simulated: bool, builtIn: bool, freshBoards: int, matched: bool,
    previewOnly: bool, researchOnly: bool, activity: int): bool =
  jobRehearsal(simulated, builtIn, freshBoards, matched, previewOnly, researchOnly, activity) implies
    (simulated and builtIn and previewOnly and researchOnly and activity == 0)
```

## Story: Freeze and isolate products

> As an operator, I want a workspace emergency stop and one accountable
> owner for each sending identity, including aliases of the same mailbox.

### A workspace stop overrides every product and agent

Work runs only for an authorized operator with no workspace lockdown or
product pause; resuming a product cannot lift a lockdown.

```quint
pure def operational(locked: bool, paused: bool, authorized: bool): bool =
  authorized and not(locked) and not(paused)

pure def lawGlobalStopOverridesResume(paused: bool, authorized: bool): bool =
  not(operational(true, paused, authorized))
```

### One canonical sender belongs to a single account and product

An enrolled sender may be used only by the same product and identity.
Suppressing a route also suppresses every linked alias.

LinkedIn URNs, handles and profile URLs match by one normalized slug, and
malformed encoding cannot alias a different path. Several products cannot
enroll one provider account or rotate aliases to reset quota. Erasing a
recipient keeps delivery and receipt fingerprints and quota history.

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

A device step runs only for the lease holder before expiry, with a matching
binding, a reading less than 30 seconds old and a device that may dispatch:
online, healthy, within warm-up and with no takeover, lockdown or stop.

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

Only the holder may settle an active attempt. Anyone else needs a review
after its window expires.

```quint
pure def mayReconcile(activeUntil: int, now: int, owns: bool, reviewed: bool): bool =
  owns or (reviewed and activeUntil <= now)

pure def lawActiveAttemptCannotBeCancelled(activeUntil: int, now: int, reviewed: bool): bool =
  (activeUntil > now) implies not(mayReconcile(activeUntil, now, false, reviewed))
```

### Recheck each social write against the current reservation

Each social write needs the exact claim, the current revision, the owning
account, good health and a running workspace. A pending publication is
recovered only once it holds no unexpired reservation.

A workspace stop or a product or account change since the reservation voids
the flight, even after a resume. A provider acknowledgment is only a
candidate, and recovery only reads; a write is never repeated.

```quint
pure def flightReady(claim: bool, currentRevision: bool, owned: bool, healthy: bool, running: bool): bool =
  claim and currentRevision and owned and healthy and running

pure def lawStoppedFlightNeverWrites(claim: bool, currentRevision: bool, owned: bool, healthy: bool): bool =
  not(flightReady(claim, currentRevision, owned, healthy, false))
```

```quint
pure def recoverSocial(pending: bool, reserved: bool, untilAt: int, at: int): bool =
  pending and (not(reserved) or untilAt <= at)

pure def lawActiveSocialClaimHolds(untilAt: int, at: int): bool =
  (untilAt > at) implies not(recoverSocial(true, true, untilAt, at))
```

## Story: Rehearse the plan offline

> As a campaign operator, I want to exercise the launch plan in a
> disposable local box of fictional accounts and providers.

### A fictional account grants access only after the local challenge and consent

A fixture sign-in moves from signed out to challenge, consent and ready by
login, verify and allow. Deny or expiry signs out, and any other step
changes nothing.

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

Commit a fixture once, from a ready, freshly reviewed, allowed input to a
recipient who has not stopped. Only an authorized, unrefunded, positive
charge counts, so a declined checkout charges nothing.

In the offline field exercise, only named fictional records are eligible.
Keep the fixture file fixed. A step may reuse its approval digest, reviewer
alias or the simulated clock. Exercise a rejected premature approval and
premature audit, separate testimony, exact replay, the UTC due reminder and
its closure. Finish with zero sends, revenue and external authorization.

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

