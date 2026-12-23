# AutoGTM Per-Platform CUA Skills (`skills/cua/`)

Operational, supervised-only Computer Use Agent (CUA) playbooks bound to AutoGTM's SQLite approval ledger via `packages/engine/src/cua-handoff.vibe` and `packages/engine/src/cua-runner.vibe`.

## Execution Drivers & Surfaces

| Surface | Driver | Intended Use |
| :--- | :--- | :--- |
| `browser` | `chrome-devtools` | Signed-in desktop web sessions (`x.com`, `instagram.com`, `tiktok.com`, `linkedin.com`, `partiful.com`, `reddit.com`) |
| `mac-app` | `lcu` | Native macOS apps (`Messages`, `Mail`, `Discord`, `Telegram`, `Slack`) |
| `iphone-mirroring` | `lcu` | macOS iPhone Mirroring for mobile-first surfaces (`Instagram`, `TikTok`, `Partiful`, `X`) |

## Non-Negotiable Safety Contract

Every skill in this directory enforces all 6 hard `CuaSafetyGates`:

1. `pauseOnLogin: true` — Immediately pause (`paused_login`) on any sign-in prompt, 2FA/MFA code, Touch ID, Face ID, or device passcode screen.
2. `pauseOnCaptcha: true` — Immediately pause (`paused_captcha`) on any CAPTCHA, Cloudflare Turnstile, or human verification challenge.
3. `pauseOnPayment: true` — Immediately pause (`paused_payment`) on any billing, boost, ticket checkout, or payment dialog.
4. `pauseOnUnexpectedDialog: true` — Immediately pause (`paused_dialog`) on any account warning, policy strike, permission prompt, or unexpected modal.
5. `neverBypassSecurity: true` — Never solve, click through, script around, or bypass authentication, CAPTCHA/Turnstile, rate limits, or platform gates.
6. `neverAutoResendOnUncertain: true` — Submit at most ONCE. On timeout, disconnect, or ambiguous response, stop and reconcile live history before any human retry.

## Global Compliance & Disclosure Norms

- **Default Dry-Run / Supervised Only:** `cua-runner` never auto-sends. Every outbound post, reply, or DM requires a human-approved ledger action matching the exact SHA-256 copy fingerprint.
- **Explicit AI Disclosure:** Never impersonate an undisclosed human or fabricate personal relationships. Disclose AI-assisted operator support cleanly when answering inbound inquiries.
- **Zero Spam & Zero Scraping:** No bulk unsolicited DMs, no scraped shadow profiles, no private guest-list exports, no follow/like/vote manipulation.
- **Adults (18+) & Global STOP:** Never target or contact minors. Honor `STOP`, opt-outs, and global suppression fences immediately across all surfaces.
- **Media Integrity:** Local attachments must be regular non-symlink files verified against their registered SHA-256 digest and `<= 15.5 MiB` (`16252928` bytes).

## Platform Catalog

| Platform | Skill File | Default Surface | Hourly Cap | Daily Cap |
| :--- | :--- | :--- | ---: | ---: |
| X | `skills/cua/x.md` | `browser` | 3 | 10 |
| Instagram | `skills/cua/instagram.md` | `browser` | 2 | 6 |
| TikTok | `skills/cua/tiktok.md` | `browser` | 2 | 5 |
| LinkedIn | `skills/cua/linkedin.md` | `browser` | 2 | 5 |
| Partiful | `skills/cua/partiful.md` | `browser` | 2 | 6 |
| Reddit | `skills/cua/reddit.md` | `browser` | 2 | 6 |
| Gmail (Extended GTM) | `skills/cua/gmail.md` | `browser` | 3 | 10 |
| Facebook / Messenger (Extended GTM) | `skills/cua/facebook.md` | `browser` | 2 | 6 |
| Video Upload (Extended GTM) | `skills/cua/video-upload.md` | `browser` | 2 | 5 |
| Telegram (Extended Messaging) | `skills/cua/telegram.md` | `browser` | 2 | 6 |
| iMessage / Messages (Extended Messaging) | `skills/cua/imessage.md` | `mac-app` | 2 | 5 |
| Freefall Open-Source CUA (Extended Operator) | `skills/cua/freefall.md` | `mac-app` | 3 | 10 |

