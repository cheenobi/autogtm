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

### Preview a first campaign from a short offer

A launch kit takes a name, clean HTTPS page, operator-written offer, one
audience, one to five distinct markets and one goal. Use a stable local ID
when the operator omits it. Default to product. Propose one pilot campaign,
a question to test and an editable measure for the chosen motion. Allow a
nonempty subset of its proposed channels. A channel proposes planning work
only. A direct channel permits proposing a confirmed-action measure. With
no direct route, use the campaign's documented terminal opportunity stage.

Use the same tasks and prerequisites as the full brief. The offer becomes
the operator-supplied description on creation. Preserve it as data. Keep the
hypothesis and goal separate from supplied evidence. No page was visited.
The preview opens no ledger and creates no assignments, people, permissions
or approvals. Its proposed limits allow local work with zero sends, spend,
provider credits and community reads. Omit external agent billing.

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

A brief can define independent audiences. Give each audience its own ID,
campaign, hypothesis, eligible channels and success measure. Assign channel
work to the intended audience. Keep the product, budgets, suppression and
account controls shared. Never credit one campaign with another’s results.
An existing single-audience brief continues to work. Introduce a new
campaign separately from previous actions, opportunities, measurement
sources and explicit contact permission scopes. A prior opt-in cannot be
redirected by adding a new campaign audience.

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
For live claims only a public page read can be observed evidence. Keep
supplied documents separate from successful or failed page observations.
A person can attest a verified claim independently. A failed current page
read still blocks a claim about that source.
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

### Recheck every public request and retire redirected sources

Check the product pause, workspace lockdown, explicit read intent and
starting brief before each public lookup, after resolution and before
every HTTPS request, including same-origin redirect hops. Recheck before
inspecting the result and committing the batch or returning a discovery
report. A stop ends the batch without saving partial results. An ordinary
page failure remains an unavailable observation and does not stop an
otherwise permitted batch. Reject malformed or sensitive inputs before any
lookup. In a cycle, an invalid target holds the entire page step and
prevents the subsequent publication. A replay keeps that same result.
If another batch updated any of the same source records since this
one started, discard this batch before writing. Use ledger event order to
detect conflicts even when both readings have the same timestamp. Keep
one vetted address per redirect chain, verified HTTPS and the existing
redirect bounds and offline isolation.

Retain one dated capture per page read. Record the normalized requested
URL, the URLs followed from and the last HTTPS URL attempted, if any.
Never record a refused redirect target. A redirected URL, including an
intermediate hop, loses its own current evidence. Only the last attempted
URL can supply new facts. A failed lookup blocks the requested source.
A failure after a redirect also blocks the attempted destination. Do not
transfer claims, dates or capture origins between URLs. Keep earlier
captures intact and current redirect markers out of capture history.
A later direct observation can verify a source again. Supplied documents
retain their separate origin and cannot revive a live page.

The private research review remains available during a stop. Show each
source's current claims, capture provenance and additions and removals
against the preceding observation of the same URL and origin. A changed
claim is a removal and an addition. A redirect removes support at the old
URL. If the destination could not be inspected, label its previous claims
unverified. For the selected research sources, flag unsupported report
citations and count each open campaign draft or approval with stale source
work once. Withhold query strings, sensitive paths and sensitive claim
text. Keep a digest to distinguish sources.
Separate operating holds from evidence holds. Review creates no observation,
outreach, approval or external request.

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

A public page needs a recorded request, a matching first hop and a
matching final URL before its facts can support a claim. Hold legacy
page records without that provenance until a fresh read. A supplied
document keeps its existing separate eligibility. Withhold query
strings inside relative links in current and historical claim text.
Preserve the digest of the original claim.

When a successful authoritative refresh withdraws a previously
observed fact, exclude its earlier supplied and attested support,
including claims marked for assistant sharing. Keep that hold across
unrelated refreshes until a new authoritative observation verifies
the fact or the operator independently verifies it again. Use ledger
order for renewed verification, including at identical timestamps.
A failed or redirected source stays blocked. Never transfer a hold
to an unrelated fact or URL.

Check the starting product and workspace operating records throughout
each public research operation. Any intervening pause or lockdown
ends the attempt permanently even if the operator resumes or unlocks
before the next permission check. A fresh attempt can proceed after
recovery. Use event order independently of wall time.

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

### Review owned Search Console page exports

Import only the verified owner's reviewed public Pages table from
Google Search Console, bound to the exact product, current brief,
owned HTTPS prefix, report, type, country, device, inclusive Pacific
dates, export date, completeness and finality. Keep private filters,
query rows, credentials, personal paths and property charts out. Require
an exact preview, distinct owner evidence and the stable local CSV
digest. Reject replays. Preserve history when fresh evidence corrects
the latest period with a material change. Never overwrite an observation.

Keep ordinary Web Search and Google Search's Generative AI report
separate. The second includes AI Overviews and AI Mode, without
establishing a specific feature, query, rank, mention, citation or cause.
Never add or subtract the two reports, or sum pages into a property
total. One export contains up to 1,000 rows. Label capped exports
and partial tables. A missing page or value is unknown. Treat exported
zeroes as unknown unless the owner checked that page and measure.
Calculate click-through only from known clicks and positive impressions.

Compare only the same page under identical report conditions across
two final, non-overlapping Pacific periods of equal day count. Display
only changes with evidence at both ends. Prioritize observed click and
impression losses for a human review of public pages. Never infer a
ranking change, cause, business outcome or instruction to publish.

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

### Compare dated first-party signals before proposing further research

On an active product, review the saved observations for one to ten named
company hosts and one to six literal buying, hiring or funding phrases.
Use the operator's exact markets and goal from the brief, segment, titles
and exclusions. Always apply the brief's exclusions. Ignore profiles,
queries, links, hidden content and generated metadata. Withhold restricted,
sensitive or apparently truncated fact sets. Require verified current page
evidence in live mode. A document can support a rehearsal only.

Keep at most ten scoped pages per company and compare up to 250 preceding
captures per page within a rolling two to ninety days. Evidence age is
bounded separately, from one day through that window. Compare only the
same exact URL and origin in ledger order. Count a new positive phrase
only against a complete earlier UTC date, with no earlier positive date
in the window. A prior positive date makes a repeat recurring. Repeated
reads on the same date cannot establish a trend. Missing baselines, gaps
since the prior comparison or backwards dates leave a match uncertain.
A later complete capture without the phrase withdraws the earlier support.
An unavailable, redirected, stale or conflicting source blocks further
research proposals for that signal. Treat a contrary statement in a
matching fact as a reason for review.

Treat explicit holds, hiring freezes, halts, deferrals, rescissions,
passed deadlines and completed procurement awards in matching facts
as contrary evidence. Apply the same check to prior captures. A hold
alone cannot support a proposal or count as a previous opening. If
the only earlier mention was a hold, a later opening may be new.
Preserve the exact quote and distinguish ordinary uses such as holding
events or awarding grants.

Quote only current, safe evidence with its date and capture digest. A
change describes recorded wording, without establishing an event date,
commercial intent, identity or eligibility. Only new and recurring signals
may propose a single-company market map with the operator's filters.
Never fetch, create a contact, grant permission, write or send anything.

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

Use a saved public RSS or Atom document and its exact publisher URL, or
request one direct public feed with the product ID, reviewed feed URL,
publisher URL and explicit public-read intent even in simulation. Check
the public host and active brief before the request and again before
saving. Read at most 1,000,000 bytes of UTF-8 XML over anonymous HTTPS.
Never follow redirects, article links or XML references. Require one host,
no URL parameters and a matching feed self-link when supplied. Preserve
the actual feed URL and retrieval time separately from imported documents
and their supplied dates. Apply the same offline parser to both sources.
Accept only that publisher's own dated stories. Keep article links, titles,
dates, topics, bylines and the revision history. Group matches by outlet
and origin for a person to review. Never infer an address, profile or
permission from a byline. Skip unsigned work and duplicate entries.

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

Inspect a single page on the active brief's origin. Read a public page only
on explicit request. Compare two supplied HTML revisions at that same URL
with the same questions, renderer and checks. Keep document evidence separate
from HTTP observations. Report Googlebot exclusions and preview limits before
editorial suggestions. An adjacent answer and a reference are structural
evidence only. Separate observed findings, editorial checks and unknowns.
Never infer crawl access, indexing, rich results, factual support, ranking
or an AI citation from the source. Do not follow links or write to the page.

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

A local batch may reuse its offline Chromium process. Each static document gets a fresh isolated context with scripts, service workers, downloads and network routes blocked. Close the context even on failure. Keep the main page summary primary and include visible neighboring body paragraphs in bounded facts, so later restrictions remain visible to qualification.

An operator selects one public HTTPS company index and a segment, exact
brief goal, markets and job titles. Inspect either supplied static HTML or
one explicit anonymous public read. Recheck the active brief before the
read and when returning. No redirects, logins, follow-up requests, script
execution, profile collection, contact creation or durable writes. Refuse
gates, restricted snippets and oversized inputs. Read only bounded visible
organization cards and explicit organization data from JSON-LD. Keep the
original source, capture digest, origin, location, label, direct link and
descriptive excerpt together as untrusted data. Normalize visible whitespace.

Keep separate hosts separate, grouping only an optional www prefix. Keep
the winning link's exact host for later research. Exclude the product and
directory hosts and their subdomains, indirect or sensitive links, ads,
conflicting names, negative evidence, suppressed website links and both
brief and operator exclusions before ranking. An exclusion on a duplicate
holds the whole group. Never borrow text across listings. Require at least
one selected descriptive term, defaulting to the segment. Score ten per
distinct matching term and one per distinct selected market on that same
description. Allow a higher term minimum and a required market match.
Names, URLs, titles, goals and existing observations give no points.
Keep the highest scoring listing per host, break ties by host and retain
at most the requested number of companies, up to sixty.

