---
platform: freefall
version: 1
defaultSurface: mac-app
surfaces: [mac-app, browser, iphone-mirroring]
driverBySurface:
  mac-app: lcu
  browser: chrome-devtools
  iphone-mirroring: lcu
targetUrls:
  repo: https://github.com/walidboulanouar/freefall
  gmail: https://mail.google.com/mail/u/0/#inbox
  linkedin: https://www.linkedin.com/feed/
  x: https://x.com/home
allowedHosts: [github.com, mail.google.com, linkedin.com, x.com]
hourlyLimit: 3
dailyLimit: 10
minIntervalSeconds: 300
mediaMaxBytes: 16252928
receiptPattern: ^freefall:(?:staged|dry-run|sweep|paused):[A-Za-z0-9_.:-]{4,120}$
---

# CUA Skill: Freefall Open-Source CUA Operator (`walidboulanouar/freefall`)

For a packet from `gtm_next_action`, use only an isolated local simulator. Stop at packet review if no twin exists. Never paste rehearsal data into a real site, app or account. For separate authorized work follow the [project and approval checks](README.md#check-the-project-before-acting).

## Before using an external operator

Check the installed version of [Freefall](https://github.com/walidboulanouar/freefall) and its documentation. Verify preview mode, field masking and the emergency stop on a disposable screen. Treat `SecureFieldMask` and `Esc×2` as unverified until tested on this installation. If any control is unavailable, keep the rehearsal text-only. Keep credentials, personal sessions and real customer information off the screen.

Connect a trusted local client to [the rehearsal server](SKILL.md) using the selected simulation ledger. Use a fresh browser profile for each project. Keep model processing and example data local.

## Supervised 5-Step Freefall x AutoGTM Runbook (STOP BEFORE SUBMIT)

1. **Pull one ready packet (`gtm_next_action`) or research checklist (`gtm_research_account`):**
   - For outreach/social staging: call `gtm_next_action` to receive `{ actionId, platform, target, subject, exactCopy, copySha256, browserProfileId, skillPath, stopBeforeButton, safetyGates }`.
   - For 1-pass account enrichment sweeps: call `gtm_research_account` and inspect `dossier.cuaResearchChecklist[]` items with `status: "missing"` and `suggestedDriver: "freefall"`.
2. **Verify preflight safety & deliverability first:**
   - Use `gtm_verify_email` with `checkMx: false` for offline syntax checks. DNS queries require separate network access. Neither check establishes consent or inbox placement.
   - Read the bound channel playbook (`skillPath`, e.g. `.agents/skills/cua/gmail.md`, `.agents/skills/cua/linkedin.md`, `.agents/skills/cua/x.md`, `.agents/skills/cua/telegram.md`, `.agents/skills/cua/imessage.md`).
3. **Execute inside isolated profile with `SecureFieldMask` ON:**
   - Launch ONLY `browserProfileId` (or dedicated native macOS app for `mac-app` / `iphone-mirroring` surfaces).
   - Fill `target`, `subject`, and `exactCopy` verbatim matching `copySha256`.
   - If a login/2FA, CAPTCHA, payment prompt, or unexpected modal appears, abort immediately using the verified stop control and report `paused_login` / `paused_captcha` / `paused_dialog`.
4. **HARD STOP RIGHT BEFORE `stopBeforeButton` (`Send` / `Post` / `Publish` / `Follow`):**
   - Never let Freefall click the final submit button autonomously.
   - Capture a masked full-window screenshot confirming pre-filled fields and unclicked `stopBeforeButton`.
5. **Persist outcome back to SQLite (`gtm_record_outcome`):**
   - Call `gtm_record_outcome` with `status: "staged_ready_for_click"`, `screenshotPath`, and concise `notes`.
   - After human review and manual click, record `completed_by_human` (or `replied` / `stopped` / `bounced` on inbox checks).

## Mac Mini Fleet & Multi-OS Deployment Notes

- Run one isolated OS user / isolated Chrome profile directory per brand (`alpha-phone`, `the-network-vip`, `slop-tech`, `meat-proxy`).
- Treat `gtm_projects` exports as sensitive simulation records. Keep them private and separate from the redacted `prospect-sync` handoff. Never copy browser cookies or credentials.

## Conservative Pacing Budget

- **Hourly cap:** `3` supervised Freefall stages per hour (capped further by the bound platform skill's lower hourly/daily limit).
- **Daily cap:** `10` supervised Freefall stages per 24 hours.
- **Minimum spacing:** `300` seconds (5 minutes) between supervised staging cycles.

## AI Disclosure & Non-Spam Norms

- Truthfully maintain AI disclosure on all AI-assisted copy and personas; never impersonate undisclosed humans or send unpaced multi-contact blasts to the same company.
- Respect `STOP`, opt-outs, adults (18+) requirements, and company wave fences across every surface.

## Hard CuaSafetyGates

- `pauseOnLogin: true` — Return `paused_login` immediately on any sign-in, SSO, Passkey, or 2FA prompt (`SecureFieldMask` active).
- `pauseOnCaptcha: true` — Return `paused_captcha` immediately on any CAPTCHA, Turnstile, or human verification challenge.
- `pauseOnPayment: true` — Return `paused_payment` immediately on any billing, boost, or checkout modal.
- `pauseOnUnexpectedDialog: true` — Return `paused_dialog` immediately on rate-limit banners, policy notices, or unexpected popups.
- `neverBypassSecurity: true` — Never bypass authentication, CAPTCHAs, `SecureFieldMask`, or platform safeguards.
- `neverAutoResendOnUncertain: true` — Never auto-click submit and never retry ambiguously; reconcile ledger + live tab history first.

## Receipt Evidence Format

- **Staged before Submit:** `freefall:staged:<actionId>` accompanied by masked `screenshotPath`.
- **Dry-run / Research Sweep:** `freefall:dry-run:<actionId>` or `freefall:sweep:<domain>:<timestamp>`.
- **Paused on Gate / Esc×2:** `freefall:paused:<gate>:<actionId>`.
- Record the simulated outcome with `gtm_record_outcome` on the selected rehearsal ledger. Never use it for a live receipt.
