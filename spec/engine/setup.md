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
applications in one day is the daily limit on the switches: answering it sets that limit.

```quint
pure def heldFact(answered: bool, kept: bool): str = if (answered) "setup" else if (kept) "kept" else "none"

pure def lawASetupAnswerIsReadFirst(kept: bool): bool = heldFact(true, kept) == "setup"
```

### Eligibility and address questions follow the brief's markets and the owner's country

Brief markets are free text. A market names a country by its English name, its two-letter code, a
nationality ("German") or a city or region of that country ("Brooklyn", "New York City"); a market such as
"Remote", a region of the world or an industry names none. Work authorization, sponsorship and
citizenship are asked once for each country the markets name and for the country the owner lives in, and
each answer is kept for that country alone. When neither the markets nor the owner's country name one,
setup asks which countries the owner wants to work in, and those are asked about as well. The country is
asked before the state and postal code, in setup and when facts arrive through the answers profile: a
two-letter state and a five-digit ZIP code are asked only of someone in the United States, or with no
country given while the United States is among the countries asked about; anyone else gives any region
and postal code. The country the owner lives in and each country they choose must be a country.

```quint
pure def usShaped(country: str, marketsUS: bool): bool = if (country == "") marketsUS else country == "United States"

pure def lawAnotherCountryIsNeverUSShaped(country: str, marketsUS: bool): bool =
  (country != "" and country != "United States") implies not(usShaped(country, marketsUS))

pure def workCountries(marketCountries: Set[str], home: str, chosen: Set[str]): Set[str] =
  Set(home).union(marketCountries.union(chosen)).exclude(Set(""))

pure def countriesAsked(marketCountries: Set[str], home: str): bool =
  Set(home).union(marketCountries).exclude(Set("")).size() == 0

pure def lawTheHomeCountryIsAlwaysAsked(marketCountries: Set[str], home: str, chosen: Set[str]): bool =
  home != "" implies workCountries(marketCountries, home, chosen).contains(home)

pure def lawEveryCountryTheMarketsNameIsAsked(marketCountries: Set[str], home: str, chosen: Set[str]): bool =
  marketCountries.exclude(Set("")).subseteq(workCountries(marketCountries, home, chosen))

pure def lawEveryChosenCountryIsAsked(marketCountries: Set[str], home: str, chosen: Set[str]): bool =
  chosen.exclude(Set("")).subseteq(workCountries(marketCountries, home, chosen))

pure def lawAKnownCountryNeedsNoCountryQuestion(marketCountries: Set[str], home: str): bool =
  home != "" implies not(countriesAsked(marketCountries, home))

pure def lawNoKnownCountryAsksForThem(home: str): bool = countriesAsked(Set(), home) == (home == "")
```

### An eligibility answer fills only a question about the market it was given for

A form question about work authorization, sponsorship or citizenship is about the one country it names,
recognized the same way as a market, nationalities included ("German citizenship" is about Germany); a
region of the world it names is a place no answer is given for. When it names none it is about the one
country the brief's markets name; when the markets name none it is about the country the owner lives in,
or with no country given the one country the owner chose. A question naming several places, or naming
none while the markets name several countries or nothing at all is known, is about no single country and
is asked. A fact given through the answers profile without a country is kept for the country a question
naming none would be about, and refused when there is no such country. A country has one name, so "US",
"USA" and "United States" are one country.

```quint
pure def askedMarket(named: List[str], marketCountries: List[str], home: str, chosen: List[str]): str =
  if (named.length() == 1) named[0]
  else if (named.length() > 1) ""
  else if (marketCountries.length() == 1) marketCountries[0]
  else if (marketCountries.length() > 1) ""
  else if (home != "") home
  else if (chosen.length() == 1) chosen[0]
  else ""

pure def lawANamedCountryIsAnsweredOnlyForItself(named: List[str], marketCountries: List[str], home: str, chosen: List[str]): bool =
  named.length() == 1 implies askedMarket(named, marketCountries, home, chosen) == named[0]

pure def lawNoSingleMarketIsAsked(named: List[str], marketCountries: List[str], home: str, chosen: List[str]): bool =
  (named.length() > 1 or (named.length() == 0 and marketCountries.length() > 1)) implies askedMarket(named, marketCountries, home, chosen) == ""

pure def lawAFreeTextBriefAsksAboutTheHomeCountry(home: str, chosen: List[str]): bool =
  home != "" implies askedMarket(List(), List(), home, chosen) == home

pure def lawWithNoCountryKnownTheQuestionIsAsked(chosen: List[str]): bool =
  chosen.length() != 1 implies askedMarket(List(), List(), "", chosen) == ""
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
