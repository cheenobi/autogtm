# Gigs

A freelancer or studio finds freelance work, keeps one service catalog for every marketplace, proposes
from verified claims and counts only money received. Sending a proposal follows
[Applications and proposals](./applications.md); this spec holds what is particular to gigs. Money is in
cents and rates in basis points.

## Story: Find a gig once and score it

> As a freelancer, I want each gig stored once however many sources show it, scored with its reasons and
> with what is unknown marked unknown, so that I decide on facts.

### A gig is the same gig by link, fingerprint, or title and client

The canonical link drops tracking parameters, fragments and `www`; a marketplace job id decides first.
A gig whose link is already in the job search, queued or sent, is refused, and the refusal names the
opening's stage, since a queued opening may still be sent; one at an employer already in the job search is
added with a caution.

```quint
pure def sameGig(sameLink: bool, sameFingerprint: bool, sameTitleAndClient: bool): bool =
  sameLink or sameFingerprint or sameTitleAndClient

pure def gigOverlap(sameLinkAsApplication: bool, sameEmployerAsApplication: bool): str =
  if (sameLinkAsApplication) "refuse" else if (sameEmployerAsApplication) "caution" else "clear"

pure def lawAnAppliedLinkIsNeverAGig(sameEmployer: bool): bool = gigOverlap(true, sameEmployer) == "refuse"
```

### A score adds weighted criteria, counts the unknown as neutral and keeps red flags apart

The weights are match 30, budget 25, portfolio 15, recency 10, client 10 and repeat potential 10; the
owner may change them while they stay non-negative and add up to 100. A criterion that cannot be read
scores half its weight and is listed as unknown. Red flags (unpaid samples, off-platform payment,
unlimited revisions, unclear deliverables, outside the catalog, an unrealistic budget or deadline, a
workload conflict) never change the score; any flag puts the gig up for review. A gig is scored again
whenever the catalog, the evidence or the settings change, and when it is listed or proposed for, so its
match, service and recency are never stale.

```quint
pure def weightsValid(m: int, b: int, p: int, r: int, c: int, rp: int): bool =
  m >= 0 and b >= 0 and p >= 0 and r >= 0 and c >= 0 and rp >= 0 and m + b + p + r + c + rp == 100

pure def criterionPoints(weight: int, known: bool, shareBps: int): int =
  if (known) weight * shareBps / 10000 else weight / 2

pure def lawTheDefaultWeightsAreValid(m: int): bool = weightsValid(30, 25, 15, 10, 10, 10)

pure def lawUnknownIsNeutral(weight: int, shareBps: int): bool =
  criterionPoints(weight, false, shareBps) == weight / 2
```

### An hourly rate needs the price and the hours, and low profit is never accepted on its own

Net is the price less the platform's fee (basis points plus the last flat tier the price reaches) and
direct costs. The rate is net over every estimated hour. Without the hours the rate is unknown. Work under
the category's threshold is flagged and needs the owner's yes before a contract; a catalog package is
never judged. At the contract the rate is judged again on the agreed amount, and the owner's yes holds
for the amount it was given at or more: a lower contract asks again. The yes is given at the amount the
owner names, or else at the gig's budget; with neither it is refused, and a yes with no amount covers no
contract.

```quint
pure def platformFee(priceCents: int, feeBps: int, flatCents: int): int = (priceCents * feeBps + 5000) / 10000 + flatCents

pure def netHourly(netCents: int, hours: int): int = if (hours > 0) netCents / hours else -1

pure def lowProfit(catalogPackage: bool, hours: int, netCents: int, thresholdCents: int): bool =
  not(catalogPackage) and hours > 0 and thresholdCents > 0 and netHourly(netCents, hours) < thresholdCents

pure def contractAllowed(confirmed: bool, low: bool, ownerAccepted: bool): bool = confirmed and (not(low) or ownerAccepted)

pure def acceptedAmount(namedCents: int, budgetCents: int): int = if (namedCents >= 0) namedCents else budgetCents

pure def acceptanceCovers(accepted: bool, acceptedCents: int, contractCents: int): bool =
  accepted and acceptedCents >= 0 and contractCents >= acceptedCents

pure def lawAYesWithoutAnAmountCoversNothing(contractCents: int): bool = not(acceptanceCovers(true, -1, contractCents))

pure def lawALowerContractIsAskedAgain(acceptedCents: int, contractCents: int): bool =
  contractCents < acceptedCents implies not(contractAllowed(true, true, acceptanceCovers(true, acceptedCents, contractCents)))

pure def lawLowProfitNeedsTheOwner(confirmed: bool): bool = not(contractAllowed(confirmed, true, false))

pure def lawUnknownHoursAreNeverLowProfit(catalogPackage: bool, netCents: int, thresholdCents: int): bool =
  not(lowProfit(catalogPackage, 0, netCents, thresholdCents))
```

