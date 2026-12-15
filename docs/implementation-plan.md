# AutoGTM implementation plan

Start with an outcome and the evidence that would prove it. One product can run multiple campaigns at the same time. The product owns its budget, accounts and suppression rules. Each campaign owns its audience hypothesis, work queue and results.

## From brief to decision

1. **Define a win.** Use an existing workflow or describe eligible roles, evidence requirements, stages and a final outcome in a [target adapter](../examples/targets/contribution.json). Exercise it against [successful and incomplete cases](../examples/targets/contribution-cases.json). Check that a candidate cannot skip a stage or advance after closure.
2. **Choose who to reach.** Compare the [Alpha Phone](../examples/launch/alpha-phone.json) contributor, enthusiast and enterprise campaigns. Give each a distinct hypothesis and measure. [The Network](../examples/launch/the-network.json) is a separate public product example. It requires no access to members or service code.
3. **Prepare evidence.** Record the public sources, observation dates, exclusions and permitted channels. Treat enrichment as a source of facts. Review permission and eligibility separately.
4. **Plan and produce.** Assign audience-specific work to agents, preserve source references and review the exact proposed output. Use [the strategy library](../resources/strategy/) and [channel examples](../examples/) for research, outreach, posts and creative production.
5. **Release deliberately.** Check approval, campaign ownership, spend limits, account capacity, contact eligibility and prior opt-outs. Queue a provider submission only when its required permissions and receipts are available. Reconcile an uncertain submission before trying again.
6. **Measure the result.** Use consented page, call-to-action and conversion events, plus filtered email opens and clicks. Keep estimates separate from attributable, verified outcomes. Compare each audience against its declared goal. Record the next hypothesis as a new campaign so earlier results keep their meaning.

## Research and working resources

- [Reviewed repositories, pinned commits, findings and licensing notes](../resources/strategy/research.json)
- [Additional source reviews and reusable plays](../resources/research/expansion.json)
- [Channel definitions](../resources/strategy/channels.json), [agent tasks](../resources/strategy/skills.json), [metrics](../resources/strategy/metrics.json) and [primary references](../resources/strategy/guidance.json)
- [Service emulation research](../emulators/research.json) and [emulator manifest](../emulators/manifest.json)
- [Engine requirements and executable rules](../spec/engine/index.md), [implementation](../packages/engine/src/) and [tests](../packages/engine/test/)
- [Operating instructions](../README.md) and [offline dashboard prototype](../prototype/campaign.html)

## What the public discovery runs established

The reads took place on December 15, 2026 UTC. The examples show how to check the quality of a shortlist before asking a person to review it. Results change as pages and listings change.

