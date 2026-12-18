# Owner setup

The owner answers what AutoGTM needs once, in one place: contact facts, eligibility, pay floors and
strategy, the cover letter, the business, its services, channels, clients and tone. Each question can be
skipped and changed later. Nothing private is ever kept.

## Story: Answer each setup question once

> As a job seeker, freelancer or founder, I want every open question in one list, each answered once and
> never asked again, and nothing private ever kept, so that I never repeat myself.

### A question is open only while its answer is missing and the records still need it

A skipped question counts as answered. A question already answered by the records is shown as answered.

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

```quint
pure def startsWith(owner: int, account: int, value: int): int = if (owner == account) value else 0

pure def lawANewAccountStartsEmpty(owner: int, account: int, value: int): bool =
  owner != account implies startsWith(owner, account, value) == 0
```
