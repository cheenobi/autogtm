# Client and brand acquisition

A person or studio promotes their brand and finds clients: imported contacts, a LinkedIn connection
queue, a content plan for LinkedIn and X, and free resources. Nothing here contacts a platform: the owner,
or a browser agent the owner allowed, acts in their own signed-in account, and AutoGTM records each action
with its time and who did it. Acquisition has its own pause, separate from the job search.

## Story: Grow a network for a brand

> As a freelancer or brand owner, I want imported contacts queued for a LinkedIn connection within my
> limits and with a plain note, so that I build a network without spamming anyone.

### A second import keeps every status, note and history

Contacts are matched within one product by LinkedIn address, then email, then source id; a match fills
only empty fields.

```quint
pure def importedField(existing: str, incoming: str): str = if (existing == "") incoming else existing

pure def lawAnImportNeverOverwrites(existing: str, incoming: str): bool =
  existing != "" implies importedField(existing, incoming) == existing
```

### An invite is recorded only within the product's own gates

Acquisition must be running, no LinkedIn block or verification request may be on record, the day's count
must be under the daily limit (0 means no limit), the contact must have a LinkedIn address and not be
already connected, parked or marked do-not-contact, and the actor must be the owner or an agent the owner
allowed.

```quint
pure def inviteRecordable(running: bool, blocked: bool, sentToday: int, limit: int, hasLinkedin: bool,
                          setAside: bool, byOwner: bool, agentsMayRecord: bool): bool =
  running and not(blocked) and (limit == 0 or sentToday < limit) and hasLinkedin and not(setAside)
  and (byOwner or agentsMayRecord)

pure def lawNoInvitePastTheDailyLimit(running: bool, blocked: bool, sentToday: int, limit: int, hasLinkedin: bool,
                                      setAside: bool, byOwner: bool, agentsMayRecord: bool): bool =
  (limit > 0 and sentToday >= limit)
    implies not(inviteRecordable(running, blocked, sentToday, limit, hasLinkedin, setAside, byOwner, agentsMayRecord))

pure def lawNoInviteFromAnAgentTheOwnerDidNotAllow(running: bool, blocked: bool, sentToday: int, limit: int,
                                                   hasLinkedin: bool, setAside: bool): bool =
  not(inviteRecordable(running, blocked, sentToday, limit, hasLinkedin, setAside, false, false))
```

### A connection note introduces the owner in at most 200 characters with no pitch

No price, offer, audit, call request or claim about the person's work.

```quint
pure def inviteNoteOk(chars: int, pitch: bool): bool = chars > 0 and chars <= 200 and not(pitch)

pure def lawAPitchIsNeverANote(chars: int): bool = not(inviteNoteOk(chars, true))
```

## Story: Plan content for a brand

> As a brand owner, I want every post and free resource approved by me in its exact version before it is
> scheduled or published, so that nothing goes out that I did not read.

### A post moves from idea to review, approval, schedule and publication, and only the owner approves

```quint
pure def postStep(stage: str, act: str, byOwner: bool, resourceApproved: bool): str =
  if (act == "park") "parked"
  else if (act == "reopen" and stage == "parked") "drafted"
  else if (act == "submit" and stage == "drafted") "in_review"
  else if (act == "approve" and stage == "in_review" and byOwner and resourceApproved) "approved"
  else if (act == "schedule" and stage == "approved" and resourceApproved) "scheduled"
  else if (act == "unschedule" and stage == "scheduled") "approved"
  else if (act == "publish" and (stage == "approved" or stage == "scheduled") and resourceApproved) "published"
  else stage

pure def lawOnlyTheOwnerApproves(stage: str, resourceApproved: bool): bool =
  postStep(stage, "approve", false, resourceApproved) != "approved" or stage == "approved"
```

### An edit after approval sends the post back to review

The LinkedIn and X drafts are written apart: the X draft is at most 280 characters and differs from the
LinkedIn draft.

```quint
pure def stageAfterEdit(stage: str): str =
  if (stage == "approved" or stage == "scheduled") "in_review" else if (stage == "idea") "drafted" else stage

pure def xDraftOk(chars: int, sameAsLinkedin: bool): bool = chars <= 280 and not(sameAsLinkedin)

pure def lawAnEditedApprovalIsReviewedAgain(stage: str): bool =
  (stage == "approved" or stage == "scheduled") implies stageAfterEdit(stage) == "in_review"
```

### A person is tagged only by the owner, with a reason, at most three per post

Suggestions are connected people at companies linked to the post and in its audience; nobody marked
do-not-contact is tagged.

```quint
pure def tagAllowed(byOwner: bool, hasReason: bool, tagged: int, doNotContact: bool): bool =
  byOwner and hasReason and tagged < 3 and not(doNotContact)

pure def lawNoFourthTag(byOwner: bool, hasReason: bool, doNotContact: bool): bool = not(tagAllowed(byOwner, hasReason, 3, doNotContact))
```

### A free resource is approved only with its audience, scope and time required, and a change needs approval again

```quint
pure def resourceApprovable(byOwner: bool, audience: bool, scope: bool, timeRequired: bool): bool =
  byOwner and audience and scope and timeRequired

pure def lawAResourceWithoutScopeWaits(byOwner: bool, audience: bool, timeRequired: bool): bool =
  not(resourceApprovable(byOwner, audience, false, timeRequired))
```

### A paused acquisition records drafts and notes but no invite, schedule or publication

```quint
pure def acquisitionWrite(paused: bool, external: bool): bool = not(paused and external)
```
