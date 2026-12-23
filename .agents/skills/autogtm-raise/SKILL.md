---
name: autogtm-raise
description: Raise money from investors who fit. Use for "raise a round", "find investors", "VC intros", "who invests in this", "prep my investor call", "where is the round", or for capital partners.
---

# Raise a round

A round is a short sales process with few buyers. Find 30 that fit, get introduced, run the meetings close together, and count only money that arrived.

## Steps

1. Write the round on one page with the operator: how much, what it buys and by when, the stage, the sector, the place, a typical cheque, what works today with numbers, and what does not. Create the project in `fundraise` mode. The shape is `packages/engine/fixtures/launch/pilots/fundraise.json`.
2. Prepare the search: `investor-scout PRODUCT @private.json`. The shape is `packages/engine/fixtures/motions/investor-scout.json`. Give a browser agent only the returned `browser` object.
3. Read each fund's own pages. Record the thesis, stage, sector, place, cheque size, date and any investment in a competitor. Review the exact pages, then ask before starting `research`. Save the returned `map` and check it with `investor-evidence PRODUCT`. Read the full page, because an excerpt can mislead.
4. Rank them with `investor-map PRODUCT`, using the inner `map.input` and only facts you checked. The shape is `packages/engine/fixtures/motions/investor-map.json`. Drop a wrong stage, a wrong cheque and a conflict, however famous the name.
5. Choose the right partner in each fund: the one who led something close to this. Not the general address.
6. Get introduced. The best introducer is a founder they backed. Use `autogtm-warm`. Ask the introducer to check with the investor first, and give them a note they can forward unchanged.
7. No introduction? One short email from the founder, through `autogtm-email`. Same queue, same spacing.
8. Put first meetings into the same two weeks. Prepare each call with `autogtm-deals`. Ask at the end: "What would you need to see to lead this?" and "Who else in the firm decides?"
9. Every Friday go through the list: no date means ask or close. Three investors with the same objection means the page changes, not the list.
10. Record what is true. Keep these apart: introduced, meeting held, interest, written commitment, signed, money received. Only the last one is the round.

## Save companies and people

An investor is a company in the ledger. Create an investor segment with `autogtm-segments`, save the fund with `{"op":"company", ...}`, and link the partner with `{"op":"buyer", ...}` and authority `buyer`. Research on a fund gives no permission to write to anyone there.

## Before a meeting

Bring five numbers with dates: users who came back, revenue received, growth from month to month, cost for each customer, months of cash. Say what you do not know. The operator checks every number and every promise about the future.

## Capital partners and grants

Lenders, equipment partners and grant bodies have their own forms, dates and terms. Use the same list and the same stages. Read the terms before the pitch, and use `tender-review PRODUCT` for a formal call.

## Ask the operator

Who would you turn down? Which investors have you already spoken to, and how did it end? What have you promised to anyone? Who checks the legal terms?

## Never

- Make an offer of shares, name terms, or send a data room. The founder and their lawyer do that. Rules on advertising a round differ by country, so ask the lawyer before posting about it in public.
- Invent another investor's interest, a deadline or a number.
- Call interest a commitment, or a commitment money.
- Ask two partners at one fund, or hide a conflict.

## Example

Seed Harbor raises $1,000,000 for tools used by small teams. Of 42 funds, 17 invest at another stage, 6 write cheques that are too big and 3 hold a competitor. Of the other 16, the founder can reach 7 through people they know. Demo Seed Fund states cheques of $50,000 to $250,000 for operations software, so it goes first. Dana Reed, whose company they backed, agreed to ask the partner whether a note is welcome.

## Finish

Report funds kept and dropped with the reason, introductions asked for, meetings held, commitments, and money received, each as its own number. Save the handoff as described in `autogtm`. The next step is the nearest introduction or meeting.
