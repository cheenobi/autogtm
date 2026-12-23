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

```rules
Compute importedField(existing of string, incoming of string) returning string using if (existing is "") incoming else existing.

Check lawAnImportNeverOverwrites(existing of string, incoming of string) when
  existing is not "" implies importedField(existing, incoming) is existing.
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

```rules
Check inviteClosed(status of string) when
  Set("already_connected", "parked", "do_not_contact", "invite_sent", "accepted", "engaged", "inbound_lead",
      "discovery", "proposal", "won").contains(status).

Check inviteRecordable(running of boolean, blocked of boolean, sentToday of integer, limit of integer, hasLinkedin of boolean,
                          setAside of boolean, byOwner of boolean, agentsMayRecord of boolean) when
  running and not(blocked) and (limit is 0 or sentToday is less than limit) and hasLinkedin and not(setAside)
  and (byOwner or agentsMayRecord).

Check lawNoInvitePastTheDailyLimit(running of boolean, blocked of boolean, sentToday of integer, limit of integer, hasLinkedin of boolean,
                                      setAside of boolean, byOwner of boolean, agentsMayRecord of boolean) when
  (limit is greater than 0 and sentToday is at least limit)
    implies not(inviteRecordable(running, blocked, sentToday, limit, hasLinkedin, setAside, byOwner, agentsMayRecord)).

Check lawNoInviteFromAnAgentTheOwnerDidNotAllow(running of boolean, blocked of boolean, sentToday of integer, limit of integer,
                                                   hasLinkedin of boolean, setAside of boolean) when
  not(inviteRecordable(running, blocked, sentToday, limit, hasLinkedin, setAside, false, false)).

Check lawNoSecondInviteForAWonContact(running of boolean, blocked of boolean, sentToday of integer, limit of integer, hasLinkedin of boolean,
                                         byOwner of boolean, agentsMayRecord of boolean) when
  not(inviteRecordable(running, blocked, sentToday, limit, hasLinkedin, inviteClosed("won"), byOwner, agentsMayRecord))
    and not(inviteRecordable(running, blocked, sentToday, limit, hasLinkedin, inviteClosed("accepted"), byOwner, agentsMayRecord)).

Check inviteExternal(act of string) when Set("queued", "sent").contains(act).

Check pastAccepted(status of string) when
  Set("do_not_contact", "engaged", "inbound_lead", "discovery", "proposal", "won").contains(status).

Check inviteOutcomeAllowed(status of string, act of string) when
  if (inviteExternal(act) or act is "profile_checked") not(inviteClosed(status)) else not(pastAccepted(status)).

Check inviteOutcomeRecordable(running of boolean, blocked of boolean, sentToday of integer, limit of integer, hasLinkedin of boolean,
                                 status of string, act of string, excludedByBrief of boolean, byOwner of boolean,
                                 agentsMayRecord of boolean) when
  inviteOutcomeAllowed(status, act) and (byOwner or agentsMayRecord)
  and (not(inviteExternal(act))
       or inviteRecordable(running, blocked, sentToday, limit, hasLinkedin, inviteClosed(status) or excludedByBrief,
                           byOwner, agentsMayRecord)).

Check lawNoOutcomeReopensAWonContact(running of boolean, blocked of boolean, sentToday of integer, limit of integer, hasLinkedin of boolean,
                                        act of string, excludedByBrief of boolean, byOwner of boolean,
                                        agentsMayRecord of boolean) when
  not(inviteOutcomeRecordable(running, blocked, sentToday, limit, hasLinkedin, "won", act, excludedByBrief,
                              byOwner, agentsMayRecord))
    and not(inviteOutcomeRecordable(running, blocked, sentToday, limit, hasLinkedin, "do_not_contact", act,
                                    excludedByBrief, byOwner, agentsMayRecord)).

Check lawNoInviteForAPersonTheBriefExcludes(running of boolean, blocked of boolean, sentToday of integer, limit of integer,
                                               hasLinkedin of boolean, status of string, byOwner of boolean,
                                               agentsMayRecord of boolean) when
  not(inviteOutcomeRecordable(running, blocked, sentToday, limit, hasLinkedin, status, "sent", true, byOwner,
                              agentsMayRecord))
    and not(inviteOutcomeRecordable(running, blocked, sentToday, limit, hasLinkedin, status, "queued", true, byOwner,
                                    agentsMayRecord)).
```

### Only the workspace operator at a terminal acts as the owner

A request counts as the owner's only when it names the owner, comes from the workspace's own operator,
and arrives at an interactive terminal. The same words from an agent's channel count as the agent's, and
the history records the agent.

```rules
Check actorIsOwner(claimsOwner of boolean, workspaceOperator of boolean, terminal of boolean) when
  claimsOwner and workspaceOperator and terminal.

Check lawNoOwnerFromAnAgentsChannel(claimsOwner of boolean, workspaceOperator of boolean) when
  not(actorIsOwner(claimsOwner, workspaceOperator, false)).
