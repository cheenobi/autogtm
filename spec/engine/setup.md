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

```rules
Compute questionStatus(answered of boolean, skipped of boolean, needed of boolean, fromRecords of boolean) returning string using
  if (answered or skipped or fromRecords) "answered" else if (needed) "open" else "not_needed".

Check lawAnAnsweredQuestionIsNeverOpen(needed of boolean, fromRecords of boolean) when
  questionStatus(true, false, needed, fromRecords) is "answered".
```

### An answer is checked, kept with its history and changed only by the owner

Months are `YYYY-MM` with the start not after the end, money is dollars and cents, and an address must be
on the platform's own site. A bad answer saves nothing. Changing an answer adds a version and never
reopens the question. Who answers comes from the signed-in operator, never from the answer.

```rules
Check answerSaved(valid of boolean, looksPrivate of boolean, byOwner of boolean) when valid and not(looksPrivate) and byOwner.

Check lawOnlyTheOwnerAnswers(valid of boolean, looksPrivate of boolean) when not(answerSaved(valid, looksPrivate, false)).
```

### No secret is ever asked or kept

Where a platform needs a password, a code, an ID, card or bank number, a date of birth or a home address,
the question only confirms the owner did it there. Every typed answer, note and source is read first, and
one that looks like any of these is refused.

```rules
Check lawASecretIsNeverKept(valid of boolean, byOwner of boolean) when not(answerSaved(valid, true, byOwner)).
```

### A shared answer fills the other side only where it is unanswered

The portfolio link, the business website and LinkedIn serve both the job search and the business.

```rules
Compute carried(other of string, given of string) returning string using if (other is "") given else other.

Check lawACarryNeverOverwrites(other of string, given of string) when other is not "" implies carried(other, given) is other.
```

### A new owner starts from nothing of anyone else's

A person's answers belong to the workspace they operate and a business's answers to its product, so
another workspace starts with none of them.

```rules
Compute ownAnswer(owner of integer, account of integer, value of integer) returning integer using if (owner is account) value else 0.

Check lawANewAccountStartsEmpty(owner of integer, account of integer, value of integer) when
  owner is not account implies ownAnswer(owner, account, value) is 0.
```

### A setup answer is the one record the agents read

The form planner, the queue and the gigs settings read the owner's facts from setup and never from a copy.
A fact given through the answers profile is saved as its setup answer, with the same checks and history,
and a fact the profile kept before setup held it is read only while setup has no answer. The most
applications in one day is the daily limit on the switches: answering it sets that limit. A work
authorization, sponsorship or citizenship fact the profile kept without a country is about the United
States and is read only while the owner chose the United States.

```rules
Compute heldFact(answered of boolean, kept of boolean) returning string using if (answered) "setup" else if (kept) "kept" else "none".

Check lawASetupAnswerIsReadFirst(kept of boolean) when heldFact(true, kept) is "setup".

Check keptFactCountry(country of string) when country is "united states".

Check lawAKeptFactIsOnlyAboutTheUnitedStates(country of string) when
  keptFactCountry(country) iff country is "united states".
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

```rules
Check usShaped(country of string, choseUS of boolean) when if (country is "") choseUS else country is "United States".

Check lawAnotherCountryIsNeverUSShaped(country of string, choseUS of boolean) when
  (country is not "" and country is not "United States") implies not(usShaped(country, choseUS)).

Check eligibilityAsked(country of string, chosen of Set[string]) when chosen.contains(country).

Check lawEveryChosenCountryIsAsked(country of string, chosen of Set[string]) when
  chosen.contains(country) implies eligibilityAsked(country, chosen).

Check lawNoOtherCountryIsAsked(country of string, chosen of Set[string]) when
  not(chosen.contains(country)) implies not(eligibilityAsked(country, chosen)).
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

