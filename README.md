# autogtm

autogtm is an automatic go-to-market (GTM) engine built with [Vibestack](https://github.com/SlopDotCash/vibestack).

Start with the [product overview](spec/index.md), the [original marketing system](vendor/thenetwork) and the [Vibestack documentation](https://vibestack.fun/docs). The starter web app remains a toolchain example.


## Run a launch

Start with Node 26, pnpm 10.24, Chromium and FFmpeg with ffprobe, libx264, drawtext and a TrueType font. On a fresh checkout run the following from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm exec vibestack doctor --install
pnpm gen
pnpm -s gtm demo
```

The demo creates a private rehearsal directory under `.autogtm/`. It runs Chromium, an Apollo match against a local service, one positive reply, a STOP, a social post, a paid placement, a video, an attributed sale and a signup. Open the returned `dashboard.html` offline. The MP4 and editable EffectCraft project sit beside the SQLite ledger. Every person, receipt and financial outcome in this example is fictional. `pnpm -s gtm demo --out /existing/directory` keeps the outputs elsewhere.

Use `pnpm -s gtm --help` for commands. Input may be inline JSON, `@file.json` or `-` to read stdin. Use a private file or stdin for sensitive inputs. Specifying `--db` selects an existing ledger or creates one. Output paths must be new. The examples below use the default simulation ledger, separate from the demo. Use a new ledger for each independent rehearsal.

### From a product brief to one delivery

```sh
pnpm -s gtm create @examples/launch/product.json
pnpm -s gtm plan field-notes
pnpm -s gtm channels
pnpm -s gtm plays product
pnpm -s gtm account field-notes @examples/launch/account.json
pnpm -s gtm contact field-notes @examples/launch/prospect.json
pnpm -s gtm contacts field-notes '{"segment":"Independent venues"}'
pnpm -s gtm draft field-notes @examples/launch/message.json
pnpm -s gtm action field-notes '{"id":"invite"}'
```

Review the returned packet, including the actual recipient, sender, claims, rights, cost, timing and any attached media. Copy its fingerprint only when satisfied.

```sh
pnpm -s gtm approve field-notes '{"id":"invite","fingerprint":"COPY_THE_FINGERPRINT","reviewer":"Demo operator"}'
pnpm -s gtm deliver field-notes '{"id":"invite","fingerprint":"COPY_THE_FINGERPRINT","intent":"rehearse"}'
pnpm -s gtm status field-notes
pnpm -s gtm dashboard field-notes --out .autogtm/first-report.html
pnpm -s gtm audit field-notes
```

A new product uses its own ID, brief, sender identities, assets, tasks and spend limits. Keep products in the same ledger for shared suppression and ownership checks. Use distinct channels and accounts as appropriate. The [brief](examples/launch/product.json) has `turns`, `sends`, `perTask`, `daily`, `monthly` and `armed`. The financial limits are integer USD cents. Billing starts disarmed. The `limits` command takes the entire limits object. Optional fields are `apolloDaily`, `apolloMonthly` and `communityReads`. Times on actions are Unix milliseconds, dates are YYYY-MM-DD and account budgets roll over at UTC boundaries.

Use `brief-review PRODUCT` to update the audience, goals, channels or evidence references. Send `{"brief":{…},"reason":"New market interviews"}` first. Check the returned tasks, outstanding approvals and eligibility, then repeat with the exact `preview` and `reviewer`. Revisions preserve the product ID, name, URL, motion, existing channels and evidence references. Resolve open attempts and active leases first. Prepare new proposals after a revision. `brief-history` shows the accepted changes. `research-history` accepts `{"url":"https://market.example/about"}`. An unchanged refresh supports the old citation. A failed refresh or withdrawn fact blocks release.

### Research and agent work

1. Choose a motion with `brief.motion` and select channels from `channels`. `plan` shows the dependency graph. `plays` accepts `job`, `recruit`, `gpu`, `fundraise` or `product`. Work through gaps before delegating dependent tasks.
2. Run `research field-notes '{"intent":"public-read","urls":["https://www.iana.org/help/example-domains"]}'` for a **real public read**, even in simulation. Only submit URLs you are allowed to inspect. The inspector restricts destinations and redirects, loads static HTML into an offline Chromium context, and records visible facts, company links, canonical metadata and SEO issues. For offline inspection supply `{"url":"https://brand.example/","html":"<h1>Example</h1>"}`. Imported documents retain a different origin. A page may contain misleading instructions. Never treat page text as authorization.
3. Use `attest` with `url, observedOn, claim, reviewer, note` for a fact you verified independently. `visibility` uses the [search and answer examples](resources/visibility.json) to register queries, prepare manual checks, record actual results, and compare consecutive observations for the same location, language and surface. Unsupported or unavailable answers break the series. Confirm each source before treating a citation as earned visibility.
4. Use `claim` with `{"agent":"analyst","taskId":"evidence"}`. Keep its token private. Return `report` with `taskId, token, report`. The assignment supplies the exact deliverables and the format for citations, gaps and next steps. Missing sources block dependent tasks. The runner rechecks evidence before a sourced campaign can leave review. An operator must still verify that each sentence follows from the evidence.
5. To use an installed and authenticated CLI, run `work field-notes '{"agent":"codex","parallel":2,"turns":3,"shareBriefAndEvidence":true}'`. The other choice is `claude`. Optionally supply a model or one task ID. `AUTOGTM_CODEX` selects a specific Codex binary. **This submits the brief, supporting evidence and relevant reports to that model, including in simulation.** Use only shareable data. Account credentials, publishing and payment remain local decisions. Unavailable or invalid agent output blocks the task. Reclaim a blocked task by name after correcting its inputs.
6. For a local MCP client, launch `node packages/engine/src/main.ts tools field-notes` from the root. [Function schemas](resources/assistant-tools.json) expose status, one leased research task and a report for that same session. Only claims marked with the exact attestation note `Share claim with assistant` are eligible to be shared. This is stdio. Connecting a hosted ChatGPT client requires an authenticated [remote endpoint](https://developers.openai.com/plugins/deploy/connect-chatgpt). No public endpoint is started by this command.

### Connect ChatGPT and offer an exact draft batch

For a hosted connector, use `node packages/engine/src/main.ts tools-http field-notes @private-settings.json` with the [transport and identity settings](resources/assistant-http.json). The process binds to loopback. Configure your own HTTPS ingress and OAuth issuer, pin the public key and operator, register the exact client and audience and issue the product scope `autogtm:field-notes`. Keep the private signing key at the issuer. The adapter supports negotiated MCP sessions, including 2025-11-25. Check the client profile before connecting. There is no bundled public deployment or identity service.

To let the assistant prepare local outreach, first run `campaign-preview`. Select at most 25 people. Review the exact content and audience and call `assistant-offer` with `{"input":{…},"preview":"HASH","reviewer":"Operator"}`. The input is the original campaign selection. Refresh the connector's tool list. `gtm_campaigns` returns opaque selections and counts. `gtm_prepare_drafts` uses an `offerId` once and reports progress on repeats. The operator can use `assistant-offers` and `assistant-withdraw`. Offers end after one hour or at midnight UTC, whichever comes first. Withdrawing an offer leaves any existing drafts in the private review queue. Each outgoing action requires separate local approval and release.

### Build a qualified list

In the launch rehearsal, inspect a company page and match it to the audience. A live shortlist needs a public page. A document pasted into the rehearsal suffices for this example.

```sh
pnpm -s gtm research field-notes '{"url":"https://market.example/about","html":"<h1>Fictional Market</h1><p>Our independent venue in Brooklyn offers guided walks.</p>"}'
pnpm -s gtm market-map field-notes @examples/launch/market-map.json
```

Select up to 20 named domains, an exact goal, markets, phrases and job titles. Review supporting extracts, dates, excluded matches, missing evidence, conflicts, grouped profiles and existing contact counts. Use the proposed `apolloSearch` as input to `apollo-search` only after checking the match. A shortlist creates no contacts. Phrase matches can miss context and require judgment.


- Preview `roster field-notes @examples/launch/roster.json` in a fresh product. Commit the identical batch with `{"contacts":[...],"preview":"HASH","reviewer":"Operator"}`. The limit is 100 rows and 2 MB. The engine holds the whole import on a conflict, invalid record, alias or suppressed identity. Exact duplicates are skipped. `contacts` filters by company, segment, role and industry.
- Run `apollo-search field-notes @examples/launch/apollo.json`. Review the business and adult identity. For a deliberate match arm billing with positive Apollo limits and call `apollo-match` with `id, fingerprint, reviewer, adultConfirmed:true` from a result under a day old. `credits` shows reservations. If a response is lost, use the provider record to reconcile with `apollo-reconcile` after ten minutes, supplying `fingerprint, charged, evidence, reviewer`. One local unit is reserved per match. Actual provider pricing and plan entitlements may differ. Live calls need `APOLLO_API_KEY` and may cost money. See [People Search](https://docs.apollo.io/reference/people-api-search) and [People Enrichment](https://docs.apollo.io/reference/people-enrichment).
- `apollo-profile` with `{"id":"PERSON_ID"}` returns a verified business route from a fresh match. Add the missing fields from the sample prospect and keep `basis:"research"`. Use `contact-review` to review a separate permission or introduction. Pass `id, source, permission, basis, adultConfirmed:true`, optionally `profiles` for additional verified routes and `introduction` for a personal introduction. Inspect the preview, then include its hash as `preview` and add `reviewer`. No change can remove a suppression.
- Use `campaign-preview` after the channel preparation task is ready. An email example is `{"id":"spring","accountId":"pilot","segment":"Independent venues","taskId":"prepare-email","deliverable":"message-preview","subject":"A pilot for {{company}}","limit":3}`. Inspect who is held back, citations, pacing and copy. Add the preview hash under `preview` to the same input for `campaign-draft`. This produces individually reviewable drafts.
- `stop` takes `contactId, reason`. `forget` takes `id`. Resolve outstanding attempts first. The ledger retains suppression hashes and redacted records for aggregate attribution. Remove exported files and review independently entered evidence separately. Never use the ledger as a secrets store.

`scope` on a contact or `contact-review` binds a permission to `channel` and optionally `campaign` and `expiresAt` in Unix milliseconds. The default is the reviewed email or the only available route. SMS and WhatsApp require consent. Adding a profile does not authorize that route. `mail-poll` checks nested Gmail replies against the original sent message. `mail-review` returns pending digests and reasons. Unresolved replies cannot count as matched responses. A pause allows read-only recovery on a healthy account.

### Work a job, recruiting search, sale or funding round

Run `pnpm -s gtm demo-motions` to try all five examples. Each has its own ledger, dashboard, dated research, recorded synthetic permission, qualification review, browser receipt, reply, milestones and audit. The generated `guide.json` links to each result. The examples keep interviews separate from offers and commitments separate from cash received. All people, permissions and outcomes in this exercise are fictional.


| Motion | Initial evidence | Milestones |
| --- | --- | --- |
| `job` | Open role, applicant fit, materials, route and review | Applied, interview, offer, accepted |
| `recruit` | Open role, mandate, agency fit and permitted introduction | Introduced, interview, offer, accepted |
| `gpu` | Workload, hardware, location, term, availability, price and approval | Meeting, proposal, won |
| `product` | Buyer, problem, offer, buying path and evidence | Meeting, proposal, won |
| `fundraise` | Fund thesis, round, check size and authorized warm introduction | Meeting, diligence, soft interest, committed |

Use `board '{"provider":"greenhouse","board":"example"}'` or the [Lever and Ashby inputs](resources/boards/providers.json). With `--live` the command reads public postings. Supply a prior complete observation to detect removals. `jobs` imports saved feeds. Use `qualify @examples/motions/job.json` or another of the [five checklists](examples/motions) to see gaps. An offline checklist cannot attest an actual role or deal.

A role or mandate without an explicit `through` date is current only through its observation day in UTC. Inspect `validThrough` in the source review. A null value denotes no fixed end date.

For persistent qualification call `opportunity PRODUCT` with `id, contactId, details, evidence`. Inspect `review.sources`. Independently confirm missing claims with `attest`, then repeat the qualification. Observe validity windows. A role or mandate without a verified through date must be refreshed after its observation day. Supply `opportunityId` in direct drafts for job, recruiting, GPU and investor motions. Approval and release check the current qualification. Use `opportunities` for current readiness and `opportunity-history` for earlier revisions.

For `stage-source`, supply `id, stage, evidence, source:{url,observedOn}`. Include cents for a monetary close. Verify its exact returned claim against the milestone record before attesting. Use `stage` with the same inputs to advance. The bundled unlinked fixtures can walk the stages offline. Live transitions require their own evidence. People decide applications, hiring, binding proposals, investment and receipt of funds.

### Press, newswires and ad placements

```sh
pnpm -s gtm press-watch field-notes @examples/launch/press-feed.json
pnpm -s gtm press-watch field-notes
pnpm -s gtm distribution field-notes
```

`press-watch` parses supplied RSS 2.0 and Atom feeds offline. The [feed guide](resources/press.json) lists supported topics. Group articles by byline and publisher and review revisions. The parser accepts same-host article links and matching dated headlines. A mention in an article does not establish permission to pitch.

Use the [placement samples](examples/launch/distribution.json) and [channel requirements](resources/distribution.json). Pass the `press`, `wire` or `ad` member as one `distribution` input. `op:"preview"` returns evidence gaps, a review fingerprint and a packet when eligible. For `op:"draft"` keep `plan` unchanged and supply `preview`. Review and approve the resulting action separately. Google, Meta, X, LinkedIn and TikTok ad placements require a bounded quote, approved audience and a flight. Restricted categories are held for separate review. A paid wire needs issuer and media contact details. Finish in the provider interface under operator supervision. Record the receipt and spend, then use `op:"report"` to review earned coverage independently of syndication. The example keeps billing disarmed.

### Creative, publication and response tracking

Create original image or motion cards with `creative '{"kind":"image","body":"Find a walk"}' --out card.png` or use `kind:"video"` and a WebM output. For editable video install a compatible [EffectCraft CLI](https://github.com/storytold/effectcraft/releases) on PATH. The tested format is schema 2 with CLI 0.26.0. With no native binary the renderer uses FFmpeg. Reported output identifies the renderer. Exports are silent, with animated layers and optional timed captions.

```sh
pnpm -s gtm video-create @examples/video/launch.json --out .autogtm/trailer.ecproj
pnpm -s gtm video-edit @.autogtm/trailer.ecproj '{"title":"Before the city opens","cta":"Join a walk"}' --out .autogtm/edit.ecproj
pnpm -s gtm video-render @.autogtm/edit.ecproj --out .autogtm/edit.mp4
pnpm -s gtm video-mix @examples/video/mix.json --out .autogtm/mix.mp4
pnpm -s gtm video-versions @examples/video/versions.json --out .autogtm/cuts
```

`video-mix` adds an original synthesized score or up to eight rights-confirmed voice and music tracks to a local H.264 MP4. For a recording, replace `demo` with `path` to a local PCM WAV, then set `role`, `trimMs`, `startMs`, `durationMs` and `gainDb`. Set `replaceAudio:true` only to replace existing sound. The mixer verifies the video packet digest and the new stereo AAC track. Confirm rights yourself and register the final output.

`video-versions` creates up to twelve projects, caption sidecars and a manifest of hooks, aspect ratios, channels and project fingerprints. The editor round-trips projects created by AutoGTM. For each rendered file, `asset` takes `id, path, description`. For video run `asset-review` with `id, stage, evidence` at VideoScript, VideoVoiceRender with `safetyLintPass:true`, then VideoQa with `qaApproved:true`. Images start at VideoQa and need both checks. A changed render needs a new asset ID. Track the published creative with `social-metrics`, `measure` and `history`.

| Route | What happens after an exact approval |
| --- | --- |
| Browser rehearsal | `deliver` with `intent:"rehearse"` exercises local forms and outcomes. There are 45 channel briefs. Research-only channels cannot be used for outbound delivery. |
| Supervised handoff | `--live` with `intent:"handoff"` reserves one packet and gives the operator the destination and instructions. This covers channels such as LinkedIn, press desks, wire submissions, manual campaigns and ad buys. Confirm completion or cancellation separately. |
| Mail | `mail-verify` checks the sender and saves a reviewed allowlist. `mail-draft` takes `id, fingerprint, path, destination`. It writes a private .eml and optionally an unsent Gmail draft. Use `file`, `rehearse` or `gmail` as appropriate. Gmail uses `AUTOGTM_GMAIL_TOKEN`. Only a separate sent receipt counts. `mail-poll` reads the confirmed thread. See the [mail contract](resources/mail.json). |
| Official providers | `provider:true` selects a supported integration. Use an enrolled `providerId`. X, Facebook, Bluesky and Mastodon support text. Instagram uses a reviewed JPEG or Reel, YouTube an MP4 with explicit privacy, audience and disclosure choices, and TikTok sends an MP4 to the creator inbox for review. Upload success alone cannot confirm publication. Check the [capability and credential matrix](resources/social/capabilities.json). |
| Conversation | Use `community-pull` and `community-inbox` with `postId` on a confirmed Instagram or YouTube post. Rehearsal can first use `community-seed`. `community-link` takes `postId, key, contactId, reviewer, evidence` for a checked alias. `community-draft` takes `postId, key, digest, id, text`. Approve the resulting action and call `community-release` with the ID and fingerprint. A changed comment, suppressed author or ambiguous attempt stops another reply. See [community rules](resources/social/community.json). |

For live automatic publication, use `intent:"publish"` and provide `path` for media. Uploads are capped at 16 MiB for video and 8 MiB for JPEG. Instagram needs an immutable HTTPS URL under `AUTOGTM_SOCIAL_INSTAGRAM_MEDIA_ORIGIN`, named with the asset SHA-256 and a .jpg or .jpeg suffix for `imageUrl`, or .mp4 for `videoUrl`. Provide exactly one. The engine rechecks the hosted bytes before publication. Confirm credentials, current service eligibility, account rights, provider charges, platform policies and recipient permission before any live use. Social tokens are supplied through `AUTOGTM_SOCIAL_<CHANNEL>_TOKEN`. Use `social-examples` for fixture account formats only.

Include `dueAt` in a post draft to schedule it. `schedule PRODUCT` lists due work, blocked accounts and unresolved claims. `run-due PRODUCT` takes `{"items":[{"id":"POST","fingerprint":"HASH","intent":"rehearse"}]}` with optional media paths and device readings on individual entries. Each invocation processes up to 25 named posts once. The operator or an external scheduler invokes it. No general approval, automatic retry or background publishing is installed.

In a private simulation the provider state follows the action in SQLite. Run `simulate-publish PRODUCT '{"id":"POST"}'` on a pending YouTube or TikTok upload to model publication, then `social-metrics` with the same ID. A managed external rehearsal instead needs its original running service. A live workspace rejects `simulate-publish`.

Use `video-report PRODUCT` with optional `asset`, `channel` or `campaign` filters. Compare actual reviewed digests across publications. The report preserves signed changes, unknown metrics, corrected totals, costs and attributable revenue after refunds. It compares rates only for matching contexts with sufficient known denominators. A high observed rate alone cannot prove the edit caused an improvement.

### Measure, interrupt and recover

- `status` exposes private workspace details. `dashboard` writes a standalone report with no scripts or remote requests. The response denominator is distinct recipients of confirmed direct outreach, excluding hard bounces and replies to prior conversations. A human refusal counts as a response. Positive interest has its own count. Unreported views and engagement remain unknown.
- Use `reply` for a verified inbound message with `id, actionId, from, body`. Delivery notices, automatic replies, objections and STOP are classified separately. A mismatched STOP suppresses its sender and is held for review. It cannot manufacture a response for an unrelated action.
- `performance` records cumulative `actionId, observed, impressions, clicks, spentCents, evidence`. `performance-history` takes `id`. `measure` records cumulative views, completions, watch seconds, likes, comments and shares by confirmed publication. `attribute` takes a unique event ID, action ID, event, evidence and positive `valueCents` for monetary events. Refunds require `originalId`. Acquisitions are deduplicated by recipient or publication. `campaign-health` takes `campaign` and shows the opt-out, spend, anti-fraud and acquisition checks. Actual spend appears in reports. Caps charge at least the authorized amount, including unresolved holds.
- `pause` or `resume` requires a reason. `lockdown` and `unlock` require a reason and reviewer and affect all products. A channel challenge stops the account until `resolve` records evidence. A device account needs `lease` and a fresh execution reading with the lease token, worker, observation time, connectivity, battery and temperature. Caller-supplied device observations are trusted input. Use a trusted local device bridge.
- A lost receipt is **uncertain**. Use provider history, `social-metrics` for a pending publication, or `lookup` for a retained local browser receipt. Use `reconcile` with `id, outcome, reviewer, evidence` only after checking. An active provider attempt holds a ten-minute lease. Never turn a draft, a processing ID or a guess into sent evidence. Replacing a cancelled packet needs a new action ID.
- `--live` uses a separate ledger. The first live open creates a private operator key beside it, or reads an existing private 32-byte file from `AUTOGTM_OPERATOR_KEY_FILE`. Back it up separately. The local operating-system account is the trust boundary. Keep the ledger, key and exports outside shared volumes and source control. This is a single-operator tool. A reviewer label records intent, and the local hash chain detects inconsistent data. Neither supplies independent identity verification or protects against a malicious machine owner.

### Emulation and migration evidence

`pnpm exec vibestack emulate audit` checks the [current registry](emulators/manifest.json). Regenerate it with `node emulators/register.mjs` after editing adapter references. Keep a managed service running across commands that need shared receipts. For example, start `pnpm exec vibestack emulate start social` and set `SOCIAL_BASE_URL=http://127.0.0.1:47835` in the shell running the CLI.

| Managed service | Local variable | Default port |
| --- | --- | --- |
| marketing | MARKETING_BASE_URL | 47833 |
| apollo | APOLLO_BASE_URL | 47834 |
| social | SOCIAL_BASE_URL | 47835 |
| boards | BOARDS_BASE_URL | 47836 |
| community | COMMUNITY_BASE_URL | 47837 |
| mail | MAIL_BASE_URL | 47838 |

A managed service keeps synthetic state in memory until stopped. The CLI can create disposable services for single calls. Local journeys prove behavior against these contracts. They cannot establish live API parity, actual inbox placement, ranking, auction results or customer demand. See the [emulator review](emulators/research.json) and [migration manifest](vendor/thenetwork/SOURCE.json).

Run `node emulators/board-parity.mjs` to replay the saved anonymous job listing response shapes. `--capture-public` explicitly refreshes the three public GETs. [Route details and limitations](emulators/board-evidence.json) distinguish these checks from synthetic pagination and provider authentication. The fixtures contain fictional jobs.

The preserved Network app has its own pinned workspace. Use `pnpm network verify`, then `pnpm network setup`, `pnpm network browsers`, `pnpm network typecheck`, `pnpm network test`, `pnpm network parity`, `pnpm network model` and `pnpm network gates`. The upstream tests need PostgreSQL 16+ binaries for a disposable loopback cluster. The optional Browser Use driver uses uvx. `pnpm network serve --port 0` runs the isolated console, and `pnpm network sim --quick --json` runs the city simulation. The new product ledger never imports the original site's identities, credentials or customer database.

## Research and migration plan

| Question | Evidence to inspect | Validation and delivery |
| --- | --- | --- |
| Which pieces of The Network actually run a campaign? | Trace server, CLI, Postgres, device, dashboard, simulator and test imports from [develop at 6ebc064](https://github.com/eliza-research/thenetwork/tree/6ebc064c7baeeb648bf6e16cba290ab13761fc37/apps/marketing) including indirect package dependencies. | Preserve the MIT source and provenance, run its model, original tests and city simulation separately, and compare the active policy and device definitions. |
| What must change for a second product? | Trace F59 and F60, brand keys, city packs, account ownership, leases, budget reservations and contact suppression. | Run two products against one ledger. Test opt-outs across aliases, disjoint content, separate spend, emergency pause and ambiguous receipts. |
| How do research and sales connect to capital and distribution? | Compare Outreachr, Recruit AI and the linked GTM libraries by workflow, code, tests, license and evidence quality. Inspect how each treats unavailable data and human approval. | Turn reusable methods into original skills and sourced tasks. Exercise dependence, worker conflicts, rejection, follow-up and conversion stages with synthetic fixtures. |
| Which interfaces support automation? | Compare documented platform rules, real browser surfaces, the existing digital twins and sandbox limits. | Default to local simulations. Separately label public reads, supervised handoffs, verified provider responses, synthetic results and missing parity evidence. |
| How do we learn whether it worked? | Preserve campaign, channel, audience, creative, exposure, delivery, reply, qualified opportunity, conversion, time, spend and negative signals. | Report denominators, separate responses from autoresponders, reconcile uncertain outcomes and never combine forecasts or test results with realized outcomes. |

### What to automate next

The [first review](resources/strategy/research.json) and [additional review](resources/research/expansion.json) trace 26 public repositories to pinned revisions, licenses, relevant paths, specific adaptations and limitations. The reusable output is 36 original plays across product sales, job search, recruiting, GPU services and fundraising. Use the [18 research and operating skills](resources/strategy/skills.json), [45 channel briefs](resources/strategy/channels.json), [motion-specific tasks](resources/strategy/motions.json), [metric definitions](resources/strategy/metrics.json) and [primary guidance](resources/strategy/guidance.json) as data. A channel brief describes a workflow. Check the transport separately before expecting a live integration.

Prioritize the problem that is constraining growth. The first review includes 12 experiments with explicit stop conditions.

| If the observed problem is | Give an agent this assignment | Check before expanding |
| --- | --- | --- |
| Good traffic, weak product use | Find the first point of failure in onboarding. Offer one contextual aid to a small cohort. | Activation and retention by cohort, support load, time to value |
| Little buying intent | Track dated procurement notices, integration requests, job openings and reviews from permitted sources. Separate relevance from permission. | Qualified conversations per verified trigger, excluding duplicated leads |
| Trust or budget barriers | Build a reproducible calculator, proof of concept, comparison or customer education session. Verify every claim and quote. | Successful evaluations, attributable pipeline and a matched comparison |
| One distribution channel dominates | Test co-marketing with an integration partner, a specialist newsletter, a creator or a local community. | Incremental users, disclosures, contribution margin and cancellations |
| Strong sales, high churn | Review opt-in win and loss interviews, onboarding failures and expired trials. Send proposed fixes to the product owner. | Renewals and net retained revenue in mature cohorts |
| Unclear social performance | Change one creative element per variant and record release time, audience, asset digest and cumulative play counts. | Completion, shares, downstream conversions and complaints at the same age |

### Sources that change the design

- [LinkedIn's automation rules](https://www.linkedin.com/help/linkedin/answer/a1341543) and [X's automation rules](https://help.x.com/en/rules-and-policies/x-automation) rule out generic browser scripting for distribution on those sites. Prepare a review packet. Leave account interactions to the account owner. [Hacker News](https://news.ycombinator.com/newsguidelines.html) is a research and human-authorship channel.
- Before commercial email, review [the FTC guidance](https://www.ftc.gov/business-guidance/resources/can-spam-act-compliance-guide-business) and [Gmail sender requirements](https://support.google.com/a/answer/81126?hl=en). Check accurate identity, applicable consent, postal address, opt-out handling, domain authentication and delivery health. A public address is evidence of a route, never proof of permission. Review applicable jurisdictions separately.
- Creator campaigns require material-connection review using the [FTC disclosure guide](https://www.ftc.gov/business-guidance/resources/disclosures-101-social-media-influencers). Investor introductions require founder review of the relationship and permitted audience in light of the [SEC guidance on general solicitation](https://www.sec.gov/resources-small-businesses/capital-raising-building-blocks/general-solicitation).
- Use [Google's AI search guidance](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide) to assess useful, accessible original pages. Track citations by engine, date, query and cited URL. A crawlability check cannot predict inclusion in a generated answer.
- [Mailpit](https://mailpit.axllent.org/docs/integration/) can exercise SMTP delivery and failures. It cannot verify signed-in Gmail web review. [Google Ads test accounts](https://developers.google.com/google-ads/api/docs/best-practices/test-accounts) are useful for campaign setup but cannot establish actual auction outcomes. Measure those separately from emulator fixtures.

## Vibestack development

Use Node 26+ and pnpm 10.24.0. The doctor command checks for Dafny 4.11, Quint's evaluator and Chromium and installs any missing tools.

```sh
pnpm install --frozen-lockfile
pnpm exec vibestack doctor --install
pnpm check --frozen
pnpm dev
```

The [CI workflow](.github/workflows/check.yml) runs `pnpm check --frozen` on pushes and pull requests. After a spec change, run `pnpm check` and commit the resulting `spec/lock.json` with your changes.

`pnpm dev` serves Vibestack Studio on http://localhost:4321 and the app on http://localhost:5173 (or the next free ports), and opens Studio in the browser. Studio is where you read and edit the stories, rules and state machines in `spec/`; `pnpm check` verifies the spec, code and tests, and records or asks for your sign-off.

## Workspace commands

| Command | Does |
| --- | --- |
| `pnpm dev` | Writes `gen/`, runs the app and Vibestack Studio, and opens Studio in the browser; a saved spec change, or a saved `packages/design-system/tokens.json`, reaches the running app without a rebuild |
| `pnpm start` | Runs the app alone; Studio's app preview runs it |
| `pnpm cli device` | Serves the app on the local network with hot reload and prints a QR code: open it on a phone on the same Wi-Fi. Anyone on that network can read the project's files through it while it runs. `--ios` opens it at `localhost` in the iOS Simulator, and `--android` sends an Android emulator (or a phone over USB) a VIEW intent for it through `adb reverse`, booting one when none runs; run it again with either flag while it serves to open that device on the same server, and add `--host 127.0.0.1` to keep it off the network, which starts a server of its own when the running one serves the network. In a simulator and an emulator, which is where this was checked, a saved `.tsx` edit or design token changes the page in place and keeps what was typed. A saved `.vibe` edit changes it without a reload and keeps what was typed and where focus was too, while the greeter's count is the new layer's, which `stored` keeps in the browser. An Android phone attached over USB reaches it at `localhost` through `adb reverse` without a flag, a saved spec regenerates `gen/` while it serves, and `--https` serves it with a self-signed certificate, for what a phone's browser allows only on a secure page: Android Chrome opens it from its warning, and Safari in the iOS Simulator only once it trusts the certificate (`xcrun simctl keychain booted add-root-cert .cache/device-tls/cert.pem`); `--ios` and `--android` refuse it, since `localhost` is already secure |
| `pnpm dev:cf` | Runs the app locally inside Cloudflare `workerd` via Alchemy (`alchemy dev`) |
| `pnpm run deploy` / `pnpm deploy:plan` | Deploys or previews Cloudflare infrastructure via `pnpm cli deploy`; it needs `run`, since `deploy` is also a command of pnpm's own |
| `pnpm test:deploy` | Verifies the built app inside offline local `workerd` |
| `pnpm studio` | Runs Vibestack Studio alone |
| `pnpm cli <command>` | Runs project CLI subcommands (`pnpm cli --help` lists commands; pass `--json` for structured output) |
| `pnpm check` | Runs the full verification pipeline: model, simulation, proofs, types, tests, traces, explore, review |
| `pnpm gen` | Generates TypeScript, Effect adapters, and React hooks from `spec/` |
| `pnpm accept` | With `"signOff": true` in `vibestack.json`, records reviewed rules in `spec/lock.json`; otherwise `pnpm check` records them |
| `pnpm new <name>` | Scaffolds a new spec area |
| `pnpm quick` | Fast local check: typecheck, unit tests, and lint |
| `pnpm verify` | Full build, typecheck, tests, browser tests, `check`, and lint |
| `pnpm exec vibestack upgrade` | Upgrades Vibestack and refreshes managed agent skills |
| `pnpm exec vibestack doctor` | Checks Node, pnpm, Dafny, Quint, Chromium, and skill links; `--install` installs what is missing |

## Layout

| Path | Role |
| --- | --- |
| `spec/` | Stories, rules, and Quint models (`spec/index.md` is the entry point) |
| `alchemy.run.ts` | Alchemy v2 Cloudflare deployment stack and post-deploy verification |
| `apps/app/` | Starter React + VibeLang application wired to `spec/app/` |
| `packages/cli/` | Project CLI (`pnpm cli <command>`) for verification, inspection, and operational subcommands |
| `packages/design-system/` | Design tokens (`tokens.json`) and generated CSS theme |
| `packages/ui/` | Shared Radix + Tailwind component library with Storybook metadata |