## Astra Viral Video Studio (`skills/cua/astra-viral-studio.md`)

Zero-SaaS viral production and Post Desk staging playbook codifying the `weights.sol` loop: live cultural trigger within 72h → 0–3s comedic cold open → local HyperFrames / `launch-videos` Remotion + `ffmpeg` + `Qwen3-TTS`/`Kokoro`/`Pocket` + `whisper.cpp` captions → frame-by-frame visual QA → Post Desk Main Post + First Reply split → loopback CUA staging (`agent-browser` / `chrome-devtools-mcp` / `freefall`) stopping strictly before `Post`/`Reply` → T+24h/72h analytics + `bounced_60s_reason` feedback loop.

## Master Agent-CUA Loop (`skills/cua/AUTOGTM_AGENT_SKILL.md`)

For **Skydive, Antigravity, Claude, and Codex** agents operating headlessly over MCP (`pnpm -s gtm --db ~/.autogtm/simulation.sqlite mcp`):

1. Call `gtm_next_action` to receive one ready, non-fenced CUA packet (`actionId`, `platform`, `target`, `exactCopy`, `copySha256`, `browserProfileId`, `skillPath`, `stopBeforeButton`, `safetyGates`).
2. Follow `skillPath` inside the isolated per-product Chrome profile and **STOP RIGHT BEFORE `stopBeforeButton`** (`Send` / `Post` / `Publish` / `Follow`) — zero autonomous sends.
3. Capture a screenshot and call `gtm_record_outcome` (`staged_ready_for_click`, `paused_login`, `paused_captcha`, `paused_dialog`, `completed_by_human`, `replied`, `bounced`, `stopped`, `skipped`) so SQLite waves, copy-variant metrics, company STOP fences, and the `:4192` dashboard stay synchronized.

## Per-Product Isolated Chrome Profile Contract

Every `browser`-surface CUA run is bound to a dedicated per-product isolated Chrome profile directory aligned with AutoGTM's `<ledger>.profiles` isolation convention:

- **Deterministic isolation (`product-platform-account`):** Each `(productId, platform, accountId)` resolves to its own private `0o700` non-symlink Chrome user-data directory at `<ledger>.profiles/cua-<sha256_32>` and deterministic `profileId` (`cua-<productSlug>-<platform>-<hash12>`). Products never share Chrome profiles or cookies.
- **Single-Account Enforcement (`singleAccountRequired: true`):** Exactly **1** signed-in account matching the product's enrolled sender handle is permitted in the profile. Zero accounts, multiple signed-in accounts (`observedAccounts.length !== 1`), wrong handles, or cross-product `profileId`/`profileDir` mismatches **fail closed** before reservation or receipt recording.
- **Receipt Binding:** Verified `browser` outcomes persist `profileId` and `profileDigest` on `cua-receipt` and `cua-run` ledger records.

## Supervised 4-Step Loop

1. **Inspect / verify isolated Chrome profile:** `pnpm gtm cua-runner PRODUCT '{"op":"profiles"}'` and `pnpm gtm cua-runner PRODUCT '{"op":"profile-check","platform":"x","observedAccounts":["@handle"]}'`
2. **Preview the handoff without reserving it.** `pnpm gtm cua-handoff PRODUCT '{"op":"prepare","previewOnly":true,"id":"...","fingerprint":"<sha256>"}'`
3. **Preview the supervised plan.** `pnpm gtm cua-runner PRODUCT '{"op":"plan","actionId":"...","fingerprint":"<sha256>"}'` For a live reservation, supply `dryRun: false` and the complete `observedAccounts` list from the isolated profile. Verify the signed-in account again before recording completion.
4. **Record verified outcome or pause gate:** `pnpm gtm cua-runner PRODUCT '{"op":"outcome","actionId":"...","fingerprint":"<sha256>","surface":"browser","profileId":"cua-...","observedAccounts":["@handle"],"state":"completed","postUrl":"https://...","reviewer":"..."}'`
