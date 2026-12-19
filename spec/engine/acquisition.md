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

Acquisition must be running (see the pause rule below), no LinkedIn block or verification request may be
on record, the count of invites sent since midnight in the owner's time zone (set in acquisition
settings, UTC until set) must be under the daily limit (0 means no limit), the contact must have a
LinkedIn address, must not be excluded by the product brief, and must not be already connected, already
invited, further along (accepted, engaged, an inbound lead, in discovery, a proposal or won), parked or
marked do-not-contact, and the actor must be the owner or an agent the owner allowed. A profile check
must pass the same status test. Any other outcome (accepted, already connected, wrong person,
unavailable) may follow any status except do-not-contact and the stages past accepted (engaged, an
inbound lead, discovery, a proposal or won), so no outcome demotes a won contact, lifts a do-not-contact
mark or opens a closed contact to another invite.

```quint
pure def inviteClosed(status: str): bool =
  Set("already_connected", "parked", "do_not_contact", "invite_sent", "accepted", "engaged", "inbound_lead",
      "discovery", "proposal", "won").contains(status)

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

pure def lawNoSecondInviteForAWonContact(running: bool, blocked: bool, sentToday: int, limit: int, hasLinkedin: bool,
                                         byOwner: bool, agentsMayRecord: bool): bool =
  not(inviteRecordable(running, blocked, sentToday, limit, hasLinkedin, inviteClosed("won"), byOwner, agentsMayRecord))
    and not(inviteRecordable(running, blocked, sentToday, limit, hasLinkedin, inviteClosed("accepted"), byOwner, agentsMayRecord))

pure def inviteExternal(act: str): bool = Set("queued", "sent").contains(act)

pure def pastAccepted(status: str): bool =
  Set("do_not_contact", "engaged", "inbound_lead", "discovery", "proposal", "won").contains(status)

pure def inviteOutcomeAllowed(status: str, act: str): bool =
  if (inviteExternal(act) or act == "profile_checked") not(inviteClosed(status)) else not(pastAccepted(status))

pure def inviteOutcomeRecordable(running: bool, blocked: bool, sentToday: int, limit: int, hasLinkedin: bool,
                                 status: str, act: str, excludedByBrief: bool, byOwner: bool,
                                 agentsMayRecord: bool): bool =
  inviteOutcomeAllowed(status, act) and (byOwner or agentsMayRecord)
  and (not(inviteExternal(act))
       or inviteRecordable(running, blocked, sentToday, limit, hasLinkedin, inviteClosed(status) or excludedByBrief,
                           byOwner, agentsMayRecord))

pure def lawNoOutcomeReopensAWonContact(running: bool, blocked: bool, sentToday: int, limit: int, hasLinkedin: bool,
                                        act: str, excludedByBrief: bool, byOwner: bool,
                                        agentsMayRecord: bool): bool =
  not(inviteOutcomeRecordable(running, blocked, sentToday, limit, hasLinkedin, "won", act, excludedByBrief,
                              byOwner, agentsMayRecord))
    and not(inviteOutcomeRecordable(running, blocked, sentToday, limit, hasLinkedin, "do_not_contact", act,
                                    excludedByBrief, byOwner, agentsMayRecord))

pure def lawNoInviteForAPersonTheBriefExcludes(running: bool, blocked: bool, sentToday: int, limit: int,
                                               hasLinkedin: bool, status: str, byOwner: bool,
                                               agentsMayRecord: bool): bool =
  not(inviteOutcomeRecordable(running, blocked, sentToday, limit, hasLinkedin, status, "sent", true, byOwner,
                              agentsMayRecord))
    and not(inviteOutcomeRecordable(running, blocked, sentToday, limit, hasLinkedin, status, "queued", true, byOwner,
                                    agentsMayRecord))
```

### Only the workspace operator at a terminal acts as the owner

A request counts as the owner's only when it names the owner, comes from the workspace's own operator,
and arrives at an interactive terminal. The same words from an agent's channel count as the agent's, and
the history records the agent.

