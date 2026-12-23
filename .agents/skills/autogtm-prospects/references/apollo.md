# Apollo

Run `pnpm -s gtm connections apollo` first. Every paid call has a preview and needs the operator's yes with the number of credits. `credits PRODUCT` shows what is left, spent and uncertain.

## Companies

`apollo-companies PRODUCT @private.json` takes an active `segment`, `page`, `per_page` and at least one filter: `q_organization_keyword_tags`, `organization_locations`, `organization_num_employees_ranges` (one string per range, such as `"10,500"`) or `organization_industries`. Read `canSpend`, `credits` and `preview`. After a yes, send the same page with `preview` and `reviewer`. One page costs one credit.

## People

1. `apollo-search PRODUCT @private.json` takes `person_titles` and `q_organization_domains_list` with one reviewed domain. Results are masked. Check the employer, title and that the person is an adult.
2. `apollo-match PRODUCT` reveals one person. Send the selected `id`, the current `fingerprint`, `reviewer` and `adultConfirmed` true. Check daily and monthly room first.
3. `apollo-profile PRODUCT` shows the revealed record privately.
4. `apollo-import PRODUCT @private.json` saves chosen people as research contacts. The shape is `packages/engine/fixtures/launch/apollo-import.json`. Give an independent page for the employer.

For a list saved by `market-run`, pass its exact `next.resume.input` to `employer-evidence`, then use `shortlist-match` with the current binding. `shortlist-contacts` checks the saved people again before a draft. `buyer-queue` resumes up to ten employers and 25 people.

## When a charge is uncertain

It stays reserved. After ten minutes compare the provider's usage page and use `apollo-reconcile` with the `fingerprint`, `charged`, `evidence` and `reviewer`. Do not buy another lookup to find out.

## Rules

- A masked address is not an address. Never fill in the hidden part.
- Hold a person whose employer differs between sources and ask.
- A match gives a route. It gives no permission to write.
