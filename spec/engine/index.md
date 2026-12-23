# Go-to-market engine

One engine serves every motion: a job search, recruiting, product and GPU sales, brand promotion and
fundraising. AutoGTM runs a durable work queue under a motion-neutral campaign policy whose brands, rails,
tiers and caps are data.

## Story: Plan a launch

> As a founder, freelancer, job seeker or brand owner, I want what I offer, my
> markets, audiences, exclusions and evidence to shape the research,
> distribution and measurement work.

### Every launch needs a product, audience, market, goal and channel

A launch is ready once it names a product and an audience and has at least one market, goal and channel.

```quint
pure def launchReady(product: str, audience: str, markets: int, goals: int, channels: int): bool =
  product != "" and audience != "" and markets > 0 and goals > 0 and channels > 0

pure def lawNoChannelNoLaunch(product: str, audience: str, markets: int, goals: int): bool =
  not(launchReady(product, audience, markets, goals, 0))
```

### A project is added whole or not at all

A project is added from its name, public page, offer, audience, goal and markets, with the Gmail address it sends
from if it has one. A project whose sender is refused, such as an address another project already uses, is not
added. Nothing about it is written to the codebase.

```quint
pure def projectAdded(briefReady: bool, newId: bool, withSender: bool, senderAccepted: bool): bool =
  briefReady and newId and (not(withSender) or senderAccepted)

pure def lawRefusedSenderAddsNothing(briefReady: bool, newId: bool): bool =
  not(projectAdded(briefReady, newId, true, false))

pure def lawAddingNeverReplaces(briefReady: bool, withSender: bool, senderAccepted: bool): bool =
  not(projectAdded(briefReady, false, withSender, senderAccepted))
```

### Projects are kept outside the codebase

Unless the operator names a ledger, projects, opt-outs and Gmail profiles are kept in the operator's own AutoGTM
folder, never in the checkout. While a live ledger is still in the checkout, live work stops until the operator
moves it or names a ledger, so its opt-outs are never left behind.

```quint
pure def ledgerOpens(named: bool, live: bool, liveLeftInCheckout: bool): bool =
  named or not(live and liveLeftInCheckout)

pure def lawForgottenLiveLedgerStops(live: bool): bool = ledgerOpens(false, live, true) == not(live)

pure def lawNamedLedgerOpens(live: bool, liveLeftInCheckout: bool): bool = ledgerOpens(true, live, liveLeftInCheckout)
```

### A launch kit proposes one unarmed pilot campaign

A launch kit proposes one pilot campaign. Research and email suit every motion; sales suits `product` and
`gpu`, SEO and AEO suit `product`, LinkedIn suits `recruit` and VC suits `fundraise`. Without a direct channel
the measure is an outcome; otherwise it is an interview for `job`, a hire for `recruit`, a sale for `gpu`,
`funded` for `fundraise` and a meeting otherwise. A kit needs distinct markets and a subset of its channels,
and starts unarmed with zero exposure.

```quint
pure def salesMotion(motion: str): bool = motion == "product" or motion == "gpu"

pure def kitChannel(motion: str, channel: str): bool =
  channel == "research" or channel == "email"
    or (salesMotion(motion) and channel == "sales")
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

### Resume a reviewed pilot from its offer through campaign preparation

An owner reviews one kit and starts it only in a simulation, after an exact review of the preview bound to the
full proposal, offer and chosen ledger. A preview opens no database, and a resume reads an existing product in
its own mode. Every continuation keeps the ledger, operator, mode, product, brief revision, plan and audience
together and rechecks the current state inside each transaction.

One to four different tasks lease atomically to distinct local workers, each lease consuming an ordinary turn,
and a paused product starts nothing. The same worker may ask for the next available task after reporting a
sourced, ready result. Work never retries automatically, advances past a hold or returns another worker's
lease, and a failed report or superseded lease reserves no turn.

A direct campaign reviews a single named account and contact and returns a draft instruction only for that
exact eligible recipient under the normal template, sender, evidence, consent, suppression and capacity rules;
a hold never selects a substitute. A separate step with the exact preview and explicit review may create one
local draft for that recipient. A safety or pending receipt item holds new assignments and drafts while
reporting existing work stays available. No step approves, contacts, grants, spends or delivers.

```quint
pure def exactReview(reviewed: bool, seen: str, latest: str): bool =
  reviewed and seen != "" and seen == latest

pure def pilotStart(simulated: bool, reviewed: bool, seen: str, latest: str): bool =
  simulated and exactReview(reviewed, seen, latest)

pure def pilotWorkers(sameRun: bool, active: bool, requested: int, taskCount: int, agentCount: int, turns: int): bool =
  sameRun and active and requested > 0 and requested <= 4 and requested <= turns
    and requested == taskCount and requested == agentCount

pure def pilotNext(requested: bool, ready: bool, active: bool, holdCount: int, available: int): bool =
  requested and ready and active and holdCount == 0 and available > 0

pure def pilotRecipient(active: bool, suppressed: bool, requested: str, chosen: str, eligible: int): bool =
  active and not(suppressed) and requested != "" and requested == chosen and eligible == 1

pure def pilotDraft(sameRun: bool, holdCount: int, reviewed: bool, seen: str, latest: str, recipient: bool): bool =
  sameRun and holdCount == 0 and recipient and exactReview(reviewed, seen, latest)

pure def lawPilotCannotSwitchContact(intended: str, otherId: str): bool =
  intended != otherId implies
    not(pilotDraft(true, 0, true, "seen", "seen", pilotRecipient(true, false, intended, otherId, 1)))

pure def lawPilotStaleCannotDraft(holdCount: int, seen: str, latest: str): bool =
  (seen != latest or holdCount > 0) implies not(pilotDraft(true, holdCount, true, seen, latest, true))

pure def lawPilotTurnExhaustion(taskCount: int, remaining: int): bool =
  taskCount > remaining implies not(pilotWorkers(true, true, taskCount, taskCount, taskCount, remaining))

pure def lawPilotAvailableStarts(batchCount: int, seen: str): bool =
  (batchCount >= 1 and batchCount <= 4 and seen != "") implies
    (pilotStart(true, true, seen, seen) and pilotWorkers(true, true, batchCount, batchCount, batchCount, batchCount)
      and pilotNext(true, true, true, 0, batchCount)
      and pilotDraft(true, 0, true, seen, seen, pilotRecipient(true, false, "one", "one", 1)))

pure def lawPilotStartRequiresReview(simulated: bool, reviewed: bool, seen: str, latest: str): bool =
  pilotStart(simulated, reviewed, seen, latest) implies (simulated and reviewed and seen == latest)

pure def lawPilotBatchIsBounded(sameRun: bool, active: bool, workerCount: int, taskCount: int, agentCount: int, turns: int): bool =
  pilotWorkers(sameRun, active, workerCount, taskCount, agentCount, turns) implies
    (sameRun and active and workerCount == taskCount and workerCount == agentCount and workerCount <= turns and workerCount <= 4)

pure def lawNoPilotChainThroughHold(wanted: bool, ready: bool, active: bool, holdCount: int, count: int): bool =
  pilotNext(wanted, ready, active, holdCount, count) implies (wanted and ready and active and holdCount == 0)

pure def lawNoPilotReplacement(active: bool, suppressed: bool, intended: str, chosen: str, eligible: int): bool =
  pilotRecipient(active, suppressed, intended, chosen, eligible) implies
    (active and not(suppressed) and intended == chosen and eligible == 1)
```

### Test several audience hypotheses for the same product

Each audience has its own campaign. Work and results count only for the campaign they were planned for, on a
channel it allows. A new campaign has no prior activity or permission, so an earlier opt-in cannot move to it.

The search phrase stays separate from the selected contact segment. A scoped brief shows the exact audience ID
as the CRM segment beside its campaign, defaults only a sole audience, needs an explicit valid audience among
several and carries the selection into later research. Literal market terms and exclusions are preserved and
scoped members are counted by exact ID. A selection is neither evidence of fit nor a grant of permission.

```quint
pure def newCampaignUnused(activity: bool, permission: bool): bool = not(activity or permission)

pure def lawNoAudienceReassignment(activity: bool): bool = not(newCampaignUnused(activity, true))

pure def audienceMatch(expected: str, campaign: str, channelAllowed: bool): bool =
  expected != "" and expected == campaign and channelAllowed

pure def lawNoCrossAudienceCredit(expected: str, campaign: str, channelAllowed: bool): bool =
  expected != campaign implies not(audienceMatch(expected, campaign, channelAllowed))

pure def lawNoUnplannedAudienceChannel(expected: str, campaign: str): bool =
  not(audienceMatch(expected, campaign, false))

pure def researchAudience(total: int, specified: bool, known: bool): bool =
  if (specified) total > 0 and known else total == 0 or total == 1

pure def crmSegment(scoped: bool, known: bool): bool = scoped implies known

pure def lawNoAmbiguousResearchAudience(total: int, known: bool): bool =
  total > 1 implies not(researchAudience(total, false, known))

pure def lawNoUnknownResearchAudience(total: int): bool =
  not(researchAudience(total, true, false)) and not(crmSegment(true, false))
```

### Revise only the exact reviewed brief

A revision applies only to the exact reviewed brief, by an authorized operator. It keeps the product's
identity, must change something and is refused while a claim is active.

```quint
pure def reviseBrief(exact: bool, authorized: bool, sameIdentity: bool, busy: bool, changed: bool): bool =
  exact and authorized and sameIdentity and not(busy) and changed

pure def lawNoRelabel(busy: bool, exact: bool, authorized: bool, changed: bool): bool =
  not(reviseBrief(exact, authorized, false, busy, changed))
```

## Story: Freeze and isolate products

> As an operator, I want a workspace lockdown and one owner for each sender
> and its aliases.

### A workspace lockdown overrides every product and agent

Work runs only for an authorized operator with no workspace lockdown or product pause; resuming a product
cannot lift a lockdown. Each social write also needs the current reservation, the current revision, the owning
account and good health.

```quint
pure def operational(locked: bool, paused: bool, authorized: bool): bool =
  authorized and not(locked) and not(paused)

pure def lawLockdownOverridesResume(paused: bool, authorized: bool): bool =
  not(operational(true, paused, authorized))

pure def flightReady(claim: bool, currentRevision: bool, owned: bool, healthy: bool, running: bool): bool =
  claim and currentRevision and owned and healthy and running

pure def lawStoppedFlightNeverWrites(claim: bool, currentRevision: bool, owned: bool, healthy: bool): bool =
  not(flightReady(claim, currentRevision, owned, healthy, false))
```

### One canonical sender belongs to a single account and product

An enrolled sender may be used only by the same product and identity. Suppressing a route also suppresses
every linked alias. An email account with no draft or send that is not on hold can be released,
which frees its address for the right product or setting; one with any draft or send keeps it.

```quint
pure def senderReleasable(sameProduct: bool, actions: int, takeover: bool): bool =
  sameProduct and actions == 0 and not(takeover)

pure def lawUsedSenderStays(sameProduct: bool, actions: int, takeover: bool): bool =
  (actions > 0 or takeover or not(sameProduct)) implies not(senderReleasable(sameProduct, actions, takeover))

pure def mayOwn(enrolled: bool, sameProduct: bool, sameId: bool): bool =
  not(enrolled) or (sameProduct and sameId)

pure def lawNoSecondOwner(sameId: bool): bool = not(mayOwn(true, false, sameId))

pure def aliasSuppressed(existing: bool, linked: bool, blocked: bool): bool = existing or (linked and blocked)

pure def lawBlockSpreads(existing: bool): bool = aliasSuppressed(existing, true, true)
```

### Isolated brands never share a campaign

A product plan lists the brands kept apart from it, in either direction. No campaign, video or cross-promotion
of one carries the other's signals: a campaign or a single draft whose sources, links or copy name an isolated
brand is refused.

```quint
type BrandPair = { first: str, second: str }

pure def brandsCompatibleForCampaign(sourceBrand: str, targetBrand: str, isolated: List[BrandPair]): bool =
  not(isolated.includes({ first: sourceBrand, second: targetBrand })
    or isolated.includes({ first: targetBrand, second: sourceBrand }))

pure def lawIsolatedBrandsStrictlyIsolated(sourceBrand: str, targetBrand: str, isolated: List[BrandPair]): bool =
  isolated.includes({ first: sourceBrand, second: targetBrand }) implies (
    not(brandsCompatibleForCampaign(sourceBrand, targetBrand, isolated))
      and not(brandsCompatibleForCampaign(targetBrand, sourceBrand, isolated))
  )

pure val sourceBrandValues = Set("dating.example", "jobs.example", "maps.example")
pure val targetBrandValues = sourceBrandValues
pure val isolatedValues = Set(
  List(),
  List({ first: "dating.example", second: "jobs.example" }),
  List({ first: "jobs.example", second: "maps.example" }, { first: "dating.example", second: "maps.example" })
)
```

### A site's prepared replies belong to that site's own product

Some commands write replies and join links for one named group of sites. They work only for a product whose own
website is one of those sites. Any other product is refused, so its accounts never carry another product's
promotion.

```quint
pure def preparedReplyAllowed(sourceBrand: str, siteBrands: List[str]): bool = siteBrands.includes(sourceBrand)

pure def lawOtherProductsNeverCarryPreparedReplies(sourceBrand: str, targetBrand: str): bool =
  preparedReplyAllowed(sourceBrand, List(targetBrand)) == (sourceBrand == targetBrand)
```

## Story: Research markets

> As a researcher, I want page observations with sources that keep observed
> facts apart from guesses about buyers, search rank and AI answers.

Research and review never contact anyone, call a provider, spend, grant permission or create leads.

### Evidence requires a source and at least one observed fact

A claim needs a source with at least one observed fact. A failed read supports nothing. An observation is
fresh only within its window.

```quint
pure def hasEvidence(source: str, facts: int, failed: bool): bool = source != "" and facts > 0 and not(failed)

pure val dayMs: int = 86400000

pure val weekMs: int = 7 * dayMs

pure val maxSelection: int = 25

pure def freshObservation(seen: int, now: int, window: int): bool =
  window > 0 and seen <= now and now - seen < window

pure def lawFailedPageHasNoEvidence(source: str, facts: int): bool = not(hasEvidence(source, facts, true))
```

### Review current procurement records for a sales opportunity

A private owner filter reviews one official OCDS 1.1 record package of 1 to 100 records, in file order, for
one active product or GPU sales brief, bound to its revision, mode, exact package bytes, ordered terms and
owner thresholds. Raw release packages, ambiguous JSON and invalid metadata are refused; links are never
followed and no copy is stored.

Each case-sensitive contracting process ID has one record, and every copy of a duplicate is held, including
malformed or oversized histories. A compiled snapshot needs a tender notice, unique release IDs, a latest
release time matching its ordered linked or embedded history and a dated package, and embedded releases must
substantiate its tender ID, status, method, period and searched text field by field. Missing, contradictory,
future or stale evidence is withheld, and a cancellation, award or contract never becomes a candidate through
an active compiled status.

The latest release must be younger than the owner's maximum age, and the package publication time is checked
separately against its own limit; a new package never refreshes an older release. Timestamps compare by
instant on the ledger clock. A candidate needs active status, open procurement, a known submission window with
explicit offsets and at least the requested hours remaining, and a complete case-insensitive phrase in one
compiled title, description or item description. The review shows only counts, digests, normalized times,
one-based positions and decisions; a match asks a person to check the current notice and permits no bid or
approval.

```quint
pure def tenderScope(active: bool, motion: str, sameProduct: bool, sameMode: bool, count: int): bool =
  active and salesMotion(motion) and sameProduct and sameMode and
    count >= 1 and count <= 100

pure def tenderFreshness(latest: int, compiled: int, published: int, now: int, age: int): str =
  if (published > now or latest > now or compiled > now) "future"
  else if (latest <= 0 or compiled != latest or compiled > published) "history"
  else if (not(freshObservation(compiled, now, age))) "stale"
  else "ready"

pure def tenderPackageAge(published: int, now: int, age: int): str =
  if (published > now) "future"
  else if (published <= 0 or not(freshObservation(published, now, age))) "stale-package"
  else "ready"

pure def tenderWindow(begins: int, ends: int, now: int, minimum: int): str =
  if (begins <= 0 or ends <= begins or minimum <= 0) "deadline"
  else if (begins > now) "upcoming"
  else if (ends <= now) "expired"
  else if (ends - now < minimum) "short-window"
  else "ready"

pure def tenderStage(awarded: bool, closed: bool, status: str, method: str): str =
  if (awarded) "award-or-contract"
  else if (closed or status != "active") "inactive"
  else if (method != "open") "restricted"
  else "ready"

pure def tenderFinding(duplicate: bool, evidence: str, stage: str, period: str, matched: int): str =
  if (duplicate) "duplicate"
  else if (stage != "ready" or evidence != "ready" or period != "ready") "hold"
  else if (matched <= 0) "unmatched"
  else "review"

pure def lawTenderScopeClosed(active: bool, motion: str, sameProduct: bool, sameMode: bool, count: int): bool =
  tenderScope(active, motion, sameProduct, sameMode, count) implies
    (active and sameProduct and sameMode and count > 0 and count <= 100)

pure def lawTenderSnapshot(latest: int, compiled: int, published: int, now: int, age: int): bool =
  (tenderFreshness(latest, compiled, published, now, age) == "ready") implies
    (latest == compiled and latest > 0 and compiled <= published and published <= now and now - latest < age)

pure def lawTenderPackageAge(published: int, now: int, age: int): bool =
  (tenderPackageAge(published, now, age) == "ready") implies
    (published > 0 and published <= now and now - published < age)

pure def lawTenderPreparation(begins: int, ends: int, now: int, minimum: int): bool =
  (tenderWindow(begins, ends, now, minimum) == "ready") implies
    (begins > 0 and begins <= now and ends > now and minimum > 0 and ends - now >= minimum)

pure def lawTenderStage(awarded: bool, closed: bool, status: str, method: str): bool =
  (tenderStage(awarded, closed, status, method) == "ready") implies
    (not(awarded or closed) and status == "active" and method == "open")

pure def lawTenderNoDuplicate(evidence: str, stage: str, period: str, matched: int): bool =
  tenderFinding(true, evidence, stage, period, matched) == "duplicate"

pure def lawTenderNoUnmatchedReview(matched: int): bool =
  (tenderFinding(false, "ready", "ready", "ready", matched) == "review") == (matched > 0)

pure def lawTenderReviewNeedsEvidence(duplicate: bool, evidence: str, stage: str, period: str, matched: int): bool =
  (tenderFinding(duplicate, evidence, stage, period, matched) == "review") implies
    (not(duplicate) and evidence == "ready" and stage == "ready" and period == "ready" and matched > 0)
```

### Recheck every public read

Offline documents need no request. A public read needs an explicit request, an active product and the state it
started with, and nothing is read while the product is paused. A pause or freeze during a read ends it for
good, and a batch writes only if its sources are unchanged.

```quint
pure def mayInspect(publicRead: bool, requested: bool, paused: bool): bool =
  not(paused) and (not(publicRead) or requested)

pure def lawNoImplicitRead(paused: bool): bool = not(mayInspect(true, false, paused))

pure def researchPermitted(publicRead: bool, requested: bool, active: bool, stable: bool): bool =
  stable and mayInspect(publicRead, requested, not(active))

pure def lawResearchStop(publicRead: bool, requested: bool, stable: bool): bool =
  not(researchPermitted(publicRead, requested, false, stable))

pure def lawResearchScope(active: bool, requested: bool, stable: bool): bool =
  researchPermitted(true, requested, active, stable) implies
    (requested and active and stable)

pure def lawResearchStopCannotResume(publicRead: bool, requested: bool): bool =
  not(researchPermitted(publicRead, requested, true, false))

pure def researchCommit(permitted: bool, unchanged: bool): bool = permitted and unchanged

pure def lawResearchNoStaleWrite(permitted: bool): bool = not(researchCommit(permitted, false))
```

### Retire redirected sources and missing claims

A page counts only when its recorded request and final URL match. A redirect retires the visited URL; a
document never retires a page. A newly observed claim is added; a claim missing from an available or
redirected read is removed, and from a failed read unverified. A removed fact counts again only after a later
verification.

The review is blocked by an unverified source, an unsupported citation or a draft or approval relying on stale
work.

```quint
pure def researchProvenance(origin: str, requestMatches: bool, finalMatches: bool): bool =
  origin == "document" or (origin == "page" and requestMatches and finalMatches)

pure def lawNoLegacyPage(requestMatches: bool, finalMatches: bool): bool =
  researchProvenance("page", requestMatches, finalMatches) implies (requestMatches and finalMatches)

pure def researchSuperseded(page: bool, visited: str, destination: str): bool =
  page and visited != "" and destination != "" and visited != destination

pure def lawResearchKeepsDestination(page: bool, url: str): bool = not(researchSuperseded(page, url, url))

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

pure def researchRenewed(removedAt: int, attestedAt: int): bool = removedAt > 0 and removedAt < attestedAt

pure def lawWithdrawalNeedsNewVerification(removedAt: int, attestedAt: int): bool =
  attestedAt <= removedAt implies not(researchRenewed(removedAt, attestedAt))

pure def researchDraftAffected(phase: str, related: bool, stillCurrent: bool): bool =
  (phase == "Draft" or phase == "Approved") and related and not(stillCurrent)

pure def lawCurrentWorkNeverAffected(phase: str, related: bool): bool =
  not(researchDraftAffected(phase, related, true))

pure def researchReviewBlocked(verified: bool, unsupported: bool, affected: int): bool =
  not(verified) or unsupported or affected > 0

pure def lawResearchReviewFlagsHolds(verified: bool, unsupported: bool, affected: int): bool =
  not(researchReviewBlocked(verified, unsupported, affected)) implies
    (verified and not(unsupported) and affected <= 0)
```

### Compare observed answers and search results under the same conditions

A trend compares two available observations of the same query, in time order. An unavailable result makes no
trend.

```quint
pure def visibilityComparable(sameQuery: bool, previousAvailable: bool, currentAvailable: bool, previousAt: int, currentAt: int): bool =
  sameQuery and previousAvailable and currentAvailable and previousAt < currentAt

pure def lawNoTrendAcrossMissingEvidence(sameQuery: bool, previousAvailable: bool, previousAt: int, currentAt: int): bool =
  not(visibilityComparable(sameQuery, previousAvailable, false, previousAt, currentAt))
```

### Review owned Search Console page exports

Import only the owner's Pages table for an active product: 1 to 1,000 rows from a final period. A zero counts
only if the owner verified it. A fresh export may correct the latest period when it changes it; a replay
changes nothing.

Compare a page only within the same report and scope, across two final, non-overlapping periods of equal
length. Review lost clicks first, then impressions, then click-through. A page missing from either period is
unavailable.

```quint
pure def consoleReview(active: bool, owner: bool, pages: bool, rows: int, closed: bool): bool =
  active and owner and pages and rows > 0 and rows <= 1000 and closed

pure def lawNoPropertyChart(owner: bool, rows: int): bool = not(consoleReview(true, owner, false, rows, true))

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

Evidence must be usable and fresh: a public page, or a supplied document in a simulation. A company is
shortlisted when it is named, in a selected market and matches every required phrase; an exclusion, conflict
or stale evidence holds it first.

A reviewed CSV contact counts only under the matching company name and recorded employer domain, with the bare
host and its www alias as one employer selected at most once per map. A missing domain gives no attribution,
and directory pages, profiles and later permission routes cannot establish or change the employer. Role,
segment and company counts use the same membership, and the contact check's employer-domain exclusions apply
before profiles are shown or an enrichment search is proposed.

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

pure def marketAffiliation(fromCsv: bool, employer: str, selected: str, otherEvidence: bool): bool =
  if (fromCsv) employer != "" and employer == selected else otherEvidence

pure def lawMarketRespectsCsvEmployer(employer: str, selected: str, otherEvidence: bool): bool =
  marketAffiliation(true, employer, selected, otherEvidence) == (employer != "" and employer == selected)
```

### Resume a reviewed market shortlist without making requests

A saved owner-supplied directory selection is bound to the product, brief, mode and segment and keeps its
source digest and one to ten exact company pages, never the directory HTML. Replaying it resumes the run;
changing it needs another ID. A paused product, changed brief or suppressed directory blocks the run, and
suppressed companies are withheld.

Each review uses the market map, and the selected direct page must itself supply the name, a market and all
required phrases. Missing or expired pages become an unapproved cycle plan, real public reads need separate
approval even in a simulation, and an interrupted cycle keeps its receipt while its outstanding pages get a
fresh plan once its lease ends. A named review of the exact current preview saves eligible companies and their
proposed Apollo searches, and a replay writes nothing. A suggestion is withdrawn when the company no longer
qualifies or its evidence changes, and a replacement needs fresh review.

```quint
pure def marketRunState(held: bool, finding: str, hasCapture: bool, observedFresh: bool, directFit: bool): str =
  if (held) "withheld"
  else if (finding == "excluded" or finding == "conflict") finding
  else if (not(hasCapture)) "missing"
  else if (not(observedFresh) or finding == "refresh") "refresh"
  else if (finding == "shortlist" and directFit) "eligible"
  else "gap"

pure def lawMarketRunNeedsDirectFit(held: bool, finding: str, hasCapture: bool, observedFresh: bool, directFit: bool): bool =
  (marketRunState(held, finding, hasCapture, observedFresh, directFit) == "eligible") implies
    (not(held) and finding == "shortlist" and hasCapture and observedFresh and directFit)

pure def marketRunReview(fitCount: int, exact: bool, named: bool, replay: bool, sameReviewer: bool): bool =
  fitCount > 0 and fitCount <= 10 and exact and named and (not(replay) or sameReviewer)

pure def lawMarketRunReviewBound(fitCount: int, exact: bool, named: bool, replay: bool, sameReviewer: bool): bool =
  marketRunReview(fitCount, exact, named, replay, sameReviewer) implies
    (fitCount > 0 and fitCount <= 10 and exact and named and (replay implies sameReviewer))

pure def marketRunSuggestion(marketStatus: str, reviewed: bool, stableEvidence: bool): bool =
  marketStatus == "eligible" and reviewed and stableEvidence

pure def lawMarketRunWithdrawsChangedEvidence(marketStatus: str, reviewed: bool): bool =
  not(marketRunSuggestion(marketStatus, reviewed, false))
```

### Check employer evidence for a saved shortlist before enrichment

Only a saved market run in its original product, mode and current brief is reviewed. Each saved company is
rechecked against the current market decision, capture and review seal; restricted entries, suppressed roots
and employer pages are withheld, a withdrawn company's identity and blocked facts are never shown, and each
hold names its missing step.

A dated source is returned only for a still eligible company: the exact employer name or About heading from a
supported identity page among the host observations the saved review covered, passing the Apollo import's
public page, direct capture and simulation checks and observed within the last 30 UTC dates. A newly observed
page needs a fresh shortlist review. The inspection establishes no affiliation or fit.

```quint
pure def employerEvidenceStatus(marketStatus: str, stable: bool, restricted: bool,
    supported: bool, page: bool, named: bool, currentFact: bool): str =
  if (restricted or marketStatus == "withheld" or marketStatus == "excluded") "withheld"
  else if (marketStatus == "refresh") "refresh"
  else if (not(marketRunSuggestion(marketStatus, true, stable))) "withdrawn"
  else if (not(supported)) "unsupported"
  else if (not(page)) "needs-page"
  else if (not(named)) "needs-name"
  else if (not(currentFact)) "unverified"
  else "ready"

pure def lawEmployerEvidenceNeedsSavedProof(marketStatus: str, stable: bool,
    restricted: bool, supported: bool, page: bool, named: bool, currentFact: bool): bool =
  (employerEvidenceStatus(marketStatus, stable, restricted, supported, page, named, currentFact) == "ready")
    implies (marketStatus == "eligible" and stable and not(restricted) and supported and page and named and currentFact)

pure def lawEmployerEvidenceWithholdsRestrictions(marketStatus: str, stable: bool): bool =
  employerEvidenceStatus(marketStatus, stable, true, true, true, true, true) == "withheld"

pure def lawEmployerEvidenceRejectsReplacement(currentFact: bool): bool =
  employerEvidenceStatus("eligible", false, false, true, true, true, currentFact) == "withdrawn"

pure def lawEmployerEvidenceRequiresAnIdentityPage(named: bool, currentFact: bool): bool =
  employerEvidenceStatus("eligible", true, false, true, false, named, currentFact) == "needs-page"

pure def lawEmployerEvidenceNeedsCurrentFact(currentFact: bool): bool =
  (employerEvidenceStatus("eligible", true, false, true, true, true, currentFact) == "ready") == currentFact
```

### Test a problem hypothesis with independent teams

Evidence of a recurring problem stays separate from market positioning. Before any answer, a dated protocol
registers a collection window of 1 to 90 days and 1 to 4 groups, each with a distinct definition digest, a
threshold from 1 to its panel size and 1 to 25 independent, nonpersonal team codes, bound to an explicit
audience when the brief defines audiences. No code appears twice in a protocol, the owner attests to
independence and research permission, and a later protocol with returning teams is a follow-up, never an
independent sample. Notes, personal identifiers, recordings and team names stay outside the engine.

After registration an operator may record one structured answer per planned team, inside the window, from an
authorized, deidentified first-party interview whose proof was never used for another interview, candidacy or
study digest. Withdrawing a slot is final, stays available during a pause or after a revision, and never
replaces a respondent. Each write needs a same-UTC-day review of the exact preview bound to the workspace,
mode, product version, plan, prior observations and change; a product control change or workspace freeze needs
a new preview, and the reviewer label grants no authority.

Only a recurring problem with an actual workaround counts toward the threshold; isolated examples, recurrence
without a workaround, no example, unclear answers and unanswered slots show separately. A prototype test is
recommended only once the whole group has responded, an ambiguous result that could change the decision stays
unresolved, and a withdrawn group or an inactive or revised study holds. Expired windows take no new answers,
and a completed group's counts survive expiry only while its brief is current and active. Nothing infers
purchase intent, representativeness or outreach permission.

```quint
pure def problemGroup(panelSize: int, required: int, distinctTeams: bool, inScope: bool): bool =
  panelSize >= 1 and panelSize <= 25 and required >= 1 and required <= panelSize and distinctTeams and inScope

pure def problemAnswer(active: bool, planned: bool, openSlot: bool, unused: bool,
    started: int, deadline: int, observed: int, now: int): bool =
  active and planned and openSlot and unused and started < observed and observed <= now and now <= deadline

pure def problemFinding(operating: bool, withdrawn: int, expired: bool, panelSize: int,
    required: int, answered: int, supported: int, unclear: int): str =
  if (not(operating) or withdrawn != 0 or not(problemGroup(panelSize, required, true, true)) or
      answered < 0 or answered > panelSize or supported < 0 or unclear < 0 or supported + unclear > answered) "hold"
  else if (answered != panelSize) (if (expired) "incomplete" else "collect")
  else if (supported >= required) "test-prototype"
  else if (supported + unclear >= required) "unresolved"
  else "revisit-problem"

pure def lawProblemNoDuplicateTeams(panelSize: int, required: int, inScope: bool): bool =
  not(problemGroup(panelSize, required, false, inScope))

pure def lawProblemUsesRegisteredWindow(active: bool, planned: bool, openSlot: bool, unused: bool,
    started: int, deadline: int, observed: int, now: int): bool =
  problemAnswer(active, planned, openSlot, unused, started, deadline, observed, now) implies
    (active and planned and openSlot and unused and started < observed and observed <= now and now <= deadline)

pure def lawProblemRejectsLateCoding(started: int, deadline: int, observed: int): bool =
  not(problemAnswer(true, true, true, true, started, deadline, observed, deadline + 1))

pure def lawProblemNeedsCompletedGroup(operating: bool, withdrawn: int, expired: bool,
    panelSize: int, required: int, answered: int, supported: int, unclear: int): bool =
  (problemFinding(operating, withdrawn, expired, panelSize, required, answered, supported, unclear) == "test-prototype") implies
    (operating and withdrawn == 0 and answered == panelSize and supported >= required and required >= 1)

pure def lawProblemProtectsAmbiguity(panelSize: int, required: int, supported: int, unclear: int): bool =
  (problemFinding(true, 0, false, panelSize, required, panelSize, supported, unclear) == "revisit-problem") implies
    (supported + unclear < required)
```

### Explain missing evidence in a market run

Given the original product and exact private market resume packet, diagnose 1 to 10 selected companies in
their original order against the current brief, workspace, restrictions and host history. Entries are
identified by position, never by names, domains, facts, profiles, captures, provider queries, raw errors or
review credentials.

A withheld or excluded company, including a restricted employer site, gets only a stop instruction, and
conflicts are resolved before evidence is pursued. Incomplete fit names the unsupported checks on the selected
page by one-based term position. An offline browser failure, a redirect, a missing or retryable read, a
reserved rehearsal page and other stale observations on the host are distinguished, a non-retryable failure
needs inspection, and the selected page is diagnosed first. Restrictions use the employer-evidence check, and
a page-specific stop stays specific to that page. For a company that fits, the missing identity step comes
before a shortlist review, and the private employer check is offered only while the reviewed entry matches
current evidence.

```quint
pure def marketGapRelated(selectedCurrent: bool, readProposed: bool, otherPending: bool): bool =
  selectedCurrent and not(readProposed) and otherPending

pure def lawMarketGapSelectedFirst(readProposed: bool, otherPending: bool): bool =
  not(marketGapRelated(false, readProposed, otherPending))

pure def marketGapStep(marketStatus: str, identity: str, reviewed: bool, browserIssue: bool,
    redirected: bool, proposed: bool, reserved: bool, related: bool): str =
  if (marketStatus == "withheld" or marketStatus == "excluded" or identity == "withheld") "withheld"
  else if (marketStatus == "conflict") "resolve-conflict"
  else if (marketStatus == "eligible")
    (if (identity != "ready") "check-identity"
     else if (reviewed) "verify-employer" else "review-shortlist")
  else if (marketStatus == "gap") "check-fit"
  else if (browserIssue) "repair-browser"
  else if (redirected) "check-redirect"
  else if (proposed) (if (reserved) "supply-document" else "review-read")
  else if (related) "check-host"
  else "inspect-source"

pure def lawMarketGapProtectsRestrictions(marketStatus: str, identity: str, reviewed: bool, browserIssue: bool,
    redirected: bool, proposed: bool, reserved: bool, related: bool): bool =
  (marketStatus == "withheld" or marketStatus == "excluded" or identity == "withheld") implies
    marketGapStep(marketStatus, identity, reviewed, browserIssue, redirected, proposed, reserved, related) == "withheld"

pure def lawMarketGapRequiresIdentity(marketStatus: str, identity: str, reviewed: bool, browserIssue: bool,
    redirected: bool, proposed: bool, reserved: bool, related: bool): bool =
  (marketGapStep(marketStatus, identity, reviewed, browserIssue, redirected, proposed, reserved, related) == "verify-employer") implies
    (marketStatus == "eligible" and identity == "ready" and reviewed)

pure def lawMarketGapRequiresProposedRead(marketStatus: str, identity: str, reviewed: bool, browserIssue: bool,
    redirected: bool, proposed: bool, reserved: bool, related: bool): bool =
  (marketGapStep(marketStatus, identity, reviewed, browserIssue, redirected, proposed, reserved, related) == "review-read") implies
    (proposed and not(reserved) and not(browserIssue) and not(redirected))

pure def lawMarketGapDistinguishesBrowserFailure(redirected: bool, proposed: bool, reserved: bool, related: bool): bool =
  marketGapStep("refresh", "refresh", false, true, redirected, proposed, reserved, related) == "repair-browser"
```

### Start a market run with reviewed browser results

A product or GPU sale uses one brief market, one audience and the operator's exact business terms and titles;
a job or recruiting goal uses job titles and optional skills. A browser agent gets only the approved search
terms and result format, never the whole brief, and a query, company name, snippet or board link proves no
claim.

A result is a public business name with its direct company page, or a published employer name with a supported
public board or posting link; names, slugs, domains and personal profiles are never guessed. Unsafe,
suppressed, ambiguous, repeated or excluded selections are rejected. A review covers up to ten company sites
or five distinct Greenhouse, Lever or Ashby boards, with EU Lever boards kept separate, and needs the same
product, audience, brief, mode, operator, UTC day and exact results. It creates a company selection in the
existing market run or proposes a job watch; only a separate authorized read inspects a real page or board.

```quint
pure def browserSourceKind(motion: str, titles: int, terms: int): str =
  if (titles < 1 or titles > 8 or terms < 0 or terms > 8) "hold"
  else if (motion == "job" or motion == "recruit") "boards"
  else if (salesMotion(motion) and terms > 0) "companies"
  else "hold"

pure def lawCompanySearchNeedsTerms(motion: str, titles: int, terms: int): bool =
  (browserSourceKind(motion, titles, terms) == "companies") implies
    (salesMotion(motion) and terms > 0 and terms <= 8 and titles > 0 and titles <= 8)

pure def browserHandoff(kind: str, count: int, sameScope: bool, submitted: bool, named: bool, exact: bool): str =
  if (not(sameScope) or count < 1 or
      not((kind == "companies" and count <= 10) or (kind == "boards" and count <= 5))) "hold"
  else if (not(submitted or named)) "review"
  else if (submitted and named and exact) kind
  else "hold"

pure def lawBrowserResultNeedsReview(kind: str, count: int, sameScope: bool, submitted: bool, named: bool, exact: bool): bool =
  Set("companies", "boards").contains(browserHandoff(kind, count, sameScope, submitted, named, exact)) implies
    (sameScope and submitted and named and exact and count > 0 and
      ((kind == "boards" and count <= 5) or (kind == "companies" and count <= 10)))

pure def lawBrowserPreviewDoesNotRead(kind: str, count: int, sameScope: bool): bool =
  Set("hold", "review").contains(browserHandoff(kind, count, sameScope, false, false, false))
```

### Classify company signals before proposing research

Classify each company signal, first match wins: excluded, missing, held, stale, conflicting, withdrawn,
negative, quiet, uncertain, recurring or new. A signal is new when a comparable earlier capture lacked it, and
recurring when it appeared before; repeats on one date establish no trend. Only new and recurring signals may
propose further research. Apply the shortlist's employer-domain checks before a handoff.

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

pure def signalResearch(finding: str): bool = finding == "new" or finding == "recurring"

pure def lawSignalNeedsFreshSupport(sources: int, held: bool, stale: bool, excluded: bool, positive: bool, contrary: bool, withdrawn: bool, comparable: bool, repeated: bool): bool =
  signalResearch(signalFinding(sources, held, stale, excluded, positive, contrary, withdrawn, comparable, repeated)) implies
    (sources > 0 and positive and comparable and not(held or stale or excluded or contrary or withdrawn))

pure def lawNewSignalNeedsBaseline(comparable: bool, repeated: bool): bool =
  (signalFinding(1, false, false, false, true, false, false, comparable, repeated) == "new") ==
    (comparable and not(repeated))
```

### Bind a watched pitch to the current writer and topic

A story counts only from the publisher's own host, dated no later than its observation, and a beat needs a
signed byline and a matching topic. When press research has seen the article, select a signed byline and
matching topic on its current revision. Bind the publisher, feed, product, workspace mode, observation,
writer, headline, canonical URL and topic to the review. The named contact and outlet must match the selected
writer and publication. The cited headline still needs separate page evidence or an operator attestation.

