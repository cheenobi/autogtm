# Owner setup

The owner answers what AutoGTM needs once, in one place: contact facts, eligibility, pay floors and
strategy, the cover letter, the business, its services, channels, marketplace profiles, rates and limits,
clients and tone. Each question can be skipped and changed later. Nothing private is ever kept. What a
person answers about themselves is kept once for the whole workspace and serves every product in it;
what they answer about a business, and the most applications in a day, belong to that product.

## Story: Answer each setup question once

> As a job seeker, freelancer or founder, I want every open question in one list, each answered once and
> never asked again, and nothing private ever kept, so that I never repeat myself.

### A question is open only while its answer is missing and the records still need it

A skipped question counts as answered. A question already answered by the records is shown as answered,
with the records' value: a fact the owner's profile kept before setup held it, the daily limit set on the
switches, or a rate, limit, fee or profile address the gigs settings and listings already hold. A
marketplace's questions are needed only once that marketplace is chosen among the channels.

```quint
pure def questionStatus(answered: bool, skipped: bool, needed: bool, fromRecords: bool): str =
  if (answered or skipped or fromRecords) "answered" else if (needed) "open" else "not_needed"

pure def lawAnAnsweredQuestionIsNeverOpen(needed: bool, fromRecords: bool): bool =
  questionStatus(true, false, needed, fromRecords) == "answered"
```

### An answer is checked, kept with its history and changed only by the owner

Months are `YYYY-MM` with the start not after the end, money is dollars and cents, and an address must be
on the platform's own site. A bad answer saves nothing. Changing an answer adds a version and never
reopens the question. Who answers comes from the signed-in operator, never from the answer.

```quint
pure def answerSaved(valid: bool, looksPrivate: bool, byOwner: bool): bool = valid and not(looksPrivate) and byOwner

pure def lawOnlyTheOwnerAnswers(valid: bool, looksPrivate: bool): bool = not(answerSaved(valid, looksPrivate, false))
```

### No secret is ever asked or kept

Where a platform needs a password, a code, an ID, card or bank number, a date of birth or a home address,
the question only confirms the owner did it there. Every typed answer, note and source is read first, and
one that looks like any of these is refused.

```quint
pure def lawASecretIsNeverKept(valid: bool, byOwner: bool): bool = not(answerSaved(valid, true, byOwner))
```

### A shared answer fills the other side only where it is unanswered

The portfolio link, the business website and LinkedIn serve both the job search and the business.

```quint
pure def carried(other: str, given: str): str = if (other == "") given else other

pure def lawACarryNeverOverwrites(other: str, given: str): bool = other != "" implies carried(other, given) == other
```

### A new owner starts from nothing of anyone else's

A person's answers belong to the workspace they operate and a business's answers to its product, so
another workspace starts with none of them.

```quint
pure def startsWith(owner: int, account: int, value: int): int = if (owner == account) value else 0

pure def lawANewAccountStartsEmpty(owner: int, account: int, value: int): bool =
  owner != account implies startsWith(owner, account, value) == 0
```

### A setup answer is the one record the agents read

The form planner, the queue and the gigs settings read the owner's facts from setup and never from a copy.
A fact given through the answers profile is saved as its setup answer, with the same checks and history,
and a fact the profile kept before setup held it is read only while setup has no answer. The most
applications in one day is the daily limit on the switches: answering it sets that limit. A work
authorization, sponsorship or citizenship fact the profile kept without a country is about the United
States and is read only while the owner chose the United States.

```quint
pure def heldFact(answered: bool, kept: bool): str = if (answered) "setup" else if (kept) "kept" else "none"

pure def lawASetupAnswerIsReadFirst(kept: bool): bool = heldFact(true, kept) == "setup"

pure def keptFactCountry(country: str): bool = country == "united states"

pure def lawAKeptFactIsOnlyAboutTheUnitedStates(country: str): bool =
  keptFactCountry(country) iff country == "united states"
```

### Eligibility is asked for each country the owner chooses, and the address follows the owner's country

Brief markets are free text and never decide a country. Setup asks which countries the owner wants to
work in, one per line, each by its English name, a common older name such as Swaziland, Viet Nam or East
Timor, or its two-letter code, with or without a leading "the", suggesting the country they live in; a
line naming no country, or a region that is not one such as Antarctica or the Canary Islands, is
refused. Work authorization, sponsorship and citizenship are asked once for each chosen country and kept
for that country alone. The country the owner lives in must be one country
and is asked before the state and postal code, in setup and through the answers profile: a two-letter
state and a five-digit ZIP code are asked only of someone in the United States, or, with no country
given, of someone who chose the United States; anyone else gives any region and postal code.

```quint
pure def usShaped(country: str, choseUS: bool): bool = if (country == "") choseUS else country == "United States"

pure def lawAnotherCountryIsNeverUSShaped(country: str, choseUS: bool): bool =
  (country != "" and country != "United States") implies not(usShaped(country, choseUS))

pure def eligibilityAsked(country: str, chosen: Set[str]): bool = chosen.contains(country)

pure def lawEveryChosenCountryIsAsked(country: str, chosen: Set[str]): bool =
  chosen.contains(country) implies eligibilityAsked(country, chosen)

pure def lawNoOtherCountryIsAsked(country: str, chosen: Set[str]): bool =
  not(chosen.contains(country)) implies not(eligibilityAsked(country, chosen))
```

### An eligibility answer fills only a question about the country it was given for