Separate directory leads from dated first-party observations. Only current
usable reads on the exact host count, with documents allowed in simulation.
Never use an old capture to replace a failed refresh. A preview has no
requests. Only exact, distinct retained target pages selected by the
operator can enter proposed research batches of ten and market maps of
twenty. If a selected URL is absent from the current retained list, refuse
the full selection. No result establishes fit, identity, contact details or
permission. A person reviews every request.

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

Choose one reviewed organization name, domain and direct first-party
HTTPS page. Inspect a supplied document only in simulation, or request
one anonymous page with explicit public-read intent. Check the brief,
website exclusions, suppression and workspace before connection and at
capture. Use the existing isolated static browser without following
links, executing scripts, submitting forms or opening social sites.
Reject redirects, restricted excerpts, challenges and conflicting base
or canonical declarations. Limit inspection to 1,000,000 UTF-8 bytes,
10,000 elements, 300 anchors, sixteen forms and 65,536 visible characters.

Require a matching title or visible main heading. Keep only observed
organization profiles with matching brand handles, same-origin contact
sections, visible first-party inquiry forms and same-domain role inboxes.
Withhold personal, conflicting, hidden, indirect or excluded routes and
respect stated solicitation restrictions. Return at most 24 choices and
four role inboxes. Mark document and page evidence separately with the
reviewed URL, content digest, inspection time, observation date and
location of the destination. A document without a supplied date uses
the day of inspection for rehearsal.

Each inspection replaces the choices for that page in this product.
A failed refresh leaves prior choices unavailable. A person may select
one exact current choice within thirty days. Recheck source and route
suppression, exclusions, the active brief and latest research before
recording the review. An identical repeat returns the same receipt.
Persist only digests, timestamps and inspection identifiers. Selection
creates no contact, outreach permission, draft, message or network request.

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

## Story: Rehearse channel actions in the browser

> As an operator, I want to run the actual browser workflow against local
> services, including rejection, takeover and loss of acknowledgement.

The local contract check distinguishes documented field checks, synthetic
refusals and replay of public GET shapes. Require each selected field.
The X and Pinterest services echo fictional fixtures only in the running
process. Private snapshots omit newly submitted copy and links. Mailbox
totals count distinct threads and messages, including drafts. YouTube
continuations bind to the video, ordering and page size.

### Only a local simulation may submit to the rehearsal service

On a trusted shared practice site, use a fresh loopback run and only
fictional fixtures. Search using the catalogue's exact label and field.
Hold a partial description or a mismatched form. For older sites with
neither field, require the original Search input named q. Check the task before a simulated write. The test
driver binds a single confirmation to the exact site, run, page version,
selected item and text. Refuse changes, missing grants and replays.
Check persisted results in a second context, reset and verify an empty
session. Keep Craigslist limited to reading. A practice score supplies
no evidence of real publication or delivery.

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

Read the newly authored message separately from quoted history and
opt-out instructions. Automatic response headers and explicit automated
reply markers keep a vacation notice out of human responses. A mention
of being away, by itself, cannot override a direct stop or abuse report
in an otherwise verified reply.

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

Mail attribution requires the exact reviewed address pair and a unique
validated reply path to the sent message. During a safety poll of that
bound thread, inspect a reply with only a canonical sender match, a copy
or multiple recipients, a different Reply-To or a list footer separately.
Require a single original author matching the recipient, the verified
mailbox among distinct To addresses, consistent Sender and delivery
headers, and matching full-message metadata. Never use a copy or
Reply-To address as identity evidence. Leave failed authentication,
foreign or ambiguous authors, wrong destinations, blind copies, resent
or bulk mail and draft or sent messages unread.

Keep only the message and action digests and the reason for review.
In this separate path, explicit stops, abuse reports and minor disclosures
block linked routes. No such message counts as a response, verifies a
delivery failure or becomes a parent for subsequent replies.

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

### Reserve a CLI agent call before submitting evidence

A CLI worker in either workspace mode needs explicit sharing consent and a
positive token estimate. The product operator sets both daily ceilings in
tokens and USD microdollars. Each call reserves its own estimates together
with the existing turn and lease before a process starts. Parallel workers
share that product's ledger. The budget day is real UTC at dispatch, even
in a simulated workspace. Manual assignments invoke no CLI and keep their
ordinary turn quota. The agent budget cannot authorize ads or outreach.

A metered call needs a positive cost estimate. Only a separately confirmed
fixed subscription with no metered fallback may reserve zero incremental
cost. Record provider usage separately from estimates and reconciled cost.
An active call consumes its reservation. Until settled, hold the larger
of reserved and observed exposure in each dimension. A missing receipt,
failed call or overdue reservation blocks new calls, including after a day
change. A successful subscription call with recorded usage can settle at
zero incremental cost on the operator's declaration. A metered call always
needs billing review, including a confirmed zero. These checks limit
admission. A provider can exceed a reservation.

A reviewer can resolve a completed or overdue call against a unique
provider record, even while paused. Keep the actual amount if it exceeds
the original cap. Never lower the observed token count or count the
same evidence twice. Identical replay makes no change. A cycle stops on
a hold. Reconciliation cannot launch a process or approve a task.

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

Expose only tasks and summaries for the selected product. For audience
experiments give the research assistant a session-specific key for each
eligible task. A key identifies one task in one plan revision, without
disclosing its audience, campaign, private task key or worker token.
Video briefs select only their campaign's creative task and authorized
channels. The agenda follows the selected target's own stages and checks
whether subject permission or an analytics grant has expired. Inbound remote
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

### Review one redacted campaign proposal with ChatGPT

An operator can request advice on one current campaign preview with one
to twenty-five eligible recipients. This is optional. Keep the existing
research tasks, draft offers and delivery permissions separate. A review
cannot complete an agent task or authorize a draft, approval, release,
purchase, evidence change or contact edit.

Select ordered excerpts from the unrendered channel template, a purpose
and exact cited claims. Require current support for each HTTPS claim and
the exact sharing attestation for its source, date and wording. Show only
the channel, purpose, excerpts with unfilled placeholders and dated
claims. Omit subjects, people, routes, credentials, private records,
identifiers and URLs.

Use the note `Proposal reviews only` to allow use exclusively in separately
confirmed proposal reviews. `Share claim with assistant` also grants access
to ordinary research sessions. Identify broader sharing in the private
preview. Withdrawing a proposal closes that review. To revoke the standing
designation, attest the same dated wording and source again with the note
`Withhold from assistant`. A new designation invalidates any open review.

Require the operator to inspect this exact projection for private material
and confirm it separately before a session may read it.

Seal the preview, operator, assistant identity, original task revision,
account, projection and consent versions together. Recheck the seal and
campaign eligibility before sharing, disclosure and submission. A stop,
withdrawal, changed consent, changed proposal or expired window blocks
access. End access within one hour of preview on both clocks and by the
next workspace UTC day. Use a dedicated local stream or a pinned HTTP
identity with only the exact product and review scope. Give the first
reader exclusive use of the packet. Accept at most one response, on that
session, quoting only the reviewed material. Discard the private selection
on withdrawal or completion. Remove unfinished selections at the next
cleanup after expiry or when a contact in that segment is forgotten.

Keep objections, unsupported claims, proposed edits and a verification
checklist privately beside the exact original excerpts. Withhold personal
details in returned advice locally without revealing whether a name or
account is known. Treat advice as untrusted and pending human review.
An operator who adopts a suggestion must review a fresh proposal and
independently approve each exact action.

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

Show only the selected product's current work. During a freeze show only
safety and receipt checks. Compare contact dates in the contact's time zone
and scheduled work against the workspace clock. Surface restrictions instead
of follow-ups, then unresolved receipts before dated work. Only suggest
local inspection and manual preparation. Never copy identities, generated
content, credentials or approval values, claim a task or trigger delivery.
The private dashboard summarizes pending work, safety holds, unresolved
receipts and experiments without embedding the operator's input packets.
List a due venue audit as a receipt review. Point privately to the
matching field report. During a freeze or a permission hold surface only
the restriction. Hide assignment IDs, contact routes, findings and
testimony. A reviewed follow-up closes that reminder only while its
evidence remains valid.

A confirmed answer covers only the matched human responses to its parent
already recorded when that answer was drafted. Use ledger order even if
several events share a timestamp. Keep an unanswered response visible
through drafting, approval or an uncertain send. Point to the latest
unanswered human message privately. A newer matched human message makes
an earlier unreserved answer stale. Cancel and replace it before release.
A delayed confirmation cannot mark later messages answered. Exclude
automation, disputed matches, forgotten contacts and suppressed recipients.

List each unresolved CLI charge that needs review, even during a freeze.
Point to the same entry in `agent-usage`. Use the real invocation clock
for that receipt and keep prompt text and billing references private.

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

An operator can read one private ledger and compare its product queues,
or select distinct existing product IDs. Reject unknown or duplicate IDs
without producing a partial snapshot. Keep simulated and live workspaces
separate. Take the selection, operating state and counts in one transaction.
Prioritize safety checks, then unresolved receipts, then the first item in
each product's own agenda. Break ties by product ID. Preserve the freeze
when choosing the next inspection. Show the first local review step without
claiming work, relaying a message or making a network request.

Show per-product response denominators, open and achieved opportunities,
measured spend, held exposure, net sales, commitments and funds received.
Keep unknown measurements unknown. Count products across the selection.
Never pool recipients, response rates or money across products. Show IDs
and built-in workflow labels, never private names, campaigns, task reports,
profiles, credentials, approval references or message bodies. Create a new
private, offline HTML file only when requested.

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

When a product has no contacts, actions or opportunities, suggest the
relevant local preparation command. A role search starts with a watch.
A fundraise needs first-party source evidence before comparing mandates.
For other direct campaigns inspect a permitted directory, then evaluate
selected companies against the brief. An inspection never fetches a page,
uploads a list or infers permission.