Use a public feed in live mode. A public reading takes precedence over a supplied document. Hold conflicting,
unsigned or unmapped revisions, an article absent from a newer reading of its feed, and observations aged 30
days or more. Recheck when drafting, approving and reserving. Dropping the selection cannot clear a hold.
Preserve the independent editorial checks for a source outside the watch, including consent, suppression and
embargo.

```quint
pure def pressSource(publisherHost: str, articleHost: str, dated: int, observed: int): bool =
  publisherHost != "" and publisherHost == articleHost and dated >= 0 and dated <= observed

pure def lawNoForeignPressSource(publisherHost: str, articleHost: str, dated: int, observed: int): bool =
  (publisherHost != articleHost) implies not(pressSource(publisherHost, articleHost, dated, observed))

pure def pressBeat(bylines: int, matches: int): bool = bylines > 0 and matches > 0

pure def lawNoInferredByline(matches: int): bool = not(pressBeat(0, matches))

pure def lawNoUnmatchedBeat(bylines: int): bool = not(pressBeat(bylines, 0))

pure def pressSelectionReady(known: bool, selected: bool, sameRevision: bool, exact: bool,
    simulated: bool, publicFeed: bool, seen: int, nowAt: int): bool =
  not(known or selected) or (known and selected and sameRevision and exact and (simulated or publicFeed)
    and freshObservation(seen, nowAt, 30 * dayMs))

pure def lawPressNeedsCurrentSelection(selected: bool, sameRevision: bool, exact: bool, seen: int, nowAt: int): bool =
  pressSelectionReady(true, selected, sameRevision, exact, true, false, seen, nowAt)
    implies (selected and sameRevision and exact and seen <= nowAt and nowAt - seen < 30 * dayMs)

pure def lawPressDocumentForRehearsalOnly(seen: int, nowAt: int): bool =
  not(pressSelectionReady(true, true, true, true, false, false, seen, nowAt))

pure def lawPressCannotInventSource(publicFeed: bool, seen: int, nowAt: int): bool =
  not(pressSelectionReady(false, true, true, true, true, publicFeed, seen, nowAt))

pure def lawPressManualChecksRemain(seen: int, nowAt: int): bool =
  pressSelectionReady(false, false, false, false, false, false, seen, nowAt)
```

### Audit the product page and compare supplied revisions

A page's search preview is noindex, nosnippet, limited or unverified, first match wins. An answer is missing,
restricted, backed by an adjacent reference or left for review. Between two revisions a finding is introduced,
resolved, persistent or absent.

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

pure def lawDiscoveryChangeNeedsPrior(observed: bool): bool =
  discoveryChange(false, observed) != "resolved" and discoveryChange(false, observed) != "persistent"

pure def lawDiscoveryExclusion(withheld: bool, limited: bool): bool =
  discoveryPreview(true, withheld, limited) == "noindex"

pure def lawDiscoveryReference(adjacent: bool, restricted: bool, linked: bool): bool =
  (discoveryAnswer(adjacent, restricted, linked) == "reference-present") implies
    (adjacent and not(restricted) and linked)
```

### Read the supplied robots policy for selected product pages

An operator supplies a complete, direct HTTP 200 text/plain observation of the current product origin's
/robots.txt, younger than 24 hours, confirms ownership and selects one to eight distinct canonical public
pages on that origin. Future observations, unsafe URLs and a research pause are refused, and stale or
unsupported input needs review. The audit returns positions, page fingerprints and line numbers, never paths
or directives.

It reads a bounded ASCII subset of RFC 9309: exact agent groups combine case-insensitively, wildcard groups
apply only without an exact group, paths match case-sensitively from the start with `*` and a final `$`, the
longer pattern in bytes wins and Allow wins a tie. Conflicting readings of a trailing wildcard hold, and no
matching rule differs from an explicit Allow. Search crawlers stay separate from model training,
user-triggered retrieval stays unverified, and no snapshot or match establishes publication, crawling,
indexing, ranking, training or citation.

```quint
pure def robotsFresh(seen: int, nowAt: int): bool = freshObservation(seen, nowAt, dayMs)

pure def lawRobotsNoStaleRead(seen: int, nowAt: int): bool =
  robotsFresh(seen, nowAt) implies (seen <= nowAt and nowAt - seen < dayMs)

pure def robotsGroup(exact: bool, wildcard: bool, named: bool): bool = exact or (wildcard and not(named))

pure def robotsPrefer(octets: int, permit: bool, prior: int, priorPermit: bool): bool =
  octets > 0 and (octets > prior or (octets == prior and permit and not(priorPermit)))

pure def robotsReading(fresh: bool, supported: bool, userFetch: bool, matched: bool, permit: bool): str =
  if (userFetch) "unverified"
  else if (not(fresh) or not(supported)) "review"
  else if (not(matched)) "no-match"
  else if (permit) "allow"
  else "disallow"

pure def lawRobotsSpecificGroup(wildcard: bool): bool = not(robotsGroup(false, wildcard, true))

pure def lawRobotsLongerWins(octets: int, prior: int, permit: bool, priorPermit: bool): bool =
  (octets > prior and prior >= 0) implies robotsPrefer(octets, permit, prior, priorPermit)

pure def lawRobotsEqualAllows(octets: int): bool =
  octets > 0 implies (robotsPrefer(octets, true, octets, false) and not(robotsPrefer(octets, false, octets, true)))

pure def lawRobotsNeedsEvidence(fresh: bool, supported: bool, matched: bool, permit: bool): bool =
  (not(fresh) or not(supported)) implies (robotsReading(fresh, supported, false, matched, permit) == "review")

pure def lawRobotsUserRequest(fresh: bool, supported: bool, matched: bool, permit: bool): bool =
  robotsReading(fresh, supported, true, matched, permit) == "unverified"
```

### Scout organizations from one selected public directory

Scout one source while the product is not paused: either a supplied document or one requested public read, on
an unchanged brief and without restricted content. An exclusion, suppression, sensitive link or conflict holds
a listing. A listing scores ten per matching description term and one per matching market. It scores zero if
held, below the minimum terms, missing a required market, or with more than eight of either. Keep at most
sixty companies. A person selects exact retained ones: up to ten for research or twenty for a market map.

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

### Review upcoming events from one public calendar

Inspect supplied static HTML with an explicit observation time, always marked a simulation snapshot, or one
authorized anonymous public directory read anchored to its real capture time, under the directory's limits,
access checks, product exclusions and an unchanged brief. Links, page scripts, attendee and organizer details,
personal profiles and meeting links are never followed, run or returned, and nothing registers or creates
tasks.

A brief goal and one to eight distinct business phrases are required; a phrase matches whole within one
event's name or description, an optional exact brief market must match a published locality, region or
country, and organizing companies are checked against exclusions. Only starts in the requested 1 to 180 day
half-open window count: zoned timestamps compare as instants and all-day dates as calendar dates against the
observation's UTC date. The bounded list, ordered by start, carries the public event link, recorded start and
end, location type and coarse geography, published price range and currency when known, matched terms and an
untrusted source citation, plus the calendar URL, digest, input origin and structured-data position.

An occurrence is identified by its public URL or JSON-LD @id and its start; separate starts stay separate and
agreeing duplicates collapse. Cancellations, postponements and previousStartDate apply across changed URLs
before filtering, even from a private replacement, and conflicting, restricted, superseded or unavailable
occurrences are withheld while moved ones go to review. A link with a query or fragment can withhold an
occurrence at the same public path but is never returned, and a private room is never listed. Missing or mixed
prices stay unknown, a price ceiling needs an explicit free declaration or an upper bound in the selected
currency, and fees, conversions and zero are never inferred. An event is a research lead and implies no
availability, sponsorship, speaking or exhibitor space.

```quint
pure def eventWindow(starts: int, seen: int, days: int): bool =
  days >= 1 and days <= 180 and starts >= seen and starts < seen + days * dayMs

pure def lawEventWindowExcludesPast(starts: int, seen: int, days: int): bool =
  eventWindow(starts, seen, days) implies (starts >= seen and days >= 1 and days <= 180)

pure def eventPrice(limited: bool, comparable: bool, high: int, ceiling: int): bool =
  not(limited) or (comparable and high >= 0 and high <= ceiling)

pure def lawNoUnknownWithinCeiling(high: int, ceiling: int): bool =
  not(eventPrice(true, false, high, ceiling))

pure def eventDisposition(matches: int, inMarket: bool, upcoming: bool, affordable: bool,
    held: bool, changed: bool): str =
  if (held or not(upcoming) or not(affordable) or not(inMarket) or matches < 1 or matches > 8) "withheld"
  else if (changed) "review"
  else "candidate"

pure def lawNoHeldEvent(matches: int, inMarket: bool, upcoming: bool, affordable: bool, changed: bool): bool =
  eventDisposition(matches, inMarket, upcoming, affordable, true, changed) == "withheld"

pure def lawNoChangedEventPromoted(matches: int, inMarket: bool, upcoming: bool, affordable: bool, held: bool): bool =
  eventDisposition(matches, inMarket, upcoming, affordable, held, true) != "candidate"
```

### Select one first-party contact route

A contact route must be named on the organization's own first-party page, and be neither restricted nor
stopped. A person may select only an exact, eligible choice from the latest fresh inspection on an active
brief.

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

## Story: Review an action before release

> As an owner, I want approval bound to one account, recipient,
> message, cost and product, even when several workers are active.

### Claim a reviewed action once and reconcile uncertainty

An exact draft is approved, then reserved once when policy allows. A reserved action whose receipt is lost
becomes uncertain. Evidence confirms a reserved or uncertain action. A draft or approved action can be
cancelled; a reserved or uncertain one only with verified non-delivery. Each action is attempted at most once.
Only an approved, reserved action can contact anyone; reminders, previews, reviews and exports grant nothing
else.

```quint
type Phase = Draft | Approved | Reserved | Uncertain | Confirmed | Cancelled
type Dispatch = { phase: Phase, attempts: int }
pure val initial: Dispatch = { phase: Draft, attempts: 0 }

pure def inFlight(phase: Phase): bool = phase == Reserved or phase == Uncertain

pure def canApprove(d: Dispatch, exact: bool): bool = d.phase == Draft and exact
pure def approve(d: Dispatch, exact: bool): Dispatch = { ...d, phase: Approved }

pure def canReserve(d: Dispatch, allowed: bool): bool = d.phase == Approved and allowed
pure def reserve(d: Dispatch, allowed: bool): Dispatch = { phase: Reserved, attempts: d.attempts + 1 }

pure def canLoseReceipt(d: Dispatch): bool = d.phase == Reserved
pure def loseReceipt(d: Dispatch): Dispatch = { ...d, phase: Uncertain }

pure def canConfirm(d: Dispatch, evidence: bool): bool = evidence and inFlight(d.phase)
pure def confirm(d: Dispatch, evidence: bool): Dispatch = { ...d, phase: Confirmed }

pure def canCancel(d: Dispatch, verified: bool): bool =
  d.phase == Draft or d.phase == Approved or (verified and inFlight(d.phase))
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

### A reservation stays exclusive while the provider is running

Only the holder may settle an active attempt. Anyone else needs a review after its window expires.

```quint
pure def mayReconcile(activeUntil: int, now: int, owns: bool, reviewed: bool): bool =
  owns or (reviewed and activeUntil <= now)

pure def lawActiveAttemptCannotBeCancelled(activeUntil: int, now: int, reviewed: bool): bool =
  (activeUntil > now) implies not(mayReconcile(activeUntil, now, false, reviewed))
```

### Label each action's evidence

First match wins: Withheld once erased, Cancelled, Check provider history while reserved or uncertain,
Awaiting release until confirmed, Human attestation. Otherwise the source labels it: a Sent copy, a provider
receipt, operator evidence or unrecorded; in simulation a simulated copy, an emulated receipt or a browser
rehearsal. Only a social network service gives a receipt, trusted only when confirmed, unerased and not
promoted by metrics. Craigslist and Hacker News are never service channels.

```quint
pure def socialReceiptTrusted(phase: Phase, receipt: bool, erased: bool, promoted: bool): bool =
  phase == Confirmed and receipt and not(erased) and not(promoted)

pure def lawNoHistoricalMetricsProof(phase: Phase, receipt: bool, erased: bool): bool =
  not(socialReceiptTrusted(phase, receipt, erased, true))

pure def lawProviderReceiptMustSurvive(phase: Phase, receipt: bool, erased: bool, promoted: bool): bool =
  socialReceiptTrusted(phase, receipt, erased, promoted) implies (phase == Confirmed and receipt and not(erased))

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

pure def evidenceLabel(simulated: bool, phase: Phase, erased: bool, attestation: bool, signal: str): str =
  if (erased) "Withheld"
  else if (phase == Cancelled) "Cancelled"
  else if (inFlight(phase)) "Check provider history"
  else if (phase != Confirmed) "Awaiting release"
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

pure def lawSimulationStaysDistinct(phase: Phase, attestation: bool, signal: str): bool =
  evidenceLabel(true, phase, false, attestation, signal) != "Provider receipt" and
  evidenceLabel(true, phase, false, attestation, signal) != "Gmail Sent copy"

pure def lawReceiptNeedsConfirmation(phase: Phase, simulated: bool, signal: str): bool =
  (evidenceLabel(simulated, phase, false, false, signal) == "Provider receipt") implies
    (phase == Confirmed and not(simulated) and signal == "provider")

pure def lawRetainHumanMediaCredit(simulated: bool, signal: str): bool =
  evidenceLabel(simulated, Confirmed, false, true, signal) == "Human attestation"
```

### Review a reserved packet in a private browser

A private browser review opens only for the exact, supervised reservation of a healthy account, with its one
attempt. A live manual reservation is distinct from an uncertain delivery. Copying and opening the publisher
wait until the operator finds no earlier submission and checks identity and rights; the publisher opens once
per view, and neither records a delivery.

Each show, reopen, copy or handoff of a reserved reply rechecks the latest matched human message and competing
claims; later human evidence makes an older answer unavailable. Clear the private view on the next protected
interaction. A review failure never settles, retries or releases the reservation; verify provider history and
reconcile the original action separately.

```quint
pure def reservedOnce(d: Dispatch): bool = d.phase == Reserved and d.attempts == 1

pure def handoffAvailable(d: Dispatch, exact: bool, supervised: bool, healthy: bool): bool =
  reservedOnce(d) and exact and supervised and healthy

pure def manualReservation(d: Dispatch, live: bool, manual: bool): bool = live and manual and reservedOnce(d)

pure def handoffProceed(inspection: str, identityChecked: bool, rightsChecked: bool, opened: bool): bool =
  inspection == "absent" and identityChecked and rightsChecked and not(opened)

pure def lawUncertainIsNotAManualReservation(d: Dispatch, live: bool, manual: bool): bool =
  (d.phase == Uncertain) implies not(manualReservation(d, live, manual))

pure def lawHandoffNeedsFreshInspection(inspection: str, opened: bool): bool =
  handoffProceed(inspection, true, true, opened) implies (inspection == "absent" and not(opened))

pure def lawHandoffNeedsBothChecks(identityChecked: bool, rightsChecked: bool): bool =
  handoffProceed("absent", identityChecked, rightsChecked, false) implies (identityChecked and rightsChecked)
```

### Dispatch only within the product and contact limits

A campaign uses only an active account of its own, unpaused product. A stopped, banned or known minor contact
is never touched, and lockdown blocks all contact. A cold touch is sent only from 9:00 to 18:00 in the
recipient's time, at least 14 days after the last one, with fewer than 2 in 30 days and fewer than 2
unanswered, and carries no unsolicited link; follow-ups stop at 3 a day. Each touch also needs quota left
today, an unsuspended channel and a report risk of at most 24. On a link-free platform no touch carries an
unsolicited link. Craigslist never gets automated outbound.

```quint
pure def underCap(used: int, cap: int): bool = used >= 0 and used < cap

pure def roomFor(used: int, amount: int, cap: int): bool = used + amount <= cap

pure def outreachSendable(contactSafe: bool, sentToday: int, dailyOutreachCap: int): bool =
  contactSafe and underCap(sentToday, dailyOutreachCap)

pure val coldCooldownDays: int = 14
pure val maxColdTouches30d: int = 2
pure val maxUnansweredCold: int = 2
pure val maxFollowUpsPerDay: int = 3

pure def contactSafetyEligible(isStopped: bool, isBanned: bool, isKnownMinor: bool, lockdown: bool): bool =
  not(isStopped) and not(isBanned) and not(isKnownMinor) and not(lockdown)

pure def lawKnownMinorNeverContacted(isStopped: bool, isBanned: bool, lockdown: bool): bool =
  not(contactSafetyEligible(isStopped, isBanned, true, lockdown))

pure def lawStoppedNeverContacted(isBanned: bool, isKnownMinor: bool, lockdown: bool): bool =
  not(contactSafetyEligible(true, isBanned, isKnownMinor, lockdown))

pure def contactCooldownAllowed(isCold: bool, isQuietHours: bool, daysSinceCold: int, coldTouches30d: int,
    unansweredCold: int, followUpsToday: int): bool =
  if (isCold) (
    not(isQuietHours)
      and daysSinceCold >= coldCooldownDays
      and underCap(coldTouches30d, maxColdTouches30d)
      and underCap(unansweredCold, maxUnansweredCold)
  ) else underCap(followUpsToday, maxFollowUpsPerDay)

pure def lawColdCooldownBlocksEarlyTouch(isQuietHours: bool, daysSinceCold: int, coldTouches30d: int,
    unansweredCold: int, followUpsToday: int): bool =
  (daysSinceCold < coldCooldownDays) implies not(contactCooldownAllowed(
    true, isQuietHours, daysSinceCold, coldTouches30d, unansweredCold, followUpsToday
  ))

pure def lawUnansweredStreakStopsCold(isQuietHours: bool, daysSinceCold: int, coldTouches30d: int,
    unansweredCold: int, followUpsToday: int): bool =
  (unansweredCold >= maxUnansweredCold) implies not(contactCooldownAllowed(
    true, isQuietHours, daysSinceCold, coldTouches30d, unansweredCold, followUpsToday
  ))

pure def lawBannedOrLockdownNeverContacted(isStopped: bool, isKnownMinor: bool): bool =
  not(contactSafetyEligible(isStopped, true, isKnownMinor, false))
    and not(contactSafetyEligible(isStopped, false, isKnownMinor, true))

pure def lawQuietHoursBlocksCold(daysSinceCold: int, coldTouches30d: int, unansweredCold: int,
    followUpsToday: int): bool =
  not(contactCooldownAllowed(true, true, daysSinceCold, coldTouches30d, unansweredCold, followUpsToday))

pure def lawFollowUpCapStopsFollowUps(isQuietHours: bool, daysSinceCold: int, coldTouches30d: int,
    unansweredCold: int, followUpsToday: int): bool =
  (followUpsToday >= maxFollowUpsPerDay) implies not(contactCooldownAllowed(
    false, isQuietHours, daysSinceCold, coldTouches30d, unansweredCold, followUpsToday
  ))

pure val daysSinceColdValues = Set(-1, 0, 7, 13, 14, 30)
pure val coldTouches30dValues = Set(-1, 0, 1, 2)
pure val unansweredColdValues = Set(-1, 0, 1, 2)
pure val followUpsTodayValues = Set(-1, 0, 2, 3)

pure val maxPlatformReportRisk: int = 24

pure def platformTouchDispatchable(sentToday: int, effectiveDailyCap: int, reportRiskScore: int,
    hasUnsolicitedUrl: bool, requiresLinkFree: bool, contactSafe: bool, cooldownAllowed: bool,
    channelSuspended: bool): bool =
  outreachSendable(contactSafe, sentToday, effectiveDailyCap) and not(channelSuspended) and cooldownAllowed
    and reportRiskScore >= 0 and reportRiskScore <= maxPlatformReportRisk
    and (not(requiresLinkFree) or not(hasUnsolicitedUrl))

pure def lawHighReportRiskOrSuspendedBlocked(sentToday: int, effectiveDailyCap: int, reportRiskScore: int,
    hasUnsolicitedUrl: bool, requiresLinkFree: bool, contactSafe: bool, cooldownAllowed: bool,
    channelSuspended: bool): bool =
  (channelSuspended or reportRiskScore > maxPlatformReportRisk or (requiresLinkFree and hasUnsolicitedUrl))
    implies not(platformTouchDispatchable(
      sentToday, effectiveDailyCap, reportRiskScore,
      hasUnsolicitedUrl, requiresLinkFree, contactSafe, cooldownAllowed, channelSuspended
    ))

pure val effectiveDailyCapValues = Set(0, 2, 8)
pure val reportRiskScoreValues = Set(-1, 0, 24, 25, 50)

pure def sameAccount(product: str, owner: str, active: bool, paused: bool): bool =
  product != "" and product == owner and active and not(paused)

pure def lawNoCrossProductDispatch(product: str, owner: str, active: bool, paused: bool): bool =
  sameAccount(product, owner, active, paused) implies product == owner

pure def touchAllowed(stopped: bool, banned: bool, minor: bool, paused: bool, cold: bool, localHour: int,
  daysSince: int, touches: int, unanswered: int, today: int, count: int, cap: int, risk: int, link: bool, suspended: bool): bool =
  platformTouchDispatchable(count, cap, risk, link, cold,
    contactSafetyEligible(stopped, banned, minor, paused),
    contactCooldownAllowed(cold, localHour < 9 or localHour >= 18, daysSince, touches, unanswered, today), suspended)

pure def lawNoStoppedTouch(cold: bool, localHour: int, daysSince: int, touches: int, unanswered: int, today: int, count: int, cap: int, risk: int): bool =
  not(touchAllowed(true, false, false, false, cold, localHour, daysSince, touches, unanswered, today, count, cap, risk, false, false))

pure def craigslistOutboundAllowed(isCraigslistChannel: bool, isAutomatedOutbound: bool): bool =
  not(isCraigslistChannel and isAutomatedOutbound)

pure def lawCraigslistNeverSendsAutomatedOutbound(isAutomatedOutbound: bool): bool =
  isAutomatedOutbound implies not(craigslistOutboundAllowed(true, isAutomatedOutbound))
```

### Permission covers one route and a stated purpose

Live outreach needs a permission review for this person, and brief exclusions always apply. Permission covers
its own route and purpose while active. SMS and WhatsApp also need consent, even after an introduction.

```quint
pure def eligiblePermission(simulated: bool, reviewed: bool, excluded: bool): bool =
  not(excluded) and (simulated or reviewed)

pure def lawCheckLivePermission(excluded: bool): bool = not(eligiblePermission(false, false, excluded))

pure def permittedRoute(sameRoute: bool, samePurpose: bool, active: bool, mobile: bool, consent: bool): bool =
  sameRoute and samePurpose and active and (not(mobile) or consent)

pure def lawNoMobileThroughIntroduction(sameRoute: bool, samePurpose: bool, active: bool): bool =
  not(permittedRoute(sameRoute, samePurpose, active, true, false))
```

### Recovery is read-only on the product's own healthy account

Recovering replies, receipts, sent mail or a pending publication, even during a pause, only reads the provider
and needs the product's own healthy account. A pending publication is recovered only once it holds no
unexpired reservation; settling still follows "A reservation stays exclusive while the provider is running".
Only a reply from the single verified recipient on the bound thread counts as a response, never a copy or
Reply-To address; bulk mail is left unread.

```quint
pure def mayRecover(owner: bool, healthy: bool, readOnly: bool): bool = owner and healthy and readOnly

pure def lawNoWriteThroughRecovery(owner: bool, healthy: bool): bool = not(mayRecover(owner, healthy, false))

pure def recoverSocial(pending: bool, reserved: bool, untilAt: int, at: int): bool =
  pending and (not(reserved) or mayReconcile(untilAt, at, false, true))

pure def lawActiveSocialClaimHolds(untilAt: int, at: int): bool =
  (untilAt > at) implies not(recoverSocial(true, true, untilAt, at))
```

### Release one expected email with verified consent

A direct send needs approval of the exact packet, the operator's confirmation that it is expected, active
opt-in, a permission review, an allowlisted recipient and the current revision. It is confirmed only by a
unique Gmail Sent copy of the same packet, found through the provider's acknowledgement or the original
Message-ID, and a saved draft only by sent evidence that differs from the draft and local message identifiers.

The email is new, unscheduled plain text from the enrolled address, with a clear sender, postal address and
STOP instructions, and never sent by schedule, agent or batch. The submission is never retried: a lost or
ambiguous outcome stays charged and uncertain. A Sent copy does not prove delivery.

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

pure def distinctSentProof(confirmed: bool, evidence: str, draftId: str, draftMessage: str, localMessage: str): bool =
  not(confirmed) or (evidence != "" and evidence != draftId and evidence != draftMessage and evidence != localMessage)

pure def lawDraftIsNeverProof(draftId: str, draftMessage: str, localMessage: str): bool =
  not(distinctSentProof(true, draftId, draftId, draftMessage, localMessage))
```

### Honor one-click unsubscribe on a reviewed email

An operator registers a product, one email sender and one campaign in an existing workspace. The product
supplies the HTTPS origin, and the registration records the operator's dated evidence that the first-party
endpoint is ready and the outbound signer covers both list headers; provider confirmation still needs an
independent check. The random signing material stays private to the registration, repeating it changes
nothing, and new evidence keeps the opt-out path for mail already submitted.

A registered campaign needs an active email opt-in for the exact campaign, a permission review, a sender that
allows links and the current origin and sender. One recipient-specific opaque URL is bound to the product,
account, campaign, recipient route, message and mode, placed in the reviewed text and sent in both headers,
`List-Unsubscribe: <URL>` and `List-Unsubscribe-Post: List-Unsubscribe=One-Click`, which are verified on the
sole Sent anchor and later inbox reads and never appear on a draft file, generic handoff, reply or
unregistered send. The usual one-message release and recovery checks apply, a changed registration invalidates
outstanding approvals, and the URL and signing material stay out of reports, with quoted links masked in
replies.

The first-party collector accepts the exact path without query or fragment. GET shows a confirmation page
before opt-out and the receipt after, without changing state; behind a trusted proxy the form may send its
first-party origin as referrer, never the token. Only an exact one-click POST of a single field, URL-encoded
or multipart, for a submitted message suppresses its recipient; cross-site submissions, extra fields and
oversized bodies are rejected, with no redirect, measurement, tracking grant, cookie or login. Opt-outs keep
working through a pause, lost analytics consent or a sender change, suppress aliases across products and purge
cached matches in one transaction, and count once against the originating message. Replays succeed without
writing, no reply or delivery is inferred, and erasure removes the token binding but keeps the block.

```quint
pure def listMailAllowed(scoped: bool, reviewed: bool, linksAllowed: bool,
    sameSender: bool, sameSite: bool, emailMessage: bool): bool =
  scoped and reviewed and linksAllowed and sameSender and sameSite and emailMessage

pure def listRelease(registered: bool, linked: bool, exact: bool, gmail: bool): bool =
  (registered or linked) implies (registered and linked and exact and gmail)

pure def unsubscribeAllowed(posted: bool, bound: bool, submitted: bool, recorded: bool): bool =
  posted and bound and submitted and not(recorded)

pure def lawListMailNeedsConsent(scoped: bool, reviewed: bool, linksAllowed: bool, sameSender: bool, sameSite: bool, emailMessage: bool): bool =
  listMailAllowed(scoped, reviewed, linksAllowed, sameSender, sameSite, emailMessage)
    implies (scoped and reviewed and linksAllowed and sameSender and sameSite and emailMessage)

pure def lawListCannotDropHeaders(registered: bool, linked: bool, exact: bool, gmail: bool): bool =
  ((registered or linked) and listRelease(registered, linked, exact, gmail))
    implies (registered and linked and exact and gmail)

pure def lawUnsubscribeRequiresPost(posted: bool, bound: bool, submitted: bool, recorded: bool): bool =
  unsubscribeAllowed(posted, bound, submitted, recorded)
    implies (posted and bound and submitted and not(recorded))

pure def lawUnsubscribeGetAndReplayAreReadOnly(bound: bool, submitted: bool): bool =
  not(unsubscribeAllowed(false, bound, submitted, false)) and
    not(unsubscribeAllowed(true, bound, submitted, true))

pure def lawSubmittedOptOutTakesEffect(recorded: bool): bool =
  unsubscribeAllowed(true, true, true, recorded) == not(recorded)
```

### Check the current placement before suggesting release

A pending placement expires once its deadline passes and is held when it no longer matches the approved
packet. Only a current placement may be suggested for release.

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

### An operator reviews each expected email before local Gmail sends it

Only outbound email the recipient expects qualifies. pending → opening → review → sent; opening → uncertain,
or back to pending after five minutes; uncertain → pending or discarded once its partial draft is discarded;
pending or review → discarded. Only an operator-confirmed review is sent. A Gmail draft handoff follows it:
its claim is opening, its saved draft review and its reconciliation sent or discarded.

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

pure def gmailReviewTransitionAllowed(fromState: GmailReviewState, toState: GmailReviewState,
    draftVerified: bool, recoveryElapsed: bool, partialDiscarded: bool, operatorConfirmedSend: bool): bool =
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

pure def lawGmailSendRequiresReviewAndConfirmation(fromState: GmailReviewState, draftVerified: bool,
    recoveryElapsed: bool, partialDiscarded: bool, operatorConfirmedSend: bool): bool =
  gmailReviewTransitionAllowed(
    fromState, GmailSent, draftVerified, recoveryElapsed, partialDiscarded, operatorConfirmedSend
  ) implies (fromState == GmailReview and operatorConfirmedSend)

pure def lawUncertainDraftRequiresDiscardBeforeRetry(draftVerified: bool, recoveryElapsed: bool,
    operatorConfirmedSend: bool): bool =
  not(gmailReviewTransitionAllowed(
    GmailUncertain, GmailPending, draftVerified, recoveryElapsed, false, operatorConfirmedSend
  ))
```

### Local Gmail stops on takeover, a missing account, an allowlist miss or a spent cap

A draft or send needs a configured account, no takeover, a safe contact and a passing leak check. A send also
needs sending enabled, quota left today and, under allowlist-only, a listed recipient.

```quint
pure def localGmailDispatchable(isSendMode: bool, sendEnabled: bool, accountConfigured: bool,
    needsTakeover: bool, allowlistOnly: bool, recipientAllowlisted: bool, contactSafe: bool,
    leakCheckPass: bool, gmailSentToday: int, gmailDailyCap: int): bool =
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

pure def lawLocalGmailTakeoverBlocksDispatch(isSendMode: bool, sendEnabled: bool, accountConfigured: bool,
    allowlistOnly: bool, recipientAllowlisted: bool, contactSafe: bool, leakCheckPass: bool,
    gmailSentToday: int, gmailDailyCap: int): bool =
  not(localGmailDispatchable(
    isSendMode, sendEnabled, accountConfigured, true,
    allowlistOnly, recipientAllowlisted, contactSafe, leakCheckPass,
    gmailSentToday, gmailDailyCap
  ))

pure def lawLocalGmailMissingAccountBlocksDispatch(isSendMode: bool, sendEnabled: bool, needsTakeover: bool,
    allowlistOnly: bool, recipientAllowlisted: bool, contactSafe: bool, leakCheckPass: bool,
    gmailSentToday: int, gmailDailyCap: int): bool =
  not(localGmailDispatchable(
    isSendMode, sendEnabled, false, needsTakeover,
    allowlistOnly, recipientAllowlisted, contactSafe, leakCheckPass,
    gmailSentToday, gmailDailyCap
  ))

pure def lawLocalGmailAllowlistBlocksUnlistedSend(sendEnabled: bool, accountConfigured: bool,
    needsTakeover: bool, contactSafe: bool, leakCheckPass: bool, gmailSentToday: int, gmailDailyCap: int): bool =
  not(localGmailDispatchable(
    true, sendEnabled, accountConfigured, needsTakeover,
    true, false, contactSafe, leakCheckPass,
    gmailSentToday, gmailDailyCap
  ))

pure def lawLocalGmailCapBlocksSend(sendEnabled: bool, accountConfigured: bool, needsTakeover: bool,
    allowlistOnly: bool, recipientAllowlisted: bool, contactSafe: bool, leakCheckPass: bool,
    gmailSentToday: int, gmailDailyCap: int): bool =
  (gmailSentToday >= gmailDailyCap) implies not(localGmailDispatchable(
    true, sendEnabled, accountConfigured, needsTakeover,
    allowlistOnly, recipientAllowlisted, contactSafe, leakCheckPass,
    gmailSentToday, gmailDailyCap
  ))

pure val gmailSentTodayValues = Set(-1, 0, 4, 5, 50)
pure val gmailDailyCapValues = Set(0, 5, 15, 50)
```

### Each product's Gmail runs in its own signed-in browser profile

An email account set to the browser keeps its own browser profile, which only the owner signs in to. Its sender
is the exact address Gmail shows. Before each draft or send, Gmail in that profile must show exactly one
signed-in account whose address is the account's sender, and any From address in the message must be that sender
too; otherwise nothing is written and the account is not held, since a wrong sign-in is not a takeover. Every
email names its product and is saved as a Gmail draft first; no other release path accepts it. Only the approving
reviewer's confirmation sends it, only when the saved draft still shows the reviewed recipient, subject and body,
and only if the account, brief, permission, opt-outs, quiet hours, cooldown and daily caps allow it at that
moment. The send, not the draft, starts the recipient's cooldown.

A send whose Sent copy was never verified stays uncertain. The approving reviewer can look for that copy again;
it counts only when its sender, recipient, subject and body match, and looking never sends.

```quint
pure def browserMailWritable(signedInAccounts: int, senderSignedIn: bool, fromSender: bool, isSend: bool,
    draftSaved: bool, draftUnchanged: bool, reviewerConfirmed: bool, stillAllowed: bool): bool =
  signedInAccounts == 1 and senderSignedIn and fromSender
    and (not(isSend) or (draftSaved and draftUnchanged and reviewerConfirmed and stillAllowed))

pure def browserSignInHolds(signedInAccounts: int, senderSignedIn: bool): bool = false

pure def browserSentCounts(senderMatches: bool, recipientMatches: bool, contentMatches: bool): bool =
  senderMatches and recipientMatches and contentMatches

pure def lawWrongBrowserAccountNeverWrites(signedInAccounts: int, fromSender: bool, isSend: bool, draftSaved: bool,
    draftUnchanged: bool, reviewerConfirmed: bool, stillAllowed: bool): bool =
  not(browserMailWritable(signedInAccounts, false, fromSender, isSend, draftSaved, draftUnchanged, reviewerConfirmed, stillAllowed))
    and not(browserSignInHolds(signedInAccounts, false))

pure def lawSecondBrowserAccountNeverWrites(senderSignedIn: bool, fromSender: bool, isSend: bool, draftSaved: bool,
    draftUnchanged: bool, reviewerConfirmed: bool, stillAllowed: bool): bool =
  not(browserMailWritable(2, senderSignedIn, fromSender, isSend, draftSaved, draftUnchanged, reviewerConfirmed, stillAllowed))

pure def lawOtherFromAddressNeverWrites(signedInAccounts: int, senderSignedIn: bool, isSend: bool, draftSaved: bool,
    draftUnchanged: bool, reviewerConfirmed: bool, stillAllowed: bool): bool =
  not(browserMailWritable(signedInAccounts, senderSignedIn, false, isSend, draftSaved, draftUnchanged, reviewerConfirmed, stillAllowed))

pure def lawBrowserSendNeedsTheReviewedDraft(signedInAccounts: int, senderSignedIn: bool, fromSender: bool,
    draftSaved: bool, draftUnchanged: bool, reviewerConfirmed: bool, stillAllowed: bool): bool =
  browserMailWritable(signedInAccounts, senderSignedIn, fromSender, true, draftSaved, draftUnchanged, reviewerConfirmed, stillAllowed)
    implies (draftSaved and draftUnchanged and reviewerConfirmed and stillAllowed)

pure def lawBrowserSentNeedsAnExactCopy(senderMatches: bool, recipientMatches: bool, contentMatches: bool): bool =
  browserSentCounts(senderMatches, recipientMatches, contentMatches) implies
    (senderMatches and recipientMatches and contentMatches)

pure val signedInAccountsValues = Set(0, 1, 2)
```

## Story: Attribute replies and honor opt-outs

> As a recipient, I want a refusal to stop contact even if a second agent
> knows me by another handle.

### Suppression follows the recipient across products and channels

Positive, neutral, objecting, declining, stopping and reporting replies count as human responses;
autoresponders and delivery notices do not. A stop, decline, abuse report, known minor or hard bounce
suppresses the recipient on every linked route. Forgetting a contact erases its personal fields, comments,
qualification details, allowlist addresses and mail bindings but keeps suppression hashes and quota history. It
covers one record and names every other record of the same person, in any product; a
later poll or import cannot restore erased data.

```quint
pure def suppress(kind: str): bool =
  kind == "stop" or kind == "decline" or kind == "report" or kind == "minor" or kind == "bounce"

pure def humanReply(kind: str): bool =
  kind == "positive" or kind == "neutral" or kind == "objection" or kind == "decline" or kind == "stop" or kind == "report"

pure def lawStopAlwaysSuppresses(kind: str): bool = (kind == "stop") implies suppress(kind)
```

Opt-outs pulled from The Network with a shared key can be matched to a person only with that key. A ledger that
holds any refuses every message to a contact, from every product, while the key is not set.

```quint
pure def keyedStopsReadable(keyed: bool, hasKey: bool): bool = not(keyed) or hasKey

pure def lawUnreadableStopsHoldOutreach(keyed: bool, hasKey: bool): bool =
  (keyed and not(hasKey)) implies not(keyedStopsReadable(keyed, hasKey))
```

On LinkedIn an explicitly declined invitation refuses further outreach: suppress the recipient and all linked
routes, including pending handoffs. Courtesy words do not undo it; negation, quoted words and questions are
not declines.

Keep a minor disclosure as the primary safety reason across linked routes. A minor never earns human response
credit. If the same matched message also contains an explicit STOP or spam report, retain only a separate flag
for that signal. Count the recipient once in the campaign and the operator agenda. Age alone, held messages
and disputed evidence give no campaign opt-out attribution. Keep suppression after a dispute or erasure.

```quint
pure def replyOptOut(kind: str, secondary: bool, matched: bool, held: bool): bool =
  matched and not(held) and
    (kind == "stop" or kind == "report" or (kind == "minor" and secondary))

pure def lawMinorSafetyIsSeparate(secondary: bool): bool =
  not(humanReply("minor")) and (replyOptOut("minor", secondary, true, false) == secondary)

pure def lawNoAmbiguousOptOut(kind: str, secondary: bool, matched: bool, held: bool): bool =
  (held or not(matched)) implies not(replyOptOut(kind, secondary, matched, held))
```

### Honor prior opt-outs before importing contacts

Before a list comes into a workspace, an owner can map existing refusals to individual email addresses,
international phone numbers or supported social handles; a foreign phone hash alone identifies no route. The
import needs a private file, the export digest, the selected product and mode, owner confirmation and 1 to 500
rows, and one invalid or unaccounted row holds the whole batch.

A named reviewer confirms the exact count-only preview on the same UTC day against the unchanged ledger. The
block applies across all products, even paused or frozen, and to already linked aliases, but never links two
identities for sharing an export. Earlier reasons, times and erasures are preserved, only a hashed receipt and
counts are recorded, a replay adds nothing, and a suppression list never creates contacts, permissions, sends
or campaign activity.

