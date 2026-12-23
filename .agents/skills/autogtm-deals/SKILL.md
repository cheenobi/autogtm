---
name: autogtm-deals
description: Take an interested person to a signed deal and keep them. Use for "prep my call", "send a proposal", "which deals are stuck", "they said it's too expensive", "how do we close", "onboard them", "renewal", or "ask for a testimonial".
---

# From interest to a customer who stays

Every open deal has one next step with a date and a person. No conversation ends without the next one agreed.

## Prepare a call

1. Read `pnpm -s gtm --live opportunities PRODUCT`, `pnpm -s gtm --live pipeline PRODUCT` and the conversation.
2. Give the operator one page: who they are, what they said in their own words, the one thing you want to learn, the next step you will ask for, and the two objections you expect.
3. Discovery questions, in this order. Listen more than you talk.
   - How do you do this today? What happens when it goes wrong?
   - What does that cost you, in time or money?
   - What have you already tried? Why did it stop?
   - Who else has to agree? Who could say no?
   - What happens if you change nothing this year? Is there a date that matters?
   - What would you need to see to say yes?
4. In the last five minutes, agree on the next step and put it in both calendars before you hang up.

## After the call

1. Within the hour send a short note, written with the operator: what they said the problem is, what you agreed, the date of the next step.
2. Record it. Preview the deal with `opportunity-preview PRODUCT -`, then save it with `opportunity`. The shape is `packages/engine/fixtures/motions/opportunity-preview.json`. Record the meeting with `meeting-review PRODUCT`. Booked is not held.
3. Save the next step: `{"op":"followup","contactId":"robin-vale","owner":"ALIAS","due":"2026-01-14","next":"Walk Robin and the finance lead through the pilot","status":"open"}` to `prospecting PRODUCT -`.

Qualified means a real problem, a person who can decide, money, a date and a fit you can show. If two are missing, say no kindly or set a date to look again.

## Move the deal forward

| Stage | What you do | Move on when |
| --- | --- | --- |
| Discover | Understand the problem and its cost | They describe it in numbers |
| Demo | Show their problem being solved, nothing else | They ask how to get it |
| Prove | A small paid pilot with a baseline, a result, an end date and one owner on each side | The agreed result is met |
| Propose | One page: problem, result, scope, price, dates, terms. Go through it together, live | They know who signs and when |
| Close | Ask: "Is there anything that stops us starting on Monday?" Then be quiet | Signed. Paid is a separate fact |

Move a stage with `stage-source PRODUCT` and `stage PRODUCT`, each with its own evidence. Answers to price, timing, security, an existing supplier and "not my job" are in [objections](references/objections.md).

## Weekly stall review

1. List every open deal with its last real contact and next date.
2. A deal is stalled with no date ahead, no contact for 14 days, or a next step moved twice.
3. For each stalled deal choose one: a new reason to talk, a different person at the company, a smaller pilot, or close it as lost with the reason in their words.
4. Report the numbers: conversations, meetings held, proposals, wins, win rate, days to close and cost for each customer. Show the count behind each rate.

## After the signature

- **Onboard.** Agree on the first result and reach it in the first week. Watch them do it. Name one owner on each side.
- **Check in** at 7, 30 and 90 days. Ask what they stopped using and why.
- **Renew.** Start 60 days before the end, with the result against the baseline.
- **Expand** only after the first result holds.
- **Referral.** Ask right after a good result: "Who else has this problem?" Use `autogtm-warm`.
- **Testimonial.** Ask for it separately. Write down what they said, let them correct it, and get a written yes for the name, the words and where you will use it.

`outcomes PRODUCT`, `retention PRODUCT` and `assisted-sales PRODUCT` keep sales, refunds and repeat use apart.

## Ask the operator

What can we promise and by when? What is the lowest price and the smallest scope? What are we not allowed to say? Who signs for us?

## Never

- Send a proposal, agree to terms, give a discount or sign. The person does that.
- Invent a customer, a result, a deadline or a competitor's weakness.
- Record a sale from a verbal yes, or income from an invoice.
- Chase with "just checking in". Bring something new or close it.

## Example

"Which deals are stuck?" Field Notes has four open. Canal Hall: demo held, pilot agreed for 14 January, fine. North Arcade: no date for 19 days. Robin at Canal Hall knows its director, so ask for an introduction. Bay Stalls: next step moved twice, and finance was never in the room. Offer a one-week pilot at a third of the price, or close it. Mill Yard: no budget until June. Set a follow-up for 1 June and take it off the list.

## Finish

Report each deal with its next step, owner and date, and the ones you closed. Save the handoff as described in `autogtm`. The next step is the nearest date on the list.
