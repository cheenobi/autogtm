# Choose a source

Use what is already known, then free public pages, then a paid lookup. `pnpm -s gtm connections` lists which providers have settings. It opens no ledger and tests nothing.

| You need | Use | Notes |
| --- | --- | --- |
| Companies in a niche or place | Web search, trade lists, maps, `market-run PRODUCT` | Check the company's own site |
| Companies by size, industry or keyword | `apollo-companies PRODUCT` | One credit a page. Preview first. See [Apollo](apollo.md) |
| Companies with a reason now | `signal-watch`, `event-watch`, `press-watch`, `tender-review` | Each needs dated pages |
| Companies that are hiring | `job-watch` | A vacancy shows budget, not a buyer |
| The right person | Company team page, talks, bylines, `apollo-search` | Confirm they still work there |
| A verified address | `enrich PRODUCT` | Apollo, People Data Labs, Hunter or ZeroBounce, Instantly leads, then the address pattern |
| A list you already own | `prospect-import`, `target-list-import`, `inbox-import` | See [imports](imports.md) |
| Investors | `investor-scout` | See `autogtm-raise` |

No provider connected? Tell the operator which one would help most and what it costs. Then carry on by hand: the company's team page, press releases, conference programmes and the person's own site.

## A search a browser agent can do

`market-run PRODUCT @private.json` prepares one. The shape is `packages/engine/fixtures/launch/market-discovery.json`, or `packages/engine/fixtures/motions/board-discovery.json` for job boards.

1. Give the browser agent only the returned `browser` object. Keep the ticket private.
2. Collect exact names and first-party pages. Drop anything uncertain.
3. Put the results in `next.input.results` and send the whole `next.input` back for a preview.
4. Review the selection before accepting it. `market-gaps PRODUCT` separates a page that failed to load from evidence that does not exist.
5. `employer-evidence PRODUCT` ties a saved company to its own dated page before you pay for a match.

`company-scout PRODUCT` does the same for one public directory. A public read can go online even on a practice ledger. Boards marked simulated are fictional.

## Judge a company

- Fit: does it have the problem, at a size you can serve?
- Now: is there a dated reason from the last 30 days?
- Reach: can you name the person who decides?
- Worth: what is a yes worth in a year?

Use a site visit only as a hint. It names a company at best, never a person. A similar company is a new guess that needs its own reason.

## Look for the person on both sides

For a two-sided market build two lists, one per segment. Never mix the people who pay with the people who do the work.

`organization-routes PRODUCT` and `buyer-queue PRODUCT` show earlier work on a company. Check them before a second search.