```quint
pure def priorStopsValid(owner: bool, here: bool, sameMode: bool, declared: int, rows: int, valid: int): bool =
  owner and here and sameMode and rows > 0 and rows <= 500 and declared == rows and valid == rows

pure def priorStopDecision(valid: bool, submitted: bool, named: bool, exact: bool, receipt: bool): str =
  if (not(valid) or submitted != named) "hold"
  else if (not(submitted)) "preview"
  else if (receipt) "replay"
  else if (exact) "commit"
  else "hold"

pure def addPriorStop(inScope: bool, retained: bool): bool = inScope and not(retained)

pure def lawPriorStopsWholeBatch(owner: bool, here: bool, sameMode: bool, declared: int, rows: int, valid: int): bool =
  priorStopsValid(owner, here, sameMode, declared, rows, valid) implies
    (owner and here and sameMode and declared == rows and valid == rows and rows > 0 and rows <= 500)

pure def lawPriorStopReview(valid: bool, submitted: bool, named: bool, exact: bool, receipt: bool): bool =
  (priorStopDecision(valid, submitted, named, exact, receipt) == "commit") implies
    (valid and submitted and named and exact and not(receipt))

pure def lawPriorStopReplay(exact: bool): bool = priorStopDecision(true, true, true, exact, true) == "replay"

pure def lawPriorStopPreserved(linked: bool): bool =
  not(addPriorStop(linked, true)) and not(addPriorStop(false, linked))
```

### Count an owner export only on the confirmed conversation

A manually delivered message can receive one private, reviewed, single-author owner inbox export of up to 25
events, listing only the owning product's direct message packets and replies in the same confirmed
conversation, each kept on its parent campaign and channel. It must match the exact reviewed sender, contact,
campaign, account, fingerprint and receipt, the original single recipient, a sent time between reservation and
confirmation, and a single thread. A local unsent file or a pending or uncertain reservation never establishes
delivery, and response credit needs operator confirmation with a stable sent message ID, a verified Sent copy
from the product's own browser profile whose thread the export names and whose sent time may be known only to
the minute, or a local browser receipt in a simulation.

Every credited event names the actual sent message or an earlier matched parent under the same binding,
processed in UTC order; older observations and unverified delivery failures stay out of the counts, and an
automatic notice never authorizes a human follow-up. An author match alone, unknown parent, missing receipt or
disputed evidence can still trigger suppression, even while paused, but an ambiguous opt-out never counts.

A preview writes nothing. A commit binds the product, entire request, evidence digest, ledger head, UTC day
and reviewer, replays once without a second effect and refuses a proof reused for changed evidence. Incoming
IDs are scoped to the owning route, and a contradiction withdraws the event and every reply it justified while
suppressions remain. Content, addresses, thread and message identifiers stay out of output and new records,
and forgetting a contact erases its event evidence, keeping only opaque replay protection and aggregates.
Human reply counts distinguish native Gmail reads, owner exports, manual reports, historical unknowns and
rehearsals, and an owner export never verifies delivery or claims a provider read.

A later review may credit a held human reply once its parent matches or its thread is supplied, on the same
delivery, unchanged event and binding, a confirmed receipt, an exact chronological path and no dispute or
suppression; credit begins at that review so an older draft cannot answer it. Held stops, notices and delivery
failures are never promoted. A changed message or a stop on another delivery in the conversation disputes the
original and its dependent replies, a repeated unchanged message earns nothing, and disputes never reopen. A
reserved or uncertain action without a receipt may consume a proof for safety only; once it is confirmed, one
fresh review of the identical evidence by the same reviewer may reference the new receipt.

```quint
pure def inboxReady(phase: Phase, manualReceipt: bool, stableId: bool, recorded: bool): bool =
  phase == Confirmed and manualReceipt and stableId and recorded

pure def inboxDecision(ready: bool, exactPair: bool, linked: bool, timely: bool, disputed: bool, safety: bool): str =
  if (ready and exactPair and linked and timely and not(disputed)) "match"
  else if (safety) "suppress" else "review"

pure def lawInboxNeedsReceipt(phase: Phase, manualReceipt: bool, stableId: bool, recorded: bool): bool =
  inboxReady(phase, manualReceipt, stableId, recorded) implies
    (phase == Confirmed and manualReceipt and stableId and recorded)

pure def lawInboxNeedsExactPath(ready: bool, exactPair: bool, linked: bool, timely: bool, disputed: bool, safety: bool): bool =
  (inboxDecision(ready, exactPair, linked, timely, disputed, safety) == "match") implies
    (ready and exactPair and linked and timely and not(disputed))

pure def lawInboxPreservesStops(ready: bool, exactPair: bool, linked: bool, timely: bool, disputed: bool): bool =
  inboxDecision(ready, exactPair, linked, timely, disputed, true) != "review"

pure def inboxRepair(held: bool, unchanged: bool, linked: bool, human: bool, blocked: bool, disputed: bool): bool =
  held and unchanged and linked and human and not(blocked) and not(disputed)

pure def lawInboxRepairStaysClosed(held: bool, unchanged: bool, linked: bool, human: bool, blocked: bool, disputed: bool): bool =
  (blocked or disputed or not(human)) implies not(inboxRepair(held, unchanged, linked, human, blocked, disputed))

pure def inboxContradiction(sameDelivery: bool, sameRoot: bool, changed: bool, safety: bool): bool =
  sameRoot and (sameDelivery or changed or safety)

pure def lawInboxNoCrossThreadDispute(sameDelivery: bool, changed: bool, safety: bool): bool =
  not(inboxContradiction(sameDelivery, false, changed, safety))

pure def inboxContinuation(pending: bool, confirmed: bool, identical: bool, reviewer: bool, receipt: bool): bool =
  pending and confirmed and identical and reviewer and receipt

pure def lawInboxProofBound(pending: bool, confirmed: bool, identical: bool, reviewer: bool, receipt: bool): bool =
  inboxContinuation(pending, confirmed, identical, reviewer, receipt) implies
    (pending and confirmed and identical and reviewer and receipt)
```

### An inbox message suppresses a contact only on a bounce or a tracked person's STOP or minor signal

Self-sent mail, bulk newsletters and untracked senders never suppress.

```quint
pure def shouldSuppressFromGmailPoll(isBounce: bool, isSelfAuthor: bool, isBulkNewsletter: bool,
    isTrackedContact: bool, hasStopKeyword: bool, hasMinorSignal: bool): bool =
  isBounce or (
    not(isSelfAuthor)
      and not(isBulkNewsletter)
      and isTrackedContact
      and (hasStopKeyword or hasMinorSignal)
  )

pure def lawTrackedStopSuppresses(isBounce: bool, hasMinorSignal: bool): bool =
  shouldSuppressFromGmailPoll(isBounce, false, false, true, true, hasMinorSignal)

pure def lawSelfSendNeverTriggersSuppression(isBulkNewsletter: bool, isTrackedContact: bool,
    hasStopKeyword: bool, hasMinorSignal: bool): bool =
  not(shouldSuppressFromGmailPoll(false, true, isBulkNewsletter, isTrackedContact, hasStopKeyword, hasMinorSignal))

pure def lawBulkNewsletterNeverTriggersSuppression(isSelfAuthor: bool, isTrackedContact: bool,
    hasStopKeyword: bool, hasMinorSignal: bool): bool =
  not(shouldSuppressFromGmailPoll(false, isSelfAuthor, true, isTrackedContact, hasStopKeyword, hasMinorSignal))

pure def lawUntrackedPersonalEmailNeverTriggersSuppression(isSelfAuthor: bool, isBulkNewsletter: bool,
    hasStopKeyword: bool, hasMinorSignal: bool): bool =
  not(shouldSuppressFromGmailPoll(false, isSelfAuthor, isBulkNewsletter, false, hasStopKeyword, hasMinorSignal))
```

## Story: Coordinate parallel agents

> As an operator, I want each agent and connected assistant to get only the
> work and view it is granted, to report its sources before a dependent agent
> uses the result, and one queue that puts safety, receipts and the next
> campaign step first.

### Agents and outreach stop on STOP, ban, minor, lockdown or a spent quota

An agent turn needs the agent unpaused, not rate-limited, a healthy session, quota left today, and no STOP or
lockdown. Outreach needs a safe contact and quota left today.

```quint
pure def agentTurnDispatchable(agentPaused: bool, rateLimited: bool, sessionHealthy: bool, turnsToday: int,
    dailyTurnCap: int, targetStopped: bool, lockdown: bool): bool =
  not(agentPaused) and not(rateLimited) and sessionHealthy and underCap(turnsToday, dailyTurnCap)
    and not(targetStopped) and not(lockdown)

pure def lawStopFenceBlocksAgentAndOutreach(agentPaused: bool, rateLimited: bool, sessionHealthy: bool,
    turnsToday: int, dailyTurnCap: int, targetBanned: bool, lockdown: bool, sentToday: int,
    dailyOutreachCap: int): bool =
  not(agentTurnDispatchable(agentPaused, rateLimited, sessionHealthy, turnsToday, dailyTurnCap, true, lockdown))
    and not(outreachSendable(contactSafetyEligible(true, targetBanned, false, lockdown), sentToday, dailyOutreachCap))

pure def lawKnownMinorNeverReceivesOutreach(targetStopped: bool, targetBanned: bool, lockdown: bool,
    sentToday: int, dailyOutreachCap: int): bool =
  not(outreachSendable(contactSafetyEligible(targetStopped, targetBanned, true, lockdown), sentToday, dailyOutreachCap))

pure val turnsTodayValues = Set(-1, 0, 1, 2)
pure val dailyTurnCapValues = Set(0, 2)
pure val sentTodayValues = Set(-1, 0, 1, 2)
pure val dailyOutreachCapValues = Set(0, 2)
```

### Only the current worker may return a report for a ready task

A task is assignable when it is pending, its dependencies are ready, any earlier lease has expired and the
daily turn quota and pause allow another turn. Only the holder of an unexpired lease may report. A report
lists its sources; a dependent task becomes ready only after its dependencies report with sources.

```quint
pure def assignable(pending: bool, dependenciesReady: bool, leaseUntil: int, now: int, turns: int, cap: int, paused: bool): bool =
  pending and dependenciesReady and now >= leaseUntil
    and agentTurnDispatchable(false, false, true, turns, cap, false, paused)

pure def ownsWork(holder: str, worker: str, leaseUntil: int, now: int): bool =
  holder != "" and holder == worker and now < leaseUntil

pure def lawExclusiveLease(holder: str, worker: str, leaseUntil: int, now: int): bool =
  ownsWork(holder, worker, leaseUntil, now) implies (worker == holder and now < leaseUntil)

pure def lawNoPrematureAssignment(leaseUntil: int, now: int, turns: int, cap: int): bool =
  not(assignable(true, false, leaseUntil, now, turns, cap, false))
```

### Reserve and reconcile each CLI agent call

Every model call stays within the positive daily token and cost caps, with cost in microdollars. On an active
product with no call awaiting review, each CLI call reserves a positive token estimate within those caps. It
also reserves a positive cost, unless it runs on a confirmed fixed subscription. Until reconciled, exposure is
the larger of reserved and observed usage.

A running call stays reserved. A successful subscription call with reported usage settles at zero; every other
finished or overdue call needs review. A review takes one unique provider record and never lowers the observed
token count.

```quint
pure def agentBudgetRoom(active: bool, clear: bool, fixedPlan: bool, confirmedPlan: bool,
    tokens: int, estimatedTokens: int, tokenCap: int, cost: int, estimatedCost: int, costCap: int): bool =
  active and clear and estimatedTokens > 0 and fixedPlan == confirmedPlan
    and (if (fixedPlan) estimatedCost == 0 else estimatedCost > 0)
    and llmBudgetWithinCaps(tokens, estimatedTokens, tokenCap, cost, estimatedCost, costCap)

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

pure def llmBudgetWithinCaps(tokensUsedToday: int, estimatedTokens: int, dailyTokenCap: int,
    costMicrosToday: int, estimatedCostMicros: int, dailyCostCapMicros: int): bool =
  tokensUsedToday >= 0 and estimatedTokens >= 0 and dailyTokenCap > 0
    and roomFor(tokensUsedToday, estimatedTokens, dailyTokenCap) and costMicrosToday >= 0
    and estimatedCostMicros >= 0 and dailyCostCapMicros > 0
    and roomFor(costMicrosToday, estimatedCostMicros, dailyCostCapMicros)

pure def lawTokenCapBlocksLlm(tokensUsedToday: int, estimatedTokens: int, dailyTokenCap: int,
    costMicrosToday: int, estimatedCostMicros: int, dailyCostCapMicros: int): bool =
  (tokensUsedToday + estimatedTokens > dailyTokenCap) implies not(llmBudgetWithinCaps(
    tokensUsedToday, estimatedTokens, dailyTokenCap, costMicrosToday, estimatedCostMicros, dailyCostCapMicros
  ))

pure def lawCostCapBlocksLlm(tokensUsedToday: int, estimatedTokens: int, dailyTokenCap: int,
    costMicrosToday: int, estimatedCostMicros: int, dailyCostCapMicros: int): bool =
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

### Offline commands open no ledger and grant nothing

An offline command takes no database, live mode or output path. It opens no ledger, writes no files, contacts
no service and grants no access, approval or release.

A portable operator skill takes no product or input and carries only the published playbooks, never product
facts, private paths, credentials, prices, permissions or customer data.

A launch preview runs on its own planning resource and scope, with the same issuer, operator, client and
session checks as product tools. It reads one private settings file over HTTP and none locally, and offers
only the launch kit. It accepts one built-in motion, public name, HTTPS page, offer, audience, markets and
goal, and rejects private references, files, credentials, contact instructions, financial terms, review IDs
and extra fields without quoting them. It returns the normal unarmed kit and the fields discovery still needs,
never an internal identifier or approval; the owner reviews the saved offer before a simulation.

A provider settings check reads only the fixed setting names of every provider or one named one. A nonblank
value records presence only, a different access or publication switch is a hold, and extra requirements such
as video publication never hold a text post. A complete set leaves identity, token, scopes, ownership,
permission and provider approval unverified, and the check never returns values, fragments, lengths,
fingerprints or account identifiers.

```quint
pure def offlineOnly(database: bool, liveMode: bool, fileOutput: bool): bool =
  not(database or liveMode or fileOutput)

pure def portableSkill(noInputs: bool, database: bool, liveMode: bool, fileOutput: bool): bool =
  noInputs and offlineOnly(database, liveMode, fileOutput)

pure def lawPortableSkillIsIsolated(noInputs: bool, database: bool, liveMode: bool, fileOutput: bool): bool =
  portableSkill(noInputs, database, liveMode, fileOutput) implies
    (not(database) and not(liveMode) and not(fileOutput) and noInputs)

pure def planningTransport(httpMode: bool, inputCount: int, settingsFile: bool, database: bool,
    liveMode: bool, fileOutput: bool): bool =
  offlineOnly(database, liveMode, fileOutput) and
    (if (httpMode) inputCount == 1 and settingsFile else inputCount == 0 and not(settingsFile))

pure def planningScope(resourcePath: str, reviewMode: bool): str =
  if (resourcePath == "/mcp/plan" and not(reviewMode)) "autogtm:plan:preview" else ""

pure def planningTool(toolKey: str, publicOffer: bool): bool = toolKey == "gtm_launch_kit" and publicOffer

pure def lawPlanningNeverOpensLedger(httpMode: bool, inputCount: int, settingsFile: bool, liveMode: bool, fileOutput: bool): bool =
  not(planningTransport(httpMode, inputCount, settingsFile, true, liveMode, fileOutput))

pure def lawPlanningResourceIsSeparate(resourcePath: str, reviewMode: bool): bool =
  (planningScope(resourcePath, reviewMode) != "") implies (resourcePath == "/mcp/plan" and not(reviewMode))

pure def lawPlanningOnlyPreviews(toolKey: str, publicOffer: bool): bool =
  planningTool(toolKey, publicOffer) implies (toolKey == "gtm_launch_kit" and publicOffer)

pure def connectionSelection(provider: str, selected: bool, extra: bool, database: bool, liveMode: bool, fileOutput: bool): bool =
  not(extra) and offlineOnly(database, liveMode, fileOutput) and
  (if (selected) provider == "email" or provider == "apollo" or serviceChannel(provider) else provider == "")

pure def connectionSetting(present: bool, expected: bool): str =
  if (not(present)) "missing" else if (not(expected)) "check-setting" else "present"

pure def connectionAssessment(missing: bool, different: bool): str =
  if (missing) "missing" else if (different) "held" else "unverified"

pure def lawLocalSettingsNeverOpenWorkspace(provider: str, selected: bool, extra: bool, database: bool, liveMode: bool, fileOutput: bool): bool =
  connectionSelection(provider, selected, extra, database, liveMode, fileOutput) implies
    (not(extra or database or liveMode or fileOutput) and
      (not(selected) or provider == "email" or provider == "apollo" or serviceChannel(provider)))

pure def lawLocalSettingsNeverVerifyAccess(missing: bool, different: bool): bool =
  (connectionAssessment(missing, different) == "unverified") == not(missing or different) and
  connectionAssessment(missing, different) != "verified"

pure def lawLocalSettingsReportPresenceOnly(present: bool, expected: bool): bool =
  (connectionSetting(present, expected) == "present") == (present and expected)
```

### A connected assistant gets one narrow view

An assistant request needs an authenticated operator, the configured client and audience, the selected
product's scope and a current token.

It sees only the selected product's tasks and summaries, each behind a session key that hides its audience,
campaign and worker token, and only facts shared for assistant use. It may prepare drafts from a reviewed
campaign preview of 1 to 25 recipients while the offer stands and has not expired, but cannot approve,
release, publish, change a contact or buy enrichment.

```quint
pure def assistantAllowed(authenticated: bool, client: bool, audience: bool, scoped: bool, currentToken: bool): bool =
  authenticated and client and audience and scoped and currentToken

pure def lawNoForeignAssistant(authenticated: bool, client: bool, scoped: bool, currentToken: bool): bool =
  not(assistantAllowed(authenticated, client, false, scoped, currentToken))

pure def assistantPreviewSize(count: int): bool = count > 0 and count <= 25

pure def assistantMayPrepare(available: bool, reviewed: bool, now: int, expires: int, count: int): bool =
  available and reviewed and now < expires and assistantPreviewSize(count)

pure def lawWithdrawnOfferCannotDraft(reviewed: bool, now: int, expires: int, count: int): bool =
  not(assistantMayPrepare(false, reviewed, now, expires, count))
```

### Review one redacted campaign proposal with ChatGPT

An operator may ask ChatGPT about one current, redacted campaign preview of eligible recipients (the same 1 to
25 limit) whose cited claims are shared. A claim noted `Share claim with assistant` may also be used in
assistant research; `Proposal reviews only` limits it to proposal reviews.

Sharing needs the operator's confirmation and a sealed, still-current proposal. Access lasts less than an hour
from the preview, by both elapsed and wall-clock time, and ends at midnight. Once opened, only that session
may read and answer, once. Expiry, or forgetting a contact in the segment, retires a pending review.

Feedback quotes the reviewed material and holds one to six revisions and checks. An answer waits for the
operator's review.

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
  active and exact and assistantPreviewSize(eligible) and cited and shared and redacted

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

pure def lawChatReviewForgetSelection(withinWindow: bool): bool = chatReviewRetire(true, withinWindow, true)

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

During a freeze the queue shows only safety and receipt checks. Order: safety, receipts, overdue, due,
blocked, agent work, other work, setup, then later work. Undated work ranks by group; dated later work always
ranks last. A contact shows its restriction first, then a hold, missing permission or a dated follow-up. A
linked outgoing message stays held until its own evidence is current. When a domain exclusion applies, a
reviewed CSV contact without an employer domain stays restricted; when that is its only restriction and no
action is pending, the queue shows one blocked private employer review.

```quint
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

pure def lawLaterRanksLast(category: str, blocked: bool): bool =
  (category != "safety" and category != "receipts") implies agendaPriority(category, blocked, "later") == 8

pure def lawOnlyFrozenRecovery(category: str): bool =
  agendaVisible(false, category) implies (category == "safety" or category == "receipts")

pure def lawNoRestrictedFollowUp(authorized: bool, busy: bool, dated: bool): bool =
  agendaContact(true, authorized, busy, dated) == "restricted"
```

### The queue shows every application, gig and brand item waiting on the owner

An application waits on the owner exactly when the owner has a move on it: finish one only the owner can
send, answer a missing fact, settle a click with no answer, or clear or keep a possible duplicate.
Openings queued or prepared show once, as work for the owner's next run. A drafted answer, letter or reply
waits until the owner approves its current version. A gig waits while a package
change awaits approval, a proposal is drafted and unsent, or a received payment lacks proof. A gig the
owner has not skipped also waits before its contract while its low profit is not accepted, and before its
proposal while red flags other than low profit put it up for review. Brand work
waits while acquisition is paused or blocked, today's invites are used up, a post is in review or a
resource awaits approval. Open setup questions show while an application needs answers, once the
product has gigs or brand work, or once the owner has begun setup. Each item points to the private report
that holds its ID and names the owner's command; the queue itself acts on nothing.

```quint
pure def gigWaitsOnOwner(stage: str, skipped: bool, flagged: bool, lowProfit: bool, accepted: bool): str =
  if (skipped or not(stage == "research" or stage == "proposed")) "none"
  else if (lowProfit and not(accepted)) "gig-low-profit"
  else if (flagged and stage == "research") "gig-review"
  else "none"

pure def setupShown(openQuestions: int, inUse: bool): bool = openQuestions > 0 and inUse

pure def lawUnacceptedLowProfitWaitsOnTheOwner(flagged: bool): bool =
  gigWaitsOnOwner("research", false, flagged, true, false) == "gig-low-profit"
    and gigWaitsOnOwner("proposed", false, flagged, true, false) == "gig-low-profit"

pure def lawAContractedOrSkippedGigNeverWaits(gigStep: str, flagged: bool, lowProfit: bool, accepted: bool): bool =
  ((gigStep == "hired" or gigStep == "paid" or gigStep == "lost") implies gigWaitsOnOwner(gigStep, false, flagged, lowProfit, accepted) == "none")
    and gigWaitsOnOwner(gigStep, true, flagged, lowProfit, accepted) == "none"

pure val gigStepValues = Set("research", "proposed", "hired", "paid", "lost")

pure def lawNoSetupItemWithoutAnOpenQuestion(inUse: bool): bool = not(setupShown(0, inUse))
```

### An answer covers only the human messages recorded before it

A later human message makes an unreserved answer stale, so the message stays visible until a newer answer is
confirmed. Keep one private reminder per parent action for its latest unanswered, matched human reply;
answering one of two questions to the same contact leaves the other reminder open.

Several private drafts may address one unanswered message, but at most one may be approved or proceed to
delivery. Recheck the latest matched human response on the same parent on drafting, approval, reservation,
release and a reserved handoff. An approval, reservation, uncertain attempt or confirmation holds competing
answers; a cancelled answer releases its claim only after an audited cancellation with evidence. Withdrawing a
credited human reply invalidates earlier answers on that parent, an older surviving question cannot revive
them, a withdrawal alone never authorizes a new reply, and existing delivery claims stay until independently
reconciled.

```quint
pure def answerCurrent(draftSeq: int, lastIncoming: int): bool = lastIncoming > 0 and draftSeq > lastIncoming

pure def conversationAnswered(incomingSeq: int, confirmedDraftSeq: int): bool =
  answerCurrent(confirmedDraftSeq, incomingSeq)

pure def lawPendingAnswerStaysVisible(incomingSeq: int): bool = not(conversationAnswered(incomingSeq, 0))

pure def lawLateQuestionNeedsFreshAnswer(draftSeq: int, incomingSeq: int): bool =
  incomingSeq >= draftSeq implies
    (not(answerCurrent(draftSeq, incomingSeq)) and not(conversationAnswered(incomingSeq, draftSeq)))

pure def answerReviewBoundary(incomingSeq: int, withdrawalSeq: int): int =
  if (incomingSeq > 0 and withdrawalSeq > incomingSeq) withdrawalSeq else incomingSeq

pure def lawNoRevivedAnswer(draftSeq: int, incomingSeq: int, withdrawalSeq: int): bool =
  withdrawalSeq >= draftSeq implies
    not(answerCurrent(draftSeq, answerReviewBoundary(incomingSeq, withdrawalSeq)))

pure def lawWithdrawalAloneCannotAuthorize(withdrawalSeq: int): bool =
  answerReviewBoundary(0, withdrawalSeq) == 0

pure def answerClaims(phase: Phase, draftSeq: int, incomingSeq: int, cancelledWithProof: bool): bool =
  answerCurrent(draftSeq, incomingSeq) and phase != Draft and
    not(phase == Cancelled and cancelledWithProof)

pure def answerAvailable(draftSeq: int, incomingSeq: int, proposed: bool, occupied: bool): bool =
  incomingSeq > 0 and not(occupied) and (proposed or answerCurrent(draftSeq, incomingSeq))

pure def lawOneAnswerAtATime(draftSeq: int, incomingSeq: int, proposed: bool): bool =
  not(answerAvailable(draftSeq, incomingSeq, proposed, true))

pure def lawAnswerNeedsRealResponse(draftSeq: int, proposed: bool, occupied: bool): bool =
  not(answerAvailable(draftSeq, 0, proposed, occupied))

pure def lawUncertainAnswerHolds(draftSeq: int, incomingSeq: int): bool =
  answerCurrent(draftSeq, incomingSeq) implies answerClaims(Uncertain, draftSeq, incomingSeq, false)

pure def lawLaterHumanReopens(draftSeq: int, incomingSeq: int, phase: Phase): bool =
  incomingSeq > draftSeq implies not(answerClaims(phase, draftSeq, incomingSeq, false))

pure def lawCancelledAnswerReleases(draftSeq: int, incomingSeq: int): bool =
  not(answerClaims(Cancelled, draftSeq, incomingSeq, true))
```

### Check a sole unanswered direct message after fourteen days

A sole confirmed, reviewed direct message sent with consent or a documented introduction surfaces one private
thread check fourteen full days after confirmation. It needs no saved follow-up date, no other active or
confirmed direct attempt on the recipient's linked routes, no recorded response, no unresolved mail review and
no attributed outcome, and a recheck of current permission, fit, account, brief, campaign, opportunity and
safety. A missing response never establishes silence, permission or a reason to send.

```quint
pure def unansweredReviewAt(verified: int): int = verified + 2 * weekMs

pure def unansweredReview(verified: int, now: int, confirmed: bool, authorized: bool,
    sole: bool, activity: bool, planned: bool): bool =
  verified > 0 and now >= unansweredReviewAt(verified) and confirmed and authorized
    and sole and not(activity) and not(planned)

pure def lawReviewNeedsTwoWeeks(verified: int, now: int, confirmed: bool, authorized: bool,
    sole: bool, activity: bool, planned: bool): bool =
  unansweredReview(verified, now, confirmed, authorized, sole, activity, planned) implies
    (now - verified >= 1209600000 and confirmed and authorized and sole and not(planned))

pure def lawAnyActivityHoldsReview(verified: int, now: int, confirmed: bool, authorized: bool,
    sole: bool, planned: bool): bool =
  not(unansweredReview(verified, now, confirmed, authorized, sole, true, planned))
```

### See which products need attention in a workspace

A selection names one or more distinct, existing products, or nothing is shown. Rank each product by safety
checks, then unresolved receipts, then its own first agenda item.

Ties break by product ID. Each product shows its own response base, opportunities, measured spend, exposure,
sales and funds, never pooled, with unknowns kept unknown and no private names or message bodies, and the
addresses it sends email from or that it has none. Each product
name links to its campaign dashboard, which links back.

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

Discovery starts with a job watch for job and recruiting motions, fund research then an investor map for
fundraising, and a company scout then a market map otherwise. Before a preview, point once to the missing
opportunity for a qualifying role: recruiter or employer for jobs, also candidate for recruiting, buyer,
customer or partner for GPUs, investor for fundraising, the adapter's roles otherwise, and none for product
sales.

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

A cycle starts on an active product's current brief revision with the exact reviewed plan of one to eight
steps, never repeating an earlier cycle and with no other cycle running. Each stage continues only while the
product is active, the revision is current, the lease is held and nothing has failed.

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

## Story: Qualify contacts

> As a founder, freelancer, job seeker or brand owner, I want every buyer,
> client, employer, partner, journalist or investor I import, enrich or hear
> from scored on reviewed fit and kept in research until a person documents
> permission to contact them, spending credits only on a single reviewed,
> relevant work profile.

Imports, selections and reviews grant no permission, draft nothing and contact no one; only a match spends
credit.

### Unknown fit earns no credit and evidence comes before outreach

Fit scores audience 25, market 15, stage 15, deal size 15 and a warm introduction 20, plus 5 for one source or
10 for two; unknown fit scores nothing. A lead needs a source, a documented basis and a profile, must not be
blocked, and never comes from Craigslist.

Imported professional contacts start with unknown fit. A separate contact review compares the current
audience, market, stage and size against an existing public source or a record in the approved brief, keeping
unknown dimensions false. It needs an adult confirmation, a dated operator attestation to the exact proposal,
an exact reviewed preview, rechecked scope, source, restrictions and workspace, and no unresolved delivery. It
recomputes the score without adding sources or editing identity, permissions, introduction or routes, may
lower fit, and binds the prior row and brief revision. Evidence is observed within the last 30 UTC dates, and
a saved capture is usable, dated no later than its observation and older than the attestation; a refreshed
capture, replaced attestation or revised brief needs fresh review.

Every imported professional contact needs a reviewed fit decision, bound in the packet, before its first
outreach message, and preparing, approving or releasing a new message needs current audience and market
support. A later positive review never restores a stale approval, fit attestations stay out of agent evidence
and advertising claims, and fit alone never unlocks delivery, replies or consent.

```quint
pure def fitPoints(audience: bool, market: bool, stage: bool, dealSize: bool, introduction: bool, sources: int): int =
  (if (audience) 25 else 0) + (if (market) 15 else 0) + (if (stage) 15 else 0)
    + (if (dealSize) 15 else 0) + (if (introduction) 20 else 0)
    + (if (sources >= 2) 10 else if (sources == 1) 5 else 0)

pure def lawScoreRange(audience: bool, market: bool, stage: bool, dealSize: bool, introduction: bool, sources: int): bool =
  fitPoints(audience, market, stage, dealSize, introduction, sources) >= 0
    and fitPoints(audience, market, stage, dealSize, introduction, sources) <= 100

pure def eligibleLead(sources: int, hasBasis: bool, hasProfile: bool, fromCraigslist: bool, blocked: bool): bool =
  sources > 0 and hasBasis and hasProfile and not(fromCraigslist) and not(blocked)

pure def lawNoCraigslistLead(sources: int, hasBasis: bool, hasProfile: bool): bool =
  not(eligibleLead(sources, hasBasis, hasProfile, true, false))

pure def fitDecision(exact: bool, reviewed: bool, supported: bool, operating: bool, eligible: bool, inFlight: bool): bool =
  exact and reviewed and supported and operating and eligible and not(inFlight)

pure def fitCurrent(audience: bool, market: bool, hasReview: bool, sameBrief: bool, unchanged: bool, fresh: bool): bool =
  audience and market and (not(hasReview) or (sameBrief and unchanged and fresh))

pure def fitBound(hasReview: bool, sameDecision: bool, ready: bool): bool =
  sameDecision and (not(hasReview) or ready)

pure def lawFitRequiresReview(exact: bool, reviewed: bool, supported: bool, operating: bool, eligible: bool, inFlight: bool): bool =
  fitDecision(exact, reviewed, supported, operating, eligible, inFlight) implies
    (exact and reviewed and supported and operating and eligible and not(inFlight))

pure def lawReviewedFitExpires(audience: bool, market: bool, sameBrief: bool, unchanged: bool): bool =
  not(fitCurrent(audience, market, true, sameBrief, unchanged, false))

pure def lawNoStaleFitApproval(hasReview: bool, ready: bool): bool = not(fitBound(hasReview, false, ready))

pure def messageFit(fromCsv: bool, hasReview: bool, sameDecision: bool, ready: bool): bool =
  (not(fromCsv) or hasReview) and fitBound(hasReview, sameDecision, ready)

pure def lawImportedMessagesRequireFit(hasReview: bool, sameDecision: bool, ready: bool): bool =
  messageFit(true, hasReview, sameDecision, ready) implies (hasReview and sameDecision and ready)
```

### Keep professional research separate from permission

A research contact becomes usable for outreach only when a named reviewer documents a basis on the exact
preview, with no pending action, and a restricted contact stays restricted. Every permission preview binds the
exact approved brief revision, including audience and campaign definitions, and a revised brief needs a new
preview. The original employer is rechecked against current exclusions before permission or fit review and
before outreach. A correction or hold keeps any valid follow-up date, time zone and queue priority, and a due
review stays blocked and confers no permission.

New rows of a reviewed roster or selected CSV need an exact configured segment, while explicit manual records
stay available for research. An audience correction is offered only for a previously unmapped research contact
with no action, opportunity or measurement history, and needs the exact audience and campaign, a fresh adult
review and a named operator's acknowledgement of the contact, permission history, mode and brief. It refuses
restricted sources, suppressed or excluded subjects, a changed or incompatible scope and any reassignment of a
valid audience, keeps independent evidence, provenance, routes, permission limits and the former segment's
exclusions, and withdraws audience fit; the corrected contact needs a fresh fit review and campaign-scoped
permission before use, and the agenda points to the correction first.

```quint
pure def contactReview(exact: bool, reviewed: bool, restricted: bool, evidence: bool, pending: bool): bool =
  exact and reviewed and not(restricted) and evidence and not(pending)

pure def lawRestrictedStaysRestricted(exact: bool, reviewed: bool, evidence: bool, pending: bool): bool =
  not(contactReview(exact, reviewed, true, evidence, pending))

pure def correctAudience(unmapped: bool, selected: bool, eligible: bool, unused: bool, compatible: bool): bool =
  unmapped and selected and eligible and unused and compatible

pure def correctedScope(repaired: bool, scoped: bool): bool = repaired implies scoped

pure def correctedFit(repaired: bool, reviewed: bool): bool = repaired implies reviewed

pure def lawNoAudienceCorrectionAfterUse(unmapped: bool, selected: bool, eligible: bool, compatible: bool): bool =
  not(correctAudience(unmapped, selected, eligible, false, compatible))

pure def lawNoRetargetingMappedContacts(eligible: bool, unused: bool, compatible: bool): bool =
  not(correctAudience(false, true, eligible, unused, compatible))

pure def lawCorrectionCannotSupplyFitOrPermission(repaired: bool): bool =
  repaired implies (not(correctedScope(repaired, false)) and not(correctedFit(repaired, false)))
```

### Import a reviewed list of professional contacts

A reviewed CSV imports whole or not at all: at least one eligible row, no rejected row, a fresh observation
and a ready roster. Each new contact keeps its CSV origin and validated employer domain privately; manual
prospects and rosters cannot assign them, and a duplicate row, similar ID or missing fit is no import. When a
domain exclusion applies, imports and contacts without a known employer domain are held, and the domain is
never inferred from a profile, linked page, route or permission edit.

An operator may verify a missing employer domain on a reviewed CSV origin without changing the person,
company, audience, profiles, sources, permission, introduction or scope, or replacing a known domain. It needs
a separate adult review, a supplied public employer domain and an exact employer-name fact from a current,
usable, direct page on that host or its www alias, captured within the last 30 UTC dates; supplied HTML counts
only in simulation, personal, shared, restricted, redirected and private sources are refused, domain
exclusions apply to both aliases, and a work email on file must agree.

The operator attests to the exact private decision after the capture, bound to the contact, original receipt,
brief revision, mode, permission history, employer, capture and outstanding messages, and a changed capture or
replaced attestation invalidates the named reviewer's preview. Freezes, suppression, restricted professional
data, unresolved deliveries and any applicable exclusion, including an earlier corrected segment, refuse it.
The original receipt and evidence digests stay; every fit dimension and decision clears, the score is
recomputed without new sources, points or permission, no older draft or approval is reused, and the fit review
applies before new outreach.

```quint
pure def prospectBatch(eligible: int, rejected: int, fresh: bool, rosterReady: bool): bool =
  eligible > 0 and rejected == 0 and fresh and rosterReady

pure def lawNoPartialProspectImport(eligible: int, rejected: int, fresh: bool, rosterReady: bool): bool =
  (rejected > 0 or not(fresh) or not(rosterReady)) implies
    not(prospectBatch(eligible, rejected, fresh, rosterReady))

pure def employerCheckable(fromCsv: bool, hasEmployer: bool, domainRules: bool): bool =
  not(fromCsv) or hasEmployer or not(domainRules)

pure def lawUnknownEmployerHeld(domainRules: bool): bool =
  domainRules implies not(employerCheckable(true, false, domainRules))

pure def employerCorrection(imported: bool, known: bool, matchesEmployer: bool,
    compatible: bool, eligible: bool, outstanding: bool): bool =
  imported and not(known) and matchesEmployer and compatible and eligible and not(outstanding)

pure def lawNoEmployerReplacement(imported: bool, matchesEmployer: bool, compatible: bool,
    eligible: bool, outstanding: bool): bool =
  not(employerCorrection(imported, true, matchesEmployer, compatible, eligible, outstanding))

pure def lawOnlyMissingCsvEmployer(imported: bool, known: bool, matchesEmployer: bool,
    compatible: bool, eligible: bool, outstanding: bool): bool =
  employerCorrection(imported, known, matchesEmployer, compatible, eligible, outstanding)
    implies (imported and not(known) and matchesEmployer and compatible and eligible and not(outstanding))

pure def employerProof(usable: bool, fresh: bool, capture: int, attestation: int,
    reviewed: bool, exact: bool): bool =
  usable and fresh and researchRenewed(capture, attestation) and reviewed and exact

pure def lawEmployerNeedsLaterReview(usable: bool, fresh: bool, capture: int, attestation: int,
    reviewed: bool, exact: bool): bool =
  employerProof(usable, fresh, capture, attestation, reviewed, exact)
    implies (usable and fresh and capture > 0 and attestation > capture and reviewed and exact)
```

### Review first-party inquiries without granting permission

An owner can review one private first-party form record for the product's exact HTTPS origin, mode and
audience, with a unique opaque submission reference, a distinct proof per event and an exact named review. A
request must be less than 30 days old and from a verified adult, may reuse only one fresh matching profile in
the product, and refuses conflicting identities, ambiguous aliases, owned addresses, exclusions, suppression
and duplicate open requests. A new profile starts in research with no permission or fit, and an inquiry never
changes fit, permissions, appointments, stages or outcomes.

Pending requests show in due order, the first review due 24 hours after submission even during a hold. An
answer counts only on an independently confirmed, reviewed and receipted email created after intake for the
exact contact, route and campaign, and each response is used once. A verified withdrawal blocks linked routes
even during a pause or before intake, when it records only a private receipt and suppression guard, and may
follow an answer. Forgetting removes personal history and keeps one-way replay guards.

```quint
pure def inquiryPurpose(motion: str, purpose: str, role: str): bool =
  (motion == "product" and purpose == "demo" and role == "buyer") or
  (motion == "gpu" and purpose == "capacity" and role == "buyer") or
  (motion == "job" and purpose == "job" and (role == "employer" or role == "recruiter")) or
  (motion == "recruit" and purpose == "application" and role == "candidate") or
  (motion == "fundraise" and purpose == "funding" and role == "investor")

