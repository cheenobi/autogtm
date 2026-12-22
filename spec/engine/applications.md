# Applications and proposals

An agent finds an opening, prepares an application from the owner's own records and sends
it only while every switch allows it. This spec follows one opening from discovery to the
other side's confirmation and states what must hold whoever acts: an agent, the owner, the site or the
clock. It covers job applications; a proposal for a gig goes through [Gigs](gigs.md), whose approval,
claims, spending and overlap checks an agent's click here would skip. An evidence packet the owner
reviews and sends by hand is the `application` command of [Find openings](./index.md#story-find-openings);
recording it here with `report` puts it on record.

## Domain

### Where an application stands

```quint
type Stage = Found | Queued | Preparing | Ready | NeedsAnswers | Blocked | ForOwner
           | Submitting | Uncertain | Submitted | ByOwner | Confirmed | Closed
```

`Ready` is prepared and not being sent now. `NeedsAnswers` asks for a fact found nowhere in the owner's
records. `Blocked` is set aside as a possible duplicate. `ForOwner` is one an agent cannot finish: a
LinkedIn Easy Apply form, a site behind an account, a marketplace with no way to send, a captcha or an
emailed code. `Uncertain` is a submit click with no answer from the site. `ByOwner` went out some other
way than an agent's click. `Closed` is a posting its board no longer lists, or whose form could not be read
run after run.

### What is known about one opening

`ownerOnly`: only the owner can send it. `formless`: it is held for the owner only because the page had no
form, with no other reason the owner must send it. `signIn`: it is held for the owner only until the owner
hands its kind of account site to the agents or signs in there. `backed`: every required answer and every claim in it comes from
the owner's records. `possibleDuplicate`: the ledger holds an application that may be this one, and
`cleared` says the owner judged it different. `clicks` counts agents' submit clicks and `sent` how often
it is known to have gone out. `history`: the ledger holds the owner's earlier applications.
`countedToday`: sends counted toward today's limit, `limit`: the owner's daily limit, two at the start.
`clickedToday`: this opening's click was made today and counted toward today's limit. `operational`: the
workspace is not locked down and the product is not paused, as the engine's operational rule says.

```quint
type Opening = {
  stage: Stage, ownerOnly: bool, formless: bool, possibleDuplicate: bool, cleared: bool, backed: bool, claimed: bool,
  humanCheck: bool, signIn: bool, clicks: int, sent: int, live: bool, paused: bool, history: bool, countedToday: int, limit: int,
  clickedToday: bool, operational: bool
}

pure def isOnRecord(s: Stage): bool = s == Submitted or s == ByOwner or s == Confirmed

pure def isPrepared(w: Opening): bool =
  not(w.ownerOnly) and w.backed and (not(w.possibleDuplicate) or w.cleared)

pure def mayBeSentNow(w: Opening): bool =
  w.operational and w.live and not(w.paused) and w.history and w.countedToday < w.limit
```

## Story: Queue an opening once

> As a job seeker or freelancer, I want every relevant opening stored once and judged once, so that
> nothing is worked on twice.

### An opening starts as a listing nobody has judged, never clicked

```quint
pure val initial: Opening = {
  stage: Found, ownerOnly: false, formless: false, possibleDuplicate: false, cleared: false, backed: false, claimed: false,
  humanCheck: false, signIn: false, clicks: 0, sent: 0, live: false, paused: false, history: false, countedToday: 0, limit: 2,
  clickedToday: false, operational: true
}

pure def alwaysAFoundListingIsUntouched(w: Opening): bool = w.stage == Found implies w.clicks == 0
```

### A listing is judged once and then queued

Whether only the owner can send it and whether that is only because its page had no form, whether it may
duplicate an application on record and whether the owner's records back every answer are fixed when it
is read. Only a later application reported with no link makes one a possible duplicate afterwards (see "Each
posting at a staffing agency is its own opening, whatever its title"). Whether only the owner can send it and whether the records back every answer are read again
only when the employer's own form replaces the board's (see "An opening a board gave no form for is
queued again only with the same posting from the employer's own board"). A site that waits only for the
owner's sign-in is no such reason: its opening is queued and held once an agent takes it up (see "The owner
signs in in the workspace's own browser, and no agent types a password or creates an account"). An opening
found to need the owner while it is prepared records then whether that is only for want of a form (see "What
only the owner can send is reserved for the owner and never clicked").

```quint
pure def heldOnlyForWantOfAForm(noForm: bool, otherReason: bool): bool = noForm and not(otherReason)

pure def lawAnotherReasonIsNeverOnlyForWantOfAForm(noForm: bool): bool = not(heldOnlyForWantOfAForm(noForm, true))

pure def canDiscover(w: Opening, onlyOwner: bool, maybeDuplicate: bool, known: bool, noForm: bool): bool = w.stage == Found

pure def discover(w: Opening, onlyOwner: bool, maybeDuplicate: bool, known: bool, noForm: bool): Opening =
  { ...w, stage: Queued, ownerOnly: onlyOwner, formless: onlyOwner and noForm, possibleDuplicate: maybeDuplicate, backed: known }
```

### A gig proposal is never queued here

A proposal for a gig is refused with a pointer to the gigs command, and one queued before is held for the
owner, so no agent's click skips the owner's approval, the claims library, the spending limits or the
overlap check of [Gigs](gigs.md).

```quint
pure def queuedHere(gig: bool): bool = not(gig)

pure def lawAGigIsNeverQueuedHere(gig: bool): bool = gig implies not(queuedHere(gig))
```

### The same listing from another source is the same opening

Two readings are one opening when the canonical link matches, when the requisition id and the role match
at one employer, or when the employer and the role match within 60 days. A posting already sent, or whose
click may have gone out, matches at any age. At a staffing agency the role never makes two postings one (see
"Each posting at a staffing agency is its own opening, whatever its title").

```quint
pure def sameOpening(sameLink: bool, sameRequisition: bool, sameRole: bool, ageDays: int, sentBefore: bool): bool =
  sameLink or sameRequisition or (sameRole and (sentBefore or ageDays <= 60))

pure def lawASentRoleMatchesAtAnyAge(ageDays: int): bool = sameOpening(false, false, true, ageDays, true)
```

### Each posting at a staffing agency is its own opening, whatever its title

One title at an agency covers many clients' roles. When the agency itself is the employer named, or both
postings come from one agency, only the same link or job number makes them one opening. An application
there with a link of its own never holds another posting for its title or counts toward the agency's limit
for 30 days, and a report with a link marks no posting with another link and no record without one. Where a client is named, its own
limit still counts. An application on record with no link may be any posting of that title, so it holds
them until the owner clears it: one reported once any such posting is known goes on record by itself,
and each of them not yet on record is held as a possible duplicate, whatever its stage; one whose click got
no answer is held if the owner says it did not go through. A reply by mail names no link either, so one for
such a posting that no agent sent goes on record by itself and holds the same postings. A report with a link
the ledger does not have holds an agency's posting for that client and role the same way when it comes from
elsewhere, and never marks it as the one applied to.

```quint
pure def titleNamesTheOpening(sameRole: bool, agencyIsTheEmployer: bool, sameAgency: bool): bool =
  sameRole and not(agencyIsTheEmployer or sameAgency)

pure def mayBeTheOpeningByTitle(sameRole: bool, agencyIsTheEmployer: bool, sameAgency: bool, bothLinked: bool): bool =
  titleNamesTheOpening(sameRole, agencyIsTheEmployer, sameAgency) or (sameRole and not(bothLinked))

pure def countsAtTheEmployer(agencyIsTheEmployer: bool, bothLinked: bool): bool = not(agencyIsTheEmployer and bothLinked)

pure def lawAnAgencysTitleNeverMakesTwoPostingsOne(sameRole: bool, sameAgency: bool, ageDays: int, sentBefore: bool): bool =
  not(sameOpening(false, false, titleNamesTheOpening(sameRole, true, sameAgency), ageDays, sentBefore))

pure def lawOneAgencysPostingsForOneClientStayApart(sameRole: bool, ageDays: int, sentBefore: bool): bool =
  not(sameOpening(false, false, titleNamesTheOpening(sameRole, false, true), ageDays, sentBefore))

pure def lawAwayFromAnAgencyTheRoleStillNamesTheOpening(sameRole: bool, bothLinked: bool): bool =
  titleNamesTheOpening(sameRole, false, false) == sameRole and mayBeTheOpeningByTitle(sameRole, false, false, bothLinked) == sameRole

pure def lawALinkedAgencyApplicationHoldsNoOtherPosting(sameRole: bool, sameAgency: bool): bool =
  not(mayBeTheOpeningByTitle(sameRole, true, sameAgency, true)) and not(countsAtTheEmployer(true, true))

pure def lawAnAgencyApplicationWithNoLinkStillHoldsItsTitle(sameAgency: bool): bool =
  mayBeTheOpeningByTitle(true, true, sameAgency, false) and countsAtTheEmployer(true, false)

pure def canSuspectDuplicate(w: Opening): bool =
  not(w.possibleDuplicate and not(w.cleared)) and (w.stage == Queued or w.stage == Preparing or w.stage == Ready
    or w.stage == NeedsAnswers or w.stage == ForOwner or w.stage == Closed or w.stage == Submitting or w.stage == Uncertain)

pure def suspectDuplicate(w: Opening): Opening =
  { ...w, stage: if (w.stage == Ready or w.stage == NeedsAnswers) Queued else w.stage, possibleDuplicate: true, cleared: false }

pure def stepASuspectedDuplicateIsNeverClicked(before: Opening, via: str, after: Opening): bool =
  (before.possibleDuplicate and not(before.cleared)) implies after.clicks == before.clicks
```

### A staffing agency's pages are read few at a time, at its site's pace, and a posting is never read twice

Aquent, Artisan Talent, 24 Seven and Onward Search are read as sources of openings, and each posting names
its agency. One reading opens at most 15 new job pages, waiting ten seconds between pages at Aquent, as its
site asks, and one second at the others. A posting once read is kept and given again while the agency lists
it. A page that is refused or holds no posting is reported, never stops the others and is tried again after a
day. Only https pages on the agency's own host are read and no redirect is followed; Artisan's postings come
from the one Bullhorn service its own site names. A listing read only in part, as 24 Seven's and Onward
Search's always are, never shows that a posting is gone. While an agency is the owner's, the form behind its
posting is not read when the posting is added.

```quint
pure val detailPagesPerReading = 15

pure def detailPageDue(readNow: int, kept: bool, triedBefore: bool, minutesSince: int): bool =
  not(kept) and readNow < detailPagesPerReading and (not(triedBefore) or minutesSince >= 1440)

pure def agencyPauseSeconds(source: str): int = if (source == "aquent") 10 else 1

pure def agencyPageAllowed(https: bool, ownHost: bool): bool = https and ownHost

pure def lawAKeptPostingIsNeverReadAgain(readNow: int, triedBefore: bool, minutesSince: int): bool =
  not(detailPageDue(readNow, true, triedBefore, minutesSince))

pure def lawAReadingNeverOpensMorePagesThanItsBudget(readNow: int, kept: bool, triedBefore: bool, minutesSince: int): bool =
  readNow >= detailPagesPerReading implies not(detailPageDue(readNow, kept, triedBefore, minutesSince))

pure def lawAFailedPageWaitsADay(readNow: int, minutesSince: int): bool =
  minutesSince < 1440 implies not(detailPageDue(readNow, false, true, minutesSince))

pure def lawEveryAgencySiteIsGivenASecond(source: str): bool = agencyPauseSeconds(source) >= 1

pure def lawAPlainOrForeignLinkIsNeverRead(https: bool, ownHost: bool): bool =
  not(agencyPageAllowed(false, ownHost)) and not(agencyPageAllowed(https, false))
```

### LinkedIn is read only once the owner takes the risk, a few pages at a time, and nothing there is clicked

LinkedIn's terms do not allow automated reading, so it is off until the owner, at a terminal, turns it on in
words that say so and that the risk to the account is the owner's. Anyone may turn it off, and the switch is
read again before every page. LinkedIn is read in the workspace's own browser, undisguised, where only the
owner signs in (see "The owner signs in in the workspace's own browser, and no agent types a password or
creates an account"). Its pages are opened by address and scrolled; nothing on them is clicked, typed or sent.

One reading makes at most three searches, for the words asked or the first three wanted titles of the
owner's schedule, and opens at most ten postings, taken from each search in turn, waiting at least seven
seconds between pages. The next is
due six hours later. A sign-in page ends the reading and the next is due two hours later; a human check ends
it, unanswered, and the next is due a day later. A posting opened once is never opened again: what it held is
kept, and given again while a search lists it and until the next reading is due. A search never shows that a
posting is gone. The owner's agenda names a reading that a sign-in page or a check ended until a later one
gets further; one that fails before LinkedIn answers leaves it there. All products of a workspace share these
readings and what they held. Products asked away wait in line, and once a reading is due every other product
gives way to the first in line, for a day at most for each. One turned away because the browser is in use waits
in line too.

A posting that names the employer's own form is an opening at that form, judged like any other; when that
employer or form is one of the staffing agencies read here, it is that agency's. An Easy Apply posting, or
one that does not show where its form is, is the owner's to apply to. An address on LinkedIn is never taken
for the employer's form, no other board is searched for one, and no posting closed to applications is given.

```quint
pure val linkedInReadAtTheStart = false

pure val linkedInSearches = 3

pure val linkedInPostings = 10

pure val linkedInPauseSeconds = 7

pure def mayChangeLinkedInReading(owner: bool, takesTheRisk: bool, on: bool): bool = not(on) or (owner and takesTheRisk)

pure def linkedInWaitMinutes(ended: str): int =
  if (ended == "check") 1440 else if (ended == "signIn") 120 else 360

pure def linkedInReadingDue(on: bool, readBefore: bool, ended: str, minutesSince: int): bool =
  on and (not(readBefore) or minutesSince >= linkedInWaitMinutes(ended))

pure def linkedInReadingEnds(humanCheck: bool, signInPage: bool): str =
  if (humanCheck) "check" else if (signInPage) "signIn" else ""

pure def linkedInWaitsOnTheOwner(on: bool, ended: str): bool = on and (ended == "signIn" or ended == "check")

pure def linkedInStopKept(ended: str, before: str): str =
  if (ended == "signIn" or ended == "check") ended else if (ended == "failed") before else ""

pure def linkedInGivesWay(anotherIsNext: bool, minutesOffered: int): bool = anotherIsNext and minutesOffered < 1440

pure def linkedInPostingDue(opened: int, openedBefore: bool): bool = not(openedBefore) and opened < linkedInPostings

pure def linkedInLeadsTo(closed: bool, easyApply: bool, formElsewhere: bool): str =
  if (closed) "nothing" else if (formElsewhere and not(easyApply)) "form" else "owner"

pure val endedValues = Set("", "read", "failed", "signIn", "check")

pure val beforeValues = endedValues

pure val minutesSinceValues = Set(0, 119, 120, 359, 360, 1439, 1440)

pure val minutesOfferedValues = minutesSinceValues

pure def lawLinkedInIsUnreadUntilTheOwnerTakesTheRisk(readBefore: bool, ended: str, minutesSince: int): bool =
  not(linkedInReadingDue(linkedInReadAtTheStart, readBefore, ended, minutesSince))

pure def lawOnlyTheOwnerTakesTheLinkedInRisk(owner: bool, takesTheRisk: bool): bool =
  mayChangeLinkedInReading(owner, takesTheRisk, true) == (owner and takesTheRisk) and mayChangeLinkedInReading(owner, takesTheRisk, false)

pure def lawLinkedInIsReadAtMostEverySixHoursOrTwoAfterASignInPage(on: bool, ended: str, minutesSince: int): bool =
  linkedInReadingDue(on, true, ended, minutesSince) implies (minutesSince >= 360 or (ended == "signIn" and minutesSince >= 120))

pure def lawAHumanCheckEndsLinkedInForADay(on: bool, signInPage: bool, minutesSince: int): bool =
  minutesSince < 1440 implies not(linkedInReadingDue(on, true, linkedInReadingEnds(true, signInPage), minutesSince))

pure def lawAReadingLinkedInStoppedWaitsOnTheOwner(humanCheck: bool, signInPage: bool): bool =
  linkedInWaitsOnTheOwner(true, linkedInReadingEnds(humanCheck, signInPage)) == (humanCheck or signInPage)

pure def lawAnOpenedPostingIsNeverOpenedAgain(opened: int): bool = not(linkedInPostingDue(opened, true))

pure def lawALinkedInReadingStaysSmall(opened: int, openedBefore: bool): bool =
  opened >= linkedInPostings implies not(linkedInPostingDue(opened, openedBefore))

pure def lawAFailedReadingKeepsTheOwnersNotice(on: bool, before: str): bool =
  linkedInWaitsOnTheOwner(on, linkedInStopKept("failed", before)) == linkedInWaitsOnTheOwner(on, before)
    and not(linkedInWaitsOnTheOwner(on, linkedInStopKept("read", before)))

pure def lawAProductGivesWayForADayAndNeverToItself(anotherIsNext: bool, minutesOffered: int): bool =
  not(linkedInGivesWay(false, minutesOffered)) and (minutesOffered >= 1440 implies not(linkedInGivesWay(anotherIsNext, minutesOffered)))

pure def lawEasyApplyOrAnUnshownFormIsTheOwners(easyApply: bool, formElsewhere: bool): bool =
  (linkedInLeadsTo(false, easyApply, formElsewhere) == "owner") == (easyApply or not(formElsewhere))

pure def lawAClosedPostingLeadsNowhere(easyApply: bool, formElsewhere: bool): bool =
  linkedInLeadsTo(true, easyApply, formElsewhere) == "nothing"
```

### An opening is queued for the search profile it fits best

Relevance is 55% title, 30% description and 15% similarity to the profile's resume, in basis points. An
excluded title or employer, or a required title word that is missing, scores zero. Below the profile's
minimum, or older than 45 days, the opening is skipped.

```quint
pure def relevanceBps(titleBps: int, descriptionBps: int, resumeBps: int, excluded: bool): int =
  if (excluded) 0 else (55 * titleBps + 30 * descriptionBps + 15 * resumeBps) / 100

pure def worthQueueing(relevance: int, minimum: int, ageDays: int): bool = relevance >= minimum and ageDays <= 45

pure def lawAnExcludedOpeningIsNeverQueued(titleBps: int, descriptionBps: int, resumeBps: int, minimum: int, ageDays: int): bool =
  minimum > 0 implies not(worthQueueing(relevanceBps(titleBps, descriptionBps, resumeBps, true), minimum, ageDays))
```

### An opening a board gave no form for is queued again only with the same posting from the employer's own board

The employer's public Greenhouse, Ashby and Lever boards are tried under its whole name run together and
hyphenated, without a legal suffix and never a part of it alone; at most six employers a run, each at
most once a day unless the owner forces it. A posting there is the same one only when its normalized
title is the same and at least 60% of the shorter text's distinct words longer than three letters, at
least 40 of them, are in the longer one. Only an opening held for the owner only because its page had no
form then takes the employer's form and goes back to the queue, where that form is judged again from the
start. One held for any other reason, such as a site only the owner can use, an account wall or an
emailed code, or one that met a human check, stays with the owner.

```quint
pure val employerLookupsPerRun = 6

pure def employerLookupDue(looked: int, lookedBefore: bool, minutesSince: int, force: bool): bool =
  looked < employerLookupsPerRun and (force or not(lookedBefore) or minutesSince >= 1440)

pure def samePosting(shortWords: int, sharedWords: int): bool =
  shortWords >= 40 and 100 * sharedWords >= 60 * shortWords

pure def employerFormMatches(sameTitle: bool, shortWords: int, sharedWords: int): bool =
  sameTitle and samePosting(shortWords, sharedWords)

pure def lawTooLittleTextNeverMatches(sameTitle: bool, shortWords: int, sharedWords: int): bool =
  shortWords < 40 implies not(employerFormMatches(sameTitle, shortWords, sharedWords))

pure def lawADifferentTitleNeverMatches(shortWords: int, sharedWords: int): bool =
  not(employerFormMatches(false, shortWords, sharedWords))

pure def lawMostlyDifferentTextNeverMatches(sameTitle: bool, shortWords: int, sharedWords: int): bool =
  100 * sharedWords < 60 * shortWords implies not(employerFormMatches(sameTitle, shortWords, sharedWords))

pure def lawAtMostSixEmployersARun(looked: int, lookedBefore: bool, minutesSince: int, force: bool): bool =
  looked >= employerLookupsPerRun implies not(employerLookupDue(looked, lookedBefore, minutesSince, force))

pure def lawAnEmployerIsLookedUpOnceADay(looked: int, minutesSince: int): bool =
  minutesSince < 1440 implies not(employerLookupDue(looked, true, minutesSince, false))

pure def canFindEmployerForm(w: Opening): bool = w.stage == ForOwner and w.formless and not(w.humanCheck)

pure def findEmployerForm(w: Opening): Opening = { ...w, stage: Queued, ownerOnly: false, formless: false, backed: false }

pure val eval_witness_canFindEmployerForm =
  (("discover", true, false, true, true), "claim", ("reserveForOwner", false, false), "findEmployerForm")
```

## Story: Prepare an application

> As a job seeker or freelancer, I want each agent to read the form, answer it from my records without
> waiting for me and check everything before anything could be sent.

Each opening that waits on the owner, to send it by hand, to supply a missing
fact or to say whether an uncertain send went through, appears in the
operator agenda; while a fact is missing, so do the open setup questions.

### One agent at a time works on an opening, and none while everything is paused

A queued opening can always be taken up; a prepared one only for a live run. A workspace lockdown or a
paused product stops it as the owner's pause does.

```quint
pure def canClaim(w: Opening): bool =
  w.operational and not(w.paused) and not(w.claimed) and (w.stage == Queued or (w.stage == Ready and w.live))

pure def claim(w: Opening): Opening = { ...w, stage: Preparing, claimed: true }

pure def alwaysClaimedWhileAnAgentWorks(w: Opening): bool =
  w.claimed == (w.stage == Preparing or w.stage == Submitting)

pure def lawAStoppedWorkspaceNeverClaims(w: Opening): bool = not(w.operational) implies not(canClaim(w))
```

### A run never takes back the claim of another run that is still working

A run holds the queue under a lease of 15 minutes that each of its steps renews. Another run or a
scheduled tick waits while the lease holds, and gives back what a run left in hand only once its lease
has run out. A run that finds its lease taken stops before it moves anything.

```quint
pure val runLeaseMinutes = 15

pure def runMayStart(holder: str, leaseUntil: int, now: int): bool = holder == "" or now >= leaseUntil

pure def runHolds(holder: str, worker: str, leaseUntil: int, now: int): bool =
  holder != "" and holder == worker and now < leaseUntil

pure def lawALiveRunIsNeverTakenOver(holder: str, leaseUntil: int, now: int): bool =
  (holder != "" and now < leaseUntil) implies not(runMayStart(holder, leaseUntil, now))

pure def lawAnExpiredRunIsTakenOver(holder: str, leaseUntil: int, now: int): bool =
  now >= leaseUntil implies runMayStart(holder, leaseUntil, now)

pure def lawOnlyTheHolderWorks(holder: str, worker: str, leaseUntil: int, now: int): bool =
  holder != worker implies not(runHolds(holder, worker, leaseUntil, now))
```

### Only an application form is filled and clicked

A page is an application form when it can be submitted and asks for a resume, or when it is on a known
application system (Greenhouse, Lever, Ashby, SmartRecruiters or Workable) and asks for a name and an
email address. Anything else, such as a newsletter, a contact form or a careers page, is held for the owner
only for want of a form, so the employer's own form can still be found for it, and nothing of the owner's
is typed into it, not even in a fill for the owner to finish by hand.

```quint
pure def isApplicationForm(knownSystem: bool, resumeUpload: bool, nameAndEmail: bool, canSubmit: bool): bool =
  canSubmit and (resumeUpload or (knownSystem and nameAndEmail))

pure def lawANameAndEmailElsewhereIsNoApplication(nameAndEmail: bool, canSubmit: bool): bool =
  not(isApplicationForm(false, false, nameAndEmail, canSubmit))

pure def lawAFormThatCannotBeSentIsNoApplication(knownSystem: bool, resumeUpload: bool, nameAndEmail: bool): bool =
  not(isApplicationForm(knownSystem, resumeUpload, nameAndEmail, false))
```

### What only the owner can send is reserved for the owner and never clicked

An opening found to need the owner while it is prepared, such as a site that now asks for a code, goes
to the owner too, and whether that is only because its page now has no form is recorded with it. For a
job opening held for the owner or waiting on an answer whose page is an application form, the owner can
have its form filled from the records in a browser window to finish by hand; that fill never clicks and
changes nothing on record. A page that is no application form, or a gig proposal, is refused before
anything is typed.

```quint
pure def canReserveForOwner(w: Opening, needsOwnerNow: bool, noForm: bool): bool =
  w.stage == Preparing and (w.ownerOnly or needsOwnerNow)

pure def reserveForOwner(w: Opening, needsOwnerNow: bool, noForm: bool): Opening =
  { ...w, stage: ForOwner, claimed: false, formless: if (w.ownerOnly) w.formless else noForm }

pure def alwaysOwnerOnlyIsNeverClicked(w: Opening): bool = w.ownerOnly implies w.clicks == 0

pure def prefillable(s: Stage, gig: bool, applicationForm: bool): bool =
  (s == ForOwner or s == NeedsAnswers) and queuedHere(gig) and applicationForm

pure def lawAPrefillIsNeverForWhatIsOnRecord(s: Stage, gig: bool, applicationForm: bool): bool =
  prefillable(s, gig, applicationForm) implies not(isOnRecord(s))

pure def lawAPrefillNeverTypesIntoAPageThatIsNoApplication(s: Stage, gig: bool): bool = not(prefillable(s, gig, false))

pure def lawAGigIsNeverPrefilled(s: Stage, applicationForm: bool): bool = not(prefillable(s, true, applicationForm))
```

### A staffing agency's opening is the owner's until the owner hands that agency to the agents

Handing an agency over makes its later openings like any other; it never overrides another reason the
owner must send one.

```quint
pure def onlyOwnerAtDiscovery(otherReason: bool, fromAgency: bool, handedOver: bool): bool =
  otherReason or (fromAgency and not(handedOver))

pure def lawAnAgencyIsTheOwnersUntilHandedOver(otherReason: bool): bool = onlyOwnerAtDiscovery(otherReason, true, false)

pure def lawHandingOverLeavesEveryOtherReason(fromAgency: bool, handedOver: bool): bool =
  onlyOwnerAtDiscovery(true, fromAgency, handedOver)

pure def lawAHandedOverAgencyIsLikeAnyOtherSource(otherReason: bool): bool =
  onlyOwnerAtDiscovery(otherReason, true, true) == onlyOwnerAtDiscovery(otherReason, false, false)
```

### A kind of account site is the owner's until the owner hands that kind to the agents, and LinkedIn always is

Workday, iCIMS, Taleo, SuccessFactors, UKG, ADP, Paylocity and Oracle keep applications behind a candidate
account. The owner, at a terminal, hands each kind over by itself, and anyone may take one back. The kind is
read from the exact host, or a subdomain of it, of the opening's link and of the page its form is on after
every redirect, never from what the listing says; at Oracle only the hosts of its recruiting service count,
not its public file hosting. An agent does not open a link to a kind that is not handed
over, and types nothing where a link leads to one. No agent applies on LinkedIn, its short links included,
whatever is handed over, and no form there is filled for the owner to finish.
Nothing is typed there for an agent that asks to prefill either; the owner, at a terminal, may still have such
a form filled to finish by hand. A form spread over several pages stays with the owner on any site.
Handing a kind over overrides no other reason the owner must send an opening. The switch is read again
at the click, so taking a kind back also stops an application that is being prepared.

```quint
pure def accountSiteOpen(linkedIn: bool, handedOver: bool): bool = handedOver and not(linkedIn)

pure def mayChangeAccounts(owner: bool, handsOver: bool): bool = owner or not(handsOver)

pure def accountHold(otherReason: bool, accountSite: bool, linkedIn: bool, handedOver: bool, signInShowing: bool): str =
  if (otherReason or not(accountSite)) ""
  else if (linkedIn) "never"
  else if (not(accountSiteOpen(linkedIn, handedOver))) "handOver"
  else if (signInShowing) "signIn"
  else ""

pure def lawLinkedInIsNeverHandedOver(handedOver: bool, signInShowing: bool): bool =
  not(accountSiteOpen(true, handedOver)) and accountHold(false, true, true, handedOver, signInShowing) == "never"

pure def lawAKindIsTheOwnersUntilHandedOver(signInShowing: bool): bool =
  accountHold(false, true, false, false, signInShowing) == "handOver"

pure def lawAnotherReasonIsNeverASignInHold(accountSite: bool, linkedIn: bool, handedOver: bool, signInShowing: bool): bool =
  accountHold(true, accountSite, linkedIn, handedOver, signInShowing) == ""

pure def lawASiteWithNoAccountIsNeverHeldForOne(linkedIn: bool, handedOver: bool, signInShowing: bool): bool =
  accountHold(false, false, linkedIn, handedOver, signInShowing) == ""

pure def lawNoAgentHandsAKindOver(handsOver: bool): bool = mayChangeAccounts(false, handsOver) == not(handsOver)
```

### The owner signs in in the workspace's own browser, and no agent types a password or creates an account

Agents read and fill the forms of the kinds handed over in one browser profile that belongs to the
workspace: a folder beside its ledger that only the owner's user account can open, never a browser the owner
uses elsewhere. On such a site an agent follows only the posting's own Apply link, and until it submits
clicks nothing there, a cookie banner included. A page that shows a
password field, or asks for nothing but an email or user name, and takes no resume is a sign-in page. Its opening goes to the owner with the site's name and
the command to sign in, which opens that browser at the opening for the owner, at a terminal, and waits until
its window is closed. The window closes at once, with the name of the host, when the link leads to any other
kind of site, and does not open for one already sent or closed. The owner signs in at LinkedIn there too, by naming the site instead of an opening, once
its reading is turned on. The owner then sends the opening back to the queue, where its form is judged afresh; one held
because its kind was not handed over goes back the same way once it is. A site that forgets the owner when
the window closes shows its sign-in page again, and the opening goes to the owner again. A box that creates
an account is never ticked, and a form there that shows a password field at all is the owner's. An opening
held at an account wall before kinds could be handed over is held for a sign-in like any other. Saying it is
done for an opening still in the queue changes nothing but its note.

```quint
pure def signInShows(passwordField: bool, onlyAsksWho: bool, resumeUpload: bool): bool =
  (passwordField or onlyAsksWho) and not(resumeUpload)

pure def lawAFormThatTakesAResumeIsNoSignInPage(passwordField: bool, onlyAsksWho: bool): bool =
  not(signInShows(passwordField, onlyAsksWho, true))

pure def canHoldForSignIn(w: Opening): bool = w.stage == Preparing and not(w.ownerOnly)

pure def holdForSignIn(w: Opening): Opening = { ...w, stage: ForOwner, claimed: false, signIn: true, formless: false }

pure def canSignedIn(w: Opening): bool = w.stage == ForOwner and w.signIn and not(w.humanCheck)

pure def signedIn(w: Opening): Opening = { ...w, stage: Queued, signIn: false, backed: false }

pure def alwaysASignInHoldHasNoOtherReason(w: Opening): bool =
  w.signIn implies (not(w.ownerOnly) and not(w.formless) and not(w.humanCheck)
                    and (w.stage == ForOwner or w.stage == ByOwner or w.stage == Confirmed))

pure def stepASignInHoldIsQueuedOnlyByTheOwner(before: Opening, via: str, after: Opening): bool =
  (before.stage == ForOwner and before.signIn and after.stage == Queued) implies via == "signedIn"

pure val eval_witness_canSignedIn = (("discover", false, false, true, false), "claim", "holdForSignIn", "signedIn")
```

### The workspace's browser is open in one window or run at a time

Whoever opens it holds it for 15 minutes, renewed at each page a run or a LinkedIn reading opens, on any site,
and each minute a window stays open. Meanwhile, or when that browser cannot start, a sign-in or a LinkedIn
reading is refused, and a run gives its opening back to the queue without counting a failure.

```quint
pure def browserMayOpen(holder: str, worker: str, leaseUntil: int, now: int): bool =
  holder == worker or runMayStart(holder, leaseUntil, now)

pure def lawAnOpenBrowserIsNeverShared(holder: str, worker: str, leaseUntil: int, now: int): bool =
  (holder != "" and holder != worker and now < leaseUntil) implies not(browserMayOpen(holder, worker, leaseUntil, now))
```

### A fact found nowhere in the owner's records is listed and never guessed

The agent answers from what the records hold. Only a missing fact sets the opening aside, in one line,
and the run goes on. An answer added later sends it back. Reading the form settles whether the records
back it: an opening queued without them is backed once they cover every answer the form asks, and one
that was backed is no longer when the form asks for a fact they lack, and is then listed.

```quint
pure def canRecordsCoverTheForm(w: Opening): bool = w.stage == Preparing and not(w.ownerOnly) and not(w.backed)

pure def recordsCoverTheForm(w: Opening): Opening = { ...w, backed: true }

pure def canFormAsksMore(w: Opening): bool = w.stage == Preparing and not(w.ownerOnly) and w.backed

pure def formAsksMore(w: Opening): Opening = { ...w, backed: false }

pure def canListMissingFact(w: Opening): bool = w.stage == Preparing and not(w.ownerOnly) and not(w.backed)

pure def listMissingFact(w: Opening): Opening = { ...w, stage: NeedsAnswers, claimed: false }

pure def canAnswer(w: Opening): bool = w.stage == NeedsAnswers

pure def answer(w: Opening): Opening = { ...w, stage: Queued, backed: true }

pure def stepListedOnlyForAMissingFact(before: Opening, via: str, after: Opening): bool =
  (after.stage == NeedsAnswers and before.stage != NeedsAnswers) implies not(before.backed)
```

### A prepared application that may not be sent now rests as ready

A dry run ends here, and so does a live run when the switch, a pause, a lockdown, the history or the daily
limit says no.

```quint
pure def canRest(w: Opening): bool = w.stage == Preparing and isPrepared(w) and not(mayBeSentNow(w))

pure def rest(w: Opening): Opening = { ...w, stage: Ready, claimed: false }
```

### A posting taken off its board, or whose form cannot be read three runs in a row, is closed

A form that cannot be read goes back to the queue with the reason; on the third run in a row it is closed,
and so is an opening whose posting a scheduled reading finds gone. A closed opening is listed with its
reason and no agent takes it up until the owner reopens it.

```quint
pure def closesAfterFailures(failures: int): bool = failures >= 3

pure def lawFewerThanThreeFailuresNeverClose(failures: int): bool = failures < 3 implies not(closesAfterFailures(failures))

pure def canClosePosting(w: Opening): bool =
  w.stage == Queued or w.stage == Preparing or w.stage == Ready or w.stage == NeedsAnswers or w.stage == Blocked

pure def closePosting(w: Opening): Opening = { ...w, stage: Closed, claimed: false }

pure def canReopenPosting(w: Opening): bool = w.stage == Closed

pure def reopenPosting(w: Opening): Opening = { ...w, stage: Queued }

pure def sometimesClosed(w: Opening): bool = w.stage == Closed
```

## Story: Never apply twice

> As a job seeker or freelancer, I want an application that went out, or may have gone out, never to be
> sent again, so that nobody hears from me twice for one opening.

### An application goes out at most once and is on record exactly when it has

An application whose click was made and not settled may have gone out, and counts as sent wherever an
earlier application holds an opening.

```quint
pure def mayHaveGoneOut(w: Opening): bool = w.sent > 0 or w.stage == Uncertain or w.stage == Submitting

pure def alwaysWhatWentOutMayHaveGoneOut(w: Opening): bool = w.sent > 0 implies mayHaveGoneOut(w)

pure def alwaysSentAtMostOnce(w: Opening): bool = w.sent <= 1

pure def alwaysOnRecordExactlyWhenSent(w: Opening): bool = w.sent == (if (isOnRecord(w.stage)) 1 else 0)

pure def stepSentNeverGoesBack(before: Opening, after: Opening): bool = after.sent >= before.sent
```

### A possible duplicate is set aside and nothing is typed

The owner's requeue says it is a different opening; nobody asks for it.

```quint
pure def canHoldDuplicate(w: Opening): bool =
  w.stage == Preparing and not(w.ownerOnly) and w.possibleDuplicate and not(w.cleared)

pure def holdDuplicate(w: Opening): Opening = { ...w, stage: Blocked, claimed: false }

pure def canRequeue(w: Opening): bool = w.stage == Blocked

pure def requeue(w: Opening): Opening = { ...w, stage: Queued, cleared: true }
```

### An earlier application to the same employer holds the opening

An opening is skipped when it was sent or possibly sent before, when the same role was applied for, when
an application to that employer names no role and is recent, or when the employer's limit for 30 days is
reached; an application counts here once it went out or may have. At a staffing agency an application with a
link of its own holds no other posting (see "Each posting at a staffing agency is its own opening, whatever
its title"). The same role sent or possibly sent
before is already the same opening at any age (see "The same listing from another source is the same
opening"). The owner's clearing covers only applications recorded before it.

```quint
pure def priorHold(sentBefore: bool, sameRole: bool, recentWithoutRole: bool, employerCount: int,
                   employerLimit: int, recordedAfterClearing: bool, clearing: bool): bool =
  sentBefore or ((sameRole or recentWithoutRole or employerCount >= employerLimit)
                 and (not(clearing) or recordedAfterClearing))

pure def lawWhatWentOutIsNeverCleared(sameRole: bool, recentWithoutRole: bool, employerCount: int,
                                      employerLimit: int, recordedAfterClearing: bool, clearing: bool): bool =
  priorHold(true, sameRole, recentWithoutRole, employerCount, employerLimit, recordedAfterClearing, clearing)

pure def lawALaterApplicationHoldsAgain(employerCount: int, employerLimit: int): bool =
  priorHold(false, true, false, employerCount, employerLimit, true, true)
```

### A click with no answer from the site waits for the owner and is never retried

```quint
pure def stepUncertainIsNeverRetriedByAnAgent(before: Opening, via: str, after: Opening): bool =
  before.stage == Uncertain implies
    (after.stage == Uncertain or via == "ownerSaysItWentThrough" or via == "ownerSaysItDidNot")
```

## Story: Record applications made elsewhere

> As a job seeker or freelancer, I want an application I made by hand, or that a browser session made for
> me, on record at once, so that duplicate protection never waits for a spreadsheet.

### Reporting an application puts it on record and ends an agent's work on it

One that an agent is clicking, or that may already have gone out, is already counted.

```quint
pure def canReportExternal(w: Opening): bool =
  w.stage == Queued or w.stage == Preparing or w.stage == Ready or w.stage == NeedsAnswers
  or w.stage == Blocked or w.stage == ForOwner or w.stage == Closed

pure def reportExternal(w: Opening): Opening = { ...w, stage: ByOwner, claimed: false, sent: w.sent + 1 }
```

### Earlier applications reach the ledger from any reading of them, and a ledger without them holds sends

```quint
pure def canImportHistory(w: Opening): bool = not(w.history)

pure def importHistory(w: Opening): Opening = { ...w, history: true }

pure def sometimesHeldByAnEmptyLedger(w: Opening): bool = w.stage == Ready and w.live and not(w.history)
```

### A job seeker with no earlier applications says so instead of inventing one

The owner declares it in words, as the live switch is turned on, and the ledger then holds sends no longer
for want of history, with no application put on record.

```quint
pure def canDeclareNoHistory(w: Opening): bool = not(w.history)

pure def declareNoHistory(w: Opening): Opening = { ...w, history: true }
```

## Story: Submit only when everything allows it

> As a job seeker or freelancer, I want an agent to click submit only when the live switch is on, nothing
> is paused, the ledger knows my history, every answer is backed and the day's limit is not reached.

### The switches are the owner's

```quint
pure def canTurnLiveOn(w: Opening): bool = not(w.live)
pure def turnLiveOn(w: Opening): Opening = { ...w, live: true }

pure def canTurnLiveOff(w: Opening): bool = w.live
pure def turnLiveOff(w: Opening): Opening = { ...w, live: false }

pure def canPauseQueue(w: Opening): bool = not(w.paused)
pure def pauseQueue(w: Opening): Opening = { ...w, paused: true }

pure def canResumeQueue(w: Opening): bool = w.paused
pure def resumeQueue(w: Opening): Opening = { ...w, paused: false }
```

### A workspace lockdown or a paused product stops every claim and click

Every claim and every click reads it again, so a lockdown in the middle of a run leaves what was being
prepared ready, and a scheduled tick does nothing while it holds.

```quint
pure def canWorkspaceStops(w: Opening): bool = w.operational

pure def workspaceStops(w: Opening): Opening = { ...w, operational: false }

pure def canWorkspaceResumes(w: Opening): bool = not(w.operational)

pure def workspaceResumes(w: Opening): Opening = { ...w, operational: true }

pure def lawAStoppedWorkspaceNeverClicks(w: Opening): bool = not(w.operational) implies not(mayBeSentNow(w))
```

### The click is made only on a prepared application that may be sent now, and nothing else is asked

There is no per-application approval: the live switch is the owner's approval. The form is filled while
the opening is still being prepared, and the click is decided after the fill, so a pause, the live switch
turned off or a lockdown during the fill stops the click; a fill that does not keep its values, a form
that refuses itself or a wall found before the click sends nothing and counts nothing.

```quint
pure def canClickSubmit(w: Opening): bool = w.stage == Preparing and isPrepared(w) and mayBeSentNow(w)

pure def clickSubmit(w: Opening): Opening =
  { ...w, stage: Submitting, clicks: w.clicks + 1, countedToday: w.countedToday + 1, clickedToday: true }

pure def stepAClickNeedsEverything(before: Opening, via: str, after: Opening): bool =
  via == "clickSubmit" implies
    (before.operational and before.live and not(before.paused) and before.history and before.backed and not(before.ownerOnly)
     and (not(before.possibleDuplicate) or before.cleared) and before.countedToday < before.limit)

pure def stepOnlyTheClickAddsAClick(before: Opening, via: str, after: Opening): bool =
  after.clicks == before.clicks or (via == "clickSubmit" and after.clicks == before.clicks + 1)

pure def lawNothingElseIsAskedBeforeTheClick(w: Opening): bool =
  (w.stage == Preparing and w.operational and w.live and not(w.paused) and w.history and w.backed and not(w.ownerOnly)
   and (not(w.possibleDuplicate) or w.cleared) and w.countedToday < w.limit) implies canClickSubmit(w)
```

### No more sends count toward a day than its limit, and the count starts again at midnight

The owner sets the limit, from what was already sent today up to 200; to stop sooner the owner pauses.
Midnight is the owner's, in the time zone of the owner's schedule, and every command reads the day afresh,
so a new day's count starts at zero before anything is asked of it. A day starts only when the owner's date
moves forward: changing the schedule's time zone so the date reads earlier keeps the day and its count.

```quint
pure val limitValues = Set(0, 1, 2, 3)

pure def canSetLimit(w: Opening, limit: int): bool = limit >= w.countedToday and limit <= 200 and limit != w.limit

pure def setLimit(w: Opening, limit: int): Opening = { ...w, limit: limit }

pure def alwaysWithinTheDailyLimit(w: Opening): bool = 0 <= w.countedToday and w.countedToday <= w.limit

pure def canNewDay(w: Opening): bool = w.countedToday > 0

pure def newDay(w: Opening): Opening = { ...w, countedToday: 0, clickedToday: false }

pure def dayStarts(lastDay: int, today: int): bool = today > lastDay

pure def lawAnEarlierDateNeverStartsADay(lastDay: int, today: int): bool = today <= lastDay implies not(dayStarts(lastDay, today))

pure def alwaysATodaysClickIsCounted(w: Opening): bool = w.clickedToday implies w.countedToday > 0

pure def sometimesSentOnAnEarlierDay(w: Opening): bool = w.stage == Submitted and w.clicks > 0 and w.countedToday == 0

pure val eval_witness_sometimesSentOnAnEarlierDay =
  (("discover", false, false, true, false), "turnLiveOn", "importHistory", "claim", "clickSubmit", "siteConfirms", "newDay")
```

### Only the site's confirmation makes it submitted, and the other side's word is a further step

The outcome is read from the page: confirmation wording or a confirmation address, a captcha, an emailed
code, validation errors on the same page, which fail, or nothing within 45 seconds, which is uncertain.
A failed click may still have gone out, so it is uncertain too and the owner settles it. A confirmation
by mail, an interview, an assessment, an offer or a hire is the other side's word: it confirms an
application that can still move, and puts one not yet on record on record, since the other side has
seen it; one that cannot move keeps it as the outcome (see the inbox rule). A rejection is the other
side's word as well, but it is kept as the outcome and confirms nothing. The confirmation sentence, the
page the click ended on and the answers filled, never a password, are kept with the application and
shown in its status and the tracker.

```quint
pure def submitOutcome(confirmed: bool, captcha: bool, code: bool, invalid: bool): str =
  if (captcha) "challenge" else if (code) "challenge" else if (confirmed) "submitted"
  else if (invalid) "failed" else "uncertain"

pure def lawNoConfirmationIsNeverSubmitted(captcha: bool, code: bool, invalid: bool): bool =
  submitOutcome(false, captcha, code, invalid) != "submitted"

pure def outcomeEvent(read: str): str =
  if (read == "submitted") "siteConfirms" else if (read == "challenge") "siteChallenges" else "siteStaysSilent"

pure def lawAFailedOrSilentClickIsUncertain(invalid: bool): bool =
  outcomeEvent(submitOutcome(false, false, false, invalid)) == "siteStaysSilent"

pure def canSiteConfirms(w: Opening): bool = w.stage == Submitting

pure def siteConfirms(w: Opening): Opening = { ...w, stage: Submitted, claimed: false, sent: w.sent + 1 }

pure def canEmployerConfirms(w: Opening): bool = w.stage == Submitted or w.stage == ByOwner or canReportExternal(w)

pure def employerConfirms(w: Opening): Opening =
  { ...w, stage: Confirmed, claimed: false, sent: if (isOnRecord(w.stage)) w.sent else w.sent + 1 }

pure def sometimesSubmittedByAnAgent(w: Opening): bool = w.stage == Submitted and w.clicks > 0

pure def sometimesEmployerConfirmed(w: Opening): bool = w.stage == Confirmed
```

### A site's human check goes to the owner and the click does not count for the day

Three emailed codes from one site within the owner's day send every later form on that site to the owner. Only
the owner, or the other side's word that the owner sent it, moves an opening held for the owner, except
one held only for want of a form that never met a human check: it goes back to the queue, its answers to be judged again, when the employer's own form is
found. The owner sends one held only for a sign-in back to the queue, its answers to be judged again.

```quint
pure def siteNeedsOwner(codesToday: int): bool = codesToday >= 3

pure def canSiteChallenges(w: Opening): bool = w.stage == Submitting

pure def siteChallenges(w: Opening): Opening =
  { ...w, stage: ForOwner, claimed: false, humanCheck: true, formless: false, clickedToday: false,
    countedToday: if (w.clickedToday and w.countedToday > 0) w.countedToday - 1 else w.countedToday }

pure def alwaysAHumanCheckNeverReturnsToAnAgent(w: Opening): bool =
  w.humanCheck implies (w.stage == ForOwner or w.stage == ByOwner or w.stage == Confirmed)

pure def stepForOwnerIsMovedOnlyByTheOwner(before: Opening, via: str, after: Opening): bool =
  before.stage == ForOwner implies
    (after.stage == ForOwner or via == "finishByHand" or via == "reportExternal" or via == "employerConfirms"
     or (via == "findEmployerForm" and before.formless and not(before.humanCheck)
         and after.stage == Queued and not(after.backed))
     or (via == "signedIn" and before.signIn and not(before.humanCheck)
         and after.stage == Queued and not(after.backed)))

pure def canFinishByHand(w: Opening): bool = w.stage == ForOwner

pure def finishByHand(w: Opening): Opening = { ...w, stage: ByOwner, sent: w.sent + 1 }

pure def sometimesFinishedByHandAfterAHumanCheck(w: Opening): bool = w.stage == ByOwner and w.humanCheck

pure val eval_witness_sometimesFinishedByHandAfterAHumanCheck =
  (("discover", false, false, true, false), "turnLiveOn", "importHistory", "claim", "clickSubmit", "siteChallenges", "finishByHand")
```

### A run that stops gives its opening back unless the click was under way, and the owner settles an uncertain click

A click the owner says did not go out is taken off today's count only when it was made today.

```quint
pure def canSiteStaysSilent(w: Opening): bool = w.stage == Submitting

pure def siteStaysSilent(w: Opening): Opening = { ...w, stage: Uncertain, claimed: false }

pure def canProcessStops(w: Opening): bool = w.stage == Preparing or w.stage == Submitting

pure def processStops(w: Opening): Opening =
  { ...w, stage: if (w.stage == Submitting) Uncertain else Queued, claimed: false }

pure def canOwnerSaysItWentThrough(w: Opening): bool = w.stage == Uncertain

pure def ownerSaysItWentThrough(w: Opening): Opening = { ...w, stage: Submitted, sent: w.sent + 1 }

pure def canOwnerSaysItDidNot(w: Opening): bool = w.stage == Uncertain

pure def ownerSaysItDidNot(w: Opening): Opening =
  { ...w, stage: Queued, clickedToday: false,
    countedToday: if (w.clickedToday and w.countedToday > 0) w.countedToday - 1 else w.countedToday }

pure def sometimesUncertain(w: Opening): bool = w.stage == Uncertain

pure def sometimesQueuedAgainAfterAClick(w: Opening): bool = w.stage == Queued and w.clicks > 0

pure val eval_witness_sometimesQueuedAgainAfterAClick =
  (("discover", false, false, true, false), "turnLiveOn", "importHistory", "claim", "clickSubmit", "siteStaysSilent", "ownerSaysItDidNot")
```

### A send given back never lowers another day's count

```quint
pure def stepARefundIsOnlyForTodaysClick(before: Opening, via: str, after: Opening): bool =
  (after.countedToday < before.countedToday and via != "newDay") implies before.clickedToday
```

### Each application shows the furthest it reached, and an attempt never reads as sent

```quint
type Reach = Discovered | Prepared | Attempted | Sent | OtherSideConfirmed

pure def reachOf(w: Opening): Reach =
  if (w.stage == Confirmed) OtherSideConfirmed
  else if (w.stage == Submitted or w.stage == ByOwner) Sent
  else if (w.clicks > 0 or w.stage == Submitting or w.stage == Uncertain) Attempted
  else if (w.stage == Ready) Prepared
  else Discovered

pure def alwaysAttemptedIsNotSubmitted(w: Opening): bool =
  (reachOf(w) == Sent or reachOf(w) == OtherSideConfirmed) == (w.sent == 1)

pure def sometimesAttemptedAndNotSent(w: Opening): bool = reachOf(w) == Attempted and w.sent == 0
```

### The exported tracker lists every opening and imports back as exactly the applications on record

A row of the export shows the employer, role, link, source, stage, reach, when and by whom it was sent,
the other side's word and the site's confirmation. Read back as history, a row counts as an earlier application only when its reach
says it went out; a file without a reach column is all earlier applications.

```quint
pure def reimportedAsSent(r: Reach): bool = r == Sent or r == OtherSideConfirmed

pure def lawATrackerRowImportsExactlyWhenOnRecord(w: Opening): bool =
  reimportedAsSent(reachOf(w)) == isOnRecord(w.stage)
```

## Story: Answer a form from the owner's records

> As a job seeker or freelancer, I want every field answered from my own records, never from a guess or
> from someone else's answers, so that what goes out is true.

### An answer fills a field only from an exact match that its tier agrees on

Answers are scoped to one opening, one employer, one search profile, one resume family, one region or
everything, most specific first. The search profile is the one the opening was queued for; its resume
family and region come from that profile's entry in the owner's records, the region otherwise being where
the owner lives, and the resume sent is the family's. The owner's setup answers are the everything tier.
Within the most specific tier that has one, every applicable answer must agree. An exact match scores
10000 basis points and a pattern 9000; a fuzzy match below that is only a suggestion. Anything else is
asked of the owner once.

```quint
pure def answerAction(found: bool, tierAgrees: bool, matchBps: int): str =
  if (not(found)) "ask" else if (not(tierAgrees)) "ask" else if (matchBps >= 9000) "fill" else "suggest"

pure def lawAFuzzyMatchNeverFills(tierAgrees: bool, matchBps: int): bool =
  matchBps < 9000 implies answerAction(true, tierAgrees, matchBps) != "fill"

pure def lawDisagreementIsAsked(matchBps: int): bool = answerAction(true, false, matchBps) == "ask"
```

### Negated or reversed wording is inverted or asked, never answered as written

A question about work authorization, sponsorship, citizenship, age, relocation, pay, agreements or other
eligibility facts is answered only when its wording is recognized; "Will you NOT require sponsorship?"
inverts the owner's answer. Work authorization, sponsorship and citizenship are facts about one country
each: a question is answered only from the owner's answer for the one chosen country it names,
nationalities included, or, when it names none, for the one country the owner chose to work in. It is
asked otherwise, and whenever it could name a place the owner gave no answer for or speaks of another,
dual or additional country or citizenship: "Do you have dual citizenship?" and "Are you a citizen of a
country other than the United States?" are asked (see the setup rule on the country an eligibility
answer is about).

```quint
pure def wordedAnswer(recognized: bool, negated: bool, answer: bool): str =
  if (not(recognized)) "ask" else if (negated == answer) "no" else "yes"

pure def lawUnrecognizedWordingIsAsked(negated: bool, answer: bool): bool =
  wordedAnswer(false, negated, answer) == "ask"
```

### A consent box is ticked only when the form needs it, and marketing is always No

A box that certifies the application is true, acknowledges a notice or agrees to the terms a form needs
is ticked only from the owner's standing yes; without it the box waits for the owner and the form is not
sent. Optional texts follow the owner's answer. Marketing email and account creation are never ticked.

```quint
pure def consentTicked(required: bool, marketing: bool, accountCreation: bool, standing: bool, ownerYes: bool): bool =
  not(marketing) and not(accountCreation) and (if (required) standing else ownerYes)

pure def lawMarketingIsNeverTicked(required: bool, accountCreation: bool, standing: bool, ownerYes: bool): bool =
  not(consentTicked(required, true, accountCreation, standing, ownerYes))

pure def lawARequiredBoxWaitsForTheStandingYes(marketing: bool, accountCreation: bool, ownerYes: bool): bool =
  not(consentTicked(true, marketing, accountCreation, false, ownerYes))
```

### An option is chosen only by a clear match

```quint
pure def optionChosen(bestBps: int, secondBps: int): bool = bestBps >= 9000 and bestBps - secondBps >= 800

pure def lawACloseSecondIsAsked(bestBps: int, secondBps: int): bool =
  bestBps - secondBps < 800 implies not(optionChosen(bestBps, secondBps))
```

### Pay is quoted from the posted range by the owner's strategy and never below the floor

A prior quote to the same employer wins: one the owner recorded, or one an application carried that the
agent sent. Otherwise the posting's own range, kept when it was queued, gives its lowest figure by
default, its middle or its top as the owner chose, raised to the confirmed floor. A posted maximum below
the floor skips the opening. Without a range a question naming no unit is quoted in the unit of the one
floor the owner set, and without a range or a floor the pay is asked.

```quint
pure def postedPay(strategy: str, low: int, high: int): int =
  if (strategy == "highest") high else if (strategy == "middle") (low + high) / 2 else low

pure def payQuote(strategy: str, low: int, high: int, floor: int, prior: int): int =
  if (prior > 0) prior
  else if (postedPay(strategy, low, high) < floor) floor
  else postedPay(strategy, low, high)

pure def paySkips(high: int, floor: int): bool = high > 0 and floor > 0 and high < floor

pure def lawNeverBelowTheFloor(strategy: str, low: int, high: int, floor: int): bool =
  payQuote(strategy, low, high, floor, 0) >= floor

pure def lawAPriorQuoteWins(strategy: str, low: int, high: int, floor: int, prior: int): bool =
  prior > 0 implies payQuote(strategy, low, high, floor, prior) == prior
```

### An employer the owner never applies to, or a posting that pays below the floor, is turned away

An employer on the owner's list of companies never to apply to, or a posting whose posted maximum is below
the owner's floor with no prior quote to that employer, is not queued.

```quint
pure def turnedAway(avoided: bool, high: int, floor: int): bool = avoided or paySkips(high, floor)

pure def lawAnAvoidedEmployerIsTurnedAway(high: int, floor: int): bool = turnedAway(true, high, floor)

pure def lawAPostingBelowTheFloorIsTurnedAway(high: int, floor: int): bool =
  paySkips(high, floor) implies turnedAway(false, high, floor)
```

### A legal agreement is accepted only in the version shown, and what was sent keeps its identity

A tick needs the owner's consent to that agreement's current version; a new version needs fresh consent.
An update to the owner's records changes what is sent from now on and never what was sent.

```quint
pure def agreementTickable(shownVersion: int, consentedVersion: int): bool =
  shownVersion > 0 and consentedVersion == shownVersion

pure def lawANewVersionNeedsFreshConsent(shownVersion: int, consentedVersion: int): bool =
  shownVersion > consentedVersion implies not(agreementTickable(shownVersion, consentedVersion))

pure def sentIdentity(sent: bool, sentVersion: int, currentVersion: int): int = if (sent) sentVersion else currentVersion

pure def lawWhatWasSentKeepsItsIdentity(sentVersion: int, currentVersion: int): bool =
  sentIdentity(true, sentVersion, currentVersion) == sentVersion
```

### A drafted answer, letter or reply is used only once the owner approves exactly that text

An agent may draft the answer to an open question, a cover letter for one opening, or a reply to an
employer's mail about one opening. The owner approves the version they read, at a terminal; a later edit
is a new version that needs fresh approval, and until then the last approved text stands. An approved
answer joins the owner's answers with its question's scope, which the draft shows. An approved letter
replaces the standard one for its opening only, and neither may still hold a bracketed blank. An approved
reply is handed to the owner to send: nothing here sends it.

Only free text is drafted. Eligibility, pay, contact details, signatures, equal-opportunity questions,
counts, dates and plain yes or no answers are facts that only the owner gives.

```quint
pure def draftable(freeText: bool, ownersFact: bool): bool = freeText and not(ownersFact)

pure def draftApproved(owner: bool, readVersion: int, currentVersion: int): bool =
  owner and readVersion > 0 and readVersion == currentVersion

pure def draftWaits(currentVersion: int, approvedVersion: int): bool = currentVersion > approvedVersion

pure def lawAnOwnersFactIsNeverDrafted(freeText: bool): bool = not(draftable(freeText, true))

pure def lawNoAgentApprovesADraft(readVersion: int, currentVersion: int): bool =
  not(draftApproved(false, readVersion, currentVersion))

pure def lawAnEditedDraftNeedsFreshApproval(owner: bool, readVersion: int, currentVersion: int): bool =
  readVersion < currentVersion implies
    (not(draftApproved(owner, readVersion, currentVersion)) and draftWaits(currentVersion, readVersion))
```

### A rehearsal never sends to a real site

A submit click on a real site needs the live workspace; a simulated one fills a local look-alike form.

```quint
pure def realSiteClickAllowed(simulated: bool, live: bool): bool = not(simulated) and live

pure def lawARehearsalNeverSends(live: bool): bool = not(realSiteClickAllowed(true, live))
```

### A reply in the inbox moves only the application it names

Mail counts only when it comes from an application system or its subject speaks of an application, an
interview, a role, a position or an opportunity; then it is a confirmation, a rejection, an interview or
an assessment. Its score for an application: the employer named in whole words (3), the role named (2),
the address applied with (1), an application sent or uncertain (1). It matches one sent or uncertain
when it scores at least 3, and any other only when both its employer and its role are named. Mail that
names the employer of any application matches only an application of an employer it names, and of
those the one with the highest score.

Every reply from the other side shows the application went out, so an opening not yet on record goes on
record and is never applied to again: a rejection only puts it on record, any other reply confirms it. Where
that opening is an agency's posting that no agent sent, an application of its own goes on record instead
(see "Each posting at a staffing agency is its own opening, whatever its title").
An opening that cannot move, such as an uncertain click the owner settles, keeps the reply as its
outcome. The owner telling of a reply does exactly what the same reply by mail does.

```quint
pure def mailCounts(fromApplicationSystem: bool, subjectAboutAnApplication: bool): bool =
  fromApplicationSystem or subjectAboutAnApplication

pure def mailScore(employer: bool, role: bool, address: bool, sentOrUncertain: bool): int =
  (if (employer) 3 else 0) + (if (role) 2 else 0) + (if (address) 1 else 0) + (if (sentOrUncertain) 1 else 0)

pure def mailMatches(employer: bool, role: bool, address: bool, sentOrUncertain: bool): bool =
  mailScore(employer, role, address, sentOrUncertain) >= (if (sentOrUncertain) 3 else 5)

pure def lawARoleAloneNeverMatches(address: bool): bool = not(mailMatches(false, true, false, false))

pure def lawAnOpeningNotSentNeedsItsEmployerAndRole(employer: bool, role: bool, address: bool): bool =
  mailMatches(employer, role, address, false) implies (employer and role)

pure def mailMatchesAmong(employer: bool, role: bool, address: bool, sentOrUncertain: bool, someEmployerNamed: bool): bool =
  mailMatches(employer, role, address, sentOrUncertain) and (employer or not(someEmployerNamed))

pure def lawMailNamingAnEmployerNeverMatchesAnother(role: bool, address: bool, sentOrUncertain: bool): bool =
  not(mailMatchesAmong(false, role, address, sentOrUncertain, true))

pure def replyAction(w: Opening, rejection: bool): str =
  if (not(rejection) and canEmployerConfirms(w)) "employerConfirms"
  else if (canReportExternal(w)) "reportExternal"
  else "keep"

pure def lawEveryReplyPutsAnOpeningOnRecord(w: Opening, rejection: bool): bool =
  canReportExternal(w) implies replyAction(w, rejection) != "keep"

pure def lawARejectionNeverConfirms(w: Opening): bool = replyAction(w, true) != "employerConfirms"
```

## Story: Run on the owner's schedule

> As a job seeker or freelancer, I want the agents to look for openings and work them only on the days and
> hours I choose, so that a run never surprises me and never repeats within the interval I set.

### A scheduled run is due only on an allowed day, inside the owner's hours and once its interval has passed

Days and hours are read in the owner's time zone. A tick that is not due changes nothing; a tick that is
due records when it ran before anything else, so a second tick within the interval waits.

```quint
pure def scheduleWait(days: Set[int], day: int, fromHour: int, toHour: int, hour: int,
                      everyMinutes: int, ranBefore: bool, minutesSince: int): str =
  if (not(days.contains(day))) "day"
  else if (hour < fromHour or hour >= toHour) "hours"
  else if (ranBefore and minutesSince < everyMinutes) "interval"
  else ""

pure def scheduleDue(days: Set[int], day: int, fromHour: int, toHour: int, hour: int,
                     everyMinutes: int, ranBefore: bool, minutesSince: int): bool =
  scheduleWait(days, day, fromHour, toHour, hour, everyMinutes, ranBefore, minutesSince) == ""

pure def lawNothingIsDueWithNoDays(day: int, fromHour: int, toHour: int, hour: int,
                                   everyMinutes: int, ranBefore: bool, minutesSince: int): bool =
  not(scheduleDue(Set(), day, fromHour, toHour, hour, everyMinutes, ranBefore, minutesSince))

pure def lawNothingIsDueOutsideTheHours(days: Set[int], day: int, fromHour: int, toHour: int, hour: int,
                                        everyMinutes: int, ranBefore: bool, minutesSince: int): bool =
  (hour < fromHour or hour >= toHour) implies
    not(scheduleDue(days, day, fromHour, toHour, hour, everyMinutes, ranBefore, minutesSince))

pure def lawASecondTickWithinTheIntervalWaits(days: Set[int], day: int, fromHour: int, toHour: int, hour: int,
                                              everyMinutes: int, minutesSince: int): bool =
  minutesSince < everyMinutes implies
    not(scheduleDue(days, day, fromHour, toHour, hour, everyMinutes, true, minutesSince))

pure def lawAnAllowedHourIsDueOnceTheIntervalPassed(days: Set[int], day: int, fromHour: int, toHour: int, hour: int,
                                                    everyMinutes: int, ranBefore: bool, minutesSince: int): bool =
  (days.contains(day) and fromHour <= hour and hour < toHour and (not(ranBefore) or minutesSince >= everyMinutes))
    implies scheduleDue(days, day, fromHour, toHour, hour, everyMinutes, ranBefore, minutesSince)
```

### A scheduled run queues each new posting like any other opening and then works the queue once

Each source is read as `openings` reads it, and each posting is added as one listing, so the same opening
and relevance rules apply. With wanted titles the minimum is at least the title's share, so the posting's
title must name one of them: a role naming none is skipped whatever its description says. A description
that names one adds the description's share, which counts only once the owner sets a minimum above the
title's share. With no wanted titles every posting scores in full; nothing is compared with a resume. A
source that cannot be read or a posting whose form cannot be read is reported, and the tick still reads the
rest and works the queue. In a simulated workspace each form is the openings emulator's local look-alike
of the posting's page.

```quint
pure def wantedBps(wanted: bool, named: bool): int = if (named or not(wanted)) 10000 else 0

pure def scheduledMinimum(wanted: bool, minimum: int): int = if (wanted and minimum < 5500) 5500 else minimum

pure def lawWithoutWantedTitlesEveryPostingScoresInFull(named: bool): bool = wantedBps(false, named) == 10000

pure def lawARoleNamingNoWantedTitleIsSkipped(descriptionBps: int, minimum: int, ageDays: int): bool =
  descriptionBps <= 10000 implies
    not(worthQueueing(relevanceBps(wantedBps(true, false), descriptionBps, 0, false), scheduledMinimum(true, minimum), ageDays))
```