## Story: Say only what the claims library holds

> As a freelancer, I want listings, profiles and proposals to say only what my claims library holds, each
> claim with its source and engagement type, so that nothing is invented and a past employer never reads
> as a client.

### The library takes a claim only with a source and an engagement type

The engagement is in house, contract, part time, freelance, before the studio, for a studio client, own
work, mixed or general. A claim without a source, or one that loses its engagement, is refused.

```quint
pure def claimAccepted(hasSource: bool, keepsEngagement: bool): bool = hasSource and keepsEngagement
```

### A sentence that states past work or credentials must be a claim the library holds

A sentence needs a claim when it asserts past work, a result, a client, an employer or a credential. Past work
is any past-tense work verb, "learned" and "gained" included, anywhere in the sentence, as in "Built the
checkout", "Delivered in 3 days" or "Edited video is delivered in 48 hours". The -ing form of a work verb is
not past work, so "Branding and video editing" needs no claim. The product's own name is read as the studio wherever it is
written exactly as in the brief, case and all, as a whole word, unless the name holds a past verb and the
sentence holds more than the name: the name never hides a past verb, so that sentence is read as written. So a
signature "Built Right Studio" or "Built" needs no claim, while "I built 40 apps", "Built 40 apps", "2) Built
40 apps" and "We Built 40 Apps In 2023" need one for a product named "Built", and "from Airbnb" stays a client
phrase for a product named "Air". A sentence ends at ".", "!" or "?" before an uppercase letter, a quote or a
digit. A credential is years of experience, "my experience" or "our design experience", a percentage, an award, a rating, "trusted by" or "featured in", a
client list, a number with a result (as in "2 million users", "#1" or "3x"), a former employer ("formerly",
"previously", "ex-") or a client or employer phrase: "at", "from", "behind", "with", "for", "like" or "such
as" before a capitalised name other than the product's own. A package include from the owner's own catalog is
the owner's catalog text, never past work or a client phrase, where it fills a whole list item: after ":", ","
or "(" and before ",", ")" or the end of the line, as in the generated "Produce the work: Edited video, Logo
files for Instagram" and the price's "(Edited video, Logo files for Instagram)". Inside other text an include
is read like any words, so "from Webflow" stays a client phrase with an include "Web", and "Get the Logo files
for Instagram." needs a claim. A name from the portfolio evidence and a portfolio line need a claim too.

The only exemption is an offer of future work: a sentence that opens with what will be done ("I will", "I
can", "we would", "I'll", "you get", "you will receive") or with an offer verb (get, receive, send, book,
tell, share, choose, pick, order, message, contact, expect, start, hire, request, schedule, confirm, produce,
deliver, review or ask) or "let's" or "let me". An offer excuses a past verb only where it describes what the
offer gives: right after "a", "an", "the", "your" or an offer verb, with no clause marker between the offer's
opener and the verb, and with no number right after it or after one word and "of" (as in "launched 40" or
"delivered quality of 40"). A clause marker is a comma, ";", ":", "(", ")", "–", "—", a "-" after a space, or
since, as, because, after, when, while, what, who, that, which, and, but, so or having. So "I'll deliver
edited video within 48 hours" and "I will hand over the finished files" are offers, while "I'll help, as the
agency built 40 apps", "We'd shipped 40 apps", "We can match the work our team shipped", "I'll get it done in
a week", "I'll share the launched 40 apps" and "Expect the delivered quality of 40 apps" need a claim or a
rewrite. Every other past verb is a past clause. An offer never excuses a past clause, a credential, a client
or employer phrase, a name from the evidence or a portfolio line, as in "I will design it like I did at
Google".