```

### An import keeps out people the brief excludes and the owner's own accounts

Each imported row is checked against the brief's exclusions by name, company, title, email domain and
LinkedIn address. A row without a work email (no email, or a personal address such as gmail) is checked
by those fields alone and is not refused for lacking an employer domain, because a connection export
often has none. A row whose LinkedIn address or email is
one of the workspace's own sender accounts is refused too. Every refused row is reported with its
position and what to fix. Exclusions added later keep an imported person out of the queue.

```rules
Check importAdmitted(looksPrivate of boolean, hasRoute of boolean, excludedByBrief of boolean, ownAccount of boolean) when
  not(looksPrivate) and hasRoute and not(excludedByBrief) and not(ownAccount).

Check lawAnExcludedPersonIsNeverImported(looksPrivate of boolean, hasRoute of boolean, ownAccount of boolean) when
  not(importAdmitted(looksPrivate, hasRoute, true, ownAccount)).
```

### A connection note introduces the owner in at most 200 characters with no pitch

No price, offer, audit, call request or claim about the person's work. A refusal names the word to take
out and the note's length.

```rules
Check inviteNoteOk(chars of integer, pitch of boolean) when chars is greater than 0 and chars is at most 200 and not(pitch).

Check lawAPitchIsNeverANote(chars of integer) when not(inviteNoteOk(chars, true)).
```

## Story: Plan content for a brand

> As a brand owner, I want every post and free resource approved by me in its exact version before it is
> scheduled or published, so that nothing goes out that I did not read.

### A post moves from idea to review, approval, schedule and publication, and only the owner approves

A post can be parked from any stage before publication and reopened as a draft; a published post stays
published.

```rules
Compute postStep(stage of string, act of string, byOwner of boolean, resourceApproved of boolean) returning string using
  if (act is "park" and stage is not "published") "parked"
  else if (act is "reopen" and stage is "parked") "drafted"
  else if (act is "submit" and stage is "drafted") "in_review"
  else if (act is "approve" and stage is "in_review" and byOwner and resourceApproved) "approved"
  else if (act is "schedule" and stage is "approved" and resourceApproved) "scheduled"
  else if (act is "unschedule" and stage is "scheduled") "approved"
  else if (act is "publish" and (stage is "approved" or stage is "scheduled") and resourceApproved) "published"
  else stage.

Check lawOnlyTheOwnerApproves(stage of string, resourceApproved of boolean) when
  postStep(stage, "approve", false, resourceApproved) is not "approved" or stage is "approved".

Check lawAPublishedPostStaysPublished(act of string, byOwner of boolean, resourceApproved of boolean) when
  postStep("published", act, byOwner, resourceApproved) is "published".
```

### An edit after approval sends the post back to review

The LinkedIn and X drafts are written apart: the X draft is at most 280 characters and differs from the
LinkedIn draft. The drafts of a published post are what went out, so they are not rewritten; a new
version is a new post.

```rules
Compute stageAfterEdit(stage of string) returning string using
  if (stage is "approved" or stage is "scheduled") "in_review" else if (stage is "idea") "drafted" else stage.

Check draftEditable(stage of string, touched of boolean) when not(stage is "published" and touched).

Check lawAPublishedDraftIsNeverRewritten(stage of string) when
  stage is "published" implies not(draftEditable(stage, true)).

Check xDraftOk(chars of integer, sameAsLinkedin of boolean) when chars is at most 280 and not(sameAsLinkedin).

Check lawAnEditedApprovalIsReviewedAgain(stage of string) when
  (stage is "approved" or stage is "scheduled") implies stageAfterEdit(stage) is "in_review".
```

### A person is tagged only by the owner, with a reason, at most three per post

Suggestions are connected people at companies linked to the post and in its audience; nobody marked
do-not-contact is tagged.

```rules
Check tagAllowed(byOwner of boolean, hasReason of boolean, tagged of integer, doNotContact of boolean) when
  byOwner and hasReason and tagged is less than 3 and not(doNotContact).

Check lawNoFourthTag(byOwner of boolean, hasReason of boolean, doNotContact of boolean) when not(tagAllowed(byOwner, hasReason, 3, doNotContact)).
```

### A free resource is approved only with its audience, scope and time required, and a change needs approval again

```rules
Check resourceApprovable(byOwner of boolean, audience of boolean, scope of boolean, timeRequired of boolean) when
  byOwner and audience and scope and timeRequired.

Check lawAResourceWithoutScopeWaits(byOwner of boolean, audience of boolean, timeRequired of boolean) when
  not(resourceApprovable(byOwner, audience, false, timeRequired)).
```

### A paused acquisition records drafts and notes but no invite, schedule or publication

Acquisition is paused while its own pause, the product's pause or a workspace lockdown is on.

```rules
Check acquisitionPaused(own of boolean, product of boolean, lockdown of boolean) when own or product or lockdown.

Check acquisitionWrite(paused of boolean, external of boolean) when not(paused and external).

Check lawALockdownStopsInvites(own of boolean, product of boolean) when
  not(acquisitionWrite(acquisitionPaused(own, product, true), true))
    and not(acquisitionWrite(acquisitionPaused(own, true, false), true)).
```