For a permitted, matching role in a motion that requires qualification,
point to the missing opportunity before considering a preview. Respect
existing opportunities, contact restrictions, campaign scope, replies and
pending actions. Offer a campaign preview only when the current sourced
template and account pass a read-only, one-recipient rehearsal through the
same campaign checks. This checks an illustrative subject and campaign
where the operator still has to supply them. A fresh exact preview remains
mandatory. Return private report locations and field names only. Never
include raw segments, names, routes, copy or approval material in a hint.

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

Preview a named product, active brief revision and ordered steps. The
operator reviews the exact plan, included accounts, action fingerprints,
public reads and agent sharing. Run intake first and stop on a failed or
ambiguous observation. Only release explicitly selected, due, approved
unpaid posts through the regular publisher. Member sharing, permission
grants, spend, outreach approval and arbitrary commands stay outside the
cycle. No stage can start after a pause, revision or lost lease. Persist
a compact checkpoint before each stage. An interrupted attempt requires
review. Never retry the same cycle or repeat an uncertain write. A fresh
cycle may request read-only reconciliation.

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

A Craigslist listing, regional host or relay address remains research
only. Check the parsed host, subdomain and mailbox domain during review
and outreach, including encoded hosts, trailing DNS dots and URLs without
a path. Recheck the action's own source when reserving it.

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

### Import a reviewed list of professional contacts

Review only an explicitly named, bounded professional CSV for this
product. Require an adult professional review, a supplied evidence URL,
employer, role, time zone, segment and personal professional route. Never
derive a person or a route from a company page or a provider ID. Reject
restricted records and private fields. Ignore unrelated export columns.
Select by exact company, segment and role. Group canonical aliases without
merging different evidence or bypassing conflicts through a filter.
Require a fresh observation within the last 30 UTC dates. Recheck the
roster and the exact input at commit. Reject the whole batch on error.
Record only research contacts with unknown fit and an audited receipt in
one transaction. An exact retry returns the prior result without adding
contacts or restoring erased data. Permission requires a separate review.

```quint
pure def prospectBatch(eligible: int, rejected: int, fresh: bool, rosterReady: bool): bool =
  eligible > 0 and rejected == 0 and fresh and rosterReady

pure def lawNoPartialProspectImport(eligible: int, rejected: int, fresh: bool, rosterReady: bool): bool =
  (rejected > 0 or not(fresh) or not(rosterReady)) implies
    not(prospectBatch(eligible, rejected, fresh, rosterReady))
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
A challenge during a reserved attempt or apparent success without a receipt
preserves the attempt and its budget as uncertain. Only verified refusal
or operator-confirmed cancellation frees the reservation.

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

A plan describes a capability. It cannot prove account access, authority
or a successful release. Report what can leave the workspace, what needs a
person, where billing may occur and how to verify the result before acting.
Show private browser handoffs separately from a linked service. A simulation
uses local receipts even when the same workspace has read a public page or
called an external agent. A scheduled action still needs fresh authority.

Show the operator the matching review commands for creator and venue
evidence, provider stops, final invoices and incremental ad trials.
These commands confer no external authority.

At confirmation, mark the source of evidence inside the transition. A
reviewer's statement cannot claim service verification. Recognize a provider
only on a service-owned response, a checked Page Reel receipt, or an exact
independent social readback. Human media attestations stay visible even
when a post has a provider receipt. A verified Gmail Sent copy establishes
the sender's copy, never inbox delivery. A missing receipt remains unknown.
Do not infer service evidence from older records. No contact, message,
secret, provider URL or account identifier belongs in these labels.
Across every mail-capable channel, distinguish an unsent local file from
a saved provider draft by its stored receipt. Only a separately confirmed
submission or direct submission attempt can show a send route.

Reading social counters cannot change the source of a confirmed receipt.
Keep operator evidence and an unrecorded historical source as they are.
Earlier versions could promote either source after a lookup. If the
action history contains that promotion, withhold the provider label on
every read, including after later observations. The audit trail cannot
recover the prior source. Leave it intact and keep the post out of owner
export triage. Erased posts supply no provider evidence.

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

A private browser review is available only for a single exact, outstanding supervised reservation. Recheck account and product eligibility, the approved publisher, rights, capacity, audience permission and evidence when the operator views, copies or opens the official service. Refuse automated, paid, device-bound and unsupported routes. A click can copy reviewed text or open a fixed publisher URL without packet data. Neither click nor closing the review records a delivery. The operator verifies the account and destination, completes any submission manually, and reconciles with independent evidence.

```quint
pure def handoffAvailable(d: Dispatch, exact: bool, supervised: bool, healthy: bool): bool =
  d.phase == Reserved and d.attempts == 1 and exact and supervised and healthy
```

A manual reservation records one attempt. It cannot establish that a
person has or has not submitted the packet. The agenda distinguishes a
live manual handoff without a recorded result from an uncertain delivery.
Keep both blocked for independent reconciliation. On every open, show
the original reservation time and the missing receipt. The operator
must inspect the exact account, destination, content, provider history,
drafts, scheduled or pending items and coordinate with other operators.

Keep copying and publisher launch disabled until the sole operator checks
for earlier activity and verifies no submission or pending item, identity,
rights and the exact text. A possible match or an unclear result locks
those controls for this view. Request the publisher at most once per
view and lock copying afterwards. Recheck the actual reservation on each
interaction. The checks are transient and never settle or renew the
reservation. Reopening starts with all checks empty. Reconcile confirmed
only with a matching receipt, cancelled only with verified non-delivery
and no pending work, or uncertain while the outcome remains ambiguous.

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
In live mode require an explicit permission review for this person, even
if a previously imported row already names a basis. Recheck current brief
exclusions, including email domains and their subdomains. Apply cooldowns
across linked routes and products without revealing another product's
recipient or message to the caller.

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

### Release one expected email with verified consent

A separate operator command can submit one new unscheduled plain-text
email from the enrolled primary address to its exact allowlisted
recipient. Require the approved reviewer, packet fingerprint and prior
permission-review digest for active opt-in to this email campaign.
The operator confirms this particular operational message is expected.
Require a clear sender, postal address and reply STOP instructions.
Never release a draft or tracked multipart message through this command.
Tracking needs a separate reviewed mail draft. Recheck active opt-in,
the product exclusions and the exact route at signal collection.
Never release by schedule,
agent or batch. Keep loopback rehearsals separate from live accounts.

Check the signed-in account and recheck all dispatch guards before
claiming one durable attempt. Never retry the submission. Confirm only
after an exact Gmail Sent message and unique thread anchor match the
account, recipient, subject, content digest and actual RFC Message-ID.
Keep lost or ambiguous outcomes charged and uncertain. Recovery is
read-only against Gmail and requires the original RFC Message-ID if
the provider acknowledgement was lost. A Sent copy cannot establish
delivery to the recipient. Retain reply handling and erasure.

Before approval, an operator may check the exact local packet, including
the sender identity, three-line footer and reviewed consent. This check
never contacts Gmail, writes a record, approves mail or reserves an
attempt. Direct release requires a matching verification digest for the
enrolled sender and allowlist. Verification expires at 24 hours. Check
all dispatch guards again at release. Preserve manual draft eligibility.

Only the original approving reviewer can recover a direct send. An
access challenge after acknowledgement holds the account and leaves
the attempt uncertain. Resolve the account hold before recovery.
Never repeat the submission. For the Sent content digest, normalize
LF and CRLF to CRLF and preserve all other UTF-8 content exactly.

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

### Bind an inventory device to one product and one active session

A physical device uses one opaque, lower-case inventory key. Do not use
a phone number, hardware serial or a person's name. The key stays with
one product. Accounts enrolled on that device share its UTC action count,
warm-up clock, unresolved sessions and takeover state. Any leased account
blocks new leases for the device. Each collaborator supplies the matching
device key at lease acquisition and with each telemetry reading. An
unresolved challenge or suspension invalidates every lease on the device.
The holder must request a fresh lease after the hold clears.

Allow existing account-only simulated devices. A live device cannot lease
or act without its inventory binding. A legacy live account can record its
first binding with no current lease or pending dispatch. Retain its usage.
New accounts cannot raise the daily ramp originally attested for a device.
A later account level may lower the permitted actions further.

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

An authentication challenge suspends the account and invalidates device access independently of the action's delivery state. A retained pending receipt cannot defeat a challenge. Resolution and publication verification are separate operator actions. An explicit creator rehearsal may complete a held YouTube or TikTok upload with a fresh reading from its unexpired device lease. Recheck the original pending action and current account without charging another reservation.

```quint
pure def holdAccount(challenge: bool, alreadyHeld: bool): bool =
  challenge or alreadyHeld

pure def lawNoResolutionWithoutChallenge(challenge: bool): bool =
  not(challenge) implies not(holdAccount(challenge, false))