```rules
Compute eligibilityShapes(topic of string) returning List[string] using
  if (topic is "work_auth") List(
    "are you (currently )?(legally )?(authorized|authorised|eligible|permitted) to work( in this country| in the country (where this role is located|for which you applied)| in (the )?<c>)?( for any employer)?")
  else if (topic is "sponsorship") List(
    "will you (not )?(now or in the future )?require (visa |employment visa )?sponsorship( for employment visa status)?( [(]e[.]g[.],? h-1b visa status[)])?( to work in (the )?<c>)?",
    "will you (now or in the future )?require us to sponsor your visa",
    "do you (now or will you in the future )?require sponsorship( to work in (the )?<c>)?",
    "can you work in (the )?<c> without sponsorship")
  else if (topic is "citizen") List(
    "are you a citizen of (the )?<c>",
    "are you an? <c> citizen",
    "do you (hold|have) <c> citizenship")
  else List().

Check lawOnlyEligibilityTopicsHaveShapes(topic of string) when
  (topic is not "work_auth" and topic is not "sponsorship" and topic is not "citizen") implies eligibilityShapes(topic).length() is 0.

Check lawEachEligibilityTopicHasAShape(topic of string) when
  (topic is "work_auth" or topic is "sponsorship" or topic is "citizen") implies eligibilityShapes(topic).length() is greater than 0.

Compute askedCountry(shaped of boolean, named of List[string], prefaced of boolean, prefaceAboutEligibility of boolean, chosen of List[string]) returning string using
  if (not(shaped) or prefaceAboutEligibility) ""
  else if (named.length() is 1 and chosen.select(c gives c is named[0]).length() is greater than 0) named[0]
  else if (named.length() is 0 and not(prefaced) and chosen.length() is 1) chosen[0]
  else "".

Check lawANamedCountryIsAnsweredOnlyForItself(shaped of boolean, named of List[string], prefaced of boolean, about of boolean, chosen of List[string]) when
  named.length() is 1 implies
    (askedCountry(shaped, named, prefaced, about, chosen) is named[0] or askedCountry(shaped, named, prefaced, about, chosen) is "").

Check lawAChosenCountryNamedAloneIsAnswered(named of List[string], prefaced of boolean, chosen of List[string]) when
  (named.length() is 1 and chosen.select(c gives c is named[0]).length() is greater than 0) implies askedCountry(true, named, prefaced, false, chosen) is named[0].

Check lawAnUnchosenCountryIsHeld(shaped of boolean, named of List[string], prefaced of boolean, about of boolean, chosen of List[string]) when
  (named.length() is 1 and chosen.select(c gives c is named[0]).length() is 0) implies askedCountry(shaped, named, prefaced, about, chosen) is "".

Check lawAPlaceWithNoAnswerOrAnotherCountryIsHeld(shaped of boolean, named of List[string], prefaced of boolean, about of boolean, chosen of List[string]) when
  (not(shaped) or about) implies askedCountry(shaped, named, prefaced, about, chosen) is "".

Check lawNoSingleMarketIsAsked(shaped of boolean, named of List[string], prefaced of boolean, about of boolean, chosen of List[string]) when
  (named.length() is greater than 1 or (named.length() is 0 and chosen.length() is greater than 1)) implies askedCountry(shaped, named, prefaced, about, chosen) is "".

Check lawOneChosenCountryAnswersAQuestionNamingNone(chosen of List[string]) when
  chosen.length() is 1 implies askedCountry(true, List(), false, false, chosen) is chosen[0].

Check lawWithNoCountryKnownTheQuestionIsAsked(shaped of boolean, prefaced of boolean, about of boolean, chosen of List[string]) when
  chosen.length() is not 1 implies askedCountry(shaped, List(), prefaced, about, chosen) is "".

Check lawAQuestionAfterOtherTextNamesItsCountry(shaped of boolean, about of boolean, chosen of List[string]) when
  askedCountry(shaped, List(), true, about, chosen) is "".
```

### A freelancer's marketplace profiles, rates and limits feed the gigs settings

Each marketplace profile address must be the owner's own page on that marketplace. The lowest hourly
rate becomes the threshold of every service category in the catalog, the monthly and per-marketplace
limits are dollars that start at zero, and the Upwork fee is a percentage from 0 to 15. Each service named
becomes a draft catalog entry with no price. The gigs settings read these through setup and keep any
setting their own records already hold.

```rules
Check feeAccepted(bps of integer) when bps is at least 0 and bps is at most 1500.

Check lawAFeeAboveFifteenPercentIsRefused(bps of integer) when bps is greater than 1500 implies not(feeAccepted(bps)).
```
