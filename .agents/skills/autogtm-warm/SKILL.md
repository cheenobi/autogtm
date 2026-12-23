---
name: autogtm-warm
description: Start with people the operator already knows. Use for "who do I know", "ask for intros", "friends and family", "referrals", "who could introduce me to X", or before any cold email on a new project.
---

# Ask the people you already know

A warm message beats a cold one. Do this first on a new project, and again whenever a target company comes up. The operator owns these relationships, so the operator chooses the names and sends the messages.

## Steps

1. Ask for the source and its limits. Good ones are the operator's memory, a search they run in their own mail, a list they paste, or their own contacts export. Agree on the account, the dates and the purpose. Ask for a summary when a message is private.
2. Prompt their memory with five questions:
   - Who has complained to you about this problem?
   - Who would tell you the truth about it?
   - Who bought from you, worked with you or hired you before?
   - Who knows everyone in this field?
   - Which three companies on our list do you have any link to?
3. Sort the names. **Feedback**: would use it or knows the problem. **Introducer**: knows someone on the list. **Reach**: has an audience that would care. Drop anyone without a real past exchange and one reason they would care.
4. Check each name against the ledger with `pnpm -s gtm --live prospecting PRODUCT`. If the company is there, mark it as the operator's: `{"op":"company", ..., "status":"relationship"}` with all its other fields unchanged. That stops cold email to it.
5. Write one message per person, with the operator, in their voice. Ask for one thing. Leave an easy way out.
6. The operator sends it from their own account. Record the next step: `{"op":"followup","contactId":"ID","owner":"ALIAS","due":"YYYY-MM-DD","next":"Ask Dana whether the note went out","status":"open"}`.
7. When someone agrees to introduce you, the company opens again. Set its `status` back to `prospect` first, because a `relationship` accepts no signals or outreach. Then save the introduction: `{"op":"signal","domain":"DOMAIN","kind":"referral","source":"PUBLIC_PAGE","observedOn":"YYYY-MM-DD","evidence":"Introduction agreed"}`. Do not copy the message. Prepare the new person's review with `basis` set to `intro`.
8. After a yes, reply within the day. Move the introducer to thanks, tell them how it went, and ask who else.

Pipe each op to `pnpm -s gtm --live prospecting PRODUCT -`, or use `gtm_review`.

## Words that work

- Feedback: "I'm working on X for people who Y. You've dealt with this. Could I show you for ten minutes and hear what's wrong with it?"
- Introduction: "Do you know Robin at Canal Hall well enough to forward a short note? If not, no problem at all." Attach a note they can forward unchanged: two sentences on who you are and why Robin, then one ask.
- Referral from a happy customer: "Glad it's working. Who else do you know with the same problem?" Ask right after a result, not at renewal.

An introduction needs a yes from both sides. Ask the introducer to check with the other person first, always for an investor.

## Ask the operator

Which source may I look at, and how far back? Who should never be asked? Is there any past trouble with this person or company?

## Never

- Upload an address book, read a whole mailbox or copy private messages into the ledger.
- Send anything, or write as if the operator had written when they have not seen it.
- Ask for two things in one message, or chase a friend more than once.
- Use a referral to get around a STOP, or name the referrer without their agreement.

## Example

For Field Notes the operator remembered Dana Reed, who used to run events at a museum. Dana knows the director of Canal Hall. The draft: "Dana, I'm making audio walks for covered markets. Do you know Robin at Canal Hall well enough to forward a short note? If not, no problem at all." Canal Hall is marked `relationship` until Dana answers, so no cold email goes there.

## Finish

Report who was asked, by whom, for what, and the date to look again. Save the handoff as described in `autogtm`. The next step is `autogtm-deals` when someone agrees to a call, or `autogtm-prospects` for the companies nobody knows.