```

## Story: Measure acquisition and guard paid distribution

> As a growth lead, I want spend and outcomes attributed to their source,
> with uncapped, ambiguous and unsafe buys refused.

### F59 counts outstanding reservations toward positive spend caps

Before reserving a paid placement or paid submission, read the product's
messaging accounts again. A suspended line or one awaiting human takeover
pauses paid intake across that product, including when the selected ad
account is healthy. Check the selected account independently. Resolving
one line does not clear another line's hold. A restriction on another
product does not propagate through the paid intake queue.

An ad buy is a paid action on an armed product with no emergency pause.
Each audience report uses its own campaign and channel set. Count open
reservations in its exposure and display measured spend as unknown until
all its confirmed paid placements report spend.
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
per recipient, first-party subject or unidentified converting publication,
excluding fully refunded sales.

Use the latest provider spend in the report when present. Charge at least
the authorized amount to the cap, even if the ad underspends. Record new
cumulative observations only for confirmed actions, strictly in time order.
Keep observed zero separate from a missing count.

Apply the same rules to the whole product and independently to each channel.
Count each recipient of verified, confirmed direct outreach once. Exclude
outbound replies and threads with a matched hard bounce. Count each matched
human message, each distinct responder and each distinct positive responder
separately. A human refusal counts as a response. Automated notices and
manual opt-outs earn no response credit.

Keep unmatched messages and messages awaiting review separate. They cannot
establish a response or a bounce. Withhold both response and positive rates
when the cohort has no eligible recipients or any ambiguous replies. Show
which condition applies. Zero is a measured rate only with a nonempty,
uncontested cohort.

Report lifetime measured spend only when at least one paid placement is
confirmed and every such placement has a provider measurement. Use the latest
cumulative amount per placement, including a reported zero. Otherwise show
unknown. Keep reservations and uncertain attempts out of measured spend.

Budget exposure includes outstanding reservations and uncertain attempts
once, plus the greater of authorized and observed cost for each confirmed
placement. Keep lifetime exposure separate from current UTC day and month
cap usage. Mark active attempts as in progress until reconciliation is
available. Preserve legacy ledger totals and raw ratios for compatibility.
Use only measured amounts and reportable rates for dashboard results.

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

### Do not use internal work to justify more spending

Only a confirmed message, reply, comment, post, submission or ad can
support a conversion. Ignore any legacy conversions attached to research,
generation, edits, archives or record keeping when computing campaign
health. Approving or reserving a live paid placement requires its verified
distribution plan. A hand-entered draft cannot bypass that review.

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

The newswire account supports research or a priced submission. A live
release requires a positive USD quote and the same verified distribution
plan at approval and reservation, including handoff. Classify legacy
newswire activity other than research as paid even when the amount was
zero or missing. Hold unverified placements in the agenda. A local
exercise cannot authorize a live submission.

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

A reviewer must check both provider order history and billing before
cancelling a Reserved or Uncertain paid placement. Require two distinct
unused SHA-256 digests of independent artifacts, a named reviewer and
explicit evidence that the exact reservation was never submitted and
never billed. Match the product, packet, sender account, phase and
reservation time. The UTC check must cover the latest attempt, including
any expired lease or intervening uncertainty. Reject conflicting receipt,
submission or measurement evidence. Missing evidence keeps the account,
quote and budget on hold.

Claim the evidence once across products and paid statement imports in the
same transaction as cancellation. Store digests of the reviewer and note
alongside the reviewed facts. This is operator attestation. It does not
prove a provider independently verified the absence. A locally simulated
browser rejection from its own execution can end its own attempt without
operator review. Drafts and approvals that never reserved remain discardable.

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

### Review a preregistered growth experiment

Commit one immutable, reviewed control and variant before the first UTC
day of measurement. Bind the product, channel, assignment method,
eligible population, exclusions, primary conversion, minimum meaningful
lift, guardrail, cost ceiling and sample required in each arm. Compare
distinct eligible units using a single paired cumulative export. Require
an attestation of the exact aggregate evidence. Duplicate imports add no
units. Corrections name the current export and preserve every revision.

Stop on a measured guardrail or cost breach, even before the flight ends.
Hold when the final UTC day has not fully elapsed, the final export or
a required measure is missing, the scope changed or either sample falls
short. Descriptive comparisons cannot establish incrementality. Randomized
estimates need assignment audit evidence. Use the independent binomial
Wilson and Newcombe 95% intervals at the fixed horizon. Compare the lower
and upper limits, rounded outward in basis points, with the registered
minimum lift. Missing cohort measures and undefined rates stay unknown.
No experiment authorizes delivery or spending.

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

Import only a reviewed batch from first-party product, billing, sales,
hiring or finance records. Bind each immutable event reference and proof
to one exact confirmed action across the workspace. Hold the whole batch on
conflicts, stale previews or mismatched evidence. Count identical replays
once. Record UTC occurrence times, positive USD cents for financial events
and cumulative refunds within the original sale. Credit each recipient once across periods, excluding fully refunded sales.
For public work, accept only a product-specific opaque digest of a stable
first-party subject ID. Bind it to the product again locally. Never use an
email, profile or device identifier. A public retained or referral event
may carry this subject only with explicit permission to measure returns.
Record that assertion and its proof with the review. Such events do not
grant outreach permission or add an acquisition. Where no first-party subject was
observed, count a converting publication once. Show that fallback count
separately and withhold cost per identified customer. Never add a fallback
credit to an already identified acquisition. Report overall spend from
actual observations. Do not allocate lifetime costs to a calendar period
without evidence for that period. Detect reuse of an explicit proof digest
across imports and manual claims. Keep
commitments separate from cash received. Treat attribution as descriptive.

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

Use the earliest dated, identified, reviewed first-party signup per
product and identity namespace, before filtering the report. A public
subject and an opted-in recipient are distinct units. Never join by a
publication, view, device, alias or time alone. Exclude ambiguous signup
ties between channels or campaigns, anonymous outcomes, manual events,
erased actions, invalid evidence, revoked tracking and out-of-scope
audiences. A direct recipient requires an exact measurement binding when
the event occurred. Its observation window must fit the authorization.
Honor later suppression or revocation. A public return or referral needs
the separately reviewed first-party subject consent.

Group registrations by UTC week or month, original campaign, signup
channel and identity namespace. Count each later signal only within that
campaign. Measure a return on elapsed day 7, 30 or 90, from the start
of that day through the instant before the next. Count unique activations,
referrers, paying customers and repeat buyers strictly after registration
through the same exclusive end. Exclude unsettled windows from rates.
Count purchases in USD after reviewed same-action credits by the window
end. Require two distinct positive purchase times for a repeat buyer.
Report later observed credits separately. Repeated purchases are evidence
of further sales, without establishing an upgrade or recurring revenue.
An absence means that the original campaign has no qualifying event in
the covered interval. It makes no claim about activity in other campaigns.

A reviewer can attest a complete product or billing export for one
closed interval of one to 366 UTC days. The exact preview binds the
product, evidence, eligible registrations, source, interval and proof.
A conflicting or incomplete review cannot certify coverage. A late
in-range event, backfilled signup or loss of authorization invalidates
affected coverage. Do not stitch partial exports or extend a review
to an unobserved day. A complete interval must include registration
and the whole window. Billing rates require both sources.

Separate pending, still open, unauthorized and mature samples. Missing
evidence cannot establish inactivity. Distinguish observed positives,
covered absence and unknowns. Withhold rates without a nonempty fully
covered mature sample. Compare only against an explicit operator goal
and minimum sample. Offer aggregate measurement or product decisions,
never personal recommendations, automated contact or causal claims.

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

Use operator-reviewed dashboard rows for a confirmed distribution ad in
one product. Bind one external run, individual ad, approval fingerprint
and confirmation receipt. Require one row per placement, fresh dated USD
totals from the approved launch, explicit additional costs and the correct
click definition. Hold the batch on missing evidence, duplicate claims,
conflicting bindings, inconsistent periods or falling cumulative values.
Commit the exact preview atomically through performance history. An exact
review replay spends nothing. Record actual overspend and recommend a
manual stop without releasing a hold, changing the budget or operating an
external account. Clicks per impression may exceed one and cannot stand
in for visits, replies, conversions or acquired customers.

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

A confirmed distribution ad in the browser lab has a synthetic estimate
and a simulated receipt. Preserve that estimate for comparison. It cannot
supply measured cost, impressions, clicks or coverage. Retain the full
approved placement exposure until a statement establishes a higher cost.
The first reviewed statement records its entire cumulative amount. Later
statements add only the increase. Never blend a synthetic estimate into
statement history or treat it as a limit on the first observation.

For earlier ledgers, separate a legacy estimate only in simulation, for
the exact distribution ad and matching browser receipt, with a confirmed
full-budget result and a matching final provider-outcome audit entry at
confirmation. This read leaves prior records and history untouched.
Keep ambiguous or manually measured history on hold for reconciliation.

Use ad-results for all live distribution ads, browser rehearsals and ads
with an existing reviewed binding. A manual observation may still exercise
a separately reconciled simulation without a browser estimate or reviewed
history. Label it unbound and refuse any overlapping dashboard import.
Verify the statement, exact confirmation and measurement together before
writing the performance record. An identical replay changes nothing.

For a distribution ad, count impressions, clicks and cost from a performance
reading only when the latest cumulative reading matches an exact reviewed
statement. Independently reviewed invoices can establish cost alone. Show the observation and its source in the individual placement
history for reconciliation. Exclude unbound observations from reporting,
creative comparisons and campaign decisions. Keep the higher of the
authorization and any observed cost for risk assessment. Show the number
of missing paid reports by channel so partial delivery is visible.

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

### Bind a distribution ad receipt across the workspace at confirmation

Reserve one channel and receipt digest for the exact product, ad action
and approval fingerprint before a distribution ad becomes confirmed.
Commit the binding and confirmation in the same ledger transaction,
including browser receipts, manual reconciliation and recovery from
uncertainty. A conflict preserves the outstanding attempt, exposure and
prior attribution. No cancellation or failed transition can take a receipt.
Reuse the same channel and receipt key for reviewed statements. A separate
proof, account, ad ID or run cannot transfer ownership. Keep the existing
product-level duplicate check for every action and keep different channels
independent.

For older placements, honor existing confirmations and statement claims
before accepting another receipt. For an unindexed historical statement
use the confirmed placement only if its ownership is unique. Hold an
ambiguous historical receipt for reconciliation without modifying prior
history. Never show another product's receipt or operator in a refusal.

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

Use `paid-close` on confirmed distribution ads and PR Newswire purchases.
Keep both the order receipt and the approval fingerprint bound to the
original product, account and plan. For a wire also bind the exact quote.
Show the provider receipt and quote only as digests. Reject conflicting
ownership, erased actions and raw credentials. Confirming a wire binds
its receipt across the workspace, including earlier confirmed orders.
Keep ad dashboard statements separate from invoices.

An observed ad stop records the provider's actual UTC stop time and a
distinct receipt for that check. Require coverage through the latest
known delivery. A planned end, a pause, an invoice or an issued stop
request alone cannot prove delivery stopped. Reopen the check if newer
evidence shows later delivery or increased spend, impressions or clicks.
Use the verified stop for the final coverage check, early or late. A late
stop extends the evidence needed, never the authorization to deliver.
After a discrepancy require coverage through the latest known delivery,
stop or scheduled end, whichever is later. A billing or reporting period
alone proves no activity. Record an exact last delivery only when known.
Hold a delivery time outside the covered period or before prior evidence.
Continue to surface missing coverage and billing.

Review cumulative all-in USD invoices in integer cents. Preserve a late
bill or overrun even after the scheduled end or a previous final invoice.
Use the end of billing coverage separately from actual delivery and the
later time it was checked. Never infer a lower cumulative cost,
reduce the approved exposure or release a reservation. An invoice ID can
belong to only one order. Require a positive billed amount for a wire.
Count wire costs toward measurement only from a reviewed invoice. Exclude
unbound history and synthetic estimates. A wire invoice supplies no click
or impression counts. For ads retain exactly the reviewed dashboard data
for performance. A reviewed invoice also measures cost on its own. Use
the greater of the reviewed invoice and bound statement once for measured
spend. Flag discrepancies. Include unbound costs only for risk.

Count the original authorization toward the UTC day and month of
reservation. For each cumulative update book only a new excess above the
authorization and all previous costs to the day and month when it enters
the ledger. A late or backdated report cannot evade the current cap.
Keep legacy exposure with its original reservation when the ledger lacks
an exact booking date. Do not charge the same overrun twice.

Bind each update to a fresh preview and a named reviewer in an active
workspace. Claim each proof digest once across payments, cancellations
and ad imports. Exact replay does no work. A freeze retains inspection
and disables commits. These are local operator records. Only the provider
can stop delivery or establish the actual bill.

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

Review one existing campaign at a time. Keep every decision read-only.
Use its approved audience, supported ad channels and consistent acquisition
goal. Only an identified first-party signup, activation or net sale backed
by a reviewed event counts toward that goal. Attribute a subject once to
its earliest independently reviewed acquisition channel and campaign in
the product. Determine evidence validity before assigning credit or
netting refunds. A disputed refund holds the affected buyer across
channels. Hold tied attribution across channels or campaigns. A conversion
cannot predate launch or fall in a reviewed interval with no impressions.
Exclude anonymous, manual, immature and fully refunded results. Use a
fourteen-day maturity window for provider stops and for credited outcomes.

Require a complete reviewed ad statement, a verified stop and a matching
final bill covering delivery. Exclude estimates. Keep unknown cost,
delivery and dependent results unknown. Flag contradictory evidence,
zero cost or delivery, changed accounts and changed product briefs.
Check the same daily account capacity and pending reservations across
all product campaigns as a fresh distribution preview.
A registered experiment stop or unresolved sample on the same campaign
and channel blocks that trial. Historical attribution does not establish
incremental lift.

Apply F59 campaign health, billing, queue and pause controls. Count STOP
against distinct delivered direct recipients, never impressions. A
campaign without direct deliveries has no measured STOP rate. Preserve
the F59 halt and Wilson sample rules. For additional spend review, hold
at the source allocator's stricter three percent STOP threshold. Require
the policy minimum CPA sample in reviewed impressions per ad channel.
Round observed unit cost and displayed risk upward. Use the policy target
as the trial ceiling and distinguish a breach of the hard CPA limit.

Deduct UTC daily and monthly charges including holds, then pending draft
and approval ceilings across the product. Each campaign review is a
separate scenario sharing that headroom. Without recorded allocation
weights, start from zero incremental spend. Reserve at least thirty
percent. Divide the remaining allowance equally among configured paid
channels and apply the F59 step bound from zero. Round dollar amounts
down to whole USD cents. Limit each proposal by the per-task cap and its
largest verified placement. Leave every held portion, provider minimum
shortfall and rounding remainder unassigned. A proposal needs a new
distribution review and conveys no spending authority.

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

For an approved placement that is due on a device, inspect its own
unexpired lease, inventory binding, peer holds and shared UTC warm-up
quota in the read-only agenda. Flag missing or expired leases. A current
lease permits only a reminder to collect fresh telemetry from the holder.
Never infer that a device is online, acquire a lease, disclose a credential
or consume a device action during inspection. Reservation still checks the
actual inventory key, worker, token and fresh safety reading. Leave a
scheduled placement scheduled until due and preserve higher-priority holds.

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

For pending distribution actions, repeat the same read-only evidence,
account, budget, creative, timing and authority checks used by approval
and reservation. Compare the complete approved packet to the newly
prepared one. An expired flight, quote or publication window stays blocked,
even with prior approval. Any changed or unverified plan stays on hold.
Do not expose audience, copy, authority or financial details in the agenda.
Point to the private distribution report for the exact action.

For a paid ad, provide a read-only checklist with the creative, audience
limits, destination, currency, full payable ceiling, approval and flight.
Require the operator to check the provider preview, delivery stop and
charges independently. A local check, elapsed deadline, confirmation or
billing statement cannot verify provider-side settings or a stop. These
checks neither reserve nor operate an account.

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

### Keep paid placement stops and coverage gaps visible

Use the greatest observation timestamp per action, independent of storage
order. Surface a paid spend stop as a safety item and missing evidence as
a receipt item, even during a product pause or workspace freeze. Ask for
a fresh dashboard check after a full day of uncovered delivery. At the end
of the flight require a final cumulative statement. These are read-only
reminders. Neither preview nor a stop notice changes a provider account.
Keep reviewed imports disabled during a freeze and retain the higher
totals when a provider revises a cumulative statement downward.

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

## Story: Enrich a selected professional through Apollo

> As a researcher, I want to search for candidates first, then reserve
> credits for a single reviewed, relevant work profile.

### Search cannot grant permission or consume an enrichment reservation

Use bodyless POST requests for People Search and People Enrichment.
Search criteria must be non-personal business terms. Never enter a person’s
name, contact details, credentials or URLs. Text validation cannot reliably
identify a name in a free-form field. Use bare company domains only in
the domain filter. Repeat each array key with [] in the query. Reject
unknown fields, duplicate values, repeated scalar keys, malformed or
sensitive-looking terms and queries exceeding 4,096 encoded bytes. Match
only the exact provider ID from the reviewed search selection. Send it
with reveal_personal_emails, reveal_phone_number, run_waterfall_email and
run_waterfall_phone all explicitly false. Keep the live key in the
x-api-key header. Redact request URLs from logs. The loopback service
uses synthetic records without credentials or real credit consumption.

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

### Recheck the selected employer and retire stale enrichment

Apply the current brief exclusions, contact suppression and age rules to
searches, reservations, cached profiles and provider responses. A match
must still belong to the reviewed selection and company, agree with any
observed domain and satisfy the requested domain filter. A new employer
invalidates the old profile. Hold uncertain or mismatched charges until
reconciled. Remove search records after one day, profiles after thirty
days and blocked records on review, erasure, advancement or reopening.
Keep the credit fingerprint and accounting evidence without retaining
the provider ID after retirement.

```quint
pure def apolloEmployer(selected: str, observed: str, expectedDomain: str, actualDomain: str, inScope: bool): bool =
  inScope and selected != "" and selected == observed and (expectedDomain == "" or expectedDomain == actualDomain)

