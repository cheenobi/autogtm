# autogtm

autogtm is an automatic go-to-market (GTM) engine built with [Vibestack](https://github.com/SlopDotCash/vibestack).

Start with the [product overview](spec/index.md), the [campaign rules](spec/engine/index.md) and the [Vibestack documentation](https://vibestack.fun/docs). The starter web app remains a toolchain example.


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

### Choose an outcome and test an adapter

A product owns its accounts, limits and evidence. A target adapter defines the outcome and the proof needed to move toward it. A product can run several audience experiments against that outcome. Channels describe how to reach each audience.

Try this on a fresh rehearsal database. No provider accounts or API keys are needed.

```sh
pnpm -s gtm target-test @examples/targets/contribution.json
pnpm -s gtm target-test @examples/targets/contribution.json @examples/targets/contribution-cases.json
pnpm -s gtm create @examples/launch/alpha-phone.json
pnpm -s gtm create @examples/launch/the-network.json
pnpm -s gtm audiences alpha-phone
pnpm -s gtm plan alpha-phone '{"audienceId":"contributors"}'
pnpm -s gtm plan the-network '{"audienceId":"gatherings"}'
pnpm -s gtm dashboard alpha-phone --out .autogtm/alpha-report.html
```

For a new outcome, copy [the contribution adapter](examples/targets/contribution.json). Give it a distinct ID, a name, a human-readable outcome, eligible contact roles, evidence requirements and ordered stages starting at `research`. The last stage records success. The engine reserves `lost` for closure without success. Each forward step requires qualification and evidence. A successful custom milestone carries no price. Attribute a verified sale or refund separately.

Use `target-test @adapter.json` to exercise qualification, missing evidence and stage transitions. Supply your own [positive and negative cases](examples/targets/contribution-cases.json) as a second file. Run `plays @adapter.json` and `qualify @details.json @adapter.json` to inspect a particular workflow. A custom opportunity uses `details.motion` set to `custom`, `details.target` set to the adapter ID and a `facts` entry for each named requirement. The regular source review, contact permissions and release checks still apply.

Set `brief.target` inline or pass the file as the second argument to `create @product.json @adapter.json`. Omit `brief.motion` when using a target. Existing briefs with a built-in motion continue to work. The adapter stays fixed for that product.

### Compare audiences

| Product | Audience ID | Campaign | What counts |
| --- | --- | --- | --- |
| [Alpha Phone](examples/launch/alpha-phone.json) | contributors | alpha-contributors | Verified first build recorded as an activation |
| Alpha Phone | enthusiasts | alpha-enthusiasts | Trial signup |
| Alpha Phone | enterprise | alpha-enterprise | Evaluation meeting |
| [The Network](examples/launch/the-network.json) | gatherings | nyc-gatherings | Confirmation of a requested invitation |
| The Network | introductions | nyc-introductions | Confirmation of a requested invitation |

Each entry in `brief.audiences` needs its own ID, campaign, hypothesis, audience description, channels selected from the brief, and `successMetric`. Use `outcome` for the final stage or a result event such as `signup` or `meeting`. Use the audience ID as the contact segment. Include the matching campaign on opportunities and drafts. For example, `contributors.prepare-email` belongs to the contributors queue. Pass `audienceId` to `plan`, `claim` or `work` to select one experiment.

The dashboard separates confirmed results, replies and spend by campaign. Event goals count attributed events. Outcome goals count opportunities at the final stage. Do not compare a meeting and a signup as if they were worth the same. To change a hypothesis, append a new audience and campaign through `brief-review` so that earlier results keep their original meaning. Products with no experiments retain the original task IDs.

### First-party email and website analytics

Tracking is opt-in. Start the local collector for one product and keep it running. Use a different port and route for each product.

```sh
pnpm -s gtm analytics-serve alpha-phone '{"port":47839}'
```

In another terminal, issue a tag for a campaign with documented permission. The example below is for a simulation. The report, dashboard and revocation command use the same ledger.

```sh
pnpm -s gtm analytics alpha-phone '{"operation":"issue","campaign":"alpha-contributors","consent":true,"evidence":"Rehearsal only"}'
pnpm -s gtm analytics alpha-phone
pnpm -s gtm analytics alpha-phone '{"operation":"revoke","id":"REPLACE_WITH_RETURNED_ID"}'
```

- **Website.** Route `/gtm/` on the product’s HTTPS origin to the loopback collector. Do not log tokenized paths or request headers. After the visitor opts in, set `window.autoGtmConsent = true` and load the snippet for the matching audience. The first tag loaded with consent owns that page. Loading it again or adding a different campaign’s tag on the same page has no effect. Mark a call to action with `data-gtm-cta`. On completion, dispatch `document.dispatchEvent(new Event("autogtm:conversion"))`. Disable consent on withdrawal. The tag honors GPC and Do Not Track. It counts one page view, one CTA and one conversion signal per page load, without a persistent visitor ID. These signals cannot create a sale or advance a lead.
- **Email.** Issue a separate tag before drafting, passing the future `actionId` and an existing eligible `contactId` together with campaign, consent and evidence. The contact needs explicit consent covering the route and campaign. Use an account with `linkFree: false`. Optionally include a `destination` on the product’s HTTPS origin with a plain path and no query or fragment. Put that exact URL on a line by itself in the body. Add the returned `tracking` object to a new email with a subject and no attachments before review. After approval, use `mail-draft` with the approved fingerprint to create the message. The generic `deliver` command cannot render tracked mail. The HTML part includes the pixel and optional measured link. The plain-text part keeps the original URL. Reconcile a separate sent receipt to start measuring engagement.
- **Filtering.** The collector separates duplicate, proxy, preload and scanner hits. The dashboard counts each tracked recipient once per campaign, even if they received several messages. The estimated open rate uses distinct eligible tracked recipients, excluding bounces. Click rates use recipients with a measured destination. [Apple Mail can download images in the background](https://www.apple.com/legal/privacy/data/en/mail-privacy-protection/). Treat recognized image loads as an estimate. A missing image load cannot prove that someone ignored a message.
- **Proxy setup.** Keep the collector bound to loopback. To classify client IPs behind your own edge, set `trustedProxy` to true and configure `AUTOGTM_ANALYTICS_PROXY_KEY` with a private URL-safe random value of at least 32 characters. Have the edge overwrite `X-AutoGTM-Proxy-Key`, `X-AutoGTM-Client-IP` and optional `X-AutoGTM-Client-Host` using verified information. Keep the proxy key off the page. The collector ignores forwarded headers by default. Raw addresses, hosts and agents are not retained in the analytics tables.
- **Tuning.** Add IPv4 or IPv6 ranges through `proxyCidrs` or a local `proxyCsv` file with a CIDR in column one. Configure verified DNS suffixes in `proxyHosts` and additional agent fragments in `proxyAgents`. Update your own list and restart the collector to apply changes. [Apple’s relay list](https://developer.apple.com/icloud/prepare-your-network-for-icloud-private-relay/) includes ordinary browsers. Use network and host hints for pixel filtering only. They do not establish individual reading behavior.
- **Lifetime.** Tags expire after 30 days by default. Set `expiresAt` to a Unix timestamp in milliseconds within 90 days for a shorter or longer measurement window. Revoke unused tags. Erasing a contact removes their email tracking data.

### Research and agent work

1. Choose a reusable adapter or a built-in `brief.motion` and select channels from `channels`. `plan` shows the dependency graph. `plays` accepts `job`, `recruit`, `gpu`, `fundraise` or `product`. Work through gaps before delegating dependent tasks.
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

Run `pnpm -s gtm demo-motions` to try the five built-in examples. Each has its own ledger, dashboard, dated research, recorded synthetic permission, qualification review, browser receipt, reply, milestones and audit. The generated `guide.json` links to each result. The examples keep interviews separate from offers and commitments separate from cash received. All people, permissions and outcomes in this exercise are fictional.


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

### Run the launch plan without provider credits

The [offline lab](prototype/lab.html) runs a disposable campaign with synthetic identities, data and receipts. Use it before giving an agent access to a real account. The ordinary `work` and `research` commands above can spend model tokens or read the public internet even in a simulated workspace.

| Command from the repository root | What it exercises |
| --- | --- |
| `pnpm qa:offline` | Runs the engine suite with a fresh home, a restricted environment, one test worker and OS network isolation. Includes the browser, contract and agent journeys. |
| `pnpm qa:sites` | Opens the local site directory on port 47850 and prints the private service origins. Visit `/coverage` for the interactive plan. Stop the process to discard every lab account and receipt. |
| `pnpm qa:plan` | Prints the assignment graph, outputs, metrics, limits, routes and evidence grades as JSON. Supply one launch JSON path to inspect a different plan. |
| `pnpm --silent qa:report > coverage.html` | Exports the [coverage review](prototype/coverage.html) with all three plans as one self-contained, searchable HTML file. |
| `pnpm qa:workers` | Runs the real task queue and report validation with local Codex and Claude command fixtures. It checks argument formats, input, citations, result files, stdout, invalid reports and unsupported claims. It sends no campaign actions. |
| `pnpm qa:contracts` | Compares the real clients' loopback HTTP traffic with the checked-in [structural examples](emulators/contracts.json). No provider key or access token is needed. |

On an enabled Vibestack remote, run these commands normally. The setup phase needs package and tool downloads. The offline test phase on Linux starts a network namespace with only loopback, checks its interfaces, then runs the engine tests. If unprivileged namespaces are unavailable it uses noninteractive sudo for network setup and drops privileges before running the tests. The box needs Chromium, ffmpeg with drawtext and x264, DejaVu Sans and iproute2. The [provisioning step](emulators/provision.sh) installs the media and network tools on a Debian-based box. On macOS the launcher uses the system sandbox. An unsupported host fails closed. The interactive directory is separate from the network-isolated test process. Use the local address printed by the remote runner. The server checks the loopback host and port. Use the same free port locally and remotely.

The directory has three launch pages, 45 channel workspaces, Apollo and three public job board workspaces. Some briefs share a destination, including eight Gmail workflows. Use a fresh browser context. Choose **Use fixture account**, approve or refuse the second-device challenge and authorize the fictional app. Access and pending reviews belong to that browser and site. Authorized sessions for the same fictional account see its activity until the lab stops. Test a decline, a missing acknowledgement followed by receipt lookup, a refund, an opt-out and a pending creator upload. No input needs a real password, verification code, card or payment token.

#### Output review

| Plan and audience | Channel assignment | Tasks | Output slots | Evidence to count |
| --- | --- | ---: | ---: | --- |
| Alpha Phone contributors | GitHub, Discord, email | 14 | 28 | First reproducible build, recorded as activation |
| Alpha Phone enthusiasts | YouTube, X, email | 16 | 32 | Completed trial signup |
| Alpha Phone enterprise | Sales, LinkedIn, email | 15 | 30 | Qualified evaluation meeting |
| The Network gatherings | Email, events | 14 | 29 | Confirmed, requested invitation |
| The Network introductions | Email, referral | 13 | 27 | Confirmed, requested invitation. Mutual agreement for an introduction is separate. |
| Field Notes | 13 channels including research, outreach, video, search and paid distribution | 29 | 58 | The brief names a venue pilot and a paid walk. Meeting and sale are illustrative events pending a metric choice. |

The three briefs use 18 distinct channels. Their 101 tasks require 204 deliverable slots, including repeated evidence, planning, review and measurement work per audience. A slot can be a storyboard, review or checklist. It does not imply a post, a send or a conversion. Across all 45 channel briefs there are 90 assigned outputs with 86 distinct names.

The product-wide daily limits are 100, 50 and 100 worker turns respectively and ten direct sends per product. Actual account health, daily caps, permission and reservations can reduce capacity. All three products have paid spend disarmed. Alpha Phone and The Network have zero paid budgets. Field Notes has conditional caps of $15 per task, $30 per day and $50 per month. Synthetic checkout amounts in the lab are examples. They never arm those budgets.

Before a pilot, set a denominator, target value, time window and stop condition per hypothesis. A useful contributor denominator is distinct developers who started the build. For enthusiasts use distinct eligible trial visitors. For enterprise use qualified teams contacted. For each invitation cohort use eligible adults with a current, specific request. For Field Notes separate pilot bookings per eligible venue from paid walks per trial participant and reconcile reversals. These are measurement recommendations. No target or spend limit was changed.

#### What the evidence establishes

The [launch page data](emulators/launch-pages.json) records provenance and source hashes where available. The observed [Alpha homepage](https://alphaphone.dev/) led with Enterprise Edition and exposed an open source route and a project inquiry. The trial signup in the lab is a proposed test path. Count a first build and a booked meeting only with separate evidence. The Network page uses a sanitized local prerender with assistant and SMS links redirected to the lab. Invitation tests require fictional adult eligibility in NYC and current permission, then walk through requested, invited and confirmed. Field Notes is fictional.

The [Grace fixtures](emulators/grace.json) record the pinned source revision, selector references and fictional feed data for Instagram, Facebook and YouTube. The [importer](emulators/import-grace.mjs) reads that revision from a local Grace checkout. The [MIT notice](emulators/LICENSE.grace) is retained. No external checkout, saved login, private inbox, third-party script or live browser session is required at runtime. Browser routes and controls are local adaptations. Exact provider DOM, layout, mobile variants, current authenticated behavior and future changes remain unverified.

The HTTP examples record method, route, selected header shapes, request and response types, status and upload handoffs. They omit credentials, upload values, message bytes and identifiers where applicable. Use `pnpm qa:contracts --write` only when deliberately refreshing examples. Inspect the diff and rerun `pnpm qa:contracts`. Local agreement can catch drift between this repository's clients and fixtures. It cannot independently verify a vendor. Keep anonymous job-board evidence separate. Model output quality, consent on a real account, inbox placement, ranking, ad auctions, settlement and real-world conversion all require other evidence.

### Emulator evidence

`pnpm exec vibestack emulate audit` checks the [current registry](emulators/manifest.json). Regenerate it with `node emulators/register.mjs` after editing adapter references. Keep a managed service running across commands that need shared receipts. For example, start `pnpm exec vibestack emulate start social` and set `SOCIAL_BASE_URL=http://127.0.0.1:47835` in the shell running the CLI.

| Managed service | Local variable | Default port |
| --- | --- | --- |
| marketing | MARKETING_BASE_URL | 47833 |
| apollo | APOLLO_BASE_URL | 47834 |
| social | SOCIAL_BASE_URL | 47835 |
| boards | BOARDS_BASE_URL | 47836 |
| community | COMMUNITY_BASE_URL | 47837 |
| mail | MAIL_BASE_URL | 47838 |
| lab | LAB_BASE_URL | 47850 |

A managed service keeps synthetic state in memory until stopped. The CLI can create disposable services for single calls. Local journeys prove behavior against these contracts. They cannot establish live API parity, actual inbox placement, ranking, auction results or customer demand. See the [emulator review](emulators/research.json).

Run `node emulators/board-parity.mjs` to replay the saved anonymous job listing response shapes. `--capture-public` explicitly refreshes the three public GETs. [Route details and limitations](emulators/board-evidence.json) distinguish these checks from synthetic pagination and provider authentication. The fixtures contain fictional jobs.

AutoGTM owns its engine, rules, storage, CLI and emulators. The Network is an optional product brief with public information. No checkout of that product, membership database, service or test harness is required. The [MIT notice](LICENSE.thenetwork) preserves attribution for the original policy code.

## Research and validation plan

Open the [interactive engine walkthrough](docs/autogtm-engine.html) locally or [read the PDF](docs/autogtm-engine.pdf). The walkthrough includes simulated reports, a target adapter exercise and a comparison of Alpha Phone audiences. See the [implementation plan and source index](docs/implementation-plan.md) for the underlying work.

| Question | Evidence to inspect | Validation and delivery |
| --- | --- | --- |
| Can a new product use the engine independently? | Review its public brief, goals and audience hypotheses. | Start a clean ledger and exercise a complete campaign with local services alone. |
| What must change for a second product? | Trace campaign and device rules, brand keys, account ownership, leases, budget reservations and contact suppression. | Run two products against one ledger. Test opt-outs across aliases, disjoint content, separate spend, emergency pause and ambiguous receipts. |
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