```quint
pure def actorIsOwner(claimsOwner: bool, workspaceOperator: bool, terminal: bool): bool =
  claimsOwner and workspaceOperator and terminal

pure def lawNoOwnerFromAnAgentsChannel(claimsOwner: bool, workspaceOperator: bool): bool =
  not(actorIsOwner(claimsOwner, workspaceOperator, false))
```

### An import keeps out people the brief excludes and the owner's own accounts

Each imported row is checked against the brief's exclusions by name, company, title, email domain and
LinkedIn address. A row without a work email (no email, or a personal address such as gmail) is checked
by those fields alone and is not refused for lacking an employer domain, because a connection export
often has none. A row whose LinkedIn address or email is
one of the workspace's own sender accounts is refused too. Every refused row is reported with its
position and what to fix. Exclusions added later keep an imported person out of the queue.

```quint
pure def importAdmitted(looksPrivate: bool, hasRoute: bool, excludedByBrief: bool, ownAccount: bool): bool =
  not(looksPrivate) and hasRoute and not(excludedByBrief) and not(ownAccount)

pure def lawAnExcludedPersonIsNeverImported(looksPrivate: bool, hasRoute: bool, ownAccount: bool): bool =
  not(importAdmitted(looksPrivate, hasRoute, true, ownAccount))
```

### A connection note introduces the owner in at most 200 characters with no pitch

No price, offer, audit, call request or claim about the person's work. A refusal names the word to take
out and the note's length.

```quint
pure def inviteNoteOk(chars: int, pitch: bool): bool = chars > 0 and chars <= 200 and not(pitch)

pure def lawAPitchIsNeverANote(chars: int): bool = not(inviteNoteOk(chars, true))
```

## Story: Plan content for a brand

> As a brand owner, I want every post and free resource approved by me in its exact version before it is
> scheduled or published, so that nothing goes out that I did not read.

### A post moves from idea to review, approval, schedule and publication, and only the owner approves

A post can be parked from any stage before publication and reopened as a draft; a published post stays
published.

```quint
pure def postStep(stage: str, act: str, byOwner: bool, resourceApproved: bool): str =
  if (act == "park" and stage != "published") "parked"
  else if (act == "reopen" and stage == "parked") "drafted"
  else if (act == "submit" and stage == "drafted") "in_review"
  else if (act == "approve" and stage == "in_review" and byOwner and resourceApproved) "approved"
  else if (act == "schedule" and stage == "approved" and resourceApproved) "scheduled"
  else if (act == "unschedule" and stage == "scheduled") "approved"
  else if (act == "publish" and (stage == "approved" or stage == "scheduled") and resourceApproved) "published"
  else stage

pure def lawOnlyTheOwnerApproves(stage: str, resourceApproved: bool): bool =
  postStep(stage, "approve", false, resourceApproved) != "approved" or stage == "approved"

pure def lawAPublishedPostStaysPublished(act: str, byOwner: bool, resourceApproved: bool): bool =
  postStep("published", act, byOwner, resourceApproved) == "published"
```

### An edit after approval sends the post back to review

The LinkedIn and X drafts are written apart: the X draft is at most 280 characters and differs from the
LinkedIn draft. The drafts of a published post are what went out, so they are not rewritten; a new
version is a new post.

```quint
pure def stageAfterEdit(stage: str): str =
  if (stage == "approved" or stage == "scheduled") "in_review" else if (stage == "idea") "drafted" else stage

pure def draftEditable(stage: str, touched: bool): bool = not(stage == "published" and touched)

pure def lawAPublishedDraftIsNeverRewritten(stage: str): bool =
  stage == "published" implies not(draftEditable(stage, true))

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

Acquisition is paused while its own pause, the product's pause or a workspace lockdown is on.

```quint
pure def acquisitionPaused(own: bool, product: bool, lockdown: bool): bool = own or product or lockdown

pure def acquisitionWrite(paused: bool, external: bool): bool = not(paused and external)

pure def lawALockdownStopsInvites(own: bool, product: bool): bool =
  not(acquisitionWrite(acquisitionPaused(own, product, true), true))
    and not(acquisitionWrite(acquisitionPaused(own, true, false), true))
```