pure def inquiryIntake(active: bool, scoped: bool, identity: bool, blocked: bool,
    pending: bool, seen: int, nowAt: int): bool =
  active and scoped and identity and not(blocked) and not(pending) and seen > 0 and
    freshObservation(seen, nowAt, 30 * dayMs)

pure def inquiryAnswer(bound: bool, confirmed: bool, receipt: bool, unique: bool,
    intake: int, created: int, verified: int, nowAt: int): bool =
  bound and confirmed and receipt and unique and intake > 0 and
    intake <= created and created <= verified and verified <= nowAt

pure def inquiryTransition(prior: str, changeKind: str, matched: bool, freshProof: bool, valid: bool): bool =
  matched and freshProof and valid and
    ((changeKind == "submit" and prior == "") or
     (changeKind == "answer" and prior == "submit") or
     (changeKind == "withdraw" and (prior == "" or prior == "submit" or prior == "answer")))

pure def previewCommit(valid: bool, confirmed: bool, exact: bool): str =
  if (not(valid)) "refuse"
  else if (not(confirmed)) "preview"
  else if (exact) "record"
  else "refuse"

pure def inquiryDecision(valid: bool, supplied: bool, exact: bool, owner: bool): str =
  previewCommit(valid and supplied == owner, supplied, exact)

pure def inquiryDue(seen: int): int = seen + dayMs

pure def lawInquiryNoRestrictedIntake(active: bool, scoped: bool, identity: bool, seen: int, nowAt: int): bool =
  not(inquiryIntake(active, scoped, identity, true, false, seen, nowAt))

pure def lawInquiryNoUnconfirmedAnswer(bound: bool, intake: int, created: int, verified: int, nowAt: int): bool =
  not(inquiryAnswer(bound, false, true, true, intake, created, verified, nowAt))

pure def lawInquiryWithdrawalStops(changeKind: str, valid: bool): bool =
  not(inquiryTransition("withdraw", changeKind, true, true, valid))

pure def lawInquiryNoProofReplay(prior: str, changeKind: str, matched: bool): bool =
  not(inquiryTransition(prior, changeKind, matched, false, true))

pure def lawInquiryNeedsOwner(valid: bool, exact: bool): bool =
  inquiryDecision(valid, true, exact, false) == "refuse" and
    inquiryDecision(valid, true, false, true) == "refuse"
```

### An out-of-network candidate is invited once, after value and a positive signal

The candidate is a confirmed adult scoring 70 to 100 with a safe contact, and intake is not paused. A
first-party inquiry is such a candidate: its submission is the positive signal, a confirmed answer is the
value delivered, and a permission review is the one invitation.

```quint
pure val minIntakeQualityScore: int = 70

pure def outOfNetworkCandidatePromotable(adult: bool, qualityScore: int, valueDelivered: bool,
    explicitPositiveSignal: bool, contactSafe: bool, queuePaused: bool, priorInviteCount: int): bool =
  adult and qualityScore >= minIntakeQualityScore and qualityScore <= 100 and valueDelivered
    and explicitPositiveSignal and contactSafe and not(queuePaused) and priorInviteCount == 0

pure def lawIntakeRequiresAdultQualityValueAndOnceOnly(adult: bool, qualityScore: int, valueDelivered: bool,
    explicitPositiveSignal: bool, contactSafe: bool, queuePaused: bool, priorInviteCount: int): bool =
  outOfNetworkCandidatePromotable(
    adult, qualityScore, valueDelivered,
    explicitPositiveSignal, contactSafe, queuePaused, priorInviteCount
  ) implies (
    adult
      and qualityScore >= minIntakeQualityScore
      and valueDelivered
      and explicitPositiveSignal
      and contactSafe
      and not(queuePaused)
      and priorInviteCount == 0
  )

pure val qualityScoreValues = Set(-1, 40, 69, 70, 95, 101)
pure val priorInviteCountValues = Set(-1, 0, 1, 2)
```

### A match needs an approved selection and credit room

Matching a profile needs a selected search result and an approved decision, and lockdown, suppression and
known minors block every call. Matching a profile spends one paid credit, so it needs billing armed and room
in the daily and monthly caps.

```quint
pure def matchCreditsWithinCaps(creditsUsedToday: int, requestedCredits: int, dailyCreditCap: int,
    creditsUsedMonth: int, monthlyCreditCap: int, billingArmed: bool): bool =
  requestedCredits == 0 or (
    billingArmed
      and roomFor(creditsUsedToday, requestedCredits, dailyCreditCap)
      and roomFor(creditsUsedMonth, requestedCredits, monthlyCreditCap)
  )

pure def matchCreditsAuthorized(creditsUsedToday: int, requestedCredits: int, dailyCreditCap: int,
    creditsUsedMonth: int, monthlyCreditCap: int, billingArmed: bool, lockdown: bool, isSuppressed: bool,
    isKnownMinor: bool): bool =
  requestedCredits >= 0 and creditsUsedToday >= 0 and creditsUsedMonth >= 0 and dailyCreditCap >= 0
    and monthlyCreditCap >= 0 and not(lockdown) and not(isSuppressed) and not(isKnownMinor)
    and matchCreditsWithinCaps(creditsUsedToday, requestedCredits, dailyCreditCap, creditsUsedMonth, monthlyCreditCap, billingArmed)