A sentence passes unheld only when it needs no claim. While any such sentence is not held, a listing
cannot be ready or published and a proposal cannot be sent; the page names the sentence. The owner adds it
with its source to go on, or rewrites it as an offer.

```quint
pure def claimNeeded(pastWork: bool, pastClause: bool, credential: bool, namesClient: bool, portfolioLine: bool,
                     offersFutureWork: bool): bool =
  (pastWork and not(offersFutureWork)) or pastClause or credential or namesClient or portfolioLine

pure def sentencePasses(needed: bool, held: bool): bool = not(needed) or held

pure def lawAnUnheldClaimNeverPasses(pastWork: bool, pastClause: bool, credential: bool, namesClient: bool, portfolioLine: bool,
                                     offersFutureWork: bool): bool =
  claimNeeded(pastWork, pastClause, credential, namesClient, portfolioLine, offersFutureWork) implies not(sentencePasses(true, false))

pure def lawPastWorkNeedsAClaimUnlessItIsAnOffer(offersFutureWork: bool): bool =
  claimNeeded(true, false, false, false, false, offersFutureWork) == not(offersFutureWork)

pure def lawAnOfferExcusesNothingElse(pastWork: bool, pastClause: bool, credential: bool, namesClient: bool, portfolioLine: bool): bool =
  (pastClause or credential or namesClient or portfolioLine) implies claimNeeded(pastWork, pastClause, credential, namesClient, portfolioLine, true)
```

### A proposal says it reviewed the client's site only when someone did, and holds contact details only where allowed

```quint
pure def proposalHonest(saysReviewed: bool, reviewed: bool, hasContact: bool, contactAllowed: bool): bool =
  (not(saysReviewed) or reviewed) and (not(hasContact) or contactAllowed)
```

## Story: Keep one catalog for every marketplace

> As a freelancer, I want one service catalog, each platform's listing and profile copy checked against
> that platform's rules, every edit kept as a version, and live prices changed only by me.

### Each field is checked against the platform's rule, with its source and confidence

Rules are data: Fiverr titles start with "I will" within 80 characters with exactly five tags of up to 20
characters; Upwork profile titles run to 70 and overviews to 5000 without links; Contra headlines run to
60. A failed rule from an official or secondary source is an error; an unconfirmed one is a warning. A
missing required field fails and is never filled in.

```quint
pure def ruleSeverity(confidence: str, ok: bool): str =
  if (ok) "ok" else if (confidence == "unconfirmed") "warning" else "error"

pure def listingReady(errors: int, claimsPass: bool): bool = errors == 0 and claimsPass

pure def lawAnErrorBlocksReady(errors: int, claimsPass: bool): bool = errors > 0 implies not(listingReady(errors, claimsPass))
```

### A listing is published only with its live address on the platform and the owner's confirmation

```quint
pure def publishRecorded(ready: bool, onPlatformHost: bool, confirmed: bool): bool = ready and onPlatformHost and confirmed
```

### An import never overwrites edited copy or a live price, and every edit adds a version

A service named in setup is added as a draft with no package; one already in the catalog by its id or name
is left as it is.

```quint
pure def importWrites(editedCopy: bool, livePrice: bool): bool = not(editedCopy) and not(livePrice)

pure def versionsAfterEdit(versions: int, changed: bool): int = if (changed) versions + 1 else versions

pure def lawAnEditNeverLosesAVersion(versions: int, changed: bool): bool = versionsAfterEdit(versions, changed) >= versions
```

### A price, scope or package change waits for the owner's approval

A request changes nothing live; an identical pending request is not repeated.

```quint
pure def liveAfterRequest(live: int, requested: int, ownerApproved: bool): int = if (ownerApproved) requested else live

pure def lawARequestAloneChangesNothing(live: int, requested: int): bool = liveAfterRequest(live, requested, false) == live
```

