# Planning, agent assignments and release tools

For work the operator asks for by name. The daily and weekly reviews do not authorise any of it. Inputs go on stdin with `-` or in an owner-only `@file`. The checkout's README has the exact fixtures and recovery steps.

## Plan from a brief

- `launch-kit @offer.json` previews a first campaign without a ledger. The shape is `packages/engine/fixtures/launch/kit.json`. `plays job`, `plays recruit`, `plays gpu`, `plays fundraise` and `plays product` show the matching brief for other goals.
- `launch-run @offer.json` previews a pilot you can resume. Confirm with `launch-run @offer.json @start.json` and continue with `launch-run PRODUCT`. Keep the submit token private. `takeNext` allows one extra turn. It starts no model.
- `record-plan PRODUCT` reserves neutral labels for private evidence. Run it before discovery. Review the result with `brief-review PRODUCT`, and confirm only the matching preview.
- `brief-review` changes the audience, goal or channels. A changed idea needs a new audience and campaign so that old results keep their meaning. Read `audiences PRODUCT` and `brief-history PRODUCT` first.
- In a connected chat without a checkout, `plan-tools` or `plan-tools-http` offers `gtm_launch_kit`. Give it a public offer only.
- `connections apollo` names missing settings for one provider and opens no ledger. A key proves nothing about access, credit or consent.

## Give work to agents

- `plan PRODUCT` lists tasks. `claim` takes one `available` task and returns a private lease. Return sourced results or named gaps through `report`. A `ready` task already has its report. Claim a `blocked` task again only after its gap is closed.
- When only the evidence task is available, finish it before dividing the work.
- `work PRODUCT` runs automated turns and handles its own leases. Agree on billing and budget first. Run it once per approved `taskId`. Only when the next two tasks are both approved use `parallel: 2` and `turns: 2` together. Parallel limits simultaneous work; turns limits the total.
- Check `agent-usage PRODUCT` before repeating a charged run. Keep lease tokens, private files and account credentials out of prompts and Git.
- `tools PRODUCT` lets a connected assistant prepare offered drafts without credentials.

## Release something

- `agenda PRODUCT` shows holds. `interfaces CHANNEL` and `channels CHANNEL` show what a channel supports.
- Permission comes from `contact-review`, never from research. `account` and `limits` control capacity. A zero send limit also stops drafts. Never raise a limit without being asked.
- The person approves each exact message. An edit or a new reply cancels the approval.
- If a submission is uncertain, look for the original receipt. Never try again to get one.

## Check owned pages

`robots-audit PRODUCT` reads a dated copy of an owned robots.txt and separates search, training and on-demand crawlers. `discovery`, `search-performance` and `visibility` compare the same page across listing, search traffic and answer engines. Permission to crawl does not show that a page was indexed or cited.