pure def lawApolloRejectsEmployerChange(selected: str, observed: str, expectedDomain: str, actualDomain: str): bool =
  (selected != observed or (expectedDomain != "" and expectedDomain != actualDomain))
    implies not(apolloEmployer(selected, observed, expectedDomain, actualDomain, true))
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

For one product, report each stored opportunity once, including open work
with qualification gaps, completed goals and losses. Recheck readiness
as of the workspace clock. Use the adapter's final stage for custom goals.
Show a simulation flag and aggregate figures only. Keep the fixed research
and lost labels. Identify adapter-defined stages by their one-based positions.
Never copy identifiers, free text or evidence.

Select an exact opportunity campaign, unassigned opportunities or all of
them. Optional inclusive UTC dates select the first recorded research
revision. Require real, ordered dates starting no later than today.
Report how many matching records lack an opening date when filtering.
Show subsequent progress through the present for this cohort.
The private dashboard shows current stage counts and reach for the full
pipeline. Include each denominator and label incomplete histories. Omit
this section when there are no opportunities.

Count current stages even without history. For reach, use all selected
opportunities with an ordered, contiguous history from research through
the current revision. Count each observed stage once per eligible opportunity.
Give both counts and basis points, withholding the rate for an empty base.
Never infer skipped steps. A review in place preserves entry time. Measure
open age and elapsed time to the next distinct stage from ledger timestamps.
Report losses at the stage they left. Aggregate explicit dates on open work
by kind and UTC day relative to today, including the next seven days.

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

Report evidenced product and compute wins separately from linked sales
net of refunds. Separate fundraising commitments from funds received.
Only count a monetary event on a confirmed, reviewed, unerased action
bound to a stored revision of the selected opportunity. Keep first-party
imports separate from manual records and apply refunds to the original
sale's group. Never add closing milestones to events or infer cash from a
commitment. Without evidence leave amounts unknown. Do not value hiring
or custom outcomes and never estimate open pipeline value.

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

For a private fundraise, bind the round to the current brief revision and
goal. Select the sectors or geographies from its markets. Review up to 20
distinct funds with one to four exact first-party HTTPS URLs each. Require
the fund name on each page and complete, visible mandate statements for a
matching sector, geography, stage and inclusive initial check range in
whole USD. Compare the intended check with that range and the round target.
Never infer fit from a fund name, historical deal, percentage or unrelated
number. Require the latest capture to be usable and less than 30 days old
by default, with an age limit of at most 90 days. Supplied documents count
only during simulation. Other current pages on the same host can flag
conflicts and exclusions only. Inspect at most 100 pages in total.