### Only the owner approves, confirms, accepts, sets limits or adds a claim

Each gig command declares who acts, the owner or an agent, and an unnamed actor is an agent. The caller
makes that declaration, and it counts as the owner only while the signed-in workspace operator runs the
command; an agent running under the operator's own sign-in is trusted to declare itself truthfully.
Approving or declining a package change, changing the settings and spending limits, adding a claim,
accepting low profit, approving a proposal recorded as sent and confirming a listing published need the
owner. Each version records who made the change.

```quint
pure def ownerActs(saysOwner: bool, isOperator: bool): bool = saysOwner and isOperator

pure def lawAnAgentNeverActsAsTheOwner(isOperator: bool): bool = not(ownerActs(false, isOperator))

pure def lawOnlyTheOperatorIsTheOwner(saysOwner: bool): bool = not(ownerActs(saysOwner, false))
```

## Story: Propose for a gig

> As a freelancer, I want a proposal drafted from the gig and my verified claims, at a catalog price,
> sent once and only within my spending limit.

### A package is chosen within the budget and a price is never lowered

With no package set a custom quote is needed. With an unknown budget the middle package is suggested with a warning. A budget under every package asks
for a custom quote. A budget at least three times the top package suggests a larger scope. Otherwise the
highest package within the budget is chosen.

```quint
pure def packageFits(priceCents: int, budgetCents: int, topCents: int): bool =
  budgetCents > 0 and priceCents <= budgetCents and budgetCents < 3 * topCents

pure def lawAPackageNeverExceedsTheBudget(priceCents: int, budgetCents: int, topCents: int): bool =
  packageFits(priceCents, budgetCents, topCents) implies priceCents <= budgetCents

pure def packageChoice(anyPackage: bool, budgetKnown: bool, anyFits: bool, budgetCents: int, topCents: int): str =
  if (not(anyPackage)) "none"
  else if (not(budgetKnown)) "middle"
  else if (anyFits) "highest"
  else if (budgetCents >= 3 * topCents) "larger"
  else "under"

pure def lawAnUnknownBudgetSuggestsTheMiddlePackage(anyFits: bool, budgetCents: int, topCents: int): bool =
  packageChoice(true, false, anyFits, budgetCents, topCents) == "middle"

pure def lawNoFitAsksForACustomQuote(budgetCents: int, topCents: int): bool =
  packageChoice(true, true, false, budgetCents, topCents) == "larger" or packageChoice(true, true, false, budgetCents, topCents) == "under"
```

### A proposal is sent once, approved, backed, without overlap and within the limit

Recording a proposal sent by hand needs the owner's approval and the platform's confirmation, every claim
held, no other open proposal for the same gig, the job-search overlap check again (or the owner's
acknowledgement), and its cost within the spending limit.

```quint
pure def proposalSendable(approved: bool, confirmation: bool, claimsPass: bool, otherOpen: bool,
                          overlap: str, acknowledged: bool, costFits: bool): bool =
  approved and confirmation and claimsPass and not(otherOpen)
  and (overlap == "clear" or (overlap == "caution" and acknowledged)) and costFits

pure def lawOneOpenProposalPerGig(approved: bool, confirmation: bool, claimsPass: bool, overlap: str, acknowledged: bool): bool =
  not(proposalSendable(approved, confirmation, claimsPass, true, overlap, acknowledged, true))
```

### Spending starts at zero and stays within the limits the owner set

Each acquisition expense (Connects, promotion, subscriptions) must fit the monthly limit and the
platform's limit; a platform with no limit set allows nothing. A refusal names the limit that failed,
what is already spent against it and the cost. A spend that already happened elsewhere can be recorded,
flagged as over the limit, so the books stay true; that never permits spending. The settings start from
their defaults, then take what setup holds, then what the owner set here, then a change the owner is
making, and each setting comes from the highest layer that sets it. A layer sets a threshold or limit only
for the entries it names, one key at a time, so a change to one platform's limit keeps the others. Settings saved
before setup held any count as the owner's own. What setup holds is checked like the owner's own: weights
that do not add up to 100 or an Upwork fee over 15 percent are refused.

