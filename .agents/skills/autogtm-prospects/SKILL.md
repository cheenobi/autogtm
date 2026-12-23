---
name: autogtm-prospects
description: Find companies and the people who decide, and get a way to reach them. Use for "find customers for X", "build a list", "who is the CTO", "who buys this", "get their email", "enrich this list", or when approved segments have no companies.
---

# Find companies and decision makers

Work on approved segments only. A short list of companies with a reason to care now beats a long one.

## Steps

1. Read `pnpm -s gtm --live prospecting PRODUCT`. Check that a segment is `active`. If none is, use `autogtm-segments` first. Note the companies, relationships and exclusions already there.
2. Pick a source. Read [choosing tools](references/choosing-tools.md). If no provider is connected, say so once and search the web.
3. Find 10 to 25 companies that fit. For each, open its own site and note the domain, the size or stage, and one dated reason to care now: hiring, funding, a new product, an event, a public complaint, a change of leader or a referral.
4. Save them together. One bad row refuses the whole batch, so fix it and send again.

   ```json
   {"op":"companies","rows":[{"domain":"canal-hall.example","name":"Canal Hall","segment":"AUDIENCE_ID","status":"prospect","value":80,"urgency":60,"evidence":"New east wing opens in March, https://canal-hall.example/news"}],"reviewer":"ALIAS","revision":"LATEST"}
   ```

   Pipe it to `pnpm -s gtm --live prospecting PRODUCT -`, or call `gtm_review`. One company uses `{"op":"company", ...}` with the same fields. `value` and `urgency` run from 0 to 100. Say how you scored them.
5. Save each dated reason: `{"op":"signal","domain":"canal-hall.example","kind":"change","source":"https://canal-hall.example/news","observedOn":"2026-12-02","evidence":"East wing opens in March"}`. Kinds are `hiring`, `funding`, `competitor`, `inbound`, `engagement`, `event`, `change`, `referral` and `visit`. A signal is worth something for 30 days.
6. Find who decides. Ask who feels the problem, who holds the budget and who could block it. Usually that is a founder, an operations or revenue head, or the CTO. An engineer who likes the product is a champion.
7. Get a route: `pnpm -s gtm --live enrich PRODUCT '{"contactId":"robin-vale"}'`, or `{"name":"Robin Vale","domain":"canal-hall.example"}` for someone new. It tries the connected providers in order, then the company's own address pattern. [Address patterns](references/email-convention.md) explains what a `guess` is. Nobody is emailed at a guess.
8. Save the person once with `pnpm -s gtm --live contact PRODUCT -`. The `contact` object in [the example](../autogtm-simulate/assets/example.json) shows the fields. Put every public business profile in `profiles` now, such as `email` and `linkedin`. Set a `fit` to false when you do not know it, and `basis` to `research`. Then link the role with `{"op":"buyer","contactId":"robin-vale","domain":"canal-hall.example","authority":"buyer","evidence":"Named as director on the team page"}`. Authority is `buyer`, `approver`, `champion`, `user`, `blocker` or `contributor`.
9. Prepare the permission review. New people are held as research. The operator decides who may be written to and why. See below.

## The permission review

Preview `pnpm -s gtm --live contact-review PRODUCT -`:

```json
{"id":"robin-vale","source":"https://canal-hall.example/team","permission":"Runs the market we want to help. First business email only.","basis":"business","adultConfirmed":true,"scope":{"channel":"email","campaign":"CAMPAIGN_ID"}}
```

`basis` is `business` for a relevant work contact, `intro` for an introduction, or `consent` when they asked. The campaign ID is in `audiences PRODUCT`. Show the preview to the operator. After a yes, send the same object with the returned `preview` and the operator's alias as `reviewer`. The person then shows as ready in `wave`, or with the reason they are held. To add a profile later, repeat the review with the complete `profiles`; it is refused while a draft to them is open.

If `companies` or `enrich` is refused, the checkout is older. Send one `company` at a time, and find the route with Apollo or on the company's own pages.

## Ask the operator

- Which companies are off limits or already yours? Save those with status `relationship` or `excluded` before you search.
- May I spend credits? State the number and the provider first.
- Is this person right? Ask when a name, employer or title conflicts.

## Never

- Invent a title, address, phone number, time zone or fit. Unknown stays unknown.
- Collect personal numbers, home addresses or anything about minors.
- Collect addresses from GitHub, or scrape LinkedIn, X or a private guest list. Reading a page yourself is fine; harvesting it is not.
- Treat a found address as permission, or spend a credit without a yes.
- Add a company twice under another domain or trading name.

## Example

"Find customers for this" on Field Notes: 14 market halls found, 3 already known and marked `relationship`, 11 saved. Canal Hall ranks first because its new wing opens in March. Robin Vale is the director and the address is on the team page. Two more need an address. Next: approve Robin for a first email?

## Finish

Report companies saved, people with a verified route, people held and why, and credits spent. Save the handoff as described in `autogtm`. The next step is a social warm-up with `autogtm-social` where there is something worth saying, or `autogtm-email`.