Hold exclusions, conflicting evidence, refresh failures and incomplete
reviews. Apply the existing fit score to supported dimensions and distinct
mandate URLs. A score cannot override a hold. An omitted contact
leaves a research candidate only. For a supplied contact recheck investor
identity, introduction, restrictions, permission and outstanding actions.
Hold unresolved qualifications or a history with only closed deals. Keep contact
details private. Offer dated, unconfirmed findings for human qualification.
Never create an opportunity, grant permission, contact a person, recommend
an investment or count a commitment from this review.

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

## Story: Produce and track marketing videos

> As a creative lead, I want editable video variants, proof of rights and
> per-publication measurements that let me compare hooks and outcomes.

### Tie every measurement to one confirmed publication and creative

Keep cumulative video snapshots in time order. Count the latest snapshot
per publication once. Completions cannot exceed starts. Never infer
engagement, conversion or watch time from a missing measure. Store the
creative fingerprint with the approval so edits need a new review.

Only a confirmed post or advertisement may advance a creative to published
or measured. Wire submissions and edits do not prove distribution of a
video. Keep verified Page Reel starts, including zero, out of the missing
measurements queue. For a human-attested release, say who verified it and
how without exposing identity or suggesting automatic provider validation.
Keep the provider's play signal separate from other measurements.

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

Accept one to twenty-five different confirmed video posts from a single
campaign, product, publisher account and channel per lifetime export.
Each supplied platform ID must resolve to its reviewed receipt, action
fingerprint and approved video digest. Bind each post to one owner and
each source proof to one import. Recheck the exact preview, publisher,
product state, UTC date and latest observations in one transaction before
a named reviewer commits. Keep the source digest and aggregate readings,
never the source file, viewer data or raw provider identifiers in the import.

Use UTC milliseconds, at or after verification, strictly later than the
previous observation and no later than now. Only map unambiguous fields
and one unit of total watch time. Round totals to whole seconds. Count
independent impressions and interaction totals without inventing views.
Keep Page Reel plays separate. Require explicit views for playback data
and positive views for average percentage viewed. Preserve repeat viewing
above one hundred percent. Never infer completions from a percentage.
Compare an original against alternate cuts only with complete matched
completion counts under the existing creative comparison rule.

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

List only verified provider publications as eligible Page Reel targets.
Use the video ID bound to the exact verified receipt. Never derive a
publication ID by dropping arbitrary receipt text. Refuse preview and
commit explicitly for a locally attested Page Reel. No row in that batch
may acquire a claim or write a measurement. Keep local verification distinct
in creative reporting. This rule grants no conversion to a provider receipt.

```quint
pure def pageReelInsightImport(providerConfirmed: bool, locallyAttested: bool): bool =
  providerConfirmed and not(locallyAttested)

pure def lawPageReelLocalProofCannotImport(providerConfirmed: bool, locallyAttested: bool): bool =
  not(pageReelInsightImport(providerConfirmed, true)) and
  not(pageReelInsightImport(false, locallyAttested)) and pageReelInsightImport(true, false)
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

### Review sourced script excerpts before creating editable cuts

Use one ready creative deliverable from the current product plan. Recheck
its prerequisites and public evidence each time. Select complete original
lines or sentences. Use the product name for branding and questions or
invitations for creative copy. Each factual statement must also match a
cited fact on the product host. Require citations from the last thirty UTC
days. Stop on private material, a declined task or a pause. Show gaps,
script lines, timed captions and the provenance of each cut to the reviewer.

Preview one to twelve distinct hooks. Bind the preview to the workspace
mode, product, brief revision, task, sources, choices, gaps, UTC day and
exact projects and captions. Only a named reviewer returning that preview
can create files in a fresh local directory. Keep rendering, rights checks,
asset approval, spending and publication separate.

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

Plan one to eight ordered local H.264 MP4, PNG or JPEG shots. Confirm
rights to each original and check any supplied SHA-256 against the exact
bytes used. A trim must fit its clip. Hold stills without trimming them.
Contain the shot or crop it to cover the frame. Cut or overlap adjacent
shots by at most half a second. Keep part of each shot outside the fades.
The first shot starts without a transition. Count each overlap once.

Use bounded local copies and fixed editing operations. Write a new private
file only after verifying one silent H.264 stream at 30 frames per second
with the planned dimensions, frame count and whole-second duration.
Return the media reference and ordered digests and timings for review.
Adding sound, reviewing the final asset and releasing it are separate steps.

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

Preview a local captioned cut from operator copy or one sourced script.
For a sourced script, apply the same current plan, first-party citations
and excerpt checks as a video brief. Show the exact editable project,
captions and composition timing. Hash each original shot, WAV and optional
generated score. Require rights and bounded timing. The silent reel must
cover exactly the edit. Every audio excerpt must fit. A preview writes
neither files nor ledger records.

Bind the preview to the workspace mode, product revision, UTC day, new
asset ID, destination, project, captions, timing and source digests.
Only a named reviewer returning that exact preview may render. Use the
checked shot bytes and trimmed PCM excerpts. Keep relative media references,
a private manifest and a new directory. At registration, recheck activity,
current evidence, frame timing and the final MP4 digest. Bind the manifest
to that asset in the ledger. Leave safety and QA unapproved. Production
never authorizes spending, scheduling or publication.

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

Near the top of the campaign dashboard, show the most recent dated video
measurement per channel in campaign order. Include only confirmed video
publications with at least one measured counter, observed between confirmation
and the snapshot. For tied observations use the last in ledger order. Keep
unknown counters distinct from measured zero. Label platform definitions,
including media views across posts on X. Never pool or rank views between
channels. Show delivery impressions separately in channel performance and
never substitute them for missing video views. Facebook Page Reel starts
exclude replays. Keep these lifetime starts distinct from video views.

```quint
pure def videoHighlight(confirmed: bool, video: bool, measured: bool, verifiedAt: int, observed: int, asOf: int, previous: int): bool =
  confirmed and video and measured and verifiedAt > 0 and observed >= verifiedAt and observed <= asOf and observed >= previous

pure def lawVideoHighlightNeedsObservation(confirmed: bool, video: bool, measured: bool, verifiedAt: int, observed: int, asOf: int, previous: int): bool =
  videoHighlight(confirmed, video, measured, verifiedAt, observed, asOf, previous) implies
    (confirmed and video and measured and observed >= verifiedAt and observed <= asOf and observed >= previous)
```

## Story: Publish reviewed social content and reconcile delivery

> As a social account owner, I want to publish reviewed assets at the
> scheduled time using an authorized provider and track the returned post.

### A schedule never grants approval

Release requires an approved packet for this account and channel, an
explicitly selected transport, a due date in the past or present, and a
healthy session. A draft, processing status or upload is not a published
post. Record unconfirmed outcomes for reconciliation without a second send.
Verify a managed rehearsal against its original service instance. Use the
provider clock for simulated publication checks and the workspace clock for
scheduling and measurement. Preserve unlisted visibility and never convert a
private upload to public through a rehearsal command.

```quint
pure def publishable(approved: bool, authorized: bool, healthy: bool, due: int, now: int, paused: bool): bool =
  approved and authorized and healthy and due >= 0 and due <= now and not(paused)

pure def lawFuturePostCannotPublish(due: int, now: int): bool =
  (due > now) implies not(publishable(true, true, true, due, now, false))
```

### Respect the member's control of professional posts

An automated release cannot publish a member's LinkedIn post. In a
live workspace only the authenticated author may share the exact public
copy immediately after previewing it and actively confirming the share.
No scheduled or agentic posting on this route. Live proofs retain only a
local digest. No enrichment or activity tracking with member API data.
A Threads container or pending processing state is not a published post.
Verify the exact account, copy, media ID and publication time before
confirming. Keep unknown counts unknown.

```quint
pure def memberRelease(simulated: bool, professional: bool, scheduled: bool, interactive: bool, exact: bool): bool =
  exact and (simulated or not(professional) or (interactive and not(scheduled)))

pure def lawProtectProfessionalMember(scheduled: bool, exact: bool): bool =
  not(memberRelease(false, true, scheduled, false, exact))
```

### Choose one original image Pin

Each Pin needs the owner's individual approval, including scheduled Pins.
Bind one fresh, owner-created image and its rights, verified SHA-256,
account, public board, title, accessible alternative text, description
and the product's exact HTTPS page. Use only a user-authorized app with
Standard access for live publication. Confirm the authenticated account,
board ownership, public visibility and absence of an ad-only restriction.
Recheck the approved image and send a single standard JPEG or PNG Pin.

A write acknowledgement alone cannot confirm publication. Read back
the same Pin with its authenticated owner, board, image type, submission
time, title, description, alternative text and link. Never retry a lost
or conflicting result. Keep only a local commitment for a live receipt.
A later check requires the owner to supply the matching Pin ID and reads
the current data again. Count only observed lifetime comments. Leave
views, likes and shares unknown.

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

A release can contain one cut of a video plus distinct accompanying copy
for selected social channels. Each platform has one post and a reviewed
account. Verify the current file digest, intended audience, timing, source,
disclosures and rights for each destination. Prepare the drafts together
only when the preview still matches, with no payment, approval or publication.
A report may refresh selected receipts. Verify each fingerprint, leave
unavailable values unknown and never publish from the measurement path.

```quint
pure def releaseReady(posts: int, channels: int, captions: int, videos: int, reviewed: bool, exact: bool): bool =
  posts > 0 and posts <= 9 and posts == channels and posts == captions and videos > 0 and videos <= posts and reviewed and exact

pure def lawNoUnreviewedRelease(posts: int, channels: int, captions: int, videos: int, exact: bool): bool =
  not(releaseReady(posts, channels, captions, videos, false, exact))

pure def lawNoDuplicateDestination(posts: int, channels: int, captions: int, videos: int): bool =
  (channels != posts) implies not(releaseReady(posts, channels, captions, videos, true, true))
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

### Triage owner exports without dispatching a response