```quint
pure def spendFits(spentCents: int, costCents: int, limitCents: int): bool = costCents >= 0 and spentCents + costCents <= limitCents

pure def lawNothingIsSpentWithoutALimit(costCents: int): bool = costCents > 0 implies not(spendFits(0, costCents, 0))

pure def spendAllowed(monthCents: int, monthlyLimitCents: int, onPlatform: bool, platformCents: int, platformLimitCents: int, costCents: int): bool =
  spendFits(monthCents, costCents, monthlyLimitCents) and (not(onPlatform) or spendFits(platformCents, costCents, platformLimitCents))

pure def lawAPlatformWithNoLimitAllowsNothing(monthlyLimitCents: int, costCents: int): bool =
  costCents > 0 implies not(spendAllowed(0, monthlyLimitCents, true, 0, 0, costCents))

pure def settingLayer(changed: bool, ownerSet: bool, setupSet: bool): str =
  if (changed) "change" else if (ownerSet) "owner" else if (setupSet) "setup" else "default"

pure def settingLayeredByEntry(key: str): bool =
  key == "thresholds" or key == "serviceThresholds" or key == "platformLimitsCents"

pure def lawTheOwnerOutranksSetup(setupSet: bool): bool = settingLayer(false, true, setupSet) == "owner"

pure def lawAChangeOutranksEveryLayer(ownerSet: bool, setupSet: bool): bool = settingLayer(true, ownerSet, setupSet) == "change"

pure def lawOnlyAnUnsetValueKeepsItsDefault(changed: bool, ownerSet: bool, setupSet: bool): bool =
  (settingLayer(changed, ownerSet, setupSet) == "default") == not(changed or ownerSet or setupSet)

pure def layerSets(key: str, setsKey: bool, setsEntry: bool): bool = if (settingLayeredByEntry(key)) setsEntry else setsKey

pure def lawALimitForOnePlatformKeepsTheOthers(ownerSetsIt: bool): bool =
  settingLayer(layerSets("platformLimitsCents", true, false), ownerSetsIt, false) == (if (ownerSetsIt) "owner" else "default")
```

## Story: Count money received

> As a freelancer, I want revenue to count only payments that arrived, with pending money, fees and
> refunds shown apart, so that a won bid is never read as income.

### Revenue is the payments received, and a payment without proof is shown as unverified

A contract makes money pending. A payment counts once received; one with neither a platform payment id
nor a source link is counted and shown apart as unverified. Fees are a part of what was received.

```quint
pure def revenueCents(receivedCents: int, pendingCents: int): int = receivedCents

pure def paymentVerified(hasExternalId: bool, hasSourceLink: bool): bool = hasExternalId or hasSourceLink

pure def feesValid(feesCents: int, receivedCents: int): bool = 0 <= feesCents and feesCents <= receivedCents

pure def lawPendingMoneyIsNeverRevenue(receivedCents: int, pendingCents: int): bool =
  revenueCents(receivedCents, pendingCents) == receivedCents
```

### A gig moves from research to proposed, hired and paid

A gig keeps its own stages, apart from the engine's motions, because it ends in a payment rather than a
signup or an offer. Hired and paid need a positive amount; paid needs a received payment. Any stage before paid may be lost,
and a gig marked lost withdraws its open proposal. A refused hire says whether the stage or the amount is
wrong.

```quint
pure def gigStage(prior: str, following: str, cents: int, received: bool): bool =
  if (following == "lost") prior != "paid" and prior != "lost"
  else (prior == "research" and following == "proposed")
    or (prior == "proposed" and following == "hired" and cents > 0)
    or (prior == "hired" and following == "paid" and cents > 0 and received)

pure def lawNoPaidWithoutMoney(prior: str, cents: int): bool = not(gigStage(prior, "paid", cents, false))

pure def proposalAfterLoss(status: str): str =
  if (status == "draft" or status == "sent" or status == "replied") "withdrawn" else status

pure def lawALostGigKeepsNoOpenProposal(status: str): bool =
  proposalAfterLoss(status) != "sent" and proposalAfterLoss(status) != "replied" and proposalAfterLoss(status) != "draft"
```
