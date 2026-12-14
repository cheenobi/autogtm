# autogtm

autogtm is an automatic go-to-market (GTM) engine built with [Vibestack](https://github.com/SlopDotCash/vibestack).

Start with the [product overview](spec/index.md), the [original marketing system](vendor/thenetwork) and the [Vibestack documentation](https://vibestack.fun/docs). The starter web app remains a toolchain example.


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

## Getting started

Use Node 26+ and pnpm 10.24.0. The doctor command checks for Dafny 4.11, Quint's evaluator and Chromium and installs any missing tools.

```sh
pnpm install --frozen-lockfile
pnpm exec vibestack doctor --install
pnpm check --frozen
pnpm dev
```

The [CI workflow](.github/workflows/check.yml) runs `pnpm check --frozen` on pushes and pull requests. After a spec change, run `pnpm check` and commit the resulting `spec/lock.json` with your changes.

`pnpm dev` serves Vibestack Studio on http://localhost:4321 and the app on http://localhost:5173 (or the next free ports), and opens Studio in the browser. Studio is where you read and edit the stories, rules and state machines in `spec/`; `pnpm check` verifies the spec, code and tests, and records or asks for your sign-off.

## Commands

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