An operator may review up to 25 permitted public comments per export
for one exact post on X, Facebook, TikTok, Threads, LinkedIn, Pinterest,
Bluesky or Mastodon. Require the original product, channel, campaign,
fingerprint, registered owner and confirmed provider receipt. Keep
Instagram and YouTube on their native comment path. A manual assertion,
pending upload or human media attestation cannot substitute for publication
proof. Label simulated service receipts and operator evidence separately.

Reduce public identifiers to digests before import. Classify incoming text
in memory and retain only scoped references, classification, revision,
dates and evidence. Use the native inbox refusal rules. Honor STOP and
other refusals even on an older revision. Suppress the author and verified
aliases and never infer contact permission from interest. A link requires
independently reviewed evidence and an existing contact with that route.
While paused or held allow refusals, suppression links and erasure.

An exact replay cannot change the ledger twice. Quarantine conflicting
identities and competing observations. Preserve earlier resolution evidence
when a later edit arrives. A reviewer may dismiss a conflict, never report
a new reply against it. Only a matching current item can receive a single
reviewed response reference. Require a fresh preview for each write against
the ledger and UTC review day, a reviewer and independent evidence. Erase
all rows and links for a forgotten author, retain suppression and digest
tombstones and withhold reimports. Show at most 25 items at a time. These
observations cannot create a contact, grant consent, publish, initiate a
message, establish provider delivery or change platform or campaign counts.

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

An X video is a single original, reviewed MP4 with rights evidence for a public post. Its file digest, caption, connected owner and destination are part of the approved packet. Live release also needs a user grant and an explicit X video publishing opt-in. Check the public account before upload and again after processing. Only a matching processed upload may be attached once. Keep the media key with its candidate post ID until a fresh read matches the exact author, caption, creation window and sole video attachment. An upload, failed processing or missing acknowledgement is never a confirmed post. Recovery reads status or verifies a known post only. For an upload with no creation attempt, the owner checks the original packet and timeline before separate manual handling. An uncertain creation must be reconciled before any further action. Report public media views for that video across X separately from post impressions, retaining unknown counts as missing.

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

The optional providerStage is upload, publishing or candidate. Publishing records intent immediately before the request because a crash can prevent knowing whether it reached the provider. Pending media or containers never count as posts. Store acknowledged X post and Instagram media identifiers before readback. Verify the reviewed account, caption, time window, audience and video identity against the original approval. An operator recovering an unacknowledged publication supplies the action ID, unchanged fingerprint, provider post ID and reviewer. A known candidate ID or attempted X attachment key cannot be substituted. Reject duplicate X post attribution across plain and structured receipts. An owner who independently re-uploaded a file after an upload-only hold must attest to the approved assetHash if the returned X media key differs. Persist mediaAttestation with the reviewer, assetHash and time and report the source as human-attested. The same explicit check can upgrade an older manually recorded X post ID. Never treat an operator's statement as provider proof of transcoded bytes.

Settle an unresolved receipt only after an exact provider readback.
Require the creator upload checkpoint for YouTube or TikTok, the checked
member post, Pin or Threads publication, the reviewed original X video,
the verified Reel or an Instagram photo with its returned media ID in
the candidate checkpoint. An account and post ID with counters alone
cannot establish that the provider published the approved copy. An
explicit legacy X video check may still bind the attachment and record
a human attestation without rewriting the original source.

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

Checkpoint the TikTok inbox publish ID before sending any bytes and the
YouTube video ID before reading the video. Commit the receipt, stage and
original rehearsal source together. Bind them to the reviewed request,
including the product, action, account, destination, disclosures, media
digest, reviewer and original reservation and submission times. Never
retain a resumable session URL, upload token or media bytes. Refresh the
private rehearsal snapshot when TikTok accepts the bytes. A late response
can preserve progress for the original attempt without authorizing a write.

Keep these identifiers through expiry and an operator's uncertain decision.
Only the executing holder or independent provider verification of the exact
receipt may confirm these provider posts. A reviewer cannot supply a bare
ID or an unverified statement as proof. Recovery only reads, never uploads.
An explicit local creator action remains separate. Use the provider clock
for publication times, allowing one minute of skew in either direction.
Waiting for a creator or processing does not expire the receipt.

For YouTube, even a processed upload needs an independent read of the
same video by the authenticated channel. Check the approved metadata and
publication time. Require processed status and the exact public or unlisted
visibility. Private approval never authorizes publication. For TikTok,
resolve the original inbox request to exactly one public ID and read that
video under the same creator account. An inbox notification is insufficient.
Check the provider time when returned. In rehearsal also verify the original
request and uploaded bytes by digest. A local digest does not attest to
the provider's transcoded bytes.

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

The operator selects an original MP4, usage rights, approved public caption
and authorized Facebook Page. Bind that Page, creative digest, caption,
destination and original-footage declaration to the reviewed packet. Require
explicit video QA, approval of this fingerprint, a due schedule if present,
the exact local file, an explicit delivery intent and a single reservation.
Live operation requires a Page token and separate publishing opt-in. Recheck
the Page, opt-in and current social flight before each write. The only writes
are one start, one exact binary upload and one public finish in that order.

Persist a pending receipt before each possible write and each acknowledgement
before moving on. Keep the video ID as soon as it is known. Preserve partial
evidence if a response is lost or the worker stops. An interrupted reservation
can be examined after expiry. Never retry or resume a write. Reconciliation
only reads the selected provider object. Leave a lost finish acknowledgement,
conflicting identity or human stop for operator review.

Confirm only a successful finish with a fresh independent read of the same
published video on the same Page, the exact caption, a valid creation time
and one matching lifetime Reel insight. Encoding readiness alone proves
nothing about publication. Allow one minute of clock skew and a maximum of
24 hours from submission to creation. Preserve earlier confirmation when a
later measurement is unavailable. Record blue_reels_play_count separately.
It counts lifetime plays excluding replays. Keep observed zero, leave missing
counts unknown and never convert plays to reach, generic views or impressions.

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

When a reserved Page Reel becomes uncertain, copy its exact durable checkpoint
receipt to the action before releasing the flight, including after manual
expiry or takeover. Never substitute reviewer text. A matched published
readback fixes the original video and creation time even if the finish reply
or the insight is missing. Ordinary cancellation cannot erase that evidence.
Keep the same Page, original file digest and caption from being sent again
under a different action. Reserve the video identity across provider, local
and plain Facebook receipts.

Only an operator who inspected that publication can close a lost finish.
Require the original uncertain action, approval fingerprint, checkpoint,
Page, video ID, observed creation time, explicit published attestation and
reviewer. Refuse an active claim, conflict, changed identity, challenged or
suspended account, missing readback or previous resolution. Close the dispatch
as human-confirmed with a distinct local receipt, reviewer digest and time.
Keep the original finishing checkpoint. This decision makes no provider
request and supplies neither a finish acknowledgement, a verified provider
receipt nor a play count. Only acknowledged verification can sample plays.

On an authenticated Page request, a 401, a provider authentication challenge
or denial of access to the Page or upload requires an account challenge.
A bare denial of insight permission alone leaves the metric unavailable.
Record the challenge against the current owner of the reviewed Page and
invalidate its lease independently of delivery. Keep pending evidence and
any prior confirmation or measurement. Resolve access separately before
read-only verification. Never repeat a provider write.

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

Give each request a fresh deadline through the last response byte. Allow
30 seconds live or five seconds on loopback. For the single binary upload,
add one millisecond per started 64 bytes live or 1,024 bytes on loopback,
up to the approved 16 MiB limit. Keep five seconds of the original flight
for recording the result. If no request time remains, send nothing. Never
extend the reservation, repeat a write or resume an interrupted upload.
A separate read-only recovery has its own bounded reads after the existing
recovery checks.

Compare every known identifier and caption even while the Reel processes.
A different Page, video, supplied caption or digest, changed established
publication timestamp, different rehearsal instance or mismatched insight
identity is a conflict. Keep that hold and any prior operator stop. Missing
evidence, a first timestamp outside the existing window, processing, errors
and incomplete transfer counts cannot establish an identity conflict or
a publication. Wait for a fresh exact read. Preserve earlier durable proof.

Use “same”, “different” or “missing” for each compared field. Only a local
rehearsal may substitute a matching caption digest for absent text, and
it must also provide the matching media digest. Live reads require the
exact text and no rehearsal fields. Require every reported upload and
processing phase to be complete. An absent phase is encoded as the empty
string. A reported transfer count must be unambiguous and match the
reviewed size. Pass bytes_transferred and bytes_transfered separately,
using -1 only for an absent count.
Record creation time only on an exact, explicitly published read. Neither
a waiting read nor a conflict authorizes attestation, cancellation, another
attempt, an insight request or a sample. Keep the existing confirmation,
manual resolution and reservation rules.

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

For opt-in email scoped to the exact campaign, prepare the product name,
postal address and opt-out instruction on separate lines so the reviewed
body can travel unchanged to the verified mailbox. This format grants no
release permission. Suppression, permission review, current sender checks
and the separate release decision still apply.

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

### Replace only an explicitly cancelled campaign draft that never entered delivery

A superseded campaign message may be prepared again for exactly one
recipient. Require the previous ID and exact fingerprint, a limit of one,
the same product, campaign, sender account, channel and contact, and a
current sourced template covering the selected audience. Never turn an
ordinary campaign preview into a retry. All contact, account, qualification,
pacing and approval checks still apply.

Verify the entire predecessor chain. Each action is cancelled with zero
attempts, no reservation, flight, mail handoff or provider receipt, and an
intact packet. Its append-only history must show only a draft, optional
approval, cancellation and completed cancellation with reviewer evidence.
Any other action for this contact in this campaign blocks replacement.
Keep the prior actions unchanged. Bind the new ID and fingerprint to the
predecessor ID, its exact fingerprint and the cancellation event hash.
Reject an ordinary draft that tries to claim this identity. Require a fresh
preview and independent approval for each version. Approval and release
verify the source and cancellation links again. The prior approval, if any,
is never transferable.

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