A form question about work authorization, sponsorship or citizenship is filled only when it is one of a
few standard wordings, read whole after Unicode normalization, trimming, lower-casing and collapsing
spaces, with one trailing "?" or ":" and a trailing "(Yes/No)" optional: "Are you (currently) (legally)
authorized, authorised, eligible or permitted to work (in this country, in the country where this role
is located or for which you applied, or in the <country>) (for any employer)?"; "Will you (now or in
the future) require (visa) sponsorship (for employment visa status (e.g., H-1B visa status)) (to work in
the <country>)?", "Will you NOT require sponsorship ...", "Will you now or in the future require us to
sponsor your visa?", "Do you (now or will you in the future) require sponsorship (to work in the
<country>)?" and "Can you work in the <country> without sponsorship?"; "Are you a citizen of the
<country>?", "Are you a(n) <country> citizen?" and "Do you hold or have <country> citizenship?". The
<country> is one country by English name, a common alias such as US, U.S., USA or UK, or a nationality
such as German or American, with or without "the". The question is answered for that country only
while the owner chose it, and, when it names none, for the owner's only chosen country. Any other
wording about these facts is held for the owner. Text before the question's last sentence is allowed
only when it has no country, nationality, visa, sponsorship or citizenship word and the last sentence
names its country; otherwise the question is held. A fact given through the answers profile without a
country is kept for the owner's only chosen country and refused while they chose several or none.

```quint
pure def eligibilityShapes(topic: str): List[str] =
  if (topic == "work_auth") List(
    "are you (currently )?(legally )?(authorized|authorised|eligible|permitted) to work( in this country| in the country (where this role is located|for which you applied)| in (the )?<c>)?( for any employer)?")
  else if (topic == "sponsorship") List(
    "will you (not )?(now or in the future )?require (visa |employment visa )?sponsorship( for employment visa status)?( [(]e[.]g[.],? h-1b visa status[)])?( to work in (the )?<c>)?",
    "will you (now or in the future )?require us to sponsor your visa",
    "do you (now or will you in the future )?require sponsorship( to work in (the )?<c>)?",
    "can you work in (the )?<c> without sponsorship")
  else if (topic == "citizen") List(
    "are you a citizen of (the )?<c>",
    "are you an? <c> citizen",
    "do you (hold|have) <c> citizenship")
  else List()

pure def lawOnlyEligibilityTopicsHaveShapes(topic: str): bool =
  (topic != "work_auth" and topic != "sponsorship" and topic != "citizen") implies eligibilityShapes(topic).length() == 0

pure def lawEachEligibilityTopicHasAShape(topic: str): bool =
  (topic == "work_auth" or topic == "sponsorship" or topic == "citizen") implies eligibilityShapes(topic).length() > 0

pure def askedCountry(shaped: bool, named: List[str], prefaced: bool, prefaceAboutEligibility: bool, chosen: List[str]): str =
  if (not(shaped) or prefaceAboutEligibility) ""
  else if (named.length() == 1 and chosen.select(c => c == named[0]).length() > 0) named[0]
  else if (named.length() == 0 and not(prefaced) and chosen.length() == 1) chosen[0]
  else ""

pure def lawANamedCountryIsAnsweredOnlyForItself(shaped: bool, named: List[str], prefaced: bool, about: bool, chosen: List[str]): bool =
  named.length() == 1 implies
    (askedCountry(shaped, named, prefaced, about, chosen) == named[0] or askedCountry(shaped, named, prefaced, about, chosen) == "")

pure def lawAChosenCountryNamedAloneIsAnswered(named: List[str], prefaced: bool, chosen: List[str]): bool =
  (named.length() == 1 and chosen.select(c => c == named[0]).length() > 0) implies askedCountry(true, named, prefaced, false, chosen) == named[0]

pure def lawAnUnchosenCountryIsHeld(shaped: bool, named: List[str], prefaced: bool, about: bool, chosen: List[str]): bool =
  (named.length() == 1 and chosen.select(c => c == named[0]).length() == 0) implies askedCountry(shaped, named, prefaced, about, chosen) == ""

pure def lawAPlaceWithNoAnswerOrAnotherCountryIsHeld(shaped: bool, named: List[str], prefaced: bool, about: bool, chosen: List[str]): bool =
  (not(shaped) or about) implies askedCountry(shaped, named, prefaced, about, chosen) == ""

pure def lawNoSingleMarketIsAsked(shaped: bool, named: List[str], prefaced: bool, about: bool, chosen: List[str]): bool =
  (named.length() > 1 or (named.length() == 0 and chosen.length() > 1)) implies askedCountry(shaped, named, prefaced, about, chosen) == ""

pure def lawOneChosenCountryAnswersAQuestionNamingNone(chosen: List[str]): bool =
  chosen.length() == 1 implies askedCountry(true, List(), false, false, chosen) == chosen[0]

pure def lawWithNoCountryKnownTheQuestionIsAsked(shaped: bool, prefaced: bool, about: bool, chosen: List[str]): bool =
  chosen.length() != 1 implies askedCountry(shaped, List(), prefaced, about, chosen) == ""

pure def lawAQuestionAfterOtherTextNamesItsCountry(shaped: bool, about: bool, chosen: List[str]): bool =
  askedCountry(shaped, List(), true, about, chosen) == ""
```

### A freelancer's marketplace profiles, rates and limits feed the gigs settings

Each marketplace profile address must be the owner's own page on that marketplace. The lowest hourly
rate becomes the threshold of every service category in the catalog, the monthly and per-marketplace
limits are dollars that start at zero, and the Upwork fee is a percentage from 0 to 15. Each service named
becomes a draft catalog entry with no price. The gigs settings read these through setup and keep any
setting their own records already hold.

```quint
pure def feeAccepted(bps: int): bool = bps >= 0 and bps <= 1500

pure def lawAFeeAboveFifteenPercentIsRefused(bps: int): bool = bps > 1500 implies not(feeAccepted(bps))
```