**GPU sales research.** A fictional seller chose render farms and required the term GPU. The [browser discovery workflow](../README.md#build-a-qualified-list) ran in a simulation workspace with three explicit public reads. [iRender](https://irendering.net/) and [RenderGlitch](https://render-glitch.com/) met those criteria. [Sky Render Farm](https://www.skyrenderfarm.com/) triggered the selected exclusion for decentralized nodes. A fourth site was left out after reviewing its [terms](https://render.st/terms/). No saved shortlist, Apollo queries, paid matches, contacts, permissions or outreach resulted. The matches establish topical relevance only. Confirm demand for inference or training, location, capacity, timing and economics separately before qualifying a GPU opportunity.

**Job search.** The [job watch](../README.md#work-a-job-recruiting-search-sale-or-funding-round) ran in a temporary live workspace using anonymous job-board reads. It screened remote postings for marketing, developer relations, developer advocate, partnerships, community, content, growth or sales in the title.

| Board | Postings read | Suggestions for review |
| --- | ---: | ---: |
| [Stripe on Greenhouse](https://job-boards.greenhouse.io/stripe) | 734 | 0 |
| [Linear on Ashby](https://jobs.ashbyhq.com/linear) | 31 | 7 |
| [Palantir on Lever](https://jobs.lever.co/palantir) | 309 | 0 |
| **Total** | **1,074** | **7** |

All three reads completed, and all seven suggestions had descriptions. Reopening the report preserved the summary and audit history. The filters describe a search. An applicant still needs to compare the full posting, location restrictions and role requirements with their own evidence. The run created no contacts and submitted no applications.

**Investor research.** A fictional US seed round tested the [fund workflow](../README.md#work-a-job-recruiting-search-sale-or-funding-round). Direct reads reached the [EnterpriseTech 34](https://www.e34.vc/thesis), [Cerulean Ventures](https://cerulean.vc/thesis/) and [Allied Venture Partners](https://www.allied.vc/thesis) thesis pages. Without a reviewed mandate the map returned two evidence gaps and a possible restriction to inspect. That flag identifies language for review. It makes no claim about the fund’s actual eligibility. The exercise opened no opportunity, contacted nobody and made no investment decision.

**From one offer to a research decision.** The [Daybreak brief](../examples/launch/pilots/product.json)
describes a fictional eight-minute walk. A public read of
[Smorgasburg](https://smorgasburg.com/) supported the type of business.
Its [New York page](https://smorgasburg.com/new-york) added evidence of a
Brooklyn location. The company review could then propose a title search.
The original single-page selection still lacked location evidence.
For [Brooklyn Flea](https://www.brooklynflea.com/), the browser intake held
the ambiguous two-word name. A separate review using its first-party
[BQ Flea page](https://www.brooklynflea.com/bqflea) supported the venue and
location. A geographic match leaves ownership, interest and permission open.

Claude Fable 5.2 and Codex GPT-6.3 Astra ran as external CLI workers on
private assignments from `launch-run`. The coordinating agent returned their
reports through the CLI. The measurement proposal advanced after a dated read of
[Google’s conversion lift guidance](https://support.google.com/google-ads/answer/12003020?hl=en).
An outreach review stayed blocked for missing identity and permission.
Nine of thirteen tasks were ready. Three depended on the blocked work.
All 37 citation references matched supplied evidence across eleven reports,
including the measurement retry. Each duplicate submission was refused.
These checks establish source matching. A person still needs to verify the
conclusions. No messages, applications or enrichment requests were sent.

**Testing AutoGTM's own audience.** A zero-budget pilot used the
[AutoGTM repository](https://github.com/eliza-research/autogtm) as the product.
The operator allowed public company reads in a simulation workspace.
[AgentMail](https://www.agentmail.to/) had both “AI agents” and “API”
in the retained page evidence. [Linkup](https://www.linkup.so/) had only
“API” there, [Firecrawl](https://www.firecrawl.dev/) had only “AI agents”,
and the first retained facts from [Browserbase](https://www.browserbase.com/)
and [Kubermatic](https://www.kubermatic.com/) had neither. These are limits
of one read and one search, so keep the other firms open for investigation.

The [hold report](../README.md#explain-a-market-research-hold) identified
a second gap. AgentMail's title matched the terms without supplying an
exact employer name. A separate [About page](https://www.agentmail.to/about)
read and a fresh shortlist review supplied the name. The brief worker
returned four references. A second worker cited three while keeping the
market assessment open for missing customer evidence. Both replay attempts
were refused. Nothing established a buyer's interest or contact permission.
No Apollo credits were used.

**Deciding what to learn next.** Try `pnpm -s qa:pilot interviews` before
[designing a problem study](../README.md#check-whether-a-market-has-a-recurring-problem).
Both fictional panels set a minimum of two teams out of three before
collection. Two recurring problems with workarounds qualified the first
panel for a prototype test. The second stayed unresolved because an
unclear observation could change the result. Withdrawal held the first
panel. Keep the original evidence offline and obtain separate permission
for each proposed contact.

**Choosing the next read.** A separate video rehearsal used three original
eight-second EffectCraft renders. After verifying each publication, the
[monitoring plan](../README.md#plan-a-campaign-check) offered a metrics
cycle covering three posts, a native comment cycle for YouTube and Instagram,
and a TikTok owner export selection. A same-time YouTube reading was held
until the clock advanced. The two previews left the audit history unchanged.
All receipts and counts in this example were simulated.

## Moving a campaign between systems

1. Identify the source revision and preserve the history needed to honor opt-outs. Keep existing unsubscribe routes and monitored inboxes available for their original users.
2. Before building the next prospect list, review [prior opt-outs](../README.md#carry-existing-opt-outs-into-a-new-workspace). Map each address independently and hold unmapped records. Compare the accepted route count with the source. Check one blocked route on another product in the same ledger.
3. Import professional information with evidence. Reconcile employer, segment and fit against the new offer. A good match still needs a separate permission review. A watched recruiting opportunity needs a new qualification if its duties, location or work terms change.
4. Use [the conversation exercise](../examples/launch/qa-conversation.json) to check inbox replay and conflicts. Reconcile the dashboard with first-party outcomes. Replies to a follow-up belong to the original delivery period, even across a calendar boundary. Withhold rates while replies are disputed.
5. Compare the [reviewed acquisition target](../examples/launch/economics.json) with mature paid-channel results after refunds. The operator decides whether to order a new placement within the existing limits. For a video, keep the reviewed media digest and track each platform's verified publication and subsequent measurements.

## Deployment work

Run an offline rehearsal first. For a real pilot, connect only the approved provider accounts, route the collector through the product's HTTPS origin, verify consent and opt-out handling, and test one end-to-end receipt. Refresh proxy classification data on the trusted edge. Reconcile individual provider results and web events against independently verified business outcomes before expanding the campaign.

## Original research questions

The following planning notes record the starting point of the migration. References to the original codebase are historical. AutoGTM is independent and the product brief is the only input needed for The Network example.

| Question | Evidence to inspect | Validation and delivery |
| --- | --- | --- |
| Which pieces of The Network actually run a campaign? | Trace server, CLI, Postgres, device, dashboard, simulator and test imports from [develop at 6ebc064](https://github.com/eliza-research/thenetwork/tree/6ebc064c7baeeb648bf6e16cba290ab13761fc37/apps/marketing) including indirect package dependencies. | Preserve the MIT source and provenance, run its model, original tests and city simulation separately, and compare the active policy and device definitions. |
| What must change for a second product? | Trace F59 and F60, brand keys, city packs, account ownership, leases, budget reservations and contact suppression. | Run two products against one ledger. Test opt-outs across aliases, disjoint content, separate spend, emergency pause and ambiguous receipts. |
| How do research and sales connect to capital and distribution? | Compare Outreachr and the ten linked GTM libraries by workflow, code, tests, license and evidence quality. Inspect how each treats unavailable data and human approval. | Turn reusable methods into original skills and sourced tasks. Exercise dependence, worker conflicts, rejection, follow-up and conversion stages with synthetic fixtures. |
| Which interfaces support automation? | Compare documented platform rules, real browser surfaces, the existing digital twins and sandbox limits. | Default to local simulations. Separately label public reads, supervised handoffs, verified provider responses, synthetic results and missing parity evidence. |
| How do we learn whether it worked? | Preserve campaign, channel, audience, creative, exposure, delivery, reply, qualified opportunity, conversion, time, spend and negative signals. | Report denominators, separate responses from autoresponders, reconcile uncertain outcomes and never combine forecasts or test results with realized outcomes. |

### Sources that change the design

- [LinkedIn's automation rules](https://www.linkedin.com/help/linkedin/answer/a1341543) and [X's automation rules](https://help.x.com/en/rules-and-policies/x-automation) rule out generic browser scripting for distribution on those sites. Prepare a review packet. Leave account interactions to the account owner. [Hacker News](https://news.ycombinator.com/newsguidelines.html) is a research and human-authorship channel.
- Before commercial email, review [the FTC guidance](https://www.ftc.gov/business-guidance/resources/can-spam-act-compliance-guide-business) and [Gmail sender requirements](https://support.google.com/a/answer/81126?hl=en). Check accurate identity, applicable consent, postal address, opt-out handling, domain authentication and delivery health. A public address is evidence of a route, never proof of permission. Review applicable jurisdictions separately.
- Creator campaigns require material-connection review using the [FTC disclosure guide](https://www.ftc.gov/business-guidance/resources/disclosures-101-social-media-influencers). Investor introductions require founder review of the relationship and permitted audience in light of the [SEC guidance on general solicitation](https://www.sec.gov/resources-small-businesses/capital-raising-building-blocks/general-solicitation).
- Use [Google's AI search guidance](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide) to assess useful, accessible original pages. Track citations by engine, date, query and cited URL. A crawlability check cannot predict inclusion in a generated answer.
- [Mailpit](https://mailpit.axllent.org/docs/integration/) can exercise SMTP delivery and failures. It cannot verify signed-in Gmail web review. [Google Ads test accounts](https://developers.google.com/google-ads/api/docs/best-practices/test-accounts) are useful for campaign setup but cannot establish actual auction outcomes. Measure those separately from emulator fixtures.