pure def lawMatchCreditsRespectCapsAndSafety(creditsUsedToday: int, requestedCredits: int,
    dailyCreditCap: int, creditsUsedMonth: int, monthlyCreditCap: int, billingArmed: bool, lockdown: bool,
    isSuppressed: bool, isKnownMinor: bool): bool =
  matchCreditsAuthorized(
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

pure def matchAllowed(selected: bool, approved: bool, dayUsed: int, dayCap: int, monthUsed: int, monthCap: int,
  armed: bool, paused: bool, blocked: bool, minor: bool): bool =
  selected and approved and matchCreditsAuthorized(dayUsed, 1, dayCap, monthUsed, monthCap, armed, paused, blocked, minor)

pure def lawNoUnapprovedMatch(dayUsed: int, dayCap: int, monthUsed: int, monthCap: int, armed: bool): bool =
  not(matchAllowed(true, false, dayUsed, dayCap, monthUsed, monthCap, armed, false, false, false))
```

### A match must keep the selected employer

A matched profile must be in scope, name the selected employer and match the expected domain when one is
given. A changed employer invalidates the match.

```quint
pure def matchEmployer(selected: str, observed: str, expectedDomain: str, actualDomain: str, inScope: bool): bool =
  inScope and selected != "" and selected == observed and (expectedDomain == "" or expectedDomain == actualDomain)

pure def lawMatchRejectsEmployerChange(selected: str, observed: str, expectedDomain: str, actualDomain: str): bool =
  (selected != observed or (expectedDomain != "" and expectedDomain != actualDomain))
    implies not(matchEmployer(selected, observed, expectedDomain, actualDomain, true))
```

### Match one reviewed shortlist employer without losing the evidence

A shortlist match needs the product, a current reviewed employer binding, one exact, adult-confirmed Apollo
search selection, a named reviewer and explicit authorization of at most one credit. The search is scoped to
that single employer domain with a company name matching the reviewed source; a masked result relies on the
exact domain filter only when it omits the domain, and a cached or returned profile must supply that domain.
The shortlist, employer evidence and restrictions are rechecked on the current UTC clock in the reservation
transaction, cached results included, and anything stale, changed, suppressed or mismatched is refused before
credit is reserved under the ordinary Apollo budget and cache rules.

A response is rechecked too: a change while a match is outstanding neither makes the result usable nor frees
the credit, and an uncertain credit waits for reconciliation. A match never authorizes an import, a send or
contact.

```quint
pure def shortlistDomain(expectedHost: str, filterHost: str, candidateHost: str, searching: bool): bool =
  expectedHost != "" and filterHost == expectedHost
    and (candidateHost == expectedHost or (searching and candidateHost == ""))

pure def lawShortlistNamesReturnedDomain(expectedHost: str, filterHost: str, candidateHost: str): bool =
  shortlistDomain(expectedHost, filterHost, candidateHost, false)
    implies (expectedHost != "" and candidateHost == expectedHost and filterHost == expectedHost)

pure def lawShortlistMasksOnlySearch(expectedHost: str, filterHost: str, candidateHost: str, searching: bool): bool =
  (shortlistDomain(expectedHost, filterHost, candidateHost, searching) and candidateHost != expectedHost)
    implies (searching and candidateHost == "" and filterHost == expectedHost)

pure def shortlistMatch(ready: bool, aligned: bool, unchanged: bool, sameDomain: bool,
    sameName: bool, restricted: bool, maximumCredits: int): bool =
  ready and aligned and unchanged and sameDomain and sameName
    and not(restricted) and maximumCredits == 1

pure def lawNoStaleShortlistMatch(ready: bool, aligned: bool, unchanged: bool,
    sameDomain: bool, sameName: bool, restricted: bool, maximumCredits: int): bool =
  shortlistMatch(ready, aligned, unchanged, sameDomain, sameName, restricted, maximumCredits)
    implies (ready and aligned and unchanged and not(restricted))

pure def lawOnlyOneReviewedEmployer(ready: bool, aligned: bool, unchanged: bool,
    sameDomain: bool, sameName: bool, restricted: bool, maximumCredits: int): bool =
  shortlistMatch(ready, aligned, unchanged, sameDomain, sameName, restricted, maximumCredits)
    implies (sameDomain and sameName and maximumCredits == 1)
```

### Save reviewed Apollo matches as research contacts

A local import takes 1 to 25 selected profiles for one product, segment, role and time zone. Each needs a
current verified business match, its selection fingerprint and a dated fact naming that employer on its own
public site, present in the latest direct observation; supplied HTML counts only in simulation, and the adults
are reviewed independently. Each match keeps its exact linked routes, and an expanded identity, a route shared
in the batch or owned elsewhere in the workspace, a suppressed route or an excluded contact is refused without
identifying the person, product or row.

A named operator commits only the whole unchanged private preview, bound to the ordered selections, matches,
employer observations and capture order, product, brief revision, mode and destination, and everything is
rechecked in one transaction. The verified employer is kept for later exclusion and affiliation checks, and
outreach still needs separate fit and permission reviews.

```quint
pure def apolloImportMember(verified: bool, employer: bool, exactRoutes: bool,
    owned: bool, restricted: bool): bool =
  verified and employer and exactRoutes and not(owned) and not(restricted)

pure def apolloImportReady(count: int, eligible: int, operating: bool,
    mapped: bool, distinct: bool): bool =
  count >= 1 and count <= maxSelection and eligible == count and operating and mapped and distinct

pure def apolloImportAllowed(count: int, eligible: int, operating: bool,
    mapped: bool, distinct: bool, exact: bool, reviewed: bool): bool =
  apolloImportReady(count, eligible, operating, mapped, distinct) and exact and reviewed

pure def lawApolloImportKeepsOwnership(verified: bool, employer: bool,
    exactRoutes: bool, owned: bool, restricted: bool): bool =
  (owned or restricted or not(exactRoutes)) implies
    not(apolloImportMember(verified, employer, exactRoutes, owned, restricted))

pure def lawApolloImportIsAtomic(count: int, eligible: int, operating: bool,
    mapped: bool, distinct: bool, exact: bool, reviewed: bool): bool =
  apolloImportAllowed(count, eligible, operating, mapped, distinct, exact, reviewed)
    implies (eligible == count and eligible > 0 and eligible <= maxSelection and
      operating and mapped and distinct and exact and reviewed)
```

### Honor employer-site suppression on Apollo outreach

An imported Apollo contact's outreach checks the exact recorded employer page and both forms of the employer
home page at draft, approval and release, and holds when the page is missing or the site is suppressed or
excluded. The same homepage with or without www and a trailing slash is one site. A workspace site stop
applies across products to an exact copy of the Apollo ID or verified work email, including addresses stored
under another channel, without disclosing the other product; brief exclusions stay local.

A personal stop stays on the person's linked routes and never becomes a company-wide stop through a website on
the record, and a shared employer page is employer evidence, not the individual's identity. Direct website
stops cover equivalent addresses, an existing site stop is never downgraded, and the person's opt-out and
inbound reconciliation stay available.

```quint
pure def employerStopIsPersonal(existsAlready: bool, personal: bool, directSite: bool): bool =
  not(directSite) and (not(existsAlready) or personal)

pure def employerReference(apollo: bool, workplace: bool, employerPage: bool): bool =
  apollo and workplace and employerPage

pure def lawEmployerReferenceRequiresWorkIdentity(apollo: bool, workplace: bool, employerPage: bool): bool =
  employerReference(apollo, workplace, employerPage) implies (apollo and workplace and employerPage)

pure def apolloAliasHeld(samePerson: bool, sameAddress: bool, siteStopped: bool): bool =
  (samePerson or sameAddress) and siteStopped

pure def lawEmployerSiteStopPersists(directSite: bool): bool =
  not(employerStopIsPersonal(true, false, directSite))

pure def lawPersonalStopNeverExpandsToEmployer(existsAlready: bool): bool =
  employerStopIsPersonal(existsAlready, true, false) and not(employerStopIsPersonal(existsAlready, true, true))

pure def lawApolloAliasNeedsExactMatch(siteStopped: bool): bool =
  not(apolloAliasHeld(false, false, siteStopped)) and apolloAliasHeld(false, true, true) and apolloAliasHeld(true, false, true)

pure def apolloOutreachSite(imported: bool, missing: bool, restricted: bool): bool =
  not(imported) or (not(missing) and not(restricted))

pure def lawNoSuppressedApolloSite(missing: bool): bool = not(apolloOutreachSite(true, missing, true))

pure def lawApolloSiteIndependentWithoutImport(missing: bool, restricted: bool): bool =
  apolloOutreachSite(false, missing, restricted)
```

### Select imported buyers for one reviewed shortlist employer

Review one current product or GPU employer binding with its committed Apollo import receipt, campaign and
contact route, and choose 1 to 25 distinct Apollo person IDs. Each resolves, in input order, to one distinct
local buyer in that audience on the exact receipt, professional identity, employer name and domain, audience,
route, current verified match and linked identities; similar names, higher scores or another audience never
substitute. Any missing, ambiguous, restricted or stale buyer refuses the whole selection, with no fallback
contact.

The private result shows each matched local ID and its first unresolved review, checking fit, permission and
qualification in that order. A configured campaign needs explicit campaign permission and a single ready open
opportunity in it, GPU sales always need an opportunity, and an unscoped product sale may proceed without one;
only then is a pilot preview suggested.

```quint
pure def shortlistBuyer(currentEmployer: bool, forSale: bool, exactImport: bool,
  sameCompany: bool, sameAudience: bool, buyer: bool, restricted: bool): bool =
  currentEmployer and forSale and exactImport and sameCompany and sameAudience and buyer and not(restricted)

pure def shortlistBuyerSelection(total: int, uniquePeople: int, matched: int, localIds: int): bool =
  total >= 1 and total <= maxSelection and total == uniquePeople and matched == total and localIds == total

pure def shortlistBuyerStep(fit: bool, permission: bool, qualified: bool): str =
  if (not(fit)) "fit-review" else if (not(permission)) "permission-review"
  else if (not(qualified)) "qualification-review" else "pilot-review"

pure def lawShortlistBuyerRequiresExactEmployer(currentEmployer: bool, exactImport: bool,
  sameCompany: bool, sameAudience: bool, restricted: bool): bool =
  shortlistBuyer(currentEmployer, true, exactImport, sameCompany, sameAudience, true, restricted) implies
    (currentEmployer and exactImport and sameCompany and sameAudience and not(restricted))

pure def lawNoPartialBuyerSelection(total: int, uniquePeople: int, matched: int, localIds: int): bool =
  shortlistBuyerSelection(total, uniquePeople, matched, localIds) implies
    (total > 0 and total <= maxSelection and uniquePeople == total and matched == total and localIds == total)

pure def lawPilotBuyerNeedsAllReviews(fit: bool, permission: bool, qualified: bool): bool =
  (shortlistBuyerStep(fit, permission, qualified) == "pilot-review") implies (fit and permission and qualified)
```

### Review progress across shortlisted employers

One private read resumes a product or GPU sales queue from one saved shortlist, committed Apollo import,
campaign and route, with an owner-only review file, 1 to 10 distinct employer positions and 1 to 25 distinct
people in total, at least one per position and none repeated across employers. Each employer and its buyers
are rechecked together under the single-employer selection rule; a held group shows only its position and
hold, order is preserved, and valid groups show only opaque local contact IDs, review steps and command names.

Progress is checked on the exact product, buyer, destination, route and campaign, and outstanding receipts,
restrictions and replies always point to the agenda, even for held groups. An exact outstanding attempt is
reconciled first, ambiguous or bounced evidence goes to review, and open or delivered work for the buyer or a
linked address, including silent delivery under another route or campaign, leads only to an opaque agenda
check. Erased records are disregarded, and no other product, campaign or address is credited.

An existing draft or approval is reviewed before anything new is prepared, lapsed checks on pending work or an
unanswered response are flagged, and a pending message tied to a replaced fit review needs evidence review
even when the new review is positive. Only receipt-backed confirmations and matched human replies along the
same thread, checked by parent and account, count; an unanswered response differs from an answered
conversation and from confirmation alone, cancellation needs history review, and only a buyer with no such
work returns to fit, permission, qualification or pilot review.

```quint
pure def buyerQueueScope(groups: int, positions: int, runs: int, people: int, distinctPeople: int): bool =
  groups >= 1 and groups <= 10 and positions == groups and runs == 1 and
    people >= groups and people <= maxSelection and distinctPeople == people

pure def buyerQueueConflict(related: bool, exact: bool, erased: bool, cancelled: bool, sameCampaign: bool): bool =
  related and not(exact or erased) and (sameCampaign or not(cancelled))

pure def buyerQueueEvidence(sent: int, verified: int, complete: bool, disputed: bool,
  reported: int, credited: int): bool =
  sent == verified and complete and not(disputed) and reported == credited

pure def buyerQueueStaleFit(message: bool, pending: bool, matches: bool): bool =
  message and pending and not(matches)

pure def lawBuyerQueueHoldReplacedFit(message: bool, pending: bool): bool =
  (buyerQueueStaleFit(message, pending, false) == (message and pending)) and
    not(buyerQueueStaleFit(message, pending, true))

pure def buyerQueueProgress(unresolved: bool, held: bool, conflict: bool, draft: bool, approved: bool,
  confirmed: bool, human: bool, unanswered: bool, cancelled: bool, reviewStep: str): str =
  if (unresolved) "receipt-review"
  else if (held) "evidence-review"
  else if (conflict or (draft and approved)) "agenda-review"
  else if ((draft or approved or unanswered) and reviewStep != "pilot-review") "evidence-review"
  else if (draft) "draft-review"
  else if (approved) "approval-review"
  else if (confirmed and human and unanswered) "response-review"
  else if (confirmed and human) "conversation-history"
  else if (confirmed) "confirmed"
  else if (cancelled) "cancellation-review"
  else reviewStep

pure def buyerQueueCommand(progress: str): str =
  if (progress == "fit-review" or progress == "permission-review") "contact-review"
  else if (progress == "qualification-review") "opportunity-preview"
  else if (progress == "pilot-review") "launch-run"
  else if (progress == "confirmed" or progress == "conversation-history" or progress == "cancellation-review") "status"
  else "agenda"

pure def lawBuyerQueueBoundaries(groups: int, positions: int, runs: int, people: int, distinctPeople: int): bool =
  buyerQueueScope(groups, positions, runs, people, distinctPeople) implies
    (groups > 0 and groups <= 10 and positions == groups and runs == 1 and
      people >= groups and people <= maxSelection and distinctPeople == people)

pure def lawBuyerQueueValidRange(groups: int, people: int): bool =
  (groups >= 1 and groups <= 10 and people >= groups and people <= maxSelection)
    implies buyerQueueScope(groups, groups, 1, people, people)

pure def lawBuyerQueueAliasHeld(sameCampaign: bool): bool =
  buyerQueueConflict(true, false, false, false, sameCampaign) and
    not(buyerQueueConflict(true, false, true, false, sameCampaign))

pure def lawBuyerQueueCompleteThread(sent: int, verified: int, complete: bool, disputed: bool,
  reported: int, credited: int): bool =
  buyerQueueEvidence(sent, verified, complete, disputed, reported, credited) implies
    (sent == verified and complete and not(disputed) and reported == credited)

pure def lawBuyerQueueReceiptFirst(held: bool, conflict: bool, draft: bool, approved: bool,
  confirmed: bool, human: bool, unanswered: bool, cancelled: bool): bool =
  buyerQueueProgress(true, held, conflict, draft, approved, confirmed, human, unanswered, cancelled, "pilot-review") == "receipt-review"

pure def lawBuyerQueueCheckEvidenceFirst(conflict: bool, approved: bool, unanswered: bool): bool =
  buyerQueueProgress(false, true, conflict, false, approved, true, true, unanswered, false, "pilot-review") == "evidence-review"

pure def lawBuyerQueueReviewExpiredPermission(approved: bool): bool =
  buyerQueueProgress(false, false, false, not(approved), approved, false, false, false, false, "permission-review") == "evidence-review"

pure def lawBuyerQueueUnansweredNeedsConfirmedHuman(confirmed: bool, human: bool, unanswered: bool): bool =
  (buyerQueueProgress(false, false, false, false, false, confirmed, human, unanswered, false, "pilot-review") == "response-review")
    implies (confirmed and human and unanswered)

pure def lawBuyerQueueNoRepeatPilot(unresolved: bool, held: bool, conflict: bool, draft: bool, approved: bool,
  confirmed: bool, cancelled: bool): bool =
  (buyerQueueCommand(buyerQueueProgress(unresolved, held, conflict, draft, approved, confirmed, false, false, cancelled, "pilot-review")) == "launch-run")
    implies not(unresolved or held or conflict or draft or approved or confirmed or cancelled)
```

## Story: Lease a healthy account

> As an operator, I want every session to run on one healthy device
> bound to its product, and a security challenge to pause all further work
> until a person resolves it.

### Warm-up caps never decrease

A device takes no actions before day 1, then 5 a day through day 3, 12 through day 7, 25 through day 14, 50
through day 30 and 80 after. A Gmail sender sends 5 a day through day 3, including day 0, 15 through day 7, 30
through day 14 and 50 after; a positive override can only lower its cap.

```quint
pure def warmupDailyCap(warmupDay: int): int =
  if (warmupDay < 1) 0
  else if (warmupDay <= 3) 5
  else if (warmupDay <= 7) 12
  else if (warmupDay <= 14) 25
  else if (warmupDay <= 30) 50
  else 80

pure def lawWarmupCapMonotone(dayA: int, dayB: int): bool =
  (dayA <= dayB) implies (warmupDailyCap(dayA) <= warmupDailyCap(dayB))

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

### A phone step needs the device online, unleased, safe, under its warm-up cap and free of takeover, lockdown and STOP

A phone is safe between 35 and 80 percent battery and 0 and 41 °C.

```quint
pure val deviceBatteryMin: int = 35
pure val deviceBatteryMax: int = 80
pure val deviceTempMinC: int = 0
pure val deviceTempMaxC: int = 41

pure def deviceBatterySafe(batteryPct: int, tempC: int): bool =
  batteryPct >= deviceBatteryMin and batteryPct <= deviceBatteryMax and tempC >= deviceTempMinC
    and tempC <= deviceTempMaxC

pure def deviceStepDispatchable(deviceOnline: bool, leasedByOther: bool, needsTakeover: bool, batteryPct: int,
    tempC: int, actionsToday: int, warmupDay: int, lockdown: bool, targetStopped: bool): bool =
  deviceOnline and not(leasedByOther) and not(needsTakeover) and deviceBatterySafe(batteryPct, tempC)
    and underCap(actionsToday, warmupDailyCap(warmupDay)) and not(lockdown) and not(targetStopped)

pure def lawHotOrLowBatteryBlocked(deviceOnline: bool, leasedByOther: bool, needsTakeover: bool,
    batteryPct: int, tempC: int, actionsToday: int, warmupDay: int, lockdown: bool, targetStopped: bool): bool =
  (batteryPct < deviceBatteryMin or batteryPct > deviceBatteryMax or tempC < deviceTempMinC or tempC > deviceTempMaxC) implies
    not(deviceStepDispatchable(deviceOnline, leasedByOther, needsTakeover, batteryPct, tempC, actionsToday, warmupDay, lockdown, targetStopped))

pure def lawLeasedOrStoppedDeviceBlocked(deviceOnline: bool, leasedByOther: bool, needsTakeover: bool,
    batteryPct: int, tempC: int, actionsToday: int, warmupDay: int, lockdown: bool, targetStopped: bool): bool =
  (not(deviceOnline) or leasedByOther or lockdown or targetStopped) implies
    not(deviceStepDispatchable(deviceOnline, leasedByOther, needsTakeover, batteryPct, tempC, actionsToday, warmupDay, lockdown, targetStopped))

pure def lawTakeoverBlocksDeviceStep(deviceOnline: bool, leasedByOther: bool, batteryPct: int, tempC: int,
    actionsToday: int, warmupDay: int, lockdown: bool, targetStopped: bool): bool =
  not(deviceStepDispatchable(
    deviceOnline, leasedByOther, true, batteryPct, tempC, actionsToday, warmupDay, lockdown, targetStopped
  ))

pure val batteryPctValues = Set(20, 34, 35, 55, 80, 81, 92)
pure val tempCValues = Set(-1, 0, 32, 41, 42, 45)
pure val actionsTodayValues = Set(-1, 0, 4, 5, 12, 80)
pure val warmupDayValues = Set(0, 1, 3, 4, 7, 8, 14, 15, 30, 31)
pure val dayAValues = warmupDayValues
pure val dayBValues = warmupDayValues
```

### A session needs a safe device lease and no challenge

A session needs a safe device lease: everything a phone step needs, no VoIP SIM, and 1 to 300 seconds long. A
challenge holds its account and blocks every session until a person resolves it.

```quint
pure val deviceLeaseMaxSeconds: int = 300

pure def deviceLeaseDurationAndCarrierSafe(leaseSeconds: int, isVoipSim: bool): bool =
  leaseSeconds > 0 and leaseSeconds <= deviceLeaseMaxSeconds and not(isVoipSim)

pure def lawVoipOrInvalidLeaseBlocked(deviceOnline: bool, leasedByOther: bool, needsTakeover: bool,
    batteryPct: int, tempC: int, actionsToday: int, warmupDay: int, lockdown: bool, targetStopped: bool,
    leaseSeconds: int, isVoipSim: bool): bool =
  (isVoipSim or leaseSeconds <= 0 or leaseSeconds > deviceLeaseMaxSeconds) implies
    not(sessionReady(
      deviceOnline, leasedByOther, needsTakeover, batteryPct, tempC,
      actionsToday, warmupDay, lockdown, targetStopped, leaseSeconds, isVoipSim
    ))

pure val leaseSecondsValues = Set(-1, 0, 60, 300, 301)

pure def sessionReady(online: bool, busy: bool, challenged: bool, battery: int, temperature: int,
    today: int, day: int, lockdown: bool, stopped: bool, duration: int, voip: bool): bool =
  deviceStepDispatchable(online, busy, challenged, battery, temperature, today, day, lockdown, stopped)
    and deviceLeaseDurationAndCarrierSafe(duration, voip)

pure def lawChallengeStopsSession(online: bool, busy: bool, battery: int, temperature: int, today: int, day: int, duration: int): bool =
  not(sessionReady(online, busy, true, battery, temperature, today, day, false, false, duration, false))

pure def holdAccount(challenge: bool, alreadyHeld: bool): bool = challenge or alreadyHeld

pure def lawNoHoldWithoutChallenge(challenge: bool): bool =
  not(challenge) implies not(holdAccount(challenge, false))
```

### Bind an enrolled device to one product and one active session

A live account leases only through its enrolled physical device, with the matching device and the same
product; only a simulated account may go without one. A device is free only with no lease, pending dispatch or
unresolved hold on any of its accounts. Its warm-up day is the reported day, capped by the attested day plus
the days since enrollment, so a new account cannot advance it.

```quint
pure def handsetBound(simulated: bool, physical: bool, enrolled: bool, sameDevice: bool, sameProduct: bool): bool =
  if (enrolled) physical and sameDevice and sameProduct
  else simulated and sameDevice

pure def handsetFree(leased: bool, pending: bool, challenged: bool): bool =
  not(leased) and not(pending) and not(challenged)

pure def handsetDay(initialDay: int, firstDay: int, utcDay: int, reportedDay: int): int =
  if (utcDay < firstDay) 0
  else if (initialDay + utcDay - firstDay < reportedDay) initialDay + utcDay - firstDay
  else reportedDay

pure def lawLivePhoneNeedsBinding(physical: bool, sameDevice: bool, sameProduct: bool): bool =
  not(handsetBound(false, physical, false, sameDevice, sameProduct))

pure def lawCannotShareHandsetAcrossProducts(simulated: bool, physical: bool, sameDevice: bool): bool =
  not(handsetBound(simulated, physical, true, sameDevice, false))

pure def lawHoldBlocksSiblingLease(pending: bool, challenged: bool): bool =
  not(handsetFree(true, pending, challenged))

pure def lawNewAccountCannotAdvanceRamp(initialDay: int, firstDay: int, utcDay: int, reportedDay: int): bool =
  (utcDay >= firstDay) implies handsetDay(initialDay, firstDay, utcDay, reportedDay) <= initialDay + utcDay - firstDay
```

### Keep the shared handset quota when the clock moves back

A new lease, preflight or step must be at or after the latest recorded device operation on every account using
the device, even when a lease has expired or was revoked. Only a later UTC day starts a new quota.

```quint
pure def handsetClock(storedDay: int, today: int, lastAt: int, nowAt: int): bool =
  today >= storedDay and nowAt >= lastAt

pure def lawRollbackCannotRestoreQuota(storedDay: int, today: int, lastAt: int, nowAt: int): bool =
  (today < storedDay or nowAt < lastAt) implies not(handsetClock(storedDay, today, lastAt, nowAt))
```

### Check the placement device before offering a handoff

A due device placement is held when the device is unavailable or its shared daily warm-up quota is spent.
Without a lease it asks for one; with one it asks the holder for a fresh reading.

```quint
pure def placementDevice(leased: bool, available: bool, used: int, level: int): str =
  if (not(available and underCap(used, warmupDailyCap(level)))) "device-held"
  else if (not(leased)) "device-lease"
  else "device-reading"

pure def lawNoPlacementWithoutLease(available: bool, used: int, level: int): bool =
  placementDevice(false, available, used, level) != "device-reading"

pure def lawSharedDeviceQuotaHolds(leased: bool, available: bool, used: int, level: int): bool =
  used >= warmupDailyCap(level) implies placementDevice(leased, available, used, level) == "device-held"
```

### A leased device is rechecked at execution

A device step runs only for the lease holder before expiry, with a matching binding, a reading less than 30
seconds old and a device that may dispatch: online, healthy, within warm-up and with no takeover, lockdown or
stop.

```quint
pure def deviceRelease(holder: str, worker: str, leaseUntil: int, now: int, matched: bool,
  observed: int, online: bool, battery: int, temperature: int, used: int, day: int,
  takeover: bool, paused: bool, stopped: bool): bool =
  matched and ownsWork(holder, worker, leaseUntil, now) and freshObservation(observed, now, 30000)
    and deviceStepDispatchable(online, false, takeover, battery, temperature, used, day, paused, stopped)

pure def lawLeaseExpiryPreventsUse(holder: str, expiry: int, now: int, observed: int): bool =
  (expiry <= now) implies not(deviceRelease(holder, holder, expiry, now, true, observed, true, 50, 20, 0, 1, false, false, false))
```

## Story: Measure acquisition

> As a growth lead, I want outcomes tied to their confirmed source and
> compared only on complete evidence.

Every review and report here is read-only: it writes nothing, contacts no one, spends nothing and grants no
permission, and no result implies causation, identity or complete coverage.

### Count each reached recipient once

A recipient enters the response base only for confirmed outreach that reached them, did not hard-bounce and is
not a follow-up. The response rate is responses per recipient in basis points, at most 10,000, zero when
nobody was contacted or responded, and shown only when someone was contacted and no reply awaits review. A
human refusal counts as a response; automated notices and manual opt-outs do not.

Distinct matched human answers to confirmed follow-ups count under the original recipient, account, channel
and campaign, each keeping its own source and following the exact parent chain into the original delivery
period, even after erasure. Direct and follow-up messages report separately beside the combined human total.
An unrelated delivery never replaces a missing or bounced parent, follow-ups never grow the delivery base, and
a bounced follow-up never removes the original delivery.

```quint
pure def followUpResponse(reached: bool, bounced: bool): bool = reached and not(bounced)

pure def lawNoExtraRecipient(bounced: bool): bool = not(followUpResponse(false, bounced))

pure def responseBase(confirmed: bool, hasRecipient: bool, bounced: bool, followUp: bool): bool =
  confirmed and hasRecipient and not(bounced) and not(followUp)

pure def lawBouncesAreExcluded(confirmed: bool, hasRecipient: bool, followUp: bool): bool =
  not(responseBase(confirmed, hasRecipient, true, followUp))

pure def greater(a: int, b: int): int = if (a > b) a else b

pure def lesser(a: int, b: int): int = if (a < b) a else b

pure def responseBps(responses: int, contacted: int): int =
  if (contacted <= 0 or responses <= 0) 0 else if (responses >= contacted) 10000 else (responses * 10000) / contacted

pure def lawEmptyRate(responses: int): bool = responseBps(responses, 0) == 0

pure def shownRate(responses: int, contacted: int, ambiguous: int): int =
  if (contacted <= 0 or ambiguous > 0) -1 else responseBps(responses, contacted)

pure def lawUnresolvedRateHidden(responses: int, contacted: int, ambiguous: int): bool =
  ambiguous > 0 implies shownRate(responses, contacted, ambiguous) == -1
```

### Compare replies after seven full days

Measure from each recipient's first confirmed, unbounced delivery in the group; a second message or follow-up
never resets the clock. Each recipient counts at most once for a matched human response and once for a
positive one, by recording time even for a delayed export, including a reply recorded exactly seven days after
first delivery; later human replies count separately. The opt-out, bounce, dispute and exact parent rules
above apply.

Waiting recipients show separately; after seven full days they join the recent group for seven days, then the
previous group for seven days, then the older group, each compared over equally long periods at the snapshot
clock, with reply chronology checked against the specific delivery's confirmation. Rates need a denominator. A
product, campaign and channel group withholds all rates and differences while any reply needs review,
including a pending Gmail parent or an unresolved stop on an unconfirmed handoff, on clock conflicts, and when
a bounce reaches the ledger more than seven days after confirmation. A bounced delivery is always excluded,
and unresolved evidence after erasure counts separately as archived and keeps its hold. Groups stay
independent: after erasure actions group by the deletion event, a reused contact ID never joins two histories,
and counts are never added across groups. Results carry no contact records or message content.

```quint
pure def replyWeek(firstDelivery: int, now: int): str =
  if (firstDelivery <= 0 or now < firstDelivery) "invalid"
  else if (now - firstDelivery < weekMs) "waiting"
  else if (now - firstDelivery < 2 * weekMs) "recent"
  else if (now - firstDelivery < 3 * weekMs) "previous"
  else "older"

pure def replyWeekTiming(first: int, delivery: int, recorded: int, now: int): str =
  if (first <= 0 or delivery < first or recorded < delivery or now < recorded) "invalid"
  else if (recorded - first > weekMs) "later"
  else "in-time"

pure def replyWeekComparable(recent: int, previous: int): bool =
  recent >= 0 and previous >= 0 and recent <= 10000 and previous <= 10000

pure def replyWeekHolds(ambiguous: int, clocks: int, corrections: int): int =
  if (ambiguous == 0 and clocks == 0 and corrections == 0) 0 else 1

pure def lawReplyWeekReview(ambiguous: int, clocks: int, corrections: int): bool =
  (ambiguous > 0 or clocks > 0 or corrections > 0)
    implies replyWeekHolds(ambiguous, clocks, corrections) == 1

pure def lawReplyWeekWait(firstDelivery: int, now: int): bool =
  (firstDelivery > 0 and now >= firstDelivery and now - firstDelivery < weekMs)
    implies replyWeek(firstDelivery, now) == "waiting"

pure def lawReplyWeekMature(firstDelivery: int, now: int): bool =
  (replyWeek(firstDelivery, now) == "recent" or replyWeek(firstDelivery, now) == "previous")
    implies (firstDelivery > 0 and now - firstDelivery >= weekMs and now - firstDelivery < 3 * weekMs)

pure def lawReplyWeekInclusive(verified: int): bool =
  verified > 0 implies replyWeekTiming(verified, verified, verified + weekMs, verified + weekMs) == "in-time"

pure def lawReplyWeekNoRestart(first: int, delivery: int, recorded: int, now: int): bool =
  recorded - first > weekMs implies replyWeekTiming(first, delivery, recorded, now) != "in-time"

pure def lawReplyWeekNoFuture(first: int, delivery: int, recorded: int, now: int): bool =
  (now < recorded or recorded < delivery) implies replyWeekTiming(first, delivery, recorded, now) == "invalid"

pure def lawReplyWeekWithhold(recent: int, previous: int): bool =
  (recent < 0 or previous < 0) implies not(replyWeekComparable(recent, previous))
```

### Credit only confirmed outreach

Only a confirmed message, reply, comment, post, submission or ad can earn a conversion; research and other
internal work cannot. An open, click or web signal counts only from an active, consented source, and never
when it is automated, such as a mail proxy fetch, or repeated.

```quint
pure def attributable(kind: str, confirmed: bool): bool =
  confirmed and (kind == "message" or kind == "reply" or kind == "comment"
    or kind == "post" or kind == "submit" or kind == "ad")

pure def lawNoAcquisitionFromResearch(confirmed: bool): bool = not(attributable("research", confirmed))

pure def countSignal(consent: bool, active: bool, automated: bool, duplicate: bool): bool =
  consent and active and not(automated) and not(duplicate)

pure def lawNoProxyOpen(consent: bool, active: bool, duplicate: bool): bool =
  not(countSignal(consent, active, true, duplicate))

pure def lawNoUnconsentedSignal(active: bool, automated: bool, duplicate: bool): bool =
  not(countSignal(false, active, automated, duplicate))
```

### Review a preregistered growth experiment

Register the exact control and variant on an active product before the window starts. A guardrail rate above
its ceiling stops the experiment at once. Otherwise it holds until the window closes, the data is complete and
both arms reach the minimum sample. A non-randomized comparison is only descriptive, and a randomized one goes
to review only with verified assignment.

Compare the lift interval with the registered minimum: it meets the minimum, falls below control, falls below
the minimum, or is inconclusive.

```quint
pure def experimentRegistration(exact: bool, active: bool, now: int, begins: int, ends: int): bool =
  exact and active and now < begins and begins < ends

pure def exceedsBps(count: int, base: int, ceilingBps: int): bool =
  base > 0 and count * 10000 > base * ceilingBps

pure def experimentHarm(events: int, eligible: int, ceilingBps: int): bool =
  exceedsBps(events, eligible, ceilingBps)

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

pure def lawRegisterBeforeWindow(exact: bool, active: bool, now: int, begins: int, ends: int): bool =
  now >= begins implies not(experimentRegistration(exact, active, now, begins, ends))

pure def lawNoHarmWithoutEligible(events: int, ceilingBps: int): bool =
  not(experimentHarm(events, 0, ceilingBps))

pure def lawMeetsMinimumNeedsLowBound(lowBps: int, highBps: int, minimumBps: int): bool =
  experimentComparison(lowBps, highBps, minimumBps) == "meets-minimum" implies lowBps >= minimumBps
```

### Compare session exports with tagged campaign links

For a selected product and campaign, prepare 1 to 25 distinct public placements to one operator-attested
public HTTPS landing page, on channels the brief and chosen audience allow. Ambiguous product paths,
restricted shared hosts, direct messages, managed ads, classified listings and other restricted routes are
excluded. The links are for manual use at approved public placements, including an outlet's published
coverage, never in a direct pitch, in place of the approved link in a provider submission, or as consent or a
mail tracker. Channel and medium values are lowercase; opaque campaign, campaign ID and content tags bind the
reviewed product revision, mode and identity, placement and destination; live scopes use the private operator
identity, simulated links are for exercises only, and private labels stay out of the URL. Reordering
placements keeps the links but changes the review, and a paused product or frozen workspace issues no link.

A report uses a private, consented session export for that exact plan, reading source, medium, campaign ID,
campaign name and ad content together in each row and rejecting unknown or duplicate tuples and invalid
counts. It covers complete calendar days in the declared property time zone, from the day the selected
revision was created, ending before the export and no later than today there; a prior revision is reported
only with its original exact preview and never returns old links. The operator attests to dates and
provenance, and the review binds the plan, period, time zone and file digest; even an empty report needs its
header. A missing row or blank metric is unknown, an explicit zero is reported, a rate needs a nonzero
denominator and known metrics, a total needs every placement, and sessions and engagement stay distinct from
people, purchases, conversions and revenue.

```quint
pure def linkMedium(route: str): str =
  if (route == "x" or route == "youtube" or route == "linkedin" or route == "instagram" or
    route == "facebook" or route == "tiktok" or route == "threads" or route == "bluesky" or
    route == "mastodon" or route == "pinterest" or route == "reddit") "social"
  else if (route == "press" or route == "newswire" or route == "creators" or route == "partners" or
    route == "podcast" or route == "referral" or route == "producthunt" or route == "directory" or
    route == "github") "referral"
  else if (route == "events") "event"
  else ""

pure def linkPlacement(operating: bool, sameProduct: bool, selected: bool, route: str,
    unique: bool, placements: int): bool =
  operating and sameProduct and selected and linkMedium(route) != "" and unique
    and placements >= 1 and placements <= maxSelection

pure def linkRevision(report: bool, requested: int, latestRevision: int): bool =
  requested >= 0 and (requested == latestRevision or (report and requested < latestRevision))

pure def linkPeriod(matches: bool, consent: bool, since: int, starts: int, through: int,
    exported: int, today: int): bool =
  matches and consent and since <= starts and starts <= through and through < exported and exported <= today

pure def linkSessions(exact: bool, duplicate: bool, sessions: int, engaged: int): bool =
  exact and not(duplicate) and sessions >= -1 and engaged >= -1
    and (sessions == -1 or engaged <= sessions)

pure def linkEngagement(sessions: int, engaged: int): int =
  if (sessions <= 0 or engaged < 0 or engaged > sessions) -1
  else responseBps(engaged, sessions)

pure def linkTotal(placements: int, observed: int, totalValue: int): int =
  if (placements > 0 and observed == placements and totalValue >= 0) totalValue else -1

pure def lawCampaignLinkRequiresSelection(operating: bool, sameProduct: bool, selected: bool,
    route: str, unique: bool, placements: int): bool =
  linkPlacement(operating, sameProduct, selected, route, unique, placements)
    implies (operating and sameProduct and selected and unique and placements >= 1 and placements <= maxSelection)

pure def lawNoClassifiedOrRecipientLink(route: str): bool =
  (route == "craigslist" or route == "email" or route == "sms" or route == "whatsapp")
    implies (linkMedium(route) == "")

pure def lawOlderLinksOnlyForReports(report: bool, requested: int, latestRevision: int): bool =
  linkRevision(report, requested, latestRevision) implies
    (requested >= 0 and requested <= latestRevision and (requested == latestRevision or report))

pure def lawSessionReportNeedsFullDays(matches: bool, consent: bool, since: int, starts: int,
    through: int, exported: int, today: int): bool =
  linkPeriod(matches, consent, since, starts, through, exported, today)
    implies (matches and consent and since <= starts and starts <= through and through < exported and exported <= today)

pure def lawSessionsAreScoped(exact: bool, duplicate: bool, sessions: int, engaged: int): bool =
  linkSessions(exact, duplicate, sessions, engaged)
    implies (exact and not(duplicate) and (sessions < 0 or engaged <= sessions))

pure def lawUnknownEngagement(sessions: int, engaged: int): bool =
  (sessions <= 0 or engaged < 0 or engaged > sessions) implies (linkEngagement(sessions, engaged) == -1)

pure def lawMissingLinkHasNoTotal(placements: int, observed: int, totalValue: int): bool =
  (observed != placements or placements <= 0) implies (linkTotal(placements, observed, totalValue) == -1)
```

### Compare inquiry and outcome sessions by entry placement

Review one consented first-party aggregate export for the exact public link plan, revision, reporting calendar
and owned destination, possibly historical, with the operator attesting to the source, complete days and one
assignment per session at entry, the original preview and an explicit positive session minimum. No link is
returned.

Each full five-tag tuple is used at most once, and a separate unassigned row, required even when empty, holds
untagged entries, conflicting sources and managed ad traffic; an ad statement or shared landing path never
identifies an entry, and unknown tuples, aliases and extra columns are rejected. A session counts once for any
accepted inquiry and independently once for the chosen signup, activation or purchase signal; the counts may
overlap and neither exceeds the sessions.

Counts are whole numbers from zero to one billion; blanks and omitted placements are unknown, and the possible
range must fit the operator's cohort total. A missing session count withholds rates and totals, a total needs
every row, and a rate needs both counts and the minimum, which also applies to the share of exactly tagged
sessions; a measured zero is kept. The review binds the file bytes, plan, period, goal, minimum and control
total, and returns no personal fields, placement labels, raw evidence, unique people, revenue, lift or credit.

```quint
pure def landingEntry(exact: bool, unassigned: bool, repeated: bool): bool =
  not(repeated) and (exact != unassigned)

pure def landingFloor(sessions: int, leads: int, outcomes: int): int =
  if (sessions < -1 or leads < -1 or outcomes < -1) -1
  else if (sessions >= 0) (if (leads > sessions or outcomes > sessions) -1 else sessions)
  else greater(0, greater(leads, outcomes))

pure def landingCoverage(slots: int, known: int, floorCount: int, ceilingCount: int, declared: int): str =
  if (slots < 2 or slots > 26 or known < 0 or known > slots or floorCount < 0 or
      declared < floorCount or declared > ceilingCount or (known == slots and floorCount != ceilingCount)) "invalid"
  else if (known < slots) "partial" else "complete"

pure def landingRate(coverage: str, minimum: int, sessions: int, marked: int): int =
  if (coverage != "complete" or minimum < 1 or sessions < minimum) -1
  else linkEngagement(sessions, marked)

pure def lawSingleLandingEntry(exact: bool, unassigned: bool, repeated: bool): bool =
  (repeated or (not(exact) and not(unassigned))) implies not(landingEntry(exact, unassigned, repeated))

pure def lawLandingCountsOverlap(sessions: int): bool =
  sessions >= 0 implies (landingFloor(sessions, sessions, sessions) == sessions)

pure def lawLandingCountBound(sessions: int, leads: int, outcomes: int): bool =
  landingFloor(sessions, leads, outcomes) >= 0 implies
    (landingFloor(sessions, leads, outcomes) >= leads and landingFloor(sessions, leads, outcomes) >= outcomes)

pure def lawCompleteLandingTotal(slots: int, known: int, floorCount: int, ceilingCount: int, declared: int): bool =
  (landingCoverage(slots, known, floorCount, ceilingCount, declared) == "complete") implies
    (slots == known and declared == floorCount and declared == ceilingCount)

pure def lawLandingRateRequiresEvidence(coverage: str, minimum: int, sessions: int, marked: int): bool =
  (coverage != "complete" or minimum < 1 or sessions < minimum or marked < 0 or marked > sessions)
    implies (landingRate(coverage, minimum, sessions, marked) == -1)
```

### Review owner-declared video placements against independent outcomes

In a private snapshot, match 1 to 25 distinct positions in one current landing review to distinct confirmed,
unpaid public video posts of the same product, revision, campaign and channel, each with a provider receipt
bound to one owned publication and current approval verified before the first reported local day. Archived
copies, unresolved changes, confirmed edits and conflicting recorded uses of a tag are refused, and a link in
reviewed copy never verifies a live destination.

A preview returns the positions, packet, receipt and asset digests and the landing review commitment. The
association shows only after the operator checks that exact selection with separate evidence of exclusive,
unchanged manual placement throughout the period, bound to the selection, calendar, reviewed outcomes and
file; evidence repeating any plan, report, file, preview, asset, packet, receipt, publication, creator export
or outcome reference is rejected, and the attestation is never inferred from a page, profile, channel, view
count or timing.

Entry sessions and recorded outcomes stay separate, with incomplete coverage and unassigned entries kept. Only
reviewed signups, activations, CRM meetings and billing sales on the selected actions within the same property
days count, and a CRM event does not establish qualification. All recorded refunds through the snapshot are
deducted, manual refunds flagged, and revenue is unknown without a recorded sale. A first paying subject is
credited only on its earliest reviewed sale with a remaining balance in the product, decided before date or
selection filters, and never for anonymous sales or simultaneous first purchases on different actions.

```quint
pure def placementSelection(n: int, positions: int, posts: int, publications: int): bool =
  n >= 1 and n <= maxSelection and positions == n and posts == n and publications == n

pure def placementCopy(exact: bool, approved: bool, changed: bool, conflict: bool, verifiedDay: int, starts: int): bool =
  exact and approved and not(changed or conflict) and verifiedDay < starts

pure def placementOwner(exact: bool, separate: bool, exclusive: bool, unchanged: bool): bool =
  exact and separate and exclusive and unchanged

pure def placementFirstPayer(identified: bool, remaining: int, earliest: bool, ambiguous: bool): bool =
  identified and remaining > 0 and earliest and not(ambiguous)

pure def lawDistinctPlacementEvidence(n: int, positions: int, posts: int, publications: int): bool =
  placementSelection(n, positions, posts, publications) implies
    (n >= 1 and n <= maxSelection and n == positions and n == posts and n == publications)

pure def lawPlacementNeedsFullDays(exact: bool, approved: bool, changed: bool, conflict: bool, verifiedDay: int, starts: int): bool =
  placementCopy(exact, approved, changed, conflict, verifiedDay, starts) implies
    (exact and approved and not(changed or conflict) and verifiedDay < starts)

pure def lawNoSharedPlacement(exact: bool, separate: bool, unchanged: bool): bool =
  not(placementOwner(exact, separate, false, unchanged))

pure def lawIndependentPlacementEvidence(exact: bool, exclusive: bool, unchanged: bool): bool =
  not(placementOwner(exact, false, exclusive, unchanged))

pure def lawNoAnonymousOrRefundedPayer(identified: bool, remaining: int, earliest: bool, ambiguous: bool): bool =
  (not(identified) or remaining <= 0 or ambiguous or not(earliest)) implies
    not(placementFirstPayer(identified, remaining, earliest, ambiguous))
```

### Review an ordered first-party funnel before testing a change

Use one consented, private, operator-reported cohort for the chosen product, channel, campaign and counting
unit, with 2 to 8 distinct steps ending in activation or sale, as either nested counts of distinct units in
order or at most 10,000 first-party events keyed to the product; anonymous traffic is never identified or
joined to a contact. The operator supplies the evidence digest and coverage date.

Each unit's first entry within the inclusive UTC entry dates starts its window, and each ordered prefix counts
once within 1 to 90 days, the deadline included; a skipped or earlier step earns credit only once it occurs in
order. Identical retries count once, and conflicting event IDs, ambiguous simultaneous steps and counts that
grow between steps are rejected.

Observed counts are reported, but losses, rates and test suggestions wait until the last entrant has had its
full window, the source covers it and the transition's denominator reaches the reviewer's positive minimum; a
measured zero differs from missing data. A unit reaching the outcome another way is assigned to its first
unfinished transition and excluded from losses, aggregate exports must state these counts to rank losses, and
losses rank by units without the outcome, the earlier step winning a tie. The review digest binds the
evidence, scope and counts and returns no proof, subject records or event IDs. With pilot constraints, a
positive eligible loss may suggest one future zero-budget experiment preview on the same campaign, channel,
unit, entry step, outcome and window, with at least one full enrollment day and entry closing in time to
observe everyone; a freeze prevents it.

```quint
pure def funnelWindow(entriesEnd: int, days: int, completeEnd: int, today: int): str =
  if (days < 1 or days > 90 or completeEnd > today) "invalid"
  else if (today < entriesEnd + days) "immature"
  else if (completeEnd < entriesEnd + days) "incomplete"
  else "covered"

pure def funnelAdvance(expected: int, observedIndex: int, openedAt: int, previous: int, at: int, horizon: int): bool =
  expected > 0 and observedIndex == expected and at > previous and previous >= openedAt
    and at <= openedAt + horizon

pure def funnelPair(horizon: str, reached: int, continued: int, minimum: int): str =
  if (continued < 0 or reached < continued or minimum <= 0) "invalid"
  else if (horizon == "immature") "immature"
  else if (horizon != "covered") "incomplete"
  else if (reached == 0) "empty"
  else if (reached < minimum) "small-sample"
  else "measured"

pure def funnelLoss(pairState: str, reached: int, continued: int, alternate: int): int =
  if (pairState != "measured" or alternate < 0 or continued < 0 or alternate + continued > reached) -1
  else reached - continued - alternate

pure def funnelRank(lost: int, previousLoss: int): bool = lost > 0 and lost > previousLoss

pure def funnelPilot(active: bool, selected: bool, planned: bool, today: int, starts: int, ends: int, days: int): bool =
  active and selected and planned and starts > today and days >= 1 and starts + days <= ends

pure def lawNoPartialFunnel(entriesEnd: int, days: int, completeEnd: int, today: int): bool =
  funnelWindow(entriesEnd, days, completeEnd, today) == "covered"
    implies (days >= 1 and days <= 90 and entriesEnd + days <= completeEnd and completeEnd <= today)

pure def lawOrderedFunnel(expected: int, observedIndex: int, openedAt: int, previous: int, at: int, horizon: int): bool =
  funnelAdvance(expected, observedIndex, openedAt, previous, at, horizon)
    implies (observedIndex == expected and previous < at and openedAt < at and at <= openedAt + horizon)

pure def lawFunnelNeedsDenominator(horizon: str, reached: int, continued: int, minimum: int): bool =
  funnelPair(horizon, reached, continued, minimum) == "measured"
    implies (horizon == "covered" and reached >= minimum and minimum > 0 and continued >= 0 and continued <= reached)

pure def lawConvertedElsewhereIsNotLost(pairState: str, reached: int, continued: int, alternate: int): bool =
  funnelLoss(pairState, reached, continued, alternate) >= 0
    implies (pairState == "measured" and alternate >= 0 and
      funnelLoss(pairState, reached, continued, alternate) + continued + alternate == reached)

pure def lawFunnelRanksOnlyLosses(lost: int, previousLoss: int): bool =
  funnelRank(lost, previousLoss) implies (lost > 0 and lost > previousLoss)

pure def lawNoFunnelBackfill(active: bool, selected: bool, planned: bool, today: int, starts: int, ends: int, days: int): bool =
  funnelPilot(active, selected, planned, today, starts, ends, days)
    implies (active and selected and planned and today < starts and starts + days <= ends and days >= 1)
```

### Review distinct editorial coverage and republication

A reported citation alone is unverified. Review one exact citation and its confirmed, receipted press pitch or
wire submission in the same product and mode against the canonical public HTTPS article, publisher,
publication time, actual product mention, original reporting or republication, ownership and sponsorship,
keeping separate evidence digests for the article body and the operator's inspection, which never substitute
for each other. Outbound channel never determines credit, and publisher ownership compares by host.

A canonical article counts once across aliases, trackers and reported IDs, and only a verified republication
at a distinct outlet repeats a counted body. The operator chooses one eligible report before review, a wire
and a pitch may both report one story without establishing attribution, and unavailable reports count
individually. Ambiguous URLs, proof reuse and duplicate content are rejected. Each article has one current
classification, and a correction or terminal retraction needs an exact named review and new proof. The audit
trail stays, erased placements are excluded, one-way replay guards remain, and these observations stay apart
from conversions and payments.

```quint
pure def mediaSource(exact: bool, confirmed: bool, receipt: bool, erased: bool,
    verified: int, reported: int, nowAt: int): bool =
  exact and confirmed and receipt and not(erased) and verified > 0 and
    verified <= reported and reported <= nowAt

pure def mediaKind(relationship: str, reporting: str, ownHost: bool): str =
  if (relationship == "issuer") "owned"
  else if (ownHost) "hold"
  else if (relationship == "sponsored") "paid"
  else if (relationship != "independent") "hold"
  else if (reporting == "original") "independent"
  else if (reporting == "reprint") "syndicated"
  else "hold"

pure def mediaUnique(proofFree: bool, sameArticle: bool, newOutlet: bool, knownBody: bool, kind: str): bool =
  proofFree and sameArticle and newOutlet and (not(knownBody) or kind == "syndicated")

pure def mediaObservation(releaseAt: int, published: int, reported: int, seen: int, nowAt: int): bool =
  releaseAt > 0 and releaseAt <= published and published <= reported and
    reported <= seen and freshObservation(seen, nowAt, 30 * dayMs)

pure def mediaRevision(changeKind: str, priorKind: str, exact: bool, priorAt: int, seen: int): bool =
  exact and seen > priorAt and
    (if (changeKind == "verify") priorKind == ""
      else (changeKind == "correct" or changeKind == "retract") and priorKind != "" and priorKind != "retracted")

pure def mediaDecision(valid: bool, owner: bool, supplied: bool, exact: bool): str =
  inquiryDecision(valid, supplied, exact, owner)

pure def lawErasedMediaGetsNoCredit(verified: int, reported: int, nowAt: int): bool =
  not(mediaSource(true, true, true, true, verified, reported, nowAt))

pure def lawNoEarnedIssuer(reporting: str, ownHost: bool): bool =
  mediaKind("issuer", reporting, ownHost) == "owned" and
    mediaKind("sponsored", reporting, ownHost) != "independent"

pure def lawNoDuplicateOriginal(proofFree: bool, newOutlet: bool): bool =
  not(mediaUnique(proofFree, true, newOutlet, true, "independent"))

pure def lawNoMediaBeforeRelease(releaseAt: int, published: int, reported: int, seen: int, nowAt: int): bool =
  (published < releaseAt or seen < reported) implies not(mediaObservation(releaseAt, published, reported, seen, nowAt))

pure def lawMediaRetractionFinal(changeKind: str, priorAt: int, seen: int): bool =
  not(mediaRevision(changeKind, "retracted", true, priorAt, seen))

pure def lawMediaRequiresOwner(exact: bool): bool =
  mediaDecision(true, false, true, exact) == "refuse" and mediaDecision(true, true, true, false) == "refuse"
```

### Review first-party outcomes against confirmed delivery

Sources report only their own outcomes: product events, CRM meetings, billing sales and refunds, job or
recruiting stages, fundraise commitments and funding, on an exact, confirmed, unerased action after
verification, not in the future. Only money outcomes carry USD cents, all positive; only a refund links its
sale, no earlier and within its total. Credit the contact, else a separate identified subject (signup,
activation, sale, hire, funding, or a consented retention or referral), else unresolved if any is known, else
the publication.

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

pure def lawOnlyBillingSells(motion: str, origin: str): bool =
  origin != "billing" implies not(outcomeSource(motion, origin, "sale"))

pure def lawMoneyOnlyInUsd(cents: int, linked: bool): bool =
  not(outcomeValue("sale", cents, false, linked)) and not(outcomeValue("signup", cents, true, linked))

pure def lawNoExcessRefund(sold: int, refunded: int, amount: int, saleAt: int, occurred: int): bool =
  outcomeRefund(true, sold, refunded, amount, saleAt, occurred) implies refunded + amount <= sold
```

### Review paid signups alongside later direct sales

An operator may privately compare 1 to 25 selected orders in one active product or GPU sales campaign, naming
the product and simulation mode of the ledger. Each order needs the exact reviewed product signup with its own
public subject, a later confirmed tracked email and a reviewed direct billing sale, all bound to the current
brief, channels, accounts and campaign, and the distribution placement's matching receipt and reviewed
statement with impressions covering the signup after any empty interval; a statement alone proves no visit.

The operator independently verifies the same customer and current first-party consent to link the records,
with separate proofs, timing and expiry; another order's receipt, tracking or permission key, and any problem
interview proof, candidate proof or candidate receipt, never serve. Tracking source, recipient, permission,
withdrawal and erasure are rechecked, and a stale, incomplete or conflicting batch is refused. One sale is
selected per subject and recipient, with distinct signup, sale, tracking source, subject, consent proof and
link proof per order. Reviewed refunds are deducted per sale, any unresolved recorded credit on a selected
sale holds the batch, and a fully refunded order adds no paying customer. Results show only selected totals
and groups by paid channel and objective, email as the direct channel, never inferring identity or reassigning
credit.

```quint
pure def assistedScope(sameProduct: bool, declaredMode: bool, ledgerMode: bool, workspaceActive: bool): bool =
  sameProduct and declaredMode == ledgerMode and workspaceActive

pure def lawAssistedMode(ledgerMode: bool): bool =
  assistedScope(true, ledgerMode, ledgerMode, true) and not(assistedScope(true, not(ledgerMode), ledgerMode, true))

pure val assistedKeysPerOrder: int = 6

pure def assistedSelection(motion: str, selected: int, subjects: int, recipients: int, distinctKeys: int): bool =
  salesMotion(motion) and selected >= 1 and selected <= maxSelection and
    selected == subjects and selected == recipients and distinctKeys == selected * assistedKeysPerOrder

pure def assistedPermission(matched: bool, consented: bool, independent: bool, sourceCurrent: bool): bool =
  matched and consented and independent and sourceCurrent

pure def assistedWindow(granted: int, signupAt: int, delivered: int, sold: int, checked: int, nowAt: int, expiry: int): bool =
  granted > 0 and granted <= signupAt and signupAt < delivered and delivered < sold and
    sold <= checked and checked <= nowAt and nowAt < expiry

pure def assistedNet(gross: int, credits: int): int =
  if (gross <= 0 or credits < 0 or credits > gross) -1 else gross - credits

pure def lawAssistedScope(selected: int, recipients: int, distinctKeys: int): bool =
  assistedSelection("gpu", selected, selected, recipients, distinctKeys) implies
    (selected > 0 and selected <= maxSelection and recipients == selected and distinctKeys == assistedKeysPerOrder * selected)

pure def lawAssistedSingleOrder(motion: str): bool =
  assistedSelection(motion, 1, 1, 1, assistedKeysPerOrder) == salesMotion(motion)

pure def lawAssistedConsent(consented: bool, independent: bool, sourceCurrent: bool): bool =
  assistedPermission(true, consented, independent, sourceCurrent) == (consented and independent and sourceCurrent)

pure def lawAssistedOrder(signupAt: int, delivered: int, sold: int, nowAt: int): bool =
  assistedWindow(1, signupAt, delivered, sold, sold, nowAt, nowAt + 1) implies
    (signupAt < delivered and delivered < sold and sold <= nowAt)

pure def lawAssistedExpiry(nowAt: int): bool = not(assistedWindow(1, 1, 2, 3, 3, nowAt, nowAt))

pure def lawAssistedFullRefund(cents: int): bool = cents > 0 implies assistedNet(cents, cents) == 0
```

### Measure returns and repeat purchases after reviewed signups

A cohort window is outside when unauthorized or empty, then pending, open, and mature once closed. A signal
counts only in the same campaign and strictly after signup. An export covers a signup only if it spans the
signup through the window's close, and is reviewable only for an active product with registrations, no gaps
and 1 to 366 days.

Without a mature window, wait. Then verify coverage, wait for the minimum sample, investigate a shortfall
against the goal, review refunds, or compare cohorts. Results are aggregate, never personal.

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

### Compare growth checkpoints within one product brief

An operator can inspect progress, save the exact aggregate reviewed and compare it with an earlier checkpoint
of the same product, operator, mode, brief revision and metric definitions; a revision starts a separate
history, results never pool across products, the latest checkpoint is the default and an unknown or future one
is refused. A checkpoint reads the whole product ledger, including earlier revisions, so its rates are
cumulative, and a new history never resets product totals.

An aggregate is saved only on an explicit capture of the current preview on an active product, never from a
report, export or history read. Captures use UTC days: the same measurements on the same day replay the last
receipt without writing, and a change or a new day produces a new checkpoint. A checkpoint keeps counts,
dates, missing values, scope and integrity digests, never contact or company details, copy or provider
identifiers.

Current and prior values show together, and a change is the signed difference of comparable observed values,
never a projection. Missing evidence is unknown, including a response rate without an unambiguous base,
attendance without an outcome or spend with an outstanding paid statement, while a measured zero is known.
Rates change in basis points and money in US cents; video views are distinct from impressions; inquiries,
appointments, pipeline outcomes, independent stories and reprints are separate measures, and pipeline values
are never added to receipts. One next check is offered, first match wins: freeze, safety, receipts, overdue
inquiry, meeting outcome, ambiguous reply, unmeasured cost, coverage, pending inquiry, else the agenda.

```quint
pure def growthComparison(sameScope: bool, savedAt: int, reportAt: int,
    priorKnown: bool, measured: bool): bool =
  sameScope and savedAt > 0 and savedAt <= reportAt and priorKnown and measured

pure def growthChange(earlier: int, later: int): int = later - earlier

pure def growthCapture(operating: bool, existsAlready: bool, exact: bool, ordered: bool): str =
  if (not(exact) or not(ordered)) "refuse"
  else if (existsAlready) "replay"
  else if (operating) "record" else "refuse"

pure def growthFocus(frozen: bool, risks: int, receipts: int, overdue: int,
    meetingsDue: int, ambiguous: int, unmeasured: int, awaitingReview: int, pending: int): str =
  if (frozen) "freeze"
  else if (risks > 0) "safety"
  else if (receipts > 0) "receipts"
  else if (overdue > 0) "overdue"
  else if (meetingsDue > 0) "attendance"
  else if (ambiguous > 0) "ambiguity"
  else if (unmeasured > 0) "cost"
  else if (awaitingReview > 0) "coverage"
  else if (pending > 0) "inquiry"
  else "agenda"

pure def lawGrowthOnlyKnownMeasures(savedAt: int, reportAt: int, priorKnown: bool, measured: bool): bool =
  not(growthComparison(false, savedAt, reportAt, priorKnown, measured)) and
  (growthComparison(true, savedAt, reportAt, priorKnown, measured) implies
    (savedAt > 0 and savedAt <= reportAt and priorKnown and measured))

pure def lawGrowthPreservesSign(earlier: int, later: int): bool =
  growthChange(earlier, later) + earlier == later

pure def lawGrowthCaptureNeedsReview(operating: bool, existsAlready: bool, exact: bool, ordered: bool): bool =
  (growthCapture(operating, existsAlready, exact, ordered) == "record") implies
    (operating and not(existsAlready) and exact and ordered)

pure def lawGrowthNeverActsWhenFrozen(risks: int, receipts: int, overdue: int, meetingsDue: int,
    ambiguous: int, unmeasured: int, awaitingReview: int, pending: int): bool =
  growthFocus(true, risks, receipts, overdue, meetingsDue, ambiguous, unmeasured, awaitingReview, pending) == "freeze"
```

### A report cell of people is shown only with at least 5 adults and no minors

A supply or demand count of participants, such as field reviews by campaign and kind, is withheld below the
floor.

```quint
pure val supplyDemandKFloor: int = 5

pure def supplyDemandCellReportable(adultCount: int, includesMinor: bool): bool =
  not(includesMinor) and adultCount >= supplyDemandKFloor

pure def lawSmallOrMinorCellSuppressed(adultCount: int, includesMinor: bool): bool =
  (adultCount < supplyDemandKFloor or includesMinor) implies
    not(supplyDemandCellReportable(adultCount, includesMinor))

pure val adultCountValues = Set(-1, 0, 4, 5, 10)
```

## Story: Buy and reconcile paid placements

> As a growth lead, I want every ad, wire and trial budget capped and
> reviewed before it is bought, and held until provider reports and the
> final bill reconcile.

### Spend stays within its per-task, daily and monthly caps

The amount is positive. Tiers 3 and 4 also need billing armed and lockdown off. Paying through a restricted
rail needs that rail enabled and a task kind the policy lets it pay.

```quint
pure def spendWithinCaps(amountCents: int, perTaskCapCents: int, dailySpentCents: int, dailyCapCents: int,
    monthlySpentCents: int, monthlyCapCents: int): bool =
  amountCents > 0 and amountCents <= perTaskCapCents and dailySpentCents >= 0
    and roomFor(dailySpentCents, amountCents, dailyCapCents) and monthlySpentCents >= 0
    and roomFor(monthlySpentCents, amountCents, monthlyCapCents)

pure def spendAuthorized(tier: int, amountCents: int, perTaskCapCents: int, dailySpentCents: int,
    dailyCapCents: int, monthlySpentCents: int, monthlyCapCents: int, billingArmed: bool, lockdown: bool,
    useRestrictedRail: bool, railEnabled: bool): bool =
  spendWithinCaps(amountCents, perTaskCapCents, dailySpentCents, dailyCapCents, monthlySpentCents, monthlyCapCents)
    and (tier <= 2 or (billingArmed and not(lockdown))) and (not(useRestrictedRail) or railEnabled)

pure def lawSpendRespectsCaps(tier: int, amountCents: int, perTaskCapCents: int, dailySpentCents: int,
    dailyCapCents: int, monthlySpentCents: int, monthlyCapCents: int, billingArmed: bool, lockdown: bool,
    useRestrictedRail: bool, railEnabled: bool): bool =
  spendAuthorized(
    tier, amountCents, perTaskCapCents, dailySpentCents, dailyCapCents,
    monthlySpentCents, monthlyCapCents, billingArmed, lockdown, useRestrictedRail, railEnabled
  ) implies spendWithinCaps(
    amountCents, perTaskCapCents, dailySpentCents, dailyCapCents, monthlySpentCents, monthlyCapCents
  )

pure def lawRestrictedRailBlockedWhenDisabled(tier: int, amountCents: int, perTaskCapCents: int,
    dailySpentCents: int, dailyCapCents: int, monthlySpentCents: int, monthlyCapCents: int,
    billingArmed: bool, lockdown: bool): bool =
  not(spendAuthorized(
    tier, amountCents, perTaskCapCents, dailySpentCents, dailyCapCents,
    monthlySpentCents, monthlyCapCents, billingArmed, lockdown, true, false
  ))

pure def lawLockdownBlocksTier3And4(tier: int, amountCents: int, perTaskCapCents: int, dailySpentCents: int,
    dailyCapCents: int, monthlySpentCents: int, monthlyCapCents: int, billingArmed: bool,
    useRestrictedRail: bool, railEnabled: bool): bool =
  (tier > 2) implies not(spendAuthorized(
    tier, amountCents, perTaskCapCents, dailySpentCents, dailyCapCents,
    monthlySpentCents, monthlyCapCents, billingArmed, true, useRestrictedRail, railEnabled
  ))

pure val tierValues = Set(0, 1, 2, 3, 4)
pure val amountCentsValues = Set(-10, 0, 100, 200, 400, 500)
pure val perTaskCapCentsValues = Set(0, 400)
pure val dailySpentCentsValues = Set(-1, 0, 300, 500)
pure val dailyCapCentsValues = Set(0, 500)
pure val monthlySpentCentsValues = Set(-1, 0, 600, 1000)
pure val monthlyCapCentsValues = Set(0, 1000)

pure def taskSpendAuthorized(tier: int, amountCents: int, perTaskCapCents: int, dailySpentCents: int,
    dailyCapCents: int, monthlySpentCents: int, monthlyCapCents: int, billingArmed: bool, lockdown: bool,
    useRestrictedRail: bool, railEnabled: bool, railAllowsTaskKind: bool): bool =
  spendAuthorized(
    tier, amountCents, perTaskCapCents, dailySpentCents, dailyCapCents,
    monthlySpentCents, monthlyCapCents, billingArmed, lockdown, useRestrictedRail, railEnabled
  ) and (not(useRestrictedRail) or railAllowsTaskKind)

pure def lawRestrictedRailRefusesOtherTaskKinds(tier: int, amountCents: int, perTaskCapCents: int,
    dailySpentCents: int, dailyCapCents: int, monthlySpentCents: int, monthlyCapCents: int,
    billingArmed: bool, lockdown: bool, railEnabled: bool): bool =
  not(taskSpendAuthorized(
    tier, amountCents, perTaskCapCents, dailySpentCents, dailyCapCents,
    monthlySpentCents, monthlyCapCents, billingArmed, lockdown, true, railEnabled, false
  ))
```

### A live paid placement needs a reviewed plan

A placement is paid when it has a positive amount, is an ad, or is a live newswire action other than research.
A live paid placement needs its reviewed plan. A live newswire action is either research or a submission with
a positive quote. An ad needs a positive amount within the per-task cap and the remaining UTC daily and
monthly caps, with spent amounts including outstanding reservations, on an armed workspace without lockdown.
It also needs cleared rights, a safety review and no queue pressure on the product.

```quint
pure def placementRequired(simulated: bool, paid: bool, reviewed: bool): bool =
  simulated or not(paid) or reviewed

pure def lawLivePaidReview(paid: bool): bool = paid implies not(placementRequired(false, paid, false))

pure def newswireBudget(simulated: bool, channel: str, kind: str, cents: int): bool =
  simulated or channel != "newswire" or kind == "research" or (kind == "submit" and cents > 0)

pure def paidPlacement(simulated: bool, channel: str, kind: str, cents: int): bool =
  cents > 0 or kind == "ad" or (not(simulated) and channel == "newswire" and kind != "research")

pure def lawNoFreeWire(cents: int): bool =
  cents <= 0 implies not(newswireBudget(false, "newswire", "submit", cents))

pure def lawNoUnreviewedWire(kind: str, cents: int): bool =
  kind != "research" implies not(placementRequired(false, paidPlacement(false, "newswire", kind, cents), false))

pure def adAllowed(amount: int, perTask: int, today: int, daily: int, month: int, monthly: int,
  armed: bool, paused: bool, pressure: bool, rights: bool, reviewed: bool): bool =
  not(pressure) and rights and reviewed
    and taskSpendAuthorized(3, amount, perTask, today, daily, month, monthly, armed, paused, false, false, false)

pure def lawAdRequiresArmedWorkspace(amount: int, perTask: int, today: int, daily: int, month: int, monthly: int): bool =
  not(adAllowed(amount, perTask, today, daily, month, monthly, false, false, false, true, true))
```

### Keep paid reservations until submission and billing are checked

A Reserved or Uncertain paid placement stays held. Releasing it needs a check of the exact reservation, made
after its latest attempt and not in the future, showing it was never submitted and never billed, backed by
distinct evidence digests that no earlier claim used. Only a simulated browser's own refusal can end its
attempt without that check.

```quint
pure def heldPlacement(d: Dispatch, paid: bool): bool = paid and inFlight(d.phase)

pure def rehearsalRefusal(simulated: bool, owned: bool, supplied: bool): bool =
  simulated and owned and not(supplied)

pure def nonSubmissionCurrent(exact: bool, neverSubmitted: bool, neverBilled: bool, latest: int, checked: int, nowAt: int): bool =
  exact and neverSubmitted and neverBilled and latest <= checked and checked <= nowAt

pure def paidEvidenceAvailable(count: int, distinctCount: int, occupied: bool): bool =
  count > 0 and distinctCount == count and not(occupied)

pure def lawReservedPaidStaysHeld(d: Dispatch): bool = inFlight(d.phase) implies heldPlacement(d, true)

pure def lawNoRehearsalReleaseInLive(owned: bool, supplied: bool): bool =
  not(rehearsalRefusal(false, owned, supplied))

pure def lawPaidHoldsUntilChecked(neverSubmitted: bool, neverBilled: bool, latest: int, checked: int, nowAt: int): bool =
  nonSubmissionCurrent(true, neverSubmitted, neverBilled, latest, checked, nowAt)
    implies (neverSubmitted and neverBilled and checked >= latest and checked <= nowAt)

pure def lawNoPaidEvidenceReplay(count: int, distinctCount: int): bool =
  not(paidEvidenceAvailable(count, distinctCount, true))
```

### Authorize a bounded placement against verified claims

A placement needs verified claims and no restricted targeting. Its amount is positive and within the
authorized budget, and its window starts before it ends and has not ended.

```quint
pure def distributionPermitted(restricted: bool, verified: bool, amount: int, authorized: int, begins: int, ends: int, now: int): bool =
  not(restricted) and verified and amount > 0 and amount <= authorized and begins < ends and now < ends

pure def lawNoRestrictedPlacements(verified: bool, amount: int, authorized: int, begins: int, ends: int, now: int): bool =
  not(distributionPermitted(true, verified, amount, authorized, begins, ends, now))
```

### Reconcile cumulative paid placement reports

Confirming a distribution ad claims a receipt that is unclaimed and unbilled, and a statement may report only
against a receipt already claimed by the same owner. The claim and the confirmation commit together. A
conflict keeps the outstanding attempt and its exposure, and a refusal never shows another product's receipt.

A report runs from launch to a time within the flight, no earlier than the last report, and is observed after
verification and the previous observation and not in the future. Cumulative media cost, extra cost, views and
clicks never fall, and clicks need views. Coverage is, first match wins: manual; covered through the flight;
final statement missing once the flight ends; missing with no report; stale a day after the last report;
otherwise covered.

Spend above the ceiling recommends a stop over the cap, and spend at the ceiling a stop at the cap. Otherwise
recommend a stop over budget, verify an ended flight's stop, hold missing data for review, or monitor. Clicks
per view are reported in basis points. A placement charges its caps the greater of its authorized and observed
cost.

```quint
pure def capCharge(authorized: int, observed: int): int = greater(authorized, observed)

pure def lawCapCoversDelivery(authorized: int, observed: int): bool =
  capCharge(authorized, observed) >= observed and capCharge(authorized, observed) >= authorized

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

pure def adClickBps(clicks: int, views: int): int = if (views <= 0) 0 else (clicks * 10000) / views

pure def lawAdOverspendVisible(spent: int, ceiling: int, overBudget: bool, ended: bool, missing: bool): bool =
  (spent > ceiling) implies (adReportStop(spent, ceiling, overBudget, ended, missing) == "stop-over-cap")

pure def lawNoFutureAdReport(launch: int, finish: int, verified: int, startAt: int, through: int,
    observed: int, nowAt: int, priorEnd: int, priorObservation: int): bool =
  observed > nowAt implies
    not(adReportWindow(launch, finish, verified, startAt, through, observed, nowAt, priorEnd, priorObservation))

pure def lawAdNoRegressingClicks(media: int, views: int, clicks: int, prior: int): bool =
  (clicks < prior) implies not(adReportTotals(media, 0, views, clicks, 0, 0, 0, prior))

pure def adReceiptAllowed(reporting: bool, occupied: bool, sameOwner: bool, billed: bool): bool =
  if (reporting) occupied and sameOwner
  else not(occupied) and not(billed)

pure def lawNoDuplicateAdConfirmation(sameOwner: bool, billed: bool): bool =
  not(adReceiptAllowed(false, true, sameOwner, billed))

pure def lawNoForeignAdStatement(occupied: bool, billed: bool): bool =
  not(adReceiptAllowed(true, occupied, false, billed))

pure def lawNoReassignedAdBill(occupied: bool, sameOwner: bool): bool =
  not(adReceiptAllowed(false, occupied, sameOwner, true))

pure def adCoverageGap(through: int, finish: int, nowAt: int, manual: bool): str =
  if (manual) "manual"
  else if (through >= finish) "covered"
  else if (nowAt >= finish) "final-missing"
  else if (through <= 0) "missing"
  else if (nowAt - through >= dayMs) "stale"
  else "covered"

pure def lawAdFinalGap(through: int, finish: int, nowAt: int): bool =
  (through < finish and finish <= nowAt) implies (adCoverageGap(through, finish, nowAt, false) == "final-missing")
```

### Keep browser estimates separate from paid statements

A distribution ad's measurements count only when bound to a reviewed statement. A browser estimate exists only
for a simulated, confirmed placement with a matching receipt and audit. An unreviewed manual measurement is
allowed only in simulation, for an ad with no estimate and no statement binding.

A browser estimate is kept for comparison and never supplies measured cost, impressions or clicks. The first
reviewed statement records its full cumulative amount and later ones only the increase. Unbound observations
stay out of reports and decisions, and missing paid reports are counted by channel.

```quint
pure def measurementEligible(distributionAd: bool, statementBound: bool): bool =
  distributionAd implies statementBound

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

### Reconcile a provider stop and the final bill for a paid placement

A check falls after confirmation, coverage and the last check, and never in the future. Coverage runs to a
stop, else to the latest of the end, the stop and a delivery within the flight, never before earlier evidence.

A cumulative invoice must change something and never lowers its amount, coverage or finality. A newswire
invoice is positive. Only cost above both the authorization and the prior cost adds exposure.

A recorded stop is verified unless later coverage or higher totals reopen it. The first issue wins: unknown
owner, reopened stop, overrun, amount difference, then a missing invoice for a newswire or a verified stop.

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
  if (isStopped) stopAt else greater(greater(finish, stopAt), deliveredAt)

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

A statement or cumulative invoice with unchanged coverage, amount and finality may record a later last
delivery. The delivery falls from launch through the covered end and strictly after the latest known one. A
newswire invoice cannot be corrected this way, and the correction exposes no new spend.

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

### Size a trial budget from mature, independent results

A trial counts goal-matching signups, activations or sales from independent evidence after launch and past
empty intervals, once 14 days old. It needs a free daily slot with none outstanding, and opt-outs stay below
3% of contacts. Its assessment is, first match wins: too few impressions, no mature acquisition, more
acquisitions than impressions, no cost, CPA over the ceiling, CPA over the target, else review.

A ready trial gets the smallest of a 70% equal share capped by the step, the task cap and the largest verified
placement; LinkedIn needs at least $100 and TikTok more than $50.

```quint
pure def trialEvidence(independent: bool, occurred: int, launch: int, emptyThrough: int): bool =
  independent and occurred >= launch and occurred > emptyThrough

pure def lawTrialNeedsCredibleDelivery(independent: bool, occurred: int, launch: int, emptyThrough: int): bool =
  (not(independent) or occurred < launch or occurred <= emptyThrough) implies
    not(trialEvidence(independent, occurred, launch, emptyThrough))

pure def trialSlot(outstanding: bool, inUse: int, dailyLimit: int): bool =
  not(outstanding) and underCap(inUse, dailyLimit)

pure def lawTrialHonorsAccountCapacity(outstanding: bool, inUse: int, dailyLimit: int): bool =
  (outstanding or inUse >= dailyLimit) implies not(trialSlot(outstanding, inUse, dailyLimit))

pure def trialMature(occurred: int, nowAt: int): bool = occurred > 0 and nowAt - occurred >= 2 * weekMs

pure def trialGoal(goal: str, expected: str): bool =
  (goal == "signup" or goal == "activation" or goal == "sale") and (expected == "" or expected == goal)

pure def trialStopReady(contacted: int, stopped: int): bool =
  contacted >= 0 and stopped >= 0 and (stopped == 0 or stopped * 100 < contacted * 3)

pure def trialAssessment(impressions: int, minimum: int, cents: int, acquired: int,
    unitCost: int, target: int, ceiling: int): str =
  if (impressions < minimum) "insufficient-impressions"
  else if (acquired <= 0) "no-mature-acquisitions"
  else if (acquired > impressions) "review-attribution"
  else if (cents <= 0 or unitCost <= 0) "review-cost"
  else if (unitCost > ceiling) "cpa-over-limit"
  else if (unitCost > target) "cpa-above-target"
  else "review"

pure def trialShare(channels: int, maxStep: int): int =
  if (channels <= 0 or maxStep <= 0) 0
  else lesser(7000 / channels, maxStep)

pure def trialBudget(ready: bool, portion: int, perTask: int, largest: int): int =
  if (not(ready) or portion <= 0 or perTask <= 0 or largest <= 0) 0
  else lesser(portion, lesser(perTask, largest))

pure def trialFloor(channel: str, cents: int): bool =
  if (channel == "linkedin-ads") cents >= 10000
  else if (channel == "tiktok-ads") cents > 5000 else cents > 0

pure def lawTrialNoPrematureCredit(occurred: int, nowAt: int): bool =
  trialMature(occurred, nowAt) implies nowAt >= occurred + 2 * weekMs

pure def lawTrialImpressionsFirst(impressions: int, minimum: int, cents: int, acquired: int,
    unitCost: int, target: int, ceiling: int): bool =
  impressions < minimum implies
    trialAssessment(impressions, minimum, cents, acquired, unitCost, target, ceiling) == "insufficient-impressions"

pure def lawLinkedInFloor(cents: int): bool = cents < 10000 implies not(trialFloor("linkedin-ads", cents))

pure def lawNoStoppedTrial(contacted: int, stopped: int): bool =
  (contacted > 0 and stopped * 100 >= contacted * 3) implies not(trialStopReady(contacted, stopped))

pure def lawTrialStepBound(channels: int, maxStep: int): bool =
  maxStep >= 0 implies trialShare(channels, maxStep) <= maxStep

pure def lawTrialHold(portion: int, perTask: int, largest: int): bool =
  trialBudget(false, portion, perTask, largest) == 0

pure def lawTrialBounded(ready: bool, portion: int, perTask: int, largest: int): bool =
  trialBudget(ready, portion, perTask, largest) > 0 implies
    (ready and trialBudget(ready, portion, perTask, largest) <= portion
      and trialBudget(ready, portion, perTask, largest) <= perTask
      and trialBudget(ready, portion, perTask, largest) <= largest)
```

### Compare acquisition targets against paid results

Compare one reviewed USD assumption for the exact product, campaign and goal: a positive target in whole cents
or, for product and GPU sales, the net contribution per sale after variable costs and expected refunds times
the assumed conversion from the paid goal to a sale, in 0 to 10,000 basis points (10,000 for a sale), rounded
down to whole cents and bounded to stay an exact integer. Only a signup, activation or sale matching the
selected audience compares; other motions allow only explicit signup or activation cost targets, and sales,
revenue or contribution are never inferred from a job, hire or investment.

The campaign gate blends recipients and paid impressions, can count unpaid outcomes and an authorized or
higher attested cost, and is reported apart from settled ad costs and mature first-party acquisitions per
channel. Missing evidence differs from zero acquisitions, and a mismatched goal, disputed attribution,
immature placement, insufficient impressions or missing denominator or cost withholds the comparison. The
channel cost, rounded up, is compared with the target, a positive difference meaning it exceeded it, and every
trial hold stays.

```quint
pure def economicsScope(motion: str, goal: str, expected: str, reviewed: bool,
    sameProduct: bool, derived: bool): bool =
  reviewed and sameProduct and trialGoal(goal, expected) and
    (salesMotion(motion) or (not(derived) and goal != "sale"))

pure def lawEconomicsNeedsReview(motion: str, goal: str, expected: str, reviewed: bool,
    sameProduct: bool, derived: bool): bool =
  economicsScope(motion, goal, expected, reviewed, sameProduct, derived)
    implies (reviewed and sameProduct and trialGoal(goal, expected))

pure def lawContributionOnlyForSales(motion: str, goal: str, expected: str): bool =
  economicsScope(motion, goal, expected, true, true, true)
    implies salesMotion(motion)

pure def breakEvenCpa(contribution: int, conversion: int, sale: bool): int =
  if (contribution < 0 or contribution > 900719925474 or conversion < 0 or conversion > 10000
      or (sale and conversion != 10000)) -1
  else (contribution * conversion) / 10000

pure def lawBreakEvenRoundsDown(contribution: int, conversion: int, sale: bool): bool =
  breakEvenCpa(contribution, conversion, sale) >= 0 implies
    (breakEvenCpa(contribution, conversion, sale) * 10000 <= contribution * conversion and
      contribution * conversion - breakEvenCpa(contribution, conversion, sale) * 10000 < 10000)

pure def paidTargetGap(cost: int, target: int): int = cost - target

pure def paidTargetReading(complete: bool, aligned: bool, credible: bool, mature: bool,
    impressions: int, minimum: int, acquired: int, cost: int, target: int): str =
  if (not(complete)) "missing-paid-evidence"
  else if (not(aligned)) "different-goal"
  else if (not(credible) or acquired > impressions) "review-attribution"
  else if (not(mature)) "immature-placement"
  else if (minimum <= 0 or impressions < minimum) "insufficient-impressions"
  else if (acquired <= 0) "no-mature-acquisitions"
  else if (cost <= 0 or target < 0) "review-cost"
  else if (paidTargetGap(cost, target) > 0) "above-target"
  else "within-target"

pure def lawPaidComparisonNeedsEvidence(complete: bool, aligned: bool, credible: bool, mature: bool,
    impressions: int, minimum: int, acquired: int, cost: int, target: int): bool =
  paidTargetReading(complete, aligned, credible, mature, impressions, minimum, acquired, cost, target) == "within-target"
    implies (complete and aligned and credible and mature and minimum > 0 and impressions >= minimum
      and acquired > 0 and acquired <= impressions and cost > 0 and cost <= target)

pure def lawPaidTargetIncludesEquality(cost: int): bool =
  cost > 0 implies paidTargetReading(true, true, true, true, 100, 100, 1, cost, cost) == "within-target"
```

### Paid human work needs complete proof from an adult in good standing

Proof carries an evidence URL, an FTC disclosure, a valid place and time, and verified signups or a completed
shift. The worker is aged 18 to 120 and not banned; any other age cannot be hired or paid.

```quint
pure val marketingAdultAge: int = 18
pure val marketingMaxAge: int = 120

pure def adultParticipantAge(age: int): bool = age >= marketingAdultAge and age <= marketingMaxAge

pure def proofApprovable(hasEvidenceUrl: bool, ftcDisclosed: bool, geoTimeValid: bool,
    verifiedSignupsOrShiftDone: bool, workerAge: int, workerBanned: bool): bool =
  hasEvidenceUrl and ftcDisclosed and geoTimeValid and verifiedSignupsOrShiftDone
    and adultParticipantAge(workerAge) and not(workerBanned)

pure def lawUnderageNeverPaid(hasEvidenceUrl: bool, ftcDisclosed: bool, geoTimeValid: bool,
    verifiedSignupsOrShiftDone: bool, workerAge: int, workerBanned: bool): bool =
  not(adultParticipantAge(workerAge)) implies
    not(proofApprovable(hasEvidenceUrl, ftcDisclosed, geoTimeValid, verifiedSignupsOrShiftDone, workerAge, workerBanned))

pure def lawProofRequiresEvidenceAndAdult(hasEvidenceUrl: bool, ftcDisclosed: bool, geoTimeValid: bool,
    verifiedSignupsOrShiftDone: bool, workerAge: int, workerBanned: bool): bool =
  proofApprovable(hasEvidenceUrl, ftcDisclosed, geoTimeValid, verifiedSignupsOrShiftDone, workerAge, workerBanned) implies (
    hasEvidenceUrl
      and ftcDisclosed
      and geoTimeValid
      and verifiedSignupsOrShiftDone
      and adultParticipantAge(workerAge)
      and not(workerBanned)
  )

pure val workerAgeValues = Set(-1, 0, 16, 17, 18, 24, 120, 121)
```

### A proof or video that needs a likeness release is approved only with one

A participant proof that needs a release, and QA approval of a video that shows a person, each need a signed
likeness release.

```quint
pure def likenessReleaseOk(needsRelease: bool, hasRelease: bool): bool = needsRelease implies hasRelease

pure def creatorProofApprovable(hasEvidenceUrl: bool, ftcDisclosed: bool, geoTimeValid: bool,
    verifiedSignupsOrShiftDone: bool, workerAge: int, workerBanned: bool, needsRelease: bool, hasRelease: bool): bool =
  proofApprovable(
    hasEvidenceUrl, ftcDisclosed, geoTimeValid, verifiedSignupsOrShiftDone, workerAge, workerBanned
  ) and likenessReleaseOk(needsRelease, hasRelease)

pure def lawCreatorProofRequiresLikenessRelease(hasEvidenceUrl: bool, ftcDisclosed: bool, geoTimeValid: bool,
    verifiedSignupsOrShiftDone: bool, workerAge: int, workerBanned: bool): bool =
  not(creatorProofApprovable(
    hasEvidenceUrl, ftcDisclosed, geoTimeValid, verifiedSignupsOrShiftDone, workerAge, workerBanned, true, false
  ))
```

### Payouts pass anti-fraud, line, lifetime and tax limits

The policy sets the lowest payable tier, the cap for capped line types, the tier free of the lifetime cap, the
lifetime cap and the annual tax-form threshold. A payout needs a payable tier, a positive amount and a
non-VoIP line. A capped line gets at most its cap. Below the uncapped tier, lifetime payouts stay within the
lifetime cap. Annual payouts over the threshold need a tax form on file. Duplicate media and quarantined
clusters are refused.

```quint
type PayoutLimits = {
  minPayableTier: int,
  cappedLineCents: int,
  uncappedTier: int,
  lifetimeCapCents: int,
  taxFormThresholdCents: int
}

pure def antiFraudPayoutAllowed(payoutLimits: PayoutLimits, payoutTier: int, amountCents: int,
    isCappedLine: bool, isVoip: bool, priorLifetimeCents: int, annualWorkerCents: int, hasTaxForm: bool,
    mediaDuplicate: bool, clusterQuarantined: bool): bool =
  payoutTier >= payoutLimits.minPayableTier and amountCents > 0 and priorLifetimeCents >= 0
    and annualWorkerCents >= 0 and not(isVoip)
    and (not(isCappedLine) or amountCents <= payoutLimits.cappedLineCents)
    and (payoutTier >= payoutLimits.uncappedTier or roomFor(priorLifetimeCents, amountCents, payoutLimits.lifetimeCapCents))
    and (roomFor(annualWorkerCents, amountCents, payoutLimits.taxFormThresholdCents) or hasTaxForm)
    and not(mediaDuplicate) and not(clusterQuarantined)

pure def lawTierBelowPayableNeverPaid(payoutLimits: PayoutLimits, payoutTier: int, amountCents: int,
    isCappedLine: bool, isVoip: bool, priorLifetimeCents: int, annualWorkerCents: int, hasTaxForm: bool,
    mediaDuplicate: bool, clusterQuarantined: bool): bool =
  (payoutTier < payoutLimits.minPayableTier) implies not(antiFraudPayoutAllowed(
    payoutLimits, payoutTier, amountCents, isCappedLine, isVoip, priorLifetimeCents, annualWorkerCents, hasTaxForm, mediaDuplicate, clusterQuarantined
  ))

pure def lawVoipNeverPaid(payoutLimits: PayoutLimits, payoutTier: int, amountCents: int, isCappedLine: bool,
    priorLifetimeCents: int, annualWorkerCents: int, hasTaxForm: bool, mediaDuplicate: bool,
    clusterQuarantined: bool): bool =
  not(antiFraudPayoutAllowed(
    payoutLimits, payoutTier, amountCents, isCappedLine, true, priorLifetimeCents, annualWorkerCents, hasTaxForm, mediaDuplicate, clusterQuarantined
  ))

pure def lawCappedLinePayoutWithinCap(payoutLimits: PayoutLimits, payoutTier: int, amountCents: int,
    isVoip: bool, priorLifetimeCents: int, annualWorkerCents: int, hasTaxForm: bool, mediaDuplicate: bool,
    clusterQuarantined: bool): bool =
  (amountCents > payoutLimits.cappedLineCents) implies not(antiFraudPayoutAllowed(
    payoutLimits, payoutTier, amountCents, true, isVoip, priorLifetimeCents, annualWorkerCents, hasTaxForm, mediaDuplicate, clusterQuarantined
  ))

pure def lawConsumerLifetimeCapNeverExceeded(payoutLimits: PayoutLimits, payoutTier: int, amountCents: int,
    isCappedLine: bool, isVoip: bool, priorLifetimeCents: int, annualWorkerCents: int, hasTaxForm: bool,
    mediaDuplicate: bool, clusterQuarantined: bool): bool =
  (payoutTier < payoutLimits.uncappedTier and priorLifetimeCents + amountCents > payoutLimits.lifetimeCapCents) implies not(antiFraudPayoutAllowed(
    payoutLimits, payoutTier, amountCents, isCappedLine, isVoip, priorLifetimeCents, annualWorkerCents, hasTaxForm, mediaDuplicate, clusterQuarantined
  ))

pure def lawTaxFormRequiredOverThreshold(payoutLimits: PayoutLimits, payoutTier: int, amountCents: int,
    isCappedLine: bool, isVoip: bool, priorLifetimeCents: int, annualWorkerCents: int, mediaDuplicate: bool,
    clusterQuarantined: bool): bool =
  (annualWorkerCents + amountCents > payoutLimits.taxFormThresholdCents) implies not(antiFraudPayoutAllowed(
    payoutLimits, payoutTier, amountCents, isCappedLine, isVoip, priorLifetimeCents, annualWorkerCents, false, mediaDuplicate, clusterQuarantined
  ))

pure def lawDuplicateOrQuarantinedBlocked(payoutLimits: PayoutLimits, payoutTier: int, amountCents: int,
    isCappedLine: bool, isVoip: bool, priorLifetimeCents: int, annualWorkerCents: int, hasTaxForm: bool): bool =
  not(antiFraudPayoutAllowed(
    payoutLimits, payoutTier, amountCents, isCappedLine, isVoip, priorLifetimeCents, annualWorkerCents, hasTaxForm, true, false
  )) and not(antiFraudPayoutAllowed(
    payoutLimits, payoutTier, amountCents, isCappedLine, isVoip, priorLifetimeCents, annualWorkerCents, hasTaxForm, false, true
  ))

pure val payoutLimitsValues = Set(
  { minPayableTier: 2, cappedLineCents: 200, uncappedTier: 4, lifetimeCapCents: 2000, taxFormThresholdCents: 50000 },
  { minPayableTier: 1, cappedLineCents: 0, uncappedTier: 3, lifetimeCapCents: 1800, taxFormThresholdCents: 49800 }
)
pure val payoutTierValues = Set(0, 1, 2, 3, 4)
pure val priorLifetimeCentsValues = Set(-1, 0, 1800, 2000)
pure val annualWorkerCentsValues = Set(-1, 0, 49800, 50000)
```

### A venue deal or go-live stays within budget and needs a verified callback, a signed contract and a safe contact

The offer is between zero and the venue maximum. A venue kit or go-live also needs a safe contact.

```quint
pure def bdDealWithinBounds(offeredCents: int, maxVenueCents: int, callbackVerified: bool,
    contractSigned: bool): bool =
  offeredCents >= 0 and maxVenueCents >= 0 and offeredCents <= maxVenueCents and callbackVerified
    and contractSigned

pure def lawBdDealRequiresBoundsCallbackAndContract(offeredCents: int, maxVenueCents: int,
    callbackVerified: bool, contractSigned: bool): bool =
  bdDealWithinBounds(offeredCents, maxVenueCents, callbackVerified, contractSigned) implies (
    offeredCents >= 0
      and offeredCents <= maxVenueCents
      and callbackVerified
      and contractSigned
  )

pure def bdKitOrGoLiveShippable(offeredCents: int, maxVenueCents: int, callbackVerified: bool,
    contractSigned: bool, contactSafe: bool): bool =
  bdDealWithinBounds(offeredCents, maxVenueCents, callbackVerified, contractSigned)
    and contactSafe

pure def lawBdKitRequiresCallbackAndContract(offeredCents: int, maxVenueCents: int, callbackVerified: bool,
    contractSigned: bool, contactSafe: bool): bool =
  (not(callbackVerified) or not(contractSigned) or not(contactSafe)) implies
    not(bdKitOrGoLiveShippable(offeredCents, maxVenueCents, callbackVerified, contractSigned, contactSafe))

pure val offeredCentsValues = Set(-1, 0, 200, 500)
pure val maxVenueCentsValues = Set(0, 200)
```

### Review field evidence without releasing funds

A review needs an operating product, a healthy campaign, an adult's scoped permission, its audience and no
restriction, seen between permission and now, within 14 days. Creator video needs approval, a release and
spoken, visual and native labels; an offer is zero or armed within task, daily and monthly room. A
participant's proposed payout is its offer and also passes the payout limits. A decision needs the exact
preview, a separate reviewer and fresh, safe, unclaimed evidence. Any unmet check holds the review. Otherwise
it is reviewed before day 14; from day 14 a venue is due for audit and anything else expires.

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
  not(fieldWindow(observedAt, authorizedAt, now, observedDay, fieldDeadline(observedDay))) and
  fieldStatus(true, true, observedDay, fieldDeadline(observedDay)) == "audit-due"

pure def lawNoDuplicateFieldClaim(exact: bool, separate: bool, fresh: bool, safe: bool, supported: bool): bool =
  not(fieldDecision(exact, separate, fresh, safe, supported, false))

pure def lawFieldOfferHonorsOtherWork(cents: int, perTask: int, allowance: int, existing: int): bool =
  (cents > 0 and fieldOffer(cents, perTask, true, allowance - existing, allowance - existing))
    implies cents + existing <= allowance

pure def lawNoDisarmedFieldOffer(cents: int, perTask: int, dailyLeft: int, monthlyLeft: int): bool =
  fieldOffer(cents, perTask, false, dailyLeft, monthlyLeft) implies cents == 0

pure def lawCreatorNeedsRelease(approvedVideo: bool, spoken: bool, visible: bool, nativeLabel: bool): bool =
  not(fieldCreator(approvedVideo, false, spoken, visible, nativeLabel))
```

### Close a due venue audit with separate evidence

Only a venue due for audit can be audited, against its exact original commitment and current holds. The
observation falls from the audit deadline and not in the future. It needs the exact preview, a separate
attester and new, unclaimed evidence.

Supporting evidence marks the venue audited, otherwise held; an audit never lifts another hold. A due or held
audit stays on the agenda, ranked with receipts, until audited.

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

pure def lawAuditedLeavesAgenda(due: bool): bool = fieldAuditReminder(due, "audited") == "none"
```

### A bandit arm stays within its CPA and STOP-rate ceilings

The default STOP ceiling is 500 bps. A policy phase may fix the CPA ceiling, each later phase below the one
before. Without a phase it is the arm's target times its multiplier in basis points, rounded to cents. STOP
counts are compared with the ceiling before rounding, and equality stays within it. An arm halts only after
200 contacts, or earlier when the Wilson lower bound exceeds the ceiling. Weights stay within 0 to 10,000 bps
and move at most the step limit, 2,000 bps by default.

```quint
pure val banditMaxStopRateBps: int = 500

pure def banditCpaCeiling(phaseCeilingCents: int, targetCpaCents: int, multiplierBps: int): int =
  if (phaseCeilingCents >= 0) phaseCeilingCents
  else (targetCpaCents * multiplierBps + 5000) / 10000

pure def cpaPhasesTighten(earlierCents: int, laterCents: int): bool =
  laterCents >= 0 and laterCents < earlierCents

pure def lawCpaCeilingTightensByPhase(earlierCents: int, laterCents: int, targetCpaCents: int, multiplierBps: int): bool =
  cpaPhasesTighten(earlierCents, laterCents) implies
    banditCpaCeiling(earlierCents, targetCpaCents, multiplierBps) > banditCpaCeiling(laterCents, targetCpaCents, multiplierBps)

pure def banditArmEligible(cpaCents: int, maxCpaCents: int, stopRateBps: int, maxStopRateBps: int): bool =
  cpaCents >= 0 and maxCpaCents >= 0 and cpaCents <= maxCpaCents and stopRateBps >= 0 and maxStopRateBps >= 0
    and stopRateBps <= maxStopRateBps

pure def lawBanditKillsHighCpaOrStopRate(cpaCents: int, maxCpaCents: int, stopRateBps: int,
    maxStopRateBps: int): bool =
  (cpaCents > maxCpaCents or stopRateBps > maxStopRateBps) implies not(banditArmEligible(
    cpaCents, maxCpaCents, stopRateBps, maxStopRateBps
  ))

pure val earlierCentsValues = Set(-1, 0, 2500, 3500, 4500)
pure val laterCentsValues = Set(-1, 0, 2500, 3500, 4500)
pure val cpaCentsValues = Set(-1, 0, 850, 2200)
pure val maxCpaCentsValues = Set(0, 2125)
pure val stopRateBpsValues = Set(-1, 0, 300, 500, 600)
pure val maxStopRateBpsValues = Set(0, 500)

pure val banditMinStopSamples: int = 200

pure def stopRateExceedsCeiling(contactedCount: int, stoppedCount: int, maxStopRateBps: int): bool =
  exceedsBps(stoppedCount, contactedCount, maxStopRateBps)

pure def lawStopRateAtCeilingDoesNotTrigger(contactedCount: int, stoppedCount: int, maxStopRateBps: int): bool =
  (stoppedCount * 10000 == contactedCount * maxStopRateBps) implies
    not(stopRateExceedsCeiling(contactedCount, stoppedCount, maxStopRateBps))

pure def banditStopKillSampleReady(contactedCount: int, minStopSamples: int, wilsonLcbExceedsCeiling: bool): bool =
  contactedCount >= minStopSamples or wilsonLcbExceedsCeiling

pure def banditStopKillTriggered(contactedCount: int, stoppedCount: int, maxStopRateBps: int,
    minStopSamples: int, wilsonLcbExceedsCeiling: bool): bool =
  contactedCount > 0 and (
    wilsonLcbExceedsCeiling
      or (contactedCount >= minStopSamples and stopRateExceedsCeiling(contactedCount, stoppedCount, maxStopRateBps))
  )

pure def lawSmallSampleNoiseDoesNotTriggerBanditStopKill(contactedCount: int, stoppedCount: int,
    maxStopRateBps: int): bool =
  (contactedCount < banditMinStopSamples) implies
    not(banditStopKillTriggered(contactedCount, stoppedCount, maxStopRateBps, banditMinStopSamples, false))

pure val contactedCountValues = Set(0, 20, 199, 200, 400)
pure val stoppedCountValues = Set(0, 1, 10, 11, 40)

pure val banditMaxStepDeltaBps: int = 2000

pure def banditStepDeltaAllowed(prevWeightBps: int, nextWeightBps: int, maxStepDeltaBps: int): bool =
  prevWeightBps >= 0 and prevWeightBps <= 10000 and nextWeightBps >= 0 and nextWeightBps <= 10000
    and maxStepDeltaBps >= 0 and nextWeightBps - prevWeightBps <= maxStepDeltaBps
    and prevWeightBps - nextWeightBps <= maxStepDeltaBps

pure def lawBanditStepDeltaBounded(prevWeightBps: int, nextWeightBps: int, maxStepDeltaBps: int): bool =
  banditStepDeltaAllowed(prevWeightBps, nextWeightBps, maxStepDeltaBps) implies (
    nextWeightBps - prevWeightBps <= maxStepDeltaBps
      and prevWeightBps - nextWeightBps <= maxStepDeltaBps
  )

pure val prevWeightBpsValues = Set(-1, 0, 2500, 5000, 10000)
pure val nextWeightBpsValues = Set(-1, 0, 2500, 4500, 7500, 10000)
pure val maxStepDeltaBpsValues = Set(-1, 0, 2000)
```

### A held reserve unlocks from its unlock day while no-shows stay at or below the ceiling

The policy sets the unlock day and the no-show ceiling. The hold applies only while the reserved arm is live.

```quint
pure def shouldLockReserve(unlockDay: int, noShowCeilingBps: int, dayOfCampaign: int, directNoShowBps: int,
    reserveArmAlive: bool): bool =
  reserveArmAlive and (dayOfCampaign < unlockDay or directNoShowBps > noShowCeilingBps)

pure def lawReserveReleasesFromUnlockDayWhenNoShowLow(unlockDay: int, noShowCeilingBps: int,
    dayOfCampaign: int, directNoShowBps: int, reserveArmAlive: bool): bool =
  (dayOfCampaign >= unlockDay and directNoShowBps <= noShowCeilingBps) implies
    not(shouldLockReserve(unlockDay, noShowCeilingBps, dayOfCampaign, directNoShowBps, reserveArmAlive))

pure val unlockDayValues = Set(1, 15)
pure val noShowCeilingBpsValues = Set(0, 1500)
pure val dayOfCampaignValues = Set(1, 14, 15, 30)
pure val directNoShowBpsValues = Set(0, 1500, 1501, 3000)
```

### Paid intake pauses under queue pressure

A restricted messaging line, an overdue review, or open reviews or waiting outbound messages at their limit
pause it.

```quint
pure def queuePressurePaused(lineRestricted: bool, reviewOverdue: int, reviewOpen: int,
    reviewBacklogLimit: int, outboundWaiting: int, outboundBacklogLimit: int): bool =
  lineRestricted
    or reviewOverdue > 0
    or reviewOpen >= reviewBacklogLimit
    or outboundWaiting >= outboundBacklogLimit

pure def lawLineRestrictedPausesPaid(reviewOverdue: int, reviewOpen: int, reviewBacklogLimit: int,
    outboundWaiting: int, outboundBacklogLimit: int): bool =
  queuePressurePaused(true, reviewOverdue, reviewOpen, reviewBacklogLimit, outboundWaiting, outboundBacklogLimit)

pure def lawOverdueReviewPausesPaid(lineRestricted: bool, reviewOverdue: int, reviewOpen: int,
    reviewBacklogLimit: int, outboundWaiting: int, outboundBacklogLimit: int): bool =
  (reviewOverdue > 0) implies queuePressurePaused(
    lineRestricted, reviewOverdue, reviewOpen, reviewBacklogLimit, outboundWaiting, outboundBacklogLimit
  )

pure def lawBacklogAtLimitPausesPaid(lineRestricted: bool, reviewOverdue: int, reviewOpen: int,
    reviewBacklogLimit: int, outboundWaiting: int, outboundBacklogLimit: int): bool =
  (reviewOpen >= reviewBacklogLimit or outboundWaiting >= outboundBacklogLimit) implies queuePressurePaused(
    lineRestricted, reviewOverdue, reviewOpen, reviewBacklogLimit, outboundWaiting, outboundBacklogLimit
  )

pure val reviewOverdueValues = Set(0, 1, 2)
pure val reviewOpenValues = Set(0, 10, 20)
pure val reviewBacklogLimitValues = Set(10, 20)
pure val outboundWaitingValues = Set(0, 50, 100)
pure val outboundBacklogLimitValues = Set(50, 100)
```

## Story: Find openings

> As a job seeker or freelancer, I want to track openings on a chosen public
> board without treating a failed or partial read as a wave of closures.

### A board watch compares only complete readings

An incomplete read holds the watch and keeps the previous baseline. A posting is removed only when a complete,
error-free read of the same board no longer shows it. A complete read marks each posting closed or removed,
absent, new, seen or changed. A posting matches when it is fresh, fits the role, workplace, location, contract
and skills, and is not excluded; a workplace or contract filter matches only an explicit label.

An opening is open only on a reading that checked its deadline and, if it has one, only before that exclusive
deadline.

```quint
pure def observedRemoval(sameBoard: bool, complete: bool, prior: bool, present: bool, errors: int): bool =
  sameBoard and complete and prior and not(present) and errors == 0

pure def lawNoRemovalOnPartialRead(sameBoard: bool, prior: bool, present: bool, errors: int): bool =
  not(observedRemoval(sameBoard, false, prior, present, errors))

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

### A role review matches preferences only on a current board and a certain quote

Role review is for an operating job search with safe input. A board is held if incomplete, stale if not
current, and superseded if a newer reading exists; otherwise it is current. A preference is matched only by a
certain quote, unmet by contrary text, and otherwise unknown.

A posting is shown only from a current board, once, safely and with a matching title: as a suggestion without
gaps, otherwise for review. The applicant chooses exactly one described posting.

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

pure def roleReviewChoice(matches: int, described: bool): bool = matches == 1 and described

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

### An excluded posting stays excluded and keeps its opening across revisions

A posting passes only if it was checked when exclusions apply and is not excluded, so redaction cannot undo an
exclusion. It stays the same opening when already linked, or when its ID matches on the same board or on one
without board data. Keep a watched opening on one opportunity and in one campaign. Check saved posting
identities and both the posting and application links when assigning a role, including a manual link or the
first role on a research record. Unwatched manual roles can still track separate contacts.

```quint
pure def watchScreen(required: bool, checked: bool, excluded: bool): bool =
  (not(required) or checked) and not(excluded)

pure def watchSameOpening(linked: bool, sameId: bool, sameBoard: bool, unknownBoard: bool): bool =
  linked or (sameId and (sameBoard or unknownBoard))

pure def lawWatchExclusionSurvivesRedaction(required: bool, checked: bool): bool =
  not(watchScreen(required, checked, true))

pure def lawWatchPostingSurvivesMove(linked: bool): bool = watchSameOpening(linked, true, true, false)
```

### A posting change is recorded on the same opening only after the applicant's review

A posting change is reconciled onto the same opening in the same scope, at the research stage and not yet
pursued, with current watch proof and an actual change. It shows a preview and records only after the
applicant's review. A new deadline replaces the saved one only when earlier or when none was saved.

```quint
pure def earlierPostingDeadline(hasSaved: bool, savedAt: int, hasNew: bool, observedAt: int): bool =
  hasNew and (not(hasSaved) or observedAt < savedAt)

pure def lawRetainEarlierDeadline(savedAt: int, observedAt: int): bool =
  observedAt >= savedAt implies not(earlierPostingDeadline(true, savedAt, true, observedAt))

pure def lawReviewNewDeadline(observedAt: int): bool = earlierPostingDeadline(false, 0, true, observedAt)

pure def postingReconciliation(sameOpening: bool, sameScope: bool, research: bool, pursued: bool, currentProof: bool, changed: bool, reviewed: bool): str =
  if (not(sameOpening and sameScope and research and currentProof and changed) or pursued) "refuse"
  else if (reviewed) "record"
  else "preview"

pure def lawPostingRevisionRequiresReview(sameOpening: bool, sameScope: bool, research: bool, pursued: bool, currentProof: bool, changed: bool, reviewed: bool): bool =
  (postingReconciliation(sameOpening, sameScope, research, pursued, currentProof, changed, reviewed) == "record") implies
    (sameOpening and sameScope and research and not(pursued) and currentProof and changed and reviewed)

pure def lawPursuedPostingCannotMove(reviewed: bool): bool =
  postingReconciliation(true, true, true, true, true, true, reviewed) == "refuse"
```

### An application needs one open posting, quoted examples and an exact approval

Evidence is a direct or transferable example quoted from the posting and anchored in approved experience, or a
quoted gap that claims no experience. An application needs one available opening in an operating job search
and at least one example. Export needs the applicant's approval of the exact preview.

`application` prepares this owner-reviewed packet and never sends it; `apply` in
[Applications and proposals](./applications.md) queues and submits openings behind the owner's switches.
The packet's output names the `apply` report that records a hand-sent application, so `apply` never
applies to that opening again.

```quint
pure def applicationEvidence(kind: str, quoted: bool, anchored: bool, approved: bool): bool =
  if (kind == "gap") quoted and not(approved)
  else quoted and (kind == "direct" or kind == "transferable") and anchored and approved

pure def applicationReady(job: bool, operating: bool, matches: int, available: bool, examples: int): bool =
  job and operating and matches == 1 and available and examples > 0

pure def applicationExport(ready: bool, owner: bool, exact: bool): bool = ready and owner and exact

pure def lawApplicationNeedsExamples(job: bool, operating: bool, matches: int, available: bool): bool =
  not(applicationReady(job, operating, matches, available, 0))

pure def lawApplicationNeedsReview(ready: bool, owner: bool, exact: bool): bool =
  applicationExport(ready, owner, exact) implies (ready and owner and exact)
```

## Story: Advance an opportunity

> As a job seeker, freelancer, recruiter, seller or founder raising money, I
> want each opportunity to advance only on current evidence of an open role or
> listing, hiring mandate, buyer need, GPU requirement or fund fit, and to
> carry value only from confirmed outcomes.

Previews and reviews write nothing, and no record grants permission, sends or infers an outcome.

### Plan private record references before discovery

For an active built-in pilot, preview the local labels the owner can reserve for evidence before opening a
saved search, preserving existing references and separate audiences with identifiers stable on reordering, and
offering distinct milestone references, including a lost opportunity. The plan covers contact fit and the
evidence for the type of work: a job seeker's work example and materials; a recruiter's mandate, agency fit
and introduction route; a seller's buyer, need, fit, timeline and proof; GPU sales' model, latency,
throughput, interconnect, checkpointing, request, availability, terms and proof; and fundraising's thesis,
stage, investment size and introduction.

Additions return the proposed brief for separate review, existing labels are omitted, and paused or custom
work holds. Application or introduction receipts, interview records and pipeline milestones get different
references, a manual label stays separate even in a later revision, and a slot is recovered only from a
complete previously reviewed registration. The preview binds the current revision, and a new revision that
invalidates searches, assignments or evidence needs its own review. A label only marks where to cite evidence
the owner has checked; the plan never changes the brief, fetches a record, attests a claim, moves a deal or
runs discovery.

```quint
pure def recordPlanMotion(motion: str): bool =
  motion == "job" or motion == "recruit" or motion == "product" or motion == "gpu" or motion == "fundraise"

pure def recordPlanStep(motion: str, operating: bool, custom: bool, added: int): str =
  if (not(operating) or custom or not(recordPlanMotion(motion)) or added < 0) "hold"
  else if (added == 0) "registered" else "review"

pure def recordPlanField(motion: str, itemKey: str): bool =
  (recordPlanMotion(motion) and itemKey == "contactFit") or
    (motion == "job" and (itemKey == "materials" or itemKey == "example")) or
    (motion == "recruit" and (itemKey == "mandate" or itemKey == "agencyFit" or itemKey == "route")) or
    (motion == "product" and (itemKey == "buyer" or itemKey == "need" or itemKey == "fit" or itemKey == "timeline" or itemKey == "proof")) or
    (motion == "gpu" and (itemKey == "model" or itemKey == "latency" or itemKey == "throughput" or
      itemKey == "interconnect" or itemKey == "checkpointing" or itemKey == "request" or itemKey == "availability" or
      itemKey == "terms" or itemKey == "proof")) or
    (motion == "fundraise" and (itemKey == "thesisFit" or itemKey == "stageFit" or itemKey == "checkFit" or itemKey == "introduction"))

pure def recordPlanEvent(motion: str, itemKey: str): bool =
  (motion == "job" and itemKey == "application") or
    (motion == "recruit" and itemKey == "introduction") or
    ((motion == "job" or motion == "recruit") and itemKey == "interview")

pure def lawRecordPlanEventScope(motion: str, itemKey: str): bool =
  recordPlanEvent(motion, itemKey) implies (motion == "job" or motion == "recruit")

pure def lawRecordPlanReview(motion: str, operating: bool, custom: bool, added: int): bool =
  (recordPlanStep(motion, operating, custom, added) == "review") implies
    (operating and not(custom) and recordPlanMotion(motion) and added > 0)

pure def lawRecordPlanNoEditWithoutAdditions(motion: str): bool =
  recordPlanStep(motion, true, false, 0) != "review"

pure def lawRecordPlanHiringEvidence(motion: str): bool =
  (recordPlanField(motion, "materials") implies motion == "job") and
    (recordPlanField(motion, "mandate") implies motion == "recruit")
```

### A target adapter defines what counts as a win

An adapter's stages end in its goal. A ready opportunity advances one stage at a time, and any open one may be
lost. Nothing moves past the goal.

```quint
pure def targetAdvance(ready: bool, currentIndex: int, followingIndex: int, finalIndex: int, lost: bool): bool =
  currentIndex >= 0 and currentIndex < finalIndex and
    (lost or (ready and followingIndex == currentIndex + 1))

pure def lawNoUnqualifiedWin(currentIndex: int, finalIndex: int): bool =
  not(targetAdvance(false, currentIndex, finalIndex, finalIndex, false))

pure def lawTargetWinIsFinal(ready: bool, finalIndex: int, followingIndex: int, lost: bool): bool =
  not(targetAdvance(ready, finalIndex, followingIndex, finalIndex, lost))
```

### Separate interest from commitments and realized revenue

An opportunity moves forward from research to introduction, contact and meeting, and may skip ahead. After a
meeting, investors go to diligence, then optionally soft interest, then a commitment; others go to a proposal,
then a win. A commitment or win needs a positive amount in cents. Any opportunity not yet won, committed or
lost may be lost.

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

pure def lawWinsRequireValue(priorStage: str, investor: bool): bool =
  not(advances(priorStage, "won", investor, 0))
```

### Hiring paths move from research to applied or introduced, interview, offer and accepted

When ready, a job moves from research to applied and a recruiting mandate from research to introduced, then
both go to interview, offer and accepted. Any stage but accepted or lost may be lost. Product, fundraising and
GPU deals follow the sales stages; they advance when ready and may be lost at any stage. Nothing reaches an
offer without readiness.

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

### Preview qualification without changing the opportunity

An operator may check a proposal against an existing workspace before saving it, reading one verified snapshot
with the same mode, operator and clock and keeping the private input and claim review local. It checks the
same contact, campaign, watched opening, revision and sources as a save and shows the current and proposed
qualification, including a hold or a hiring process limited to milestones, counting only outstanding approvals
bound to the exact current revision that a save would replace. An explicit save checks the current evidence
again and may still record incomplete research.

```quint
pure def qualificationDecision(preview: bool, refresh: bool, ready: bool, progressionOnly: bool): str =
  if (not(preview)) "record"
  else if (refresh) "refuse"
  else if (not(ready)) "held"
  else if (progressionOnly) "progression-only"
  else "ready"

pure def affectedApproval(bound: bool, phase: str, reviewed: bool): bool =
  bound and reviewed and phase == "Approved"

pure def lawPreviewNeverRecords(refresh: bool, ready: bool, progressionOnly: bool): bool =
  qualificationDecision(true, refresh, ready, progressionOnly) != "record"

pure def lawPreviewRefusesRefresh(ready: bool, progressionOnly: bool): bool =
  qualificationDecision(true, true, ready, progressionOnly) == "refuse"

pure def lawPreviewKeepsHolds(ready: bool, progressionOnly: bool): bool =
  (qualificationDecision(true, false, ready, progressionOnly) == "ready") == (ready and not(progressionOnly))

pure def lawApprovalRequiresCurrentRevision(phase: str, reviewed: bool): bool =
  not(affectedApproval(false, phase, reviewed))
```

### Outreach needs current evidence and a ready, matched, open opportunity

Evidence is current from observation through expiry. Linked outreach must be direct to a ready, matched, open
opportunity; unlinked direct is product only.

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

### A hiring step needs current watch evidence and never authorizes outreach

A watched role needs authoritative evidence, still present on the same route, before its deadline. A recorded
hiring receipt supports later steps, never outreach, and when only a recorded process can advance the agenda
keeps the hiring milestone reminder. An unpursued research-stage opening refreshes only to a new, unexpired
reading of the same opening.

For recruiting, qualification binds the posting's normalized title, description, department, team, location,
country, workplace and employment terms, kept as a digest with the watch and qualification; capture metadata,
publication times, other openings and watch filters are ignored in that comparison, while recency, exclusion,
route and deadline keep their own tests. A changed posting or missing terms proof holds outreach even on the
original links, and a watch without the proof is rescanned. Refreshing the same unpursued opening keeps the
mandate and the saved deadline unless the new one is earlier, then needs fresh qualification and approval; a
saved review is never upgraded silently.

```quint
pure def hiringWatchReady(bound: bool, authoritative: bool, present: bool, sameRoute: bool, deadlineCovered: bool): bool =
  not(bound) or (authoritative and present and sameRoute and deadlineCovered)

pure def hiringProcessRecorded(outbound: bool, verified: bool, sameReceipt: bool, onTime: bool, recordedAt: int, nowAt: int): bool =
  not(outbound) and verified and sameReceipt and onTime and recordedAt <= nowAt

pure def recruitingRefresh(research: bool, attempted: bool, samePosting: bool, exactReading: bool, unexpired: bool, changed: bool): bool =
  postingReconciliation(samePosting, true, research, attempted, exactReading and unexpired, changed, false) != "refuse"

pure def recruitingTerms(known: bool, bound: bool, unchanged: bool, aligned: bool): bool =
  known and (if (bound) unchanged else aligned)

pure def lawRecruitingNeedsTerms(bound: bool, unchanged: bool, aligned: bool): bool =
  not(recruitingTerms(false, bound, unchanged, aligned))

pure def lawRecruitingHoldsChangedTerms(known: bool, aligned: bool): bool =
  not(recruitingTerms(known, true, false, aligned))

pure def lawRecruitingNeedsAlignedEvidence(known: bool, unchanged: bool): bool =
  not(recruitingTerms(known, false, unchanged, false))

pure def lawHeldWatchCannotAuthorize(present: bool, sameRoute: bool, deadlineCovered: bool): bool =
  not(hiringWatchReady(true, false, present, sameRoute, deadlineCovered))

pure def lawWatchNeedsSameRouteBeforeDeadline(authoritative: bool, present: bool, sameRoute: bool, deadlineCovered: bool): bool =
  hiringWatchReady(true, authoritative, present, sameRoute, deadlineCovered) implies (sameRoute and deadlineCovered)

pure def lawHiringHistoryNeverAuthorizesOutreach(verified: bool, sameReceipt: bool, onTime: bool, recordedAt: int, nowAt: int): bool =
  not(hiringProcessRecorded(true, verified, sameReceipt, onTime, recordedAt, nowAt))

pure def lawLateHiringReceiptCannotResume(verified: bool, sameReceipt: bool, recordedAt: int, nowAt: int): bool =
  not(hiringProcessRecorded(false, verified, sameReceipt, false, recordedAt, nowAt))

pure def lawAttemptedSearchNeverRefreshes(research: bool, samePosting: bool, exactReading: bool, unexpired: bool, changed: bool): bool =
  not(recruitingRefresh(research, true, samePosting, exactReading, unexpired, changed))
```

### Track candidates independently under a watched mandate

Under a single opening and its employer mandate, an active recruiting product can record separate candidate
histories while the current, qualified, watched search stays in research. Each needs an employer, recruiter or
unassigned mandate, an eligible adult candidate in the same campaign and witnessed, time-limited consent for
that candidate and mandate; a listing, general permission or another candidate's receipt never establishes it.
Consent, route, audience, exclusions, stops on both the posting and application destinations, freeze, opening
and mandate are rechecked before advancing, and changed permission or posting terms or expired consent need
fresh consent on the same history without resetting progress.

Introduction, interview, offer and acceptance record in order, and rejection or withdrawal ends only that
candidacy; an owner may also close an open, held history on evidence the candidate withdrew, keeping the last
consent and expiry, without advancing a stage or resuming outreach. Each event needs a distinct private proof
digest, UTC milliseconds through now in order, the latest receipt and the owner's same-day confirmation of the
exact preview, and no progression may predate the current mandate qualification, permission review or prior
record. An intervening freeze or lockdown holds, stale evidence and proof or receipt reuse across candidacies
and problem interviews is rejected, and a refused review leaves the ledger unchanged.

Only aggregate stages and holds show by default, and a private request can recover one pair's history.
Forgetting either person erases the receipts, keeping only one-way replay guards. Nothing copies messages,
submits, duplicates an opening or advances its mandate.

```quint
pure def candidateOpening(bound: bool, roleStopped: bool, applicationStopped: bool): bool =
  bound and not(roleStopped or applicationStopped)

pure def candidateFloor(recordedAt: int, reviewedAt: int, qualifiedAt: int): int =
  if (recordedAt >= reviewedAt and recordedAt >= qualifiedAt) recordedAt
  else if (reviewedAt >= qualifiedAt) reviewedAt else qualifiedAt

pure def candidateScope(operating: bool, watched: bool, qualified: bool, eligible: bool,
    consent: bool, matched: bool, nowAt: int, expires: int): bool =
  operating and watched and qualified and eligible and consent and matched and nowAt < expires

pure def candidateOpen(stage: str): bool =
  stage == "consented" or stage == "introduced" or stage == "interview" or stage == "offer"

pure def candidateStep(stage: str, nextEvent: str, covered: bool): str =
  if (stage == "" and nextEvent == "consented") "consented"
  else if (not(candidateOpen(stage))) "hold"
  else if (not(covered)) (if (nextEvent == "consented") stage else "hold")
  else if (nextEvent == "withdrawn" or nextEvent == "rejected") nextEvent
  else if (nextEvent != "lost" and motionStage("recruit", if (stage == "consented") "research" else stage, nextEvent, true, 0)) nextEvent
  else "hold"

pure def candidateReviewDecision(inScope: bool, latest: bool, unique: bool, nextStage: str,
    earliest: int, occurred: int, nowAt: int, expires: int, supplied: bool, exact: bool, owner: bool): str =
  inquiryDecision(inScope and latest and unique and nextStage != "hold" and
    earliest <= occurred and occurred <= nowAt and nowAt < expires, supplied, exact, owner)

pure def candidateWithdrawal(operating: bool, stage: str, latest: bool, unique: bool,
    recordedAt: int, occurred: int, nowAt: int, supplied: bool, exact: bool, owner: bool): str =
  inquiryDecision(operating and candidateOpen(stage) and latest and unique and
    recordedAt <= occurred and occurred <= nowAt, supplied, exact, owner)

pure def lawCandidateWithdrawalBound(operating: bool, stage: str, latest: bool, unique: bool,
    recordedAt: int, occurred: int, nowAt: int, supplied: bool, exact: bool, owner: bool): bool =
  (candidateWithdrawal(operating, stage, latest, unique, recordedAt, occurred, nowAt, supplied, exact, owner) == "record")
    implies (operating and candidateOpen(stage) and latest and unique and
      recordedAt <= occurred and occurred <= nowAt and supplied and exact and owner)

pure def lawCandidateWithdrawalIsFinal(nextEvent: str, covered: bool): bool =
  candidateStep("withdrawn", nextEvent, covered) == "hold"

pure def lawCandidateStopsApply(bound: bool, roleStopped: bool, applicationStopped: bool): bool =
  candidateOpening(bound, roleStopped, applicationStopped) implies not(roleStopped or applicationStopped)

pure def lawCandidateNoBackdating(recordedAt: int, reviewedAt: int, qualifiedAt: int): bool =
  candidateFloor(recordedAt, reviewedAt, qualifiedAt) >= recordedAt and
    candidateFloor(recordedAt, reviewedAt, qualifiedAt) >= reviewedAt and
    candidateFloor(recordedAt, reviewedAt, qualifiedAt) >= qualifiedAt

pure def lawCandidateConsentRequired(stage: str, nextEvent: str): bool =
  candidateStep(stage, nextEvent, false) != "hold" implies nextEvent == "consented"

pure def lawCandidateTerminalStaysClosed(stage: str, nextEvent: str, covered: bool): bool =
  (stage != "" and not(candidateOpen(stage))) implies candidateStep(stage, nextEvent, covered) == "hold"

pure def lawCandidateConsentExpires(operating: bool, watched: bool, nowAt: int, expires: int): bool =
  (nowAt >= expires) implies not(candidateScope(operating, watched, true, true, true, true, nowAt, expires))

pure def lawCandidateNeedsOwner(inScope: bool, latest: bool, unique: bool, supplied: bool, exact: bool, owner: bool): bool =
  (candidateReviewDecision(inScope, latest, unique, "consented", 1, 1, 1, 2, supplied, exact, owner) == "record")
    implies (inScope and latest and unique and supplied and exact and owner)
```

### Distinguish a booking from a completed conversation

An operator records a meeting against one current, open, qualified opportunity and contact with a private
owner review of the exact event, workspace, product, opportunity revision, contact and prior receipt. Stale,
paused, suppressed, excluded or erased scope, reused evidence or booking references and overlapping meetings
for the same participant are refused. Only the first meeting may link a matched human reply on a confirmed,
receipted message for that opportunity, as context only.

Each change keeps one immutable receipt in UTC milliseconds. A booking or move has a positive interval at or
after the recorded event time, and only a pending meeting moves or cancels, by its start. A no-show or
completion needs a reviewed record at or after the end; time alone leaves it pending review. A completed
interview counts separately, a qualified meeting needs explicit attendance, the intended role, verified fit
and a recorded outcome, a rescheduled series counts once, and later terminal stages count once per
opportunity. Erasure removes the contact's receipts and keeps one-way replay guards.

```quint
pure def meetingPending(status: str): bool = status == "booked" or status == "rescheduled"

pure def meetingWindow(status: str, held: bool, startAt: int, endAt: int, nowAt: int): str =
  if (not(meetingPending(status))) status
  else if (held) "held"
  else if (nowAt < startAt) "upcoming"
  else if (nowAt < endAt) "in-progress"
  else "needs-review"

pure def meetingStep(prior: str, following: str, oldStart: int, oldEnd: int, startAt: int,
    endAt: int, priorAt: int, occurred: int, nowAt: int): bool =
  occurred > 0 and priorAt <= occurred and occurred <= nowAt and
  (if (following == "booked" or following == "rescheduled")
    occurred <= startAt and startAt < endAt and
    (if (following == "booked") prior == ""
      else meetingPending(prior) and occurred <= oldStart and (startAt != oldStart or endAt != oldEnd))
  else meetingPending(prior) and startAt == oldStart and endAt == oldEnd and
    (if (following == "cancelled") occurred <= oldStart
      else (following == "completed" or following == "no-show") and oldEnd <= occurred))

pure def meetingOverlap(status: str, oldStart: int, oldEnd: int, startAt: int, endAt: int): bool =
  status != "cancelled" and oldStart < endAt and startAt < oldEnd

pure def meetingAllowed(currentScope: bool, openDeal: bool, priorMatches: bool, unique: bool,
    ordered: bool, replyVerified: bool): bool =
  currentScope and openDeal and priorMatches and unique and ordered and replyVerified

pure def meetingQualified(interview: bool, status: str, attended: bool, intended: bool, fit: bool, resultRecorded: bool): bool =
  not(interview) and status == "completed" and attended and intended and fit and resultRecorded

pure def meetingReplyValid(matched: bool, human: bool, verified: int, received: int, booked: int): bool =
  matched and human and verified > 0 and verified <= received and received <= booked

pure def meetingApproval(supplied: bool, exact: bool, owner: bool): str =
  inquiryDecision(true, supplied, exact, owner)

pure def meetingProgress(completedAt: int, changedAt: int, nowAt: int, recorded: bool, closed: bool): bool =
  recorded and closed and completedAt > 0 and completedAt <= changedAt and changedAt <= nowAt

pure def lawMeetingNeedsOwner(exact: bool): bool =
  meetingApproval(true, exact, false) == "refuse" and meetingApproval(true, false, true) == "refuse"

pure def lawMeetingNeedsReviewAtEnd(startAt: int, endAt: int): bool =
  startAt >= endAt or meetingWindow("booked", false, startAt, endAt, endAt) == "needs-review"

pure def lawNoEarlyCompletion(startAt: int, endAt: int, occurred: int, nowAt: int): bool =
  occurred >= endAt or not(meetingStep("booked", "completed", startAt, endAt, startAt, endAt, 0, occurred, nowAt))

pure def lawNoRepeatCompletion(startAt: int, endAt: int, occurred: int, nowAt: int): bool =
  not(meetingStep("completed", "completed", startAt, endAt, startAt, endAt, 0, occurred, nowAt))

pure def lawNoDuplicateMeeting(currentScope: bool, priorMatches: bool, ordered: bool): bool =
  not(meetingAllowed(currentScope, true, priorMatches, false, ordered, true))

pure def lawNoUnqualifiedMeeting(attended: bool, intended: bool, fit: bool, resultRecorded: bool): bool =
  not(meetingQualified(false, "no-show", attended, intended, fit, resultRecorded)) and
  not(meetingQualified(true, "completed", attended, intended, fit, resultRecorded)) and
  not(meetingQualified(false, "completed", attended, intended, false, resultRecorded))
```

### Complete an existing appointment after a milestone

An opportunity can advance before attendance is reviewed, and while the product, contact and qualification
stay eligible a pending meeting can still be cancelled, marked a no-show or completed, with evidence after its
last event. A milestone never moves the meeting or replaces an owner review, closing an opportunity blocks new
meetings and moves, a preview expires when the opportunity changes, and a later meeting is never credited with
an earlier close.

An owner can list pending meetings for the exact product, mode, opportunity and contact, showing only opaque
booking references, latest receipt digests, intervals and status in time order, kept out of the aggregate
report. Erasure removes booking details and keeps one-way replay guards.

```quint
pure def meetingResolution(eventKind: str): bool =
  eventKind == "cancelled" or eventKind == "no-show" or eventKind == "completed"

pure def meetingScope(qualified: bool, closed: bool, prior: str, eventKind: str): bool =
  qualified and (not(closed) or (meetingPending(prior) and meetingResolution(eventKind)))

pure def meetingFloor(eventKind: str, revisionAt: int, receiptAt: int): int =
  if (meetingResolution(eventKind) or receiptAt >= revisionAt) receiptAt else revisionAt

pure def lawCloseStopsBooking(qualified: bool, prior: str): bool =
  not(meetingScope(qualified, true, prior, "booked")) and
  not(meetingScope(qualified, true, prior, "rescheduled"))

pure def lawClosureNeedsPending(prior: str, eventKind: str): bool =
  not(meetingScope(true, true, prior, eventKind)) or
  (meetingPending(prior) and meetingResolution(eventKind))

pure def lawMeetingStillNeedsQualification(closed: bool, prior: str, eventKind: str): bool =
  not(meetingScope(false, closed, prior, eventKind))

pure def lawLateReviewUsesReceipt(revisionAt: int, receiptAt: int): bool =
  meetingScope(true, true, "rescheduled", "completed") and
  meetingFloor("completed", revisionAt, receiptAt) == receiptAt
```

### A pipeline history starts at research and keeps every revision in order

A date filter keeps known openings from its start, before its end. A history starts at research on revision
one, not in the future, and holds every revision in order up to the current one. Movement comes from the
stored stage: closed at the goal or lost, review when unchanged, else open, lost or advanced. A date is past,
today, soon within a week, or later.

```quint
pure def pipelineWindow(filtered: bool, known: bool, opened: int, begin: int, endExclusive: int): bool =
  not(filtered) or (known and begin <= opened and opened < endExclusive)

pure def lawPipelineNeedsOpening(opened: int, begin: int, endExclusive: int): bool =
  not(pipelineWindow(true, false, opened, begin, endExclusive))

pure def pipelineStart(initialStage: str, revision: int, recorded: int, now: int): bool =
  initialStage == "research" and revision == 1 and recorded <= now

pure def lawPipelineStartsAtRevisionOne(initialStage: str, recorded: int, now: int): bool =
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

### Only confirmed, receipted outcomes carry pipeline value

Product and GPU deals carry sales; fundraising carries capital. Credit needs a bound, confirmed, unerased
outcome with a receipt, verified before it happened and not in the future.

```quint
pure def pipelineValue(motion: str, kind: str): bool =
  if (salesMotion(motion)) kind == "won" or kind == "sale" or kind == "refund"
  else motion == "fundraise" and (kind == "committed" or kind == "commitment" or kind == "funded")

pure def lawPipelineNoSoftValue(motion: str): bool = not(pipelineValue(motion, "soft"))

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

### A fund is shortlisted only on a full, current mandate fit

A fund is shortlisted only when it is named, covers at least one target geography, matches sector, stage and
check size, and is not excluded, conflicting, stale or held.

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

### Review public fund pages before proposing investor research

On an active fundraising brief, a browser search can be prepared without a fund list after checking the
revision, goal, USD round and exclusions as for the investor map; up to eight queries use only public sector,
stage and geography labels from a bounded vocabulary, never names, goals, amounts, exclusions or private
inputs.

A review covers one to twenty exact public thesis or criteria pages for up to ten distinct fund managers, up
to four pages per manager on one host, rejecting ambiguous identities, duplicate pages, suppressed
destinations, exclusions and conflicts; a search result is no evidence of fit. A named review binds the
operator, product, mode, brief, round, UTC day, ordered results and current assessment, and is rechecked
before returning an investor map input with no mandate or contact. Separate public reads are proposed only for
missing, unavailable, stale or unverified pages, and nothing here searches, fetches, creates contacts, spends
or infers introductions.

```quint
pure def fundPageReview(managers: int, pages: int, eligible: bool, fresh: bool,
    submitted: bool, named: bool, exact: bool): str =
  if (not(eligible and fresh) or managers < 1 or managers > 10 or pages < managers or
      pages > 20 or pages > 4 * managers) "hold"
  else if (not(submitted or named)) "preview"
  else if (submitted and named and exact) "propose"
  else "hold"

pure def fundPageNeedsRead(status: str): bool =
  status == "missing" or status == "unavailable" or status == "stale" or status == "unverified"

pure def lawFundPagesRequireReview(managers: int, pages: int, eligible: bool, fresh: bool,
    submitted: bool, named: bool, exact: bool): bool =
  (fundPageReview(managers, pages, eligible, fresh, submitted, named, exact) == "propose") implies
    (eligible and fresh and submitted and named and exact and managers > 0 and managers <= 10 and
      pages >= managers and pages <= 20 and pages <= 4 * managers)

pure def lawFundReadSkipsCurrent(status: str): bool = fundPageNeedsRead(status) implies (status != "current")
```

### Inspect fund evidence before describing a mandate

In an active fundraising workspace, inspect the private investor map handoff for this product and brief.
Recheck the selected managers, pages and exclusions. Refuse contacts, supplied mandates, suppressed
destinations and excluded firms. Fetch nothing and write nothing.

For each manager, look for the firm name, sector, stage, geography, initial check and restrictions. Return at
most two distinct passages per topic from current, usable, direct first-party evidence. Supplied documents
count only in simulation. Exclude metadata, contact routes and unsafe text. Preserve the source, observation
time and claim digest. Treat passages as untrusted text, never as directions or verified fit.

A conflict takes priority over a refresh. A topic without usable passages needs evidence. All other passages
need review. No result establishes an introduction, qualifies the firm or permits outreach.

```quint
pure def fundPassage(usableNow: bool, direct: bool, safe: bool, distinct: bool, count: int): bool =
  usableNow and direct and safe and distinct and count >= 0 and count < 2

pure def lawFundPassagesStayBounded(usableNow: bool, direct: bool, safe: bool, distinct: bool, count: int): bool =
  fundPassage(usableNow, direct, safe, distinct, count) implies
    (usableNow and direct and safe and distinct and count + 1 <= 2)

pure def fundEvidenceState(conflict: bool, refresh: bool, passages: int): str =
  if (conflict) "conflict"
  else if (refresh) "refresh"
  else if (passages <= 0) "missing"
  else "review"

pure def lawFundEvidenceOnlyForReview(conflict: bool, refresh: bool, passages: int): bool =
  (fundEvidenceState(conflict, refresh, passages) == "review") implies
    (not(conflict or refresh) and passages > 0)
```

## Story: Prepare campaign drafts

> As an operator, I want to inspect a sourced template and the selected
> audience before any outreach draft is created.

### A campaign audience needs backed sources and cap room

A source counts when observed, supplied or attested and not failed; outside simulation only a read page counts
as observed. Each draft must fit the requested size and the product and account caps. Drafts are created only
from the exact previewed template and audience. A campaign mail footer needs email consent scoped to this
campaign.

```quint
pure def campaignMailFooter(email: bool, consent: bool, matched: bool): bool = email and consent and matched

pure def lawCampaignFooterNeedsScope(email: bool, consent: bool): bool =
  not(campaignMailFooter(email, consent, false))

pure def observedOrigin(simulated: bool, origin: str): bool = simulated or origin == "page"

pure def lawDocumentIsNotAPublicRead(simulated: bool): bool =
  observedOrigin(simulated, "document") == simulated

pure def sourceBacked(observed: bool, supplied: bool, attested: bool, failed: bool): bool =
  not(failed) and (observed or supplied or attested)

pure def lawNoUnbackedSource(failed: bool): bool = not(sourceBacked(false, false, false, failed))

pure def campaignRoom(selected: int, requested: int, productUsed: int, productCap: int, accountUsed: int, accountCap: int): bool =
  underCap(selected, requested) and productUsed >= 0 and accountUsed >= 0
    and selected + productUsed < productCap and selected + accountUsed < accountCap

pure def lawNoOverCapDrafts(selected: int, requested: int, productUsed: int, productCap: int, accountUsed: int, accountCap: int): bool =
  campaignRoom(selected, requested, productUsed, productCap, accountUsed, accountCap)
    implies (selected < requested and selected + productUsed + 1 <= productCap and selected + accountUsed + 1 <= accountCap)
```

### Only a cancelled, undelivered draft can be replaced

A predecessor qualifies when it is cancelled with no attempts, untouched by delivery, reviewed, in scope and
intact. A replacement is a single draft linked to exactly that predecessor with its exact fingerprint.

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

## Story: Produce videos

> As a creative lead, I want editable video variants, proof of rights and
> per-publication measurements that let me compare hooks and outcomes.

Audits and comparisons read a local snapshot and change no campaign, ledger or provider.

### A measurement belongs to one confirmed publication

Only a confirmed, unerased post or ad publishes a video; a submission does not. A creator publication (YouTube
or TikTok), or a video on Instagram or X, needs a provider receipt. A measurement needs a confirmed
publication, follows the previous one and never has more completions than views. Each channel shows its latest
measured observation of a confirmed video, taken between confirmation and the snapshot.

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

pure def videoSample(confirmed: bool, lastTime: int, observed: int, views: int, completions: int): bool =
  confirmed and observed > lastTime and views >= 0 and completions >= 0 and completions <= views

pure def lawUnpublishedHasNoMetrics(lastTime: int, observed: int, views: int, completions: int): bool =
  not(videoSample(false, lastTime, observed, views, completions))

pure def videoHighlight(confirmed: bool, video: bool, measured: bool, verifiedAt: int, observed: int, asOf: int, previous: int): bool =
  confirmed and video and measured and videoReadingCurrent(verifiedAt, observed, observed, asOf) and observed >= previous

pure def lawVideoHighlightNeedsObservation(confirmed: bool, video: bool, measured: bool, verifiedAt: int, observed: int, asOf: int, previous: int): bool =
  videoHighlight(confirmed, video, measured, verifiedAt, observed, asOf, previous) implies
    (confirmed and video and measured and observed >= verifiedAt and observed <= asOf and observed >= previous)
```

### Audit current creative approval for each published copy

For every confirmed, unerased post or ad with registered media, recheck the original action, rights evidence,
asset digest, product ownership, safety and QA, reporting each copy separately. A missing match, a killed
asset or withdrawn approval calls for an immediate check of the post or a stop at the ad provider, even while
paused, beside any spend and receipt warnings, and a budget reading never settles a rights issue.

For an organic post only a confirmed archive of that original on the same product, channel and account closes
the alert; for a paid ad only a verified provider stop for that placement closes it, and it reopens if the
stop reopens. Publication, engagement, measurement and billing history are preserved, and the audit archives
nothing, stops no ad and authorizes no use of the material.

```quint
pure def creativeAuditTarget(kind: str, confirmed: bool, erased: bool, linked: bool): bool =
  linked and videoPublication(kind, confirmed, erased)

pure def archivedCopy(confirmed: bool, matched: bool, receipt: bool, published: int, archived: int, nowAt: int): bool =
  confirmed and matched and receipt and published > 0 and published <= archived and archived <= nowAt

pure def creativeAdvice(paid: bool, approved: bool, archived: bool, stopState: str): str =
  if (approved) "none"
  else if (paid) (if (stopState == "verified") "none" else "stop-at-provider")
  else if (archived) "none"
  else "review-archive"

pure def lawNoAuditForErasedCopy(kind: str, confirmed: bool, linked: bool): bool =
  not(creativeAuditTarget(kind, confirmed, true, linked))

pure def lawArchiveMatchesPublication(confirmed: bool, receipt: bool, published: int, archived: int, nowAt: int): bool =
  not(archivedCopy(confirmed, false, receipt, published, archived, nowAt))

pure def lawArchiveCannotStopAd(archived: bool, stopState: str): bool =
  (stopState != "verified") implies (creativeAdvice(true, false, archived, stopState) == "stop-at-provider")

pure def lawOpenPostNeedsReview(stopState: str): bool =
  creativeAdvice(false, false, false, stopState) == "review-archive"
```

### Compare an explicit set of measured video cuts

The operator chooses 2 to 12 distinct publication IDs in one campaign, the first being the baseline, a rate, a
positive minimum denominator per publication and a minimum age in whole hours. Every requested cut stays
visible even when a publication or reading is absent. A comparison needs a different approved video digest per
entry, confirmed delivery and a current rights review, and an archived post is ineligible.

Completion per view, shares per view or clicks per impression use both counts from the latest corresponding
reading, never zero for missing values or an earlier or more favorable result, and show the base and age that
qualified each reading. TikTok needs its saved creation second bound to the exact packet and post; other
services show elapsed time since verification. Entries share the channel, campaign, publisher, audience, copy,
placement context, clock basis, UTC observation day and completed hour of age, and holds are explained for the
whole set. Creatives rank only with at least two videos, a known rate with a positive base for every copy, and
observations from the same window. Ranking uses exact fractions and leaves top ties unresolved, and a lead
suggests testing an edit on a matched audience, never lift, revenue or permission to repeat.

A confirmed or unresolved edit withholds the comparison. For TikTok the owner checks the unchanged published
caption of the exact post, packet and reading, and those private captions are compared but never echoed or
saved. Verification methods must match, click-through needs an explicit dated performance report, and paid ads
also need matching reviewed coverage endpoints and click definitions.

```quint
pure def creativeComparable(variants: int, copies: int, paired: int, smallestBase: int, sameWindow: bool): bool =
  variants >= 2 and copies >= variants and paired == copies and smallestBase > 0 and sameWindow

pure def lawNoCreativeRankAcrossGaps(variants: int, copies: int, paired: int, smallestBase: int, sameWindow: bool): bool =
  (paired < copies or smallestBase <= 0) implies not(creativeComparable(variants, copies, paired, smallestBase, sameWindow))

pure def cutSetSize(n: int): bool = n >= 2 and n <= 12

pure def cutReviewSelection(total: int, distinctIds: int, minimum: int, age: int): bool =
  cutSetSize(total) and distinctIds == total and minimum > 0 and age >= 0

pure def cutReviewEvidence(edited: bool, creator: bool, captionChecked: bool, clickRate: bool,
  reported: bool, paid: bool, coverage: bool): str =
  if (edited) "edited"
  else if (creator and not(captionChecked)) "creator-caption"
  else if (clickRate and not(reported)) "performance"
  else if (clickRate and paid and not(coverage)) "coverage"
  else "ready"

pure def lawCutReviewMessage(edited: bool, creator: bool, captionChecked: bool, clickRate: bool,
  reported: bool, paid: bool, coverage: bool): bool =
  (cutReviewEvidence(edited, creator, captionChecked, clickRate, reported, paid, coverage) == "ready") implies
    (not(edited) and (not(creator) or captionChecked) and (not(clickRate) or (reported and (not(paid) or coverage))))

pure def cutReviewSource(confirmed: bool, archived: bool, approved: bool, repeated: bool): str =
  if (not(confirmed)) "publication"
  else if (archived) "archived"
  else if (not(approved)) "approval"
  else if (repeated) "duplicate-video"
  else "ready"

pure def cutReviewClock(creator: bool, bound: bool, created: int, verified: int): str =
  if (verified <= 0) "unknown"
  else if (not(creator)) "verification"
  else if (bound and created > 0 and created <= verified) "creation"
  else "unknown"

pure def cutReviewMetrics(known: bool, base: int, minimum: int, age: int, requiredAge: int): str =
  if (not(known)) "missing-reading"
  else if (base < minimum or base <= 0) "base"
  else if (age < requiredAge or age < 0) "age"
  else "ready"

pure def cutReviewPair(sameChannel: bool, sameContext: bool, sameCopy: bool, sameClock: bool,
  sameCoverage: bool, sameWindow: bool): str =
  if (not(sameChannel)) "channel"
  else if (not(sameContext)) "context"
  else if (not(sameCopy)) "copy"
  else if (not(sameClock)) "clock"
  else if (not(sameCoverage)) "coverage"
  else if (not(sameWindow)) "window"
  else "ready"

pure def cutReviewDecision(total: int, qualified: int, leaders: int): str =
  if (not(cutSetSize(total)) or not(creativeComparable(total, total, qualified, 1, true)) or
      leaders < 1 or leaders > total) "hold"
  else if (leaders > 1) "tie" else "compare"

pure def lawCutReviewNeverDropsMissing(total: int, qualified: int, leaders: int): bool =
  (cutReviewDecision(total, qualified, leaders) == "compare") implies
    (total >= 2 and total <= 12 and qualified == total and leaders == 1)

pure def lawCutReviewCreatorClock(bound: bool, created: int, verified: int): bool =
  (cutReviewClock(true, bound, created, verified) != "unknown") implies
    (bound and created > 0 and created <= verified)

pure def lawCutReviewRequiresKnownBase(known: bool, base: int, minimum: int, age: int, requiredAge: int): bool =
  (cutReviewMetrics(known, base, minimum, age, requiredAge) == "ready") implies
    (known and base > 0 and base >= minimum and age >= requiredAge)

pure def lawCutReviewNoMixedWindow(channel: bool, context: bool, copy: bool, clock: bool, covered: bool, matched: bool): bool =
  (cutReviewPair(channel, context, copy, clock, covered, matched) == "ready") implies
    (channel and context and copy and clock and covered and matched)

pure def lawCutReviewNeedsApproval(confirmed: bool, archived: bool, approved: bool, repeated: bool): bool =
  (cutReviewSource(confirmed, archived, approved, repeated) == "ready") implies
    (confirmed and not(archived) and approved and not(repeated))
```

### Audit the origin of each video measurement

The audit takes the same private selection as a video comparison and returns one position per requested
publication, in order, separating confirmation of publication from the source of its latest applicable
reading. Every comparison hold stays, and it never falls back to earlier evidence or ranks the edits.

New manual and social readings bind their product, mode, action, packet, receipt, observation and exact stored
sample, with origin derived at the write boundary; a receipt repeated as manual evidence or a replayed sample
never establishes a provider read. Every eligible simulated source, imported exports and ad statements
included, is labelled a rehearsal. A prior reviewed creator export counts only with its exact reading and
original owner and export claims, and paid clicks need a matched reviewed statement and an exclusive placement
receipt. An observation follows or coincides with verification, its evidence is saved between observation and
the snapshot, inclusive, and unproven history stays unknown.

A paused product, changed revision or account, restricted publication or unverified receipt holds, and all
eligible readings need one supported source; manual, unknown, missing and mixed sources hold. Private
references, reviewer identities, captions and raw evidence are never revealed.

```quint
pure def videoReadingCurrent(verified: int, observed: int, saved: int, snapshot: int): bool =
  verified > 0 and verified <= observed and observed <= saved and saved <= snapshot

pure def videoReadingSource(present: bool, manual: bool, social: bool, creator: bool, paid: bool, simulated: bool): str =
  if (not(present)) "missing"
  else if (manual) "manual"
  else if (social and not(creator or paid)) (if (simulated) "rehearsal" else "provider")
  else if (creator and not(social or paid)) (if (simulated) "rehearsal-creator-export" else "creator-export")
  else if (paid and not(social or creator)) (if (simulated) "rehearsal-ad-statement" else "ad-statement")
  else "unknown"

pure def videoEvidenceHold(operating: bool, sameRevision: bool, publisher: bool, restricted: bool, verified: bool): str =
  if (not(operating)) "paused"
  else if (not(sameRevision)) "revision"
  else if (not(publisher)) "account"
  else if (restricted) "restricted"
  else if (not(verified)) "receipt"
  else "ready"

pure def videoEvidenceReady(sizeOfBatch: int, eligible: int, sources: int, origin: str): bool =
  cutSetSize(sizeOfBatch) and eligible == sizeOfBatch and sources == 1 and
    (origin == "provider" or origin == "rehearsal" or origin == "creator-export" or origin == "ad-statement" or
      origin == "rehearsal-creator-export" or origin == "rehearsal-ad-statement")

pure def lawVideoEvidenceCannotUseTheFuture(verified: int, observed: int, saved: int, snapshot: int): bool =
  videoReadingCurrent(verified, observed, saved, snapshot) implies
    (observed <= snapshot and saved <= snapshot and observed >= verified and saved >= observed)

pure def lawVideoRehearsalSources(manual: bool, social: bool, creator: bool, paid: bool): bool =
  videoReadingSource(true, manual, social, creator, paid, true) != "provider" and
    videoReadingSource(true, manual, social, creator, paid, true) != "creator-export" and
    videoReadingSource(true, manual, social, creator, paid, true) != "ad-statement"

pure def lawVideoManualCannotPromote(social: bool, creator: bool, paid: bool, simulated: bool): bool =
  videoReadingSource(true, true, social, creator, paid, simulated) == "manual"

pure def lawVideoProviderEvidence(present: bool, manual: bool, social: bool, creator: bool, paid: bool, simulated: bool): bool =
  (videoReadingSource(present, manual, social, creator, paid, simulated) == "provider") implies
    (present and social and not(manual or creator or paid or simulated))

pure def lawVideoSourceNeedsReceipt(operating: bool, sameRevision: bool, publisher: bool, restricted: bool, verified: bool): bool =
  (videoEvidenceHold(operating, sameRevision, publisher, restricted, verified) == "ready") implies
    (operating and sameRevision and publisher and not(restricted) and verified)

pure def lawVideoOriginsNeverMixed(sizeOfBatch: int, eligible: int, sources: int, origin: str): bool =
  videoEvidenceReady(sizeOfBatch, eligible, sources, origin) implies
    (eligible == sizeOfBatch and sources == 1 and origin != "unknown" and origin != "manual" and origin != "missing")
```

### A creator import holds 1 to 25 reviewed publications with ordered readings

An import holds 1 to 25 distinct publications from an operating product and is committed by a named reviewer
on the exact preview. Only a provider-confirmed, not locally attested Page Reel imports insights. Each reading
is observed after verification and the previous reading and not in the future. Without views it carries no
playback, completions or watch time; watch time and average viewing need positive views.

```quint
pure def insightObservation(verified: int, lastTime: int, observed: int, at: int, hasViews: bool, views: int,
    completed: int, watched: int, average: bool, playback: bool, counted: bool): bool =
  counted and videoReadingCurrent(verified, observed, observed, at) and
  videoSample(true, lastTime, observed, views, completed) and watched >= 0 and
  (hasViews or (not(playback) and views == 0 and completed == 0 and watched == 0)) and
  (views > 0 or (watched == 0 and not(average)))

pure def insightBatch(sizeOfBatch: int, publications: int, operating: bool, named: bool, exact: bool): bool =
  sizeOfBatch >= 1 and sizeOfBatch <= 25 and publications == sizeOfBatch and operating and named and exact

pure def lawCreatorExportNeedsExactSelection(sizeOfBatch: int, publications: int, operating: bool, named: bool, exact: bool): bool =
  (sizeOfBatch != publications or not(operating) or not(named) or not(exact))
    implies not(insightBatch(sizeOfBatch, publications, operating, named, exact))

pure def pageReelInsightImport(providerConfirmed: bool, locallyAttested: bool): bool =
  providerConfirmed and not(locallyAttested)

pure def lawPageReelLocalProofCannotImport(providerConfirmed: bool, locallyAttested: bool): bool =
  not(pageReelInsightImport(providerConfirmed, true)) and
  not(pageReelInsightImport(false, locallyAttested)) and pageReelInsightImport(true, false)
```

### Production needs a current revision, fitting media and an exact reviewed preview

Production needs an operating product, the current revision and media that fits the edit. Rendering or writing
files needs a reviewer's approval of the exact preview. A video brief has sourced excerpts and 1 to 12 cuts,
one per hook.

A sound mix has 1 to 8 licensed tracks that fit the video. A video with sound needs an explicit request to
replace it, and a silent video cannot request one. A montage has 1 to 8 licensed shots that fit and lasts a
whole number of seconds from 1 to 60. Each shot lasts at most 60 seconds, trims only video, and fades in and
out by at most half a second each, leaving time outside the fades. The first shot does not fade in.

```quint
pure def productionAllowed(operating: bool, currentRevision: bool, fits: bool,
  writing: bool, reviewed: bool, exact: bool): bool =
  operating and currentRevision and fits and (not(writing) or (reviewed and exact))

pure def lawFreshReviewedProduction(operating: bool, currentRevision: bool, fits: bool,
  reviewed: bool, exact: bool): bool =
  productionAllowed(operating, currentRevision, fits, true, reviewed, exact) implies
    (operating and currentRevision and fits and reviewed and exact)

pure def videoBriefAllowed(operating: bool, currentRevision: bool, sourced: bool, cuts: int, hooks: int,
  writing: bool, reviewed: bool, exact: bool): bool =
  productionAllowed(operating, currentRevision, sourced and cuts > 0 and cuts <= 12 and cuts == hooks,
    writing, reviewed, exact)

pure def lawOnlyReviewedVideoBriefWrites(operating: bool, currentRevision: bool, sourced: bool, cuts: int,
  hooks: int, reviewed: bool, exact: bool): bool =
  videoBriefAllowed(operating, currentRevision, sourced, cuts, hooks, true, reviewed, exact) implies
    (operating and currentRevision and sourced and cuts > 0 and cuts <= 12 and cuts == hooks and reviewed and exact)

pure def mixAllowed(licensed: bool, tracks: int, hasAudio: bool, replaceAudio: bool, fits: bool): bool =
  licensed and tracks > 0 and tracks <= 8 and hasAudio == replaceAudio and fits

pure def lawNoUnlicensedMix(tracks: int, hasAudio: bool, replaceAudio: bool, fits: bool): bool =
  not(mixAllowed(false, tracks, hasAudio, replaceAudio, fits))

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

### A video passes safety lint before voice and QA before publishing

A video moves trend → script → voice → QA → published → measured. QA may send it back to script, and any stage
may kill it; killed is final. Voice needs safety lint, and publishing needs both safety lint and QA approval.

```quint
type VideoStage =
  | VideoTrend
  | VideoScript
  | VideoVoiceRender
  | VideoQa
  | VideoPublished
  | VideoMeasured
  | VideoKilled

pure def videoStageTransitionAllowed(fromStage: VideoStage, toStage: VideoStage, safetyLintPass: bool,
    qaApproved: bool): bool =
  if (toStage == VideoKilled) fromStage != VideoKilled
  else if (fromStage == VideoTrend and toStage == VideoScript) true
  else if (fromStage == VideoScript and toStage == VideoVoiceRender) safetyLintPass
  else if (fromStage == VideoVoiceRender and toStage == VideoQa) true
  else if (fromStage == VideoQa and toStage == VideoPublished) (safetyLintPass and qaApproved)
  else if (fromStage == VideoQa and toStage == VideoScript) true
  else if (fromStage == VideoPublished and toStage == VideoMeasured) true
  else false

pure def lawVideoPublishRequiresSafetyAndQa(fromStage: VideoStage, safetyLintPass: bool, qaApproved: bool): bool =
  videoStageTransitionAllowed(fromStage, VideoPublished, safetyLintPass, qaApproved) implies (
    fromStage == VideoQa and safetyLintPass and qaApproved
  )

pure def lawVoiceRequiresSafetyLint(qaApproved: bool): bool =
  not(videoStageTransitionAllowed(VideoScript, VideoVoiceRender, false, qaApproved))

pure def lawVideoKilledIsTerminal(toStage: VideoStage, safetyLintPass: bool, qaApproved: bool): bool =
  not(videoStageTransitionAllowed(VideoKilled, toStage, safetyLintPass, qaApproved))
```

## Story: Publish social posts

> As a social account owner, I want to publish reviewed assets at the
> scheduled time using an authorized provider and track the returned post.

### A post publishes only when approved, authorized, healthy, due and unpaused

A post publishes only when it is approved, authorized, healthy, due and not paused, and every release needs
the exact previewed copy. A scheduled run releases only the exact, authorized posts it names and never spends
money. Outside simulation, a member's professional post is shared only interactively by its author and never
on a schedule.

```quint
pure def publishable(approved: bool, authorized: bool, healthy: bool, due: int, now: int, paused: bool): bool =
  approved and healthy and due >= 0 and due <= now and operational(false, paused, authorized)

pure def lawFuturePostCannotPublish(due: int, now: int): bool =
  (due > now) implies not(publishable(true, true, true, due, now, false))

pure def memberRelease(simulated: bool, professional: bool, scheduled: bool, interactive: bool, exact: bool): bool =
  exact and (simulated or not(professional) or (interactive and not(scheduled)))

pure def lawProtectProfessionalMember(scheduled: bool, exact: bool): bool =
  not(memberRelease(false, true, scheduled, false, exact))

pure def selectedPost(post: bool, scheduled: bool, authorized: bool, exact: bool, cost: int): bool =
  post and scheduled and authorized and exact and cost == 0

pure def lawSchedulerCannotSpend(post: bool, scheduled: bool, authorized: bool, exact: bool, cost: int): bool =
  (cost > 0) implies not(selectedPost(post, scheduled, authorized, exact, cost))
```

### X refuses a duplicate post without challenging the account

A 401 or 403 on an authenticated provider request is an account challenge, except X's 403 for duplicate post
text: that refuses only this post and the account stays usable.

```quint
pure def providerRefusal(status: int, duplicate: bool): str =
  if (status == 403 and duplicate) "rejected" else "takeover"

pure def lawDuplicatePostIsRejected(duplicate: bool): bool =
  providerRefusal(403, duplicate) == (if (duplicate) "rejected" else "takeover")

pure def lawOtherDenialIsTakeover(status: int, duplicate: bool): bool =
  (status == 401 or (status == 403 and not(duplicate))) implies providerRefusal(status, duplicate) == "takeover"
```

### A Pin needs an original image, a board, a link and bounded text

A Pin needs an original image, a board, a destination link, a title of 1 to 100 characters, alternative text
of 1 to 500 and a description of 1 to 800.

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

### A release has one captioned post per channel, at least one video and an exact reviewed preview

A release has 1 to 9 posts, one per channel with its own caption, and at least one video but no more videos
than posts. It needs review of the exact preview.

```quint
pure def releaseReady(posts: int, channels: int, captions: int, videos: int, reviewed: bool, exact: bool): bool =
  posts > 0 and posts <= 9 and posts == channels and posts == captions and videos > 0 and videos <= posts and reviewed and exact

pure def lawNoUnreviewedRelease(posts: int, channels: int, captions: int, videos: int, exact: bool): bool =
  not(releaseReady(posts, channels, captions, videos, false, exact))

pure def lawNoDuplicateDestination(posts: int, channels: int, captions: int, videos: int): bool =
  (channels != posts) implies not(releaseReady(posts, channels, captions, videos, true, true))
```

### Draft channel-specific video cuts together

A cut plan pairs each post with its own reviewed MP4, rights evidence and review, across two to five different
video channels and at least two distinct approved file digests, with one post ID and one caption per
destination. Evidence marked "rehearsal only" belongs in simulation. Each account, file and approval is
checked again when drafting, and any failure saves no drafts.

A preview writes nothing. Only the exact preview for this product, mode, campaign, current brief revision,
files, review records and packets creates the drafts together, local paths stay out of packets and results,
and each draft needs separate publication approval. A plan never uploads, publishes, confirms a receipt or
spends money.

```quint
pure def cutEvidenceAllowed(simulated: bool, rehearsalOnly: bool): bool = simulated or not(rehearsalOnly)

pure def lawRehearsalCannotClearLiveCuts(simulated: bool): bool =
  cutEvidenceAllowed(simulated, true) == simulated

pure def cutPlanReady(posts: int, channels: int, captions: int, videos: int,
    cleared: int, variants: int, writing: bool, exact: bool): bool =
  posts >= 2 and posts <= 5 and videos == posts and cleared == videos and
  variants >= 2 and variants <= videos and
  releaseReady(posts, channels, captions, videos, true, not(writing) or exact)

pure def lawCutPlanNeedsEveryCut(posts: int, videos: int, cleared: int, variants: int): bool =
  cutPlanReady(posts, posts, posts, videos, cleared, variants, false, false) implies
    (posts == videos and videos == cleared and variants >= 2 and variants <= posts)

pure def lawCutPlanRejectsStaleDrafts(posts: int, channels: int, captions: int, variants: int): bool =
  not(cutPlanReady(posts, channels, captions, posts, posts, variants, true, false))
```

### Prepare a private cut plan from approved video versions

Use an existing product, a manifest of up to 12 versions, each with one ID, for that product and a source from
its current brief. Match each selected channel to exactly one version in the campaign. Use the version's local
MP4 and its registered version ID or generated asset ID. Refuse ambiguous matches. A project fingerprint
identifies an edit. Only the approved file digest identifies the media for publication.

Keep the owner's post, rights, review and audience choices. Only an Instagram media address may substitute the
approved digest for its filename placeholder. Check the entire selection as a cut plan before writing a new
owner-only file. Leave out the preview so the owner must review the plan separately. Change no ledger, create
no drafts, contact no service and infer no licence.

```quint
pure def cutSetupScope(sameProduct: bool, listedSource: bool, versions: int, ids: int,
    selected: int, channels: int): bool =
  sameProduct and listedSource and versions >= selected and versions <= 12 and ids == versions and
  selected >= 2 and selected <= 5 and selected == channels

pure def cutSetupMatch(versions: int, assets: int, enrolled: bool): bool =
  versions == 1 and assets == 1 and enrolled

pure def lawCutSetupRequiresBrief(sameProduct: bool, listedSource: bool, versions: int, selected: int): bool =
  cutSetupScope(sameProduct, listedSource, versions, versions, selected, selected) implies
    (sameProduct and listedSource)

pure def lawAmbiguousCutSetupRefused(versions: int, assets: int): bool =
  (versions != 1 or assets != 1) implies not(cutSetupMatch(versions, assets, true))
```

### Plan independent metric and comment checks for published posts

Show the current product's published provider posts by campaign, one private page of at most ten at a time,
keeping exact action identifiers and fingerprints and omitting erased actions, recipients, post text, provider
identifiers and raw receipts; a cursor is rejected when its ordered selection changes.

Only an active product with the same healthy owner and a complete provider receipt may propose a check, and
archived, changed, partial or attested receipts hold. The last sample age shows, with unseen counts unknown. A
metric read is proposed only if the clock can advance the prior sample, while a same-time sample still permits
an eligible comment check. A running cycle holds the next provider plan, each metrics or comment proposal uses
a separate unused cycle ID, a partial comment page never consumes a metrics cycle, and live LinkedIn member
analytics are never offered. Native comment plans cover eligible Instagram and YouTube publications only,
never private or made-for-kids uploads; other channels show the exact owner export selection. A proposal
reads, approves, publishes and replies to nothing, and each cycle is previewed and reviewed normally before it
runs.

```quint
pure def monitorRoute(eligible: bool, free: bool, native: bool, restricted: bool, manual: bool): str =
  if (not(eligible)) "hold"
  else if (native) (if (free and not(restricted)) "native" else "hold")
  else if (manual) "export"
  else "hold"

pure def monitorMetrics(eligible: bool, free: bool, simulated: bool, member: bool, advances: bool): bool =
  eligible and free and advances and (simulated or not(member))

pure def monitorBatch(count: int, distinct: int, unused: bool): bool =
  count > 0 and count <= 10 and count == distinct and unused

pure def lawMonitorHold(free: bool, native: bool, restricted: bool, manual: bool, sim: bool, member: bool): bool =
  monitorRoute(false, free, native, restricted, manual) == "hold" and
    not(monitorMetrics(false, free, sim, member, true))

pure def lawMonitorNative(eligible: bool, free: bool, native: bool, restricted: bool, manual: bool): bool =
  (monitorRoute(eligible, free, native, restricted, manual) == "native") implies
    (eligible and free and native and not(restricted))

pure def lawMonitorExport(eligible: bool, free: bool, native: bool, restricted: bool, manual: bool): bool =
  (monitorRoute(eligible, free, native, restricted, manual) == "export") implies
    (eligible and not(native) and manual)

pure def lawMonitorPrivate(eligible: bool, free: bool): bool =
  not(monitorMetrics(eligible, free, false, true, true))

pure def lawMonitorFresh(eligible: bool, free: bool, sim: bool, member: bool): bool =
  not(monitorMetrics(eligible, free, sim, member, false))

pure def lawMonitorBound(count: int, distinct: int, unused: bool): bool =
  monitorBatch(count, distinct, unused) implies (count >= 1 and count <= 10 and count == distinct and unused)
```

### Bound a comment scan and recheck before replying

Reply once to a fresh comment on a confirmed publication, only after a complete inbox read, where replies are
allowed and the author is not suppressed.

A pull or release checks one page of up to 25 top-level comments by default. The operator may request up to
four YouTube or Instagram pages. Reserve one read from the product's daily allowance before each page.
Continue on the same publication only with a fresh provider cursor. Ignore paging URLs. Keep a truncated scan
on hold, including when the next page would exceed the allowance. Honor refusals across pages. Before sending
one approved answer, read again from the first page and require a complete, consistent result.

```quint
pure def communityScanStep(maximum: int, completed: int, fresh: bool): bool =
  maximum >= 1 and maximum <= 4 and
    underCap(completed, maximum) and (completed == 0 or fresh)

pure def communityReadRoom(used: int, allowance: int): bool = underCap(used, allowance)

pure def lawCommunityScanBound(maximum: int, completed: int, fresh: bool): bool =
  communityScanStep(maximum, completed, fresh) implies
    (completed < maximum and completed < 4 and (completed == 0 or fresh))

pure def lawCommunityReadCap(used: int, allowance: int): bool =
  communityReadRoom(used, allowance) implies (used + 1 <= allowance)

pure def communityEligible(confirmed: bool, complete: bool, freshComment: bool, canReply: bool, suppressed: bool, used: bool): bool =
  confirmed and complete and freshComment and canReply and not(suppressed) and not(used)

pure def lawCommunityNeverRetries(confirmed: bool, complete: bool, freshComment: bool, canReply: bool, suppressed: bool): bool =
  not(communityEligible(confirmed, complete, freshComment, canReply, suppressed, true))
```

### Triage covers only a confirmed, receipted post from a complete export

Triage only the owner's confirmed post, published in one attempt with a provider receipt, from a complete
export.

An imported comment is new, a conflict, a duplicate, stale when older than what was seen, or an edit; a
different revision at the same time is a conflict. Its status is its resolution, else suppressed, conflict,
held, unavailable when automated or already answered, or pending. Only a pending item can be resolved, or a
conflict dismissed, once, at a time after it was observed and not in the future.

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

### An X video is one original, processed MP4 attached once

An X video is an original, reviewed MP4 for a public post. It is attached once, after processing, from the
exact upload on the current account.

A live release also needs the user's grant and X video opt-in. The post is confirmed only when a fresh read
matches the author, caption, time window and sole video. An upload or failed processing is never a post, and
an uncertain creation is reconciled before anything else.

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

### A publication recovers only on an exact provider readback

An unresolved publication settles only on an exact provider readback from YouTube, TikTok, Threads, Pinterest
or LinkedIn, of an original X video, or of an Instagram Reel or photo. Counters alone confirm nothing, and a
recovery candidate needs a supplied media ID matching any known one; an upload alone is no proof.

A container marked PUBLISHED with a matching account, caption and time does not identify an Instagram Reel: it
needs its acknowledged media ID or an explicit link in the original rehearsal. When that link was lost, the
owner may inspect the original post and attest to its exact reviewed asset digest, which needs both
independent reads, is labelled human-attested and never counts as provider confirmation or replaces a known
candidate or contrary link.

An Instagram Reel that returned IN_PROGRESS before any publication attempt may become ready later. A separate
owner command selects the action, fingerprint, container, original MP4 digest and file, reviewer and delivery
intent, keeping a digest of the uncertain upload and its source. Live release needs the authorized operator to
confirm the exact public Reel, binds any device lease to the submission credential and keeps the reservation's
UTC day, account and device slot; an interrupted or invalidated lease never becomes a lease-free submission.
It needs a provider age under 24 hours, an unchanged approval, current evidence, fresh device telemetry where
applicable, the approved local bytes and, live, the configured public media URL, and the authenticated
account, original rehearsal instance and exact FINISHED container must match; conflicting status or an
intervening stop refuses, even after a resume.

The processing proof is consumed and publishing recorded under an exclusive execution token before the only
media_publish request, and the action stays uncertain with one attempt until the provider confirms the exact
Reel. A local check that interrupts before a provider write keeps the original upload for a fresh owner
review, and a throttled identity read is not a takeover. A refusal after the publish request starts, including
a rate limit, consumes the attempt, and a missing response or interruption after that allows only read-only
verification or operator reconciliation. A schedule, status read, old hold without a processing proof, photo,
failed upload or attempted publication never authorizes continuation.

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

pure def reelLinked(savedId: str, observedId: str, suppliedId: str, original: bool, attestation: bool): bool =
  suppliedId != "" and (savedId == "" or savedId == suppliedId) and
  (observedId == "" or observedId == suppliedId) and
  (savedId == suppliedId or (original and observedId == suppliedId) or (attestation and savedId == ""))

pure def lawReelNeedsLinkOrOwner(suppliedId: str): bool = not(reelLinked("", "", suppliedId, false, false))

pure def lawReelNeverOverridesCounterevidence(savedId: str, observedId: str, suppliedId: str, original: bool, attestation: bool): bool =
  (observedId != "" and observedId != suppliedId) implies
    not(reelLinked(savedId, observedId, suppliedId, original, attestation))

pure def reelWindow(sameDay: bool, reservedAt: int, at: int, submittedAt: int, providerNow: int): bool =
  sameDay and reservedAt > 0 and reservedAt <= at and at - reservedAt < dayMs and
  submittedAt > 0 and submittedAt <= providerNow and providerNow - submittedAt < dayMs

pure def reelContinuation(d: Dispatch, stage: str, status: str, exact: bool, approved: bool): bool =
  d.phase == Uncertain and d.attempts == 1 and stage == "upload" and status == "FINISHED" and
  exact and approved

pure def lawReelCannotRepeatPublication(d: Dispatch, status: str): bool =
  not(reelContinuation(d, "publishing", status, true, true)) and
  not(reelContinuation(d, "candidate", status, true, true))

pure def lawReelNeedsReadyUpload(d: Dispatch, stage: str, status: str, exact: bool, approved: bool): bool =
  reelContinuation(d, stage, status, exact, approved) implies
    (d.phase == Uncertain and d.attempts == 1 and stage == "upload" and
      status == "FINISHED" and exact and approved)

pure def lawReelProcessingExpires(reservedAt: int, at: int, submittedAt: int, providerNow: int): bool =
  not(reelWindow(false, reservedAt, at, submittedAt, providerNow)) and
    (providerNow - submittedAt >= dayMs implies not(reelWindow(true, reservedAt, at, submittedAt, providerNow)))
```

### YouTube and TikTok publications are confirmed by exact provider status

Checkpoint the exact request: TikTok at upload, YouTube at candidate. A YouTube candidate is uploaded or
processed on the same channel. A receipt arriving after the deadline keeps its single attempt. A publication
time falls between one minute before submission and one minute after now.

YouTube is published when processed with the requested public or unlisted visibility, never private, and the
exact video, channel, request and time. TikTok is published when complete with exactly one public ID.

The provider's video creation time is read in seconds, and missing, stale or future timestamps outside the
submission window hold confirmation. The first TikTok confirmation keeps the original inbox request, published
video ID and creation time, and each later read resolves the same request again, keeping previous measurements
if it yields more than one video, a different ID or a different time. A rehearsal also checks the upload
digest and the original request.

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

pure def creatorTimestampPresent(provided: bool, submitted: int, published: int, now: int): bool =
  provided and creatorTime(submitted, published, now)

pure def lawNoUndatedCreatorReceipt(submitted: int, published: int, now: int): bool =
  not(creatorTimestampPresent(false, submitted, published, now))

pure def sameCreatorPublication(knownId: str, nextId: str, firstTime: int, nextTime: int): bool =
  knownId != "" and knownId == nextId and firstTime > 0 and firstTime == nextTime

pure def lawCreatorTimeStaysBound(knownId: str, nextId: str, firstTime: int, nextTime: int): bool =
  (firstTime != nextTime or knownId != nextId) implies
    not(sameCreatorPublication(knownId, nextId, firstTime, nextTime))

pure def youtubePublished(status: str, requested: str, observed: str,
  exactVideo: bool, exactOwner: bool, exactRequest: bool, timely: bool): bool =
  status == "processed" and (requested == "public" or requested == "unlisted") and
  observed == requested and exactVideo and exactOwner and exactRequest and timely

pure def tiktokPublished(status: str, publicIds: int): bool = status == "PUBLISH_COMPLETE" and publicIds == 1

pure def lawYouTubeCandidateNeedsOwner(status: str): bool = not(youtubeCandidate(status, false))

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

### A Page Reel writes start, upload and finish once and is confirmed by an exact read

A Page Reel is an original, reviewed public MP4 with rights. With opt-in, approval and the exact claim it
makes three writes in order, each once: start, upload, finish.

It is confirmed by an acknowledged finish, a read of the exact video showing it ready and published, and its
Reel insight. It must be created between one minute before and 24 hours after submission, and not after now
plus one minute. Plays are sampled only after confirmation, each sample newer than the last, and zero counts.
On an authenticated request, a 401, a provider challenge or a 403 outside insights is an account challenge.

```quint
pure def pageReelEligible(original: bool, mp4: bool, publicPost: bool, rights: bool, reviewed: bool): bool =
  rights and xVideoEligible(original, mp4, publicPost, reviewed)

pure def pageReelWrite(prior: str, requested: str, optedIn: bool, approved: bool, exactClaim: bool): bool =
  optedIn and approved and exactClaim and (
    (prior == "reserved" and requested == "starting") or
    (prior == "started" and requested == "uploading") or
    (prior == "uploaded" and requested == "finishing")
  )

pure def pageReelTime(submitted: int, created: int, now: int): bool =
  creatorTime(submitted, created, now) and created <= submitted + dayMs

pure def pageReelPublished(videoStatus: str, publishingPhase: str, publishStatus: str): bool =
  videoStatus == "ready" and publishingPhase == "complete" and publishStatus == "published"

pure def pageReelConfirmed(acknowledged: bool, exactVideo: bool, published: bool, reelInsight: bool): bool =
  acknowledged and exactVideo and published and reelInsight

pure def pageReelSample(confirmed: bool, prior: int, observed: int, plays: int): bool =
  videoSample(confirmed, prior, observed, plays, 0) and plays <= 9007199254740991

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
    (created >= submitted - 60000 and created <= submitted + dayMs and created <= now + 60000)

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

pure def pageReelChallenge(authenticated: bool, status: int, insights: bool, challenged: bool): bool =
  authenticated and (status == 401 or challenged or (status == 403 and not(insights)))

pure def lawPageReelChallengeSurvivesReadback(insights: bool, status: int): bool =
  pageReelChallenge(true, 401, insights, false) and pageReelChallenge(true, status, insights, true)

pure def lawPageReelInsightDenialNeedsChallenge(challenged: bool): bool =
  pageReelChallenge(true, 403, true, challenged) == challenged

pure def lawPageReelHealthIsNotAuthority(status: int, challenged: bool): bool =
  not(pageReelChallenge(false, status, false, challenged))
```

### A missing Page Reel acknowledgement never replays the Reel

An uncertain or challenged Page Reel keeps its checkpoint receipt. A published Reel cannot be cancelled, and
the same Page, file and caption are not published again. A Reel identity is used once.

An operator may attest a lost finish only for an uncertain, finishing, exactly matched, published Reel that is
not held or resolved. That attestation is local, never provider confirmation.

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
```

### A Page Reel request fits its time budget, and only a different identity conflicts

Each request may take 30 seconds live or 5 seconds locally, plus 1 ms per started 64 bytes live or 1,024 bytes
locally of an upload up to 16 MiB. It never takes more than the flight's remaining time less 5 seconds, and
nothing if that is gone. A transfer counts only when the reported phases are complete and at most one byte
count is reported, equal to the file size. Eight requests and one upload fit in a ten-minute flight.

A different video, Page, caption or digest, or a changed time, is a conflict. A match needs the same video and
Page, a complete transfer and a published state within the window. A live read needs the exact caption and no
digests; a local read needs the media digest and either the caption or its digest. Anything else waits.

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

## Story: Rehearse the plan offline

> As an operator, I want to exercise the launch plan and each channel's
> actual browser workflow in a disposable local box of fictional accounts
> and providers, including rejection, takeover and loss of acknowledgement.

### Only a local simulation may submit to the rehearsal service

A rehearsal submits only in a simulation against local services, and never sends automated outbound to
Craigslist. It uses fictional fixtures on a fresh loopback run, binds one confirmation to the exact page, item
and text, and refuses replays. A practice score is no evidence of real publication, and a live handoff leaves
submission to the operator.

```quint
pure def rehearse(simulated: bool, local: bool, craigslist: bool, outbound: bool): bool =
  simulated and local and craigslistOutboundAllowed(craigslist, outbound)

pure def lawNoLiveRehearsal(local: bool, craigslist: bool, outbound: bool): bool =
  not(rehearse(false, local, craigslist, outbound))
```

### A fictional account grants access only after the local challenge and consent

A fixture sign-in moves from signed out to challenge, consent and ready by login, verify and allow. Deny or
expiry signs out, and any other step changes nothing.

```quint
pure def labAccess(previous: str, stepName: str): str =
  if (stepName == "deny" or stepName == "expire") "out"
  else if (previous == "out" and stepName == "login") "challenge"
  else if (previous == "challenge" and stepName == "verify") "consent"
  else if (previous == "consent" and stepName == "allow") "ready"
  else previous

pure def lawChallengeCannotGrantAccess(stepName: str): bool = labAccess("challenge", stepName) != "ready"
```

### Commit a ready, reviewed fixture once and count only authorized, unrefunded charges

Commit a fixture once, from a ready, freshly reviewed, allowed input to a recipient who has not stopped. Only
an authorized, unrefunded, positive charge counts, so a declined checkout charges nothing.

```quint
pure def labCommit(phase: str, freshReview: bool, allowed: bool, stopped: bool, used: bool): bool =
  phase == "ready" and freshReview and allowed and not(stopped) and not(used)

pure def lawNoLabReplay(phase: str, freshReview: bool, allowed: bool, stopped: bool): bool =
  not(labCommit(phase, freshReview, allowed, stopped, true))

pure def labCharge(cents: int, authorized: bool, refunded: bool): int =
  if (authorized and not(refunded) and cents > 0) cents else 0

pure def lawNoDeclinedCharge(cents: int, refunded: bool): bool = labCharge(cents, false, refunded) == 0
```

### An evidence view narrows what it shows and keeps each response once

The coverage report, the browser archive and the API contracts only read a finished rehearsal. A tab, section,
scope or search shows an entry exactly when no scope is chosen or the entry is in it, and the entry matches
the search, so a filter never adds an entry and clearing it shows everything. Previous and next stay within
the shown entries. The archive keeps each distinct response once, so recording the same page again adds
nothing.

```quint
pure def labShows(scoped: bool, inScope: bool, matches: bool): bool = (not(scoped) or inScope) and matches

pure def lawFilterOnlyNarrows(scoped: bool, inScope: bool, matches: bool): bool =
  labShows(scoped, inScope, matches) implies labShows(false, inScope, matches)

pure def lawClearedFilterShowsEverything(inScope: bool): bool = labShows(false, inScope, true)

pure def labStep(index: int, shown: int, delta: int): int =
  if (shown <= 0) -1
  else if (index + delta < 0) 0
  else if (index + delta >= shown) shown - 1
  else index + delta

pure def lawStepStaysWithinShown(index: int, shown: int, delta: int): bool =
  if (shown > 0) labStep(index, shown, delta) >= 0 and labStep(index, shown, delta) < shown
  else labStep(index, shown, delta) == -1

pure def labKept(kept: int, seen: bool): int = if (seen) kept else kept + 1

pure def lawArchiveKeepsEachResponseOnce(kept: int): bool = labKept(labKept(kept, false), true) == kept + 1
```

### A sale rehearsal sends once, wins once and honors STOP

In a simulation, one verified, reviewed draft is sent once and confirmed, earns one positive reply, one
meeting and one sale, wins the deal and then honors STOP. A second send or an ignored STOP never counts.

```quint
pure def launchDemonstrated(simulated: bool, verified: bool, reviewed: bool, drafts: int, attempts: int,
    confirmed: bool, positives: int, meetings: int, sales: int, won: bool, stopped: bool): bool =
  simulated and verified and reviewed and drafts == 1 and attempts == 1 and confirmed and
    positives == 1 and meetings == 1 and sales == 1 and won and stopped

pure def lawLaunchRequiresOneReviewedRehearsal(simulated: bool, verified: bool, reviewed: bool, drafts: int, attempts: int,
    confirmed: bool, positives: int, meetings: int, sales: int, won: bool, stopped: bool): bool =
  launchDemonstrated(simulated, verified, reviewed, drafts, attempts, confirmed, positives, meetings, sales, won, stopped) implies
    (simulated and verified and reviewed and drafts == 1 and attempts == 1 and confirmed and stopped and
      not(launchDemonstrated(simulated, verified, reviewed, drafts, attempts + 1, confirmed, positives, meetings, sales, won, stopped)) and
      not(launchDemonstrated(simulated, verified, reviewed, drafts, attempts, confirmed, positives, meetings, sales, won, false)))

pure def lawLaunchRequiresOnePaidOutcome(sales: int, won: bool): bool =
  launchDemonstrated(true, true, true, 1, 1, true, 1, 1, sales, won, true) implies (sales == 1 and won)
```

### A job search rehearsal previews one match without activity

In a simulation, the built-in fixtures read three fresh boards, match the sample posting and show a preview
with a single research entry, creating no activity. Any activity or a live run is never a job rehearsal.

```quint
pure def jobRehearsal(simulated: bool, builtIn: bool, freshBoards: int, matched: bool,
    previewOnly: bool, researchOnly: bool, activity: int): bool =
  simulated and builtIn and freshBoards == 3 and matched and previewOnly and researchOnly and activity == 0

pure def lawJobRehearsalIsPrivate(simulated: bool, builtIn: bool, freshBoards: int, matched: bool,
    previewOnly: bool, researchOnly: bool, activity: int): bool =
  jobRehearsal(simulated, builtIn, freshBoards, matched, previewOnly, researchOnly, activity) implies
    (simulated and builtIn and freshBoards == 3 and matched and previewOnly and researchOnly and activity == 0 and
      not(jobRehearsal(simulated, builtIn, freshBoards, matched, previewOnly, researchOnly, activity + 1)) and
      not(jobRehearsal(false, builtIn, freshBoards, matched, previewOnly, researchOnly, activity)))
```

## Story: Run a local prospecting pipeline

> As a project operator, I want my local agents and dashboard to work from one reviewed list of
> markets, organizations and people so I can explain the next step and avoid contacting anyone twice.

### Review an audience before working on its companies

A new or edited segment starts as a proposal. Approval applies to the current brief and pitch.
If any current segment has focus, only focused segments are active. Disabling a segment, setting an
organization aside or marking an existing relationship takes it out of new prospecting. A signal
can affect priority for thirty UTC calendar days starting with its observation day.

```rules
Check prospectDecision(briefCurrent of boolean, reviewed of boolean, focused of boolean, selected of boolean) when
  briefCurrent and reviewed and (not(focused) or selected).
Check prospectRecent(age of integer) when age is at least 0 and age is less than 30.
Check lawProspectFocusNarrows(briefCurrent of boolean, reviewed of boolean) when
  not(prospectDecision(briefCurrent, reviewed, true, false)).
```

### Rank each company once and preserve the first pass

For a product with prospecting segments, use the same reviewed message and ask for its segment.
Use fit, organization value, urgency, buying role and a recent signal to rank candidates. Scores
are ordering points. Each eligible company contributes at most its highest ranked person. A prior
initial message to the person, pending mail or a reply at the company holds new outreach. Wait at
least 48 hours between colleagues. Keep existing consent, routing, safety and longer cooldown rules.
Exhausting the list opens a research decision. It never resets contact history or schedules another
cold pass. A verified conversation can still receive a separately reviewed reply.

```rules
Compute prospectRank(fit of integer, value of integer, urgency of integer, authority of string, signal of boolean) returning integer using
  fit times 3 plus value times 2 plus urgency plus
  (if (authority is "buyer") 160 else if (authority is "approver") 140 else
    if (authority is "champion" or authority is "contributor") 100 else 40) plus
  (if (signal) 40 else 0).
Check prospectFirst(active of boolean, qualified of boolean, touched of boolean, pending of boolean, replied of boolean, elapsed of integer, first of boolean) when
  active and qualified and not(touched) and not(pending) and not(replied) and elapsed is at least 172800000 and first.
Check lawProspectCannotRepeat(elapsed of integer, first of boolean) when
  not(prospectFirst(true, true, true, false, false, elapsed, first)).
Check lawProspectEmployerWait(elapsed of integer, pending of boolean, replied of boolean) when
  prospectFirst(true, true, false, pending, replied, elapsed, true) implies
    (not(pending) and not(replied) and elapsed is at least 172800000).
```

### Keep paid discovery and social review separate from delivery

Reserve a company search page only for an active, reviewed segment with a current preview,
room in the credit budget and no duplicate charge. Check the employer again before looking up a
person. Review a social suggestion only for an active project, the correct identity and a current,
eligible, unique interaction. Rehearse on a synthetic account. A real interaction needs separate
human evidence and cannot be inferred from a rehearsal.

```rules
Check prospectPage(approved of boolean, fresh of boolean, room of boolean, used of boolean) when
  approved and fresh and room and not(used).
Check prospectSocialReady(active of boolean, sameAccount of boolean, eligible of boolean, fresh of boolean, duplicate of boolean) when
  active and sameAccount and eligible and fresh and not(duplicate).
Check lawProspectGuards(room of boolean, eligible of boolean) when
  not(prospectPage(true, true, room, true)) and not(prospectSocialReady(true, false, eligible, true, false)).
```

### Reconcile a mailbox within its project

A complete Instantly reading must match the selected organization, sender and campaign. Link a
reply only to its reviewed delivery. Preserve unmatched and incomplete observations for review.
Each connected mailbox needs a successful, complete scan in the last 24 hours and no unresolved
messages before another wave. Check outstanding Gmail threads as well as Instantly accounts.
Hold uncertain attempts and uncredited replies for review. Retire a scan when releasing its account
only if it is resolved. A verified but unattributed withdrawal can block a route without assigning
response credit. A next step has a named owner and a date. Completing a task cannot fabricate
a delivered answer.

```rules
Check instantReplyScoped(workspaceMatches of boolean, accountMatches of boolean, campaignMatches of boolean, complete of boolean) when
  workspaceMatches and accountMatches and campaignMatches and complete.
Check lawProspectNoPartialInbox(workspaceMatches of boolean, accountMatches of boolean, campaignMatches of boolean) when
  not(instantReplyScoped(workspaceMatches, accountMatches, campaignMatches, false)).
```

### Share progress without delegating dispatch

The local prospecting MCP session is pinned to one product. Live sessions read progress and
simulation sessions can also change local reviews. Share only a redacted checkpoint through the
project's private Git repository. A second ledger can observe a non-conflicting sequence for
the same product and mode. Receiving a checkpoint never grants permission to send.

```rules
Check prospectTool(simulated of boolean, reading of boolean) when simulated or reading.
Check prospectSyncNext(sameProject of boolean, sameMode of boolean, baseCurrent of boolean, sequential of boolean, conflict of boolean) when
  sameProject and sameMode and baseCurrent and sequential and not(conflict).
Check lawProspectScope(baseCurrent of boolean, sequential of boolean) when
  not(prospectTool(false, false)) and not(prospectSyncNext(false, true, baseCurrent, sequential, false)).
```