A launch demonstration uses a new simulated ledger, supplied fictional
directory and company documents, local providers and fixture work reports.
A company without all required observations stays out of Apollo search.
A verified work mailbox remains research-only until the operator reviews a
separate request for exactly this address, channel and campaign. Only the
operator can approve and release the draft prepared by the assistant.
Confirming a Sent copy establishes one simulated submission. Recipient
delivery is unknown. Count the positive response, meeting and paid sale
once across repeated reads. Honor STOP on every linked route while
preserving the closed sale. Report success only after reopening the same
ledger and reconciling the campaign records. These figures demonstrate
the workflow and cannot establish real demand, revenue or permission.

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

## Story: Discover open roles on a public job board

> As a job seeker, I want to track open roles on a chosen public board
> without treating a failed or partial read as a wave of closures.

### Infer removals only after a complete observation of the same board

Only read a bounded public feed from the selected board provider. Match
published identifiers and application links. Retain explicit closures and
per-row errors separately. Compare against a snapshot of that board in
the same mode, and infer missing roles only after a clean exhaustive scan.
This action never applies to a role.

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

Keep one fixed selection per product and watch. Require explicit intent for
each live read. Commit changes by provider, board, region and posting ID only
after a complete scan of that board. A failed or partial read leaves the
previous baseline intact and holds that board for review. Repeated facts
produce no new event. Match published role, workplace, location, employment
and skill terms without inferring a person's eligibility. A current exact
selection can only propose an unqualified opportunity for human review.

A workplace filter requires one explicit workplace label or, when that
metadata is absent, a single workplace label in the location field. Use
the same exact comparison in role review. Match employment only against
the provider's stated employment type or commitment. Normalize the
spelling of on-site, full-time, part-time and intern. A title or a
substring of unrelated or negated text cannot supply these labels.

Check the product operating record, workspace lockdown, explicit
live-read intent and starting watch revision before each board and
each page, including every Lever offset. Recheck after each response
and before the atomic commit. Any intervening pause or lockdown ends
the entire attempt even when cleared before the next check. Keep the
previous watch, baseline and history unchanged. A stopped operation
is never a failed board observation. A fresh attempt can begin after
recovery. The standalone board reader has no product or saved watch.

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

For an active job brief, review one to five distinct saved watches locally.
Use only openings returned by their latest reports for the current brief.
Keep boards separate by provider, board and region. Show each unambiguous
posting once in watch report order. Withhold unsafe text and refuse personal
details, protected traits and supplied posting data as filters.

Match a requested role in the title. Look for each requested skill in the
saved description only. Quote the observed wording. For place preferences
require one exact geographic location or country label. For workplace
preferences require one explicit workplace label. A bare workplace in the
location field can supply that label when workplace metadata is absent.
Never infer geography from remote work, a board region or a description.
Show a conflicting workplace as unmet. Treat missing evidence and possible
negations as unknown. Separate title matches with gaps from suggestions.
A mention establishes neither a requirement nor a credential.

Only the applicant chooses an opening by its current digest. For a choice
with a usable description, show the saved excerpt and the watch ID and
exact posting URL for application preparation. Leave evidence, campaign
and history checks to application.
Never rank people, score suitability, fetch, save, export or contact anyone.

Use the selected watches for openings, filters, labels and order.
For each selected board check all saved watches for the same product,
brief, provider, case-insensitive board slug and region. A newer partial
reading or different set of page digests supersedes the older board
even if the newer watch is omitted or has no matching roles. Hold
conflicting latest receipt or observation times. Identical complete
page evidence can support different filters. Apply this check to watch
selection, role review and application preparation, including the
final local check. An unselected watch contributes no job suggestions
or events to the selected watch. A superseded posting is neither evidence of closure nor removal.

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

Check the product and watch exclusions against the full normalized job
description and role fields before shortening or redacting them. Only
the decision from this check survives. Never retain a raw body or quote
a withheld description in watch state, changes or proposals. A prior
reading without this check needs a refresh when exclusions apply.
Redaction cannot turn an exclusion into a match.

After checking the whole posting, extract at most 600 characters of
complete, public role sentences from one description. Skip introductory
copy, links, private or protected details, credentials, markup and
unsafe sentences. Keep safe duties and qualifications even when adjacent
paragraphs are withheld. Prefer explicit qualifications, requested
skills and possible negations. Preserve selected wording and source
order. Do not stitch fragments into a new claim. An excluded description
supplies no excerpt. A posting with no usable description supplies no
skill evidence or application text. Title, location and department
are never skill proof. Treat a possible negation as unknown even when
the same skill appears elsewhere. An applicant must quote within
one affirmative sentence and may not turn a negated phrase into a
requirement.

Keep examples introduced by abbreviations such as e.g., i.e., etc.,
vs. and incl. with the sentence that qualifies them. Treat negative contractions and phrases expressing alternatives as
uncertain evidence. Skip optional, preferred, bonus and nice-to-have lists until
a new duties or qualifications heading. A watch captured before these
checks requires a fresh observation before it can offer openings.

Apply one public HTTPS check to both the posting and the application
link before retaining or selecting an opening, reviewing it or preparing
an application. Check the decoded path for private details. Preserve
the verified provider ID and its application suffix. Permit only the
single numeric gh_jid query matched to the Greenhouse posting.
Withhold unsafe links and their posting, including from earlier event
details. Count withheld rows without retaining their contents. A withheld
link alone establishes neither closure nor removal. Preserve other
independently verified roles on an otherwise complete board.

Within one product, retain the provider, case-insensitive board, region
(default global) and provider posting ID on a watched opportunity. A new
posting URL, application URL, title or employer label cannot create a new
opportunity for that identity or move it between campaigns. For Ashby
without an explicit ID use the verified posting path's identifier. Check
existing URLs as well. Respect old opportunities without board metadata.
If matching provider and ID cannot be disambiguated, require review.

Use the role review privacy checks for applicant examples, quoted text,
topics and the opaque part of each record reference. A self-attestation
cannot make private numbers, protected traits or secrets suitable for a
draft, interview prompt or example. Keep prior application and interview
history even when checking a later research revision.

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

A job seeker selects one exact URL from a current complete watch. Match
literal excerpts of the observed posting to the applicant's own approved
experience in private brief records. Preserve direct examples, transferable
examples and missing evidence separately. A gap cannot supply a credential.
Require at least one example. Omit personal traits and contact information.
Reuse a qualification proposal without recording a stage change. Refuse a
closed, superseded, already pursued or ambiguous opening. Show the editable
draft and interview prompts locally. Export only after the same applicant
acknowledges the exact preview for this brief revision, watch capture and
evidence. Acknowledgement never applies, contacts anyone or proves submission.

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

Use only the fictional applicant and built-in Greenhouse, Lever and Ashby
boards in a fresh simulation. Match the sample posting by its watch and
URL, then select its exact current digest. Keep a single research entry.
Reopen the ledger, compare the direct and transferable examples with a
version that leaves the unsupported requirement open, and offer a practice
interview prompt. Save editable exercise inputs, the dashboard and a dated
audit. Show the draft in preview only. No applicant acknowledgement,
packet export, account, permission, contact, action or outcome is created.

```quint
pure def jobRehearsal(simulated: bool, builtIn: bool, freshBoards: int, matched: bool,
    previewOnly: bool, researchOnly: bool, activity: int): bool =
  simulated and builtIn and freshBoards == 3 and matched and previewOnly and researchOnly and activity == 0

pure def lawJobRehearsalIsPrivate(simulated: bool, builtIn: bool, freshBoards: int, matched: bool,
    previewOnly: bool, researchOnly: bool, activity: int): bool =
  jobRehearsal(simulated, builtIn, freshBoards, matched, previewOnly, researchOnly, activity) implies
    (simulated and builtIn and previewOnly and researchOnly and activity == 0)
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

Match LinkedIn person URNs, handles, prefixed handles and personal profile
URLs by the same normalized slug. Recognize country hosts and a single
level of valid URL encoding. A malformed escape or an encoded separator
cannot turn a different path into the same person. Use that identity when
checking exclusions, suppression, prior touches and account ownership.
Keep existing route hashes linked on upgrade. Require the current or
original sender key and reject conflicting owners on any recognized key.
Check the provider identity separately.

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

### Recheck each social write against the current reservation

Before each mutating social request, recheck the exact unexpired reservation, reviewed packet, product and approved creative. Confirm the canonical sender and provider ID still belong to that active account and that its health and any required device lease remain valid. Changes to the workspace stop, product or account since reservation invalidate the flight even after an immediate resume. Serialize each check with starting just that request and release the ledger lock before waiting for the response. An earlier upload can require review, but cannot confirm publication. A stop cannot retract an already issued request. Preserve read-only receipt verification and opt-out handling. A local creator's separate publish step also requires an active workspace and the original pending upload.

```quint
pure def flightReady(claim: bool, currentRevision: bool, owned: bool, healthy: bool, running: bool): bool =
  claim and currentRevision and owned and healthy and running

pure def lawStoppedFlightNeverWrites(claim: bool, currentRevision: bool, owned: bool, healthy: bool): bool =
  not(flightReady(claim, currentRevision, owned, healthy, false))
```

Retain the exact in-flight reservation until release or expiry. A provider acknowledgment is a candidate, never sufficient evidence by itself. Persist the pending identifier and provider stage with the original rehearsal source before attempting verification. These updates cannot reset the reservation clock or mask an earlier stop. A crashed attempt can be recovered with read-only verification after the holder's window ends. Keep an earlier upload distinct from a request that may have reached the publisher. Never repeat a write during recovery.

```quint
pure def recoverSocial(pending: bool, reserved: bool, untilAt: int, at: int): bool =
  pending and (not(reserved) or untilAt <= at)

pure def lawActiveSocialClaimHolds(untilAt: int, at: int): bool =
  (untilAt > at) implies not(recoverSocial(true, true, untilAt, at))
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
