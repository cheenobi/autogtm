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

## Overview & Why Freefall (Zero-SaaS-Rent Skydive Alternative)

- **Repository:** `https://github.com/walidboulanouar/freefall` (MIT open-source, 40.4k+ stars)
- **Capabilities:** Voice + screen Computer Use Agent (CUA) supporting **Claude, Gemini, OpenAI, and 100% local Ollama** vision/action models across **macOS, Windows, Linux, and Mac Mini fleets**.
- **Built-in Operator Safety Primitives:**
  - `SecureFieldMask`: automatically masks password inputs, API keys, and sensitive credential fields before screenshots ever reach a model.
  - `dry-run` mode: previews exact screen coordinates, focus targets, and keystrokes without clicking destructive or submit buttons.
  - `Esc×2` hardware kill switch: double-tap `Escape` at any millisecond to immediately abort Freefall execution and return control to the human operator.

## Wiring Freefall to AutoGTM Local MCP (`autogtm-v2-mcp`)

Configure Freefall's MCP client to spawn AutoGTM's local stdio JSON-RPC server against an external SQLite ledger (never inside the codebase):

```bash
pnpm -s gtm --db ~/.autogtm/simulation.sqlite mcp
```

Recommended Freefall session flags:
- Keep **dry-run / stop-before-submit enabled** (`armed: false`, `autoSend: false`, `liveSends: 0`).
- Enable **`SecureFieldMask`** on all browser/desktop captures so passwords, cookies, and 2FA codes are never exposed.
- Keep **per-product isolated Chrome profiles** (`--user-data-dir=<profileDir>`, `singleAccountRequired: true`) — never mix personal and brand sessions.
- Bind local model failover (`Ollama`) on Mac Mini fleet nodes for zero-API-cost routine staging and 1-pass Claygent research sweeps.

## Supervised 5-Step Freefall x AutoGTM Runbook (STOP BEFORE SUBMIT)

1. **Pull one ready packet (`gtm_next_action`) or research checklist (`gtm_research_account`):**
   - For outreach/social staging: call `gtm_next_action` to receive `{ actionId, platform, target, subject, exactCopy, copySha256, browserProfileId, skillPath, stopBeforeButton, safetyGates }`.
   - For 1-pass account enrichment sweeps: call `gtm_research_account` and inspect `dossier.cuaResearchChecklist[]` items with `status: "missing"` and `suggestedDriver: "freefall"`.
2. **Verify preflight safety & deliverability first:**
   - Before staging any cold email draft, call `gtm_verify_email` (`verify-email` on recipient + `check-domain` on sender domain) to avoid bounces and burned domains.
   - Read the bound channel playbook (`skillPath`, e.g. `skills/cua/gmail.md`, `skills/cua/linkedin.md`, `skills/cua/x.md`, `skills/cua/telegram.md`, `skills/cua/imessage.md`).
3. **Execute inside isolated profile with `SecureFieldMask` ON:**
   - Launch ONLY `browserProfileId` (or dedicated native macOS app for `mac-app` / `iphone-mirroring` surfaces).
   - Fill `target`, `subject`, and `exactCopy` verbatim matching `copySha256`.
   - If a login/2FA, CAPTCHA, payment prompt, or unexpected modal appears, abort immediately (`Esc×2` available anytime) and report `paused_login` / `paused_captcha` / `paused_dialog`.
4. **HARD STOP RIGHT BEFORE `stopBeforeButton` (`Send` / `Post` / `Publish` / `Follow`):**
   - Never let Freefall click the final submit button autonomously.
   - Capture a masked full-window screenshot confirming pre-filled fields and unclicked `stopBeforeButton`.
5. **Persist outcome back to SQLite (`gtm_record_outcome`):**
   - Call `gtm_record_outcome` with `status: "staged_ready_for_click"`, `screenshotPath`, and concise `notes`.
   - After human review and manual click, record `completed_by_human` (or `replied` / `stopped` / `bounced` on inbox checks).

## Mac Mini Fleet & Multi-OS Deployment Notes

- Run one isolated OS user / isolated Chrome profile directory per brand (`alpha-phone`, `the-network-vip`, `slop-tech`, `meat-proxy`).
- Sync SQLite state across operator machines using zero-secret JSON export/import (`gtm_projects` `{ "op": "export" }` / `{ "op": "import" }`), NEVER by copying browser cookies or credential stores.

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
- Record atomically via `gtm_record_outcome` (MCP) or `pnpm -s gtm record-outcome`.
