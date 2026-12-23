---
platform: telegram
version: 1
defaultSurface: browser
surfaces: [browser, mac-app]
driverBySurface:
  browser: chrome-devtools
  mac-app: lcu
targetUrls:
  web: https://web.telegram.org/a/
  direct: https://t.me/
allowedHosts: [web.telegram.org, t.me]
hourlyLimit: 2
dailyLimit: 6
minIntervalSeconds: 600
mediaMaxBytes: 16252928
receiptPattern: ^(?:https://t\.me/[A-Za-z0-9_]{3,64}/\d+|telegram:(?:staged|dm|group|reply):[A-Za-z0-9_.:-]{4,120})$
---

# CUA Skill: Telegram Web & Desktop (`web.telegram.org` / `Telegram.app`)

For a packet from `gtm_next_action`, use only an isolated local simulator. Stop at packet review if no twin exists. Never paste rehearsal data into a real site, app or account. For separate authorized work follow the [project and approval checks](README.md#check-the-project-before-acting).

## Target Surfaces & URLs

- **Primary (`browser` via `chrome-devtools`):**
  - Telegram Web A: `https://web.telegram.org/a/`
  - Verified public channel / group / handle deep link: `https://t.me/<handle>`
- **Secondary (`mac-app` via `lcu`):** Native macOS `Telegram.app` signed into the single product operator account.

## Strict Opt-In & Warm Messaging Rules (ZERO Cold DM Spam)

- **Opt-in / warm contacts only:** Stage Telegram messages ONLY for recipients who have already opted in, replied in an existing thread, joined a shared community/event, or explicitly asked for follow-up. Never initiate unsolicited bulk cold DMs or scrape private group member lists (protects against Telegram `FloodWait` and account spam restrictions).
- **Adults (18+) & Global STOP:** Never message minors. On any `STOP`, mute, or opt-out reply, immediately call `gtm_record_outcome` with `status: "stopped"` and do not send another message.

## Safe Supervised Compose Workflow (STOP BEFORE SEND)

1. **Verify isolated Chrome profile & single Telegram account:** Launch ONLY the product's isolated Chrome profile (`browserProfileId`, `--user-data-dir=<profileDir>`, `singleAccountRequired: true`) and confirm exactly 1 signed-in Telegram account matching the enrolled product handle. Never cross personal and product accounts.
2. **Check safety gates first:** Pause immediately on QR/SMS login prompt, Telegram 2FA cloud password screen, CAPTCHA/human verification, Telegram Premium/Stars payment modal, or `@SpamBot` / rate-limit warning banner.
3. **Inbox & thread check (read-only):**
   - Inspect unread replies from existing warm threads for positive replies, objections, or `STOP` requests.
   - Record inbound outcomes atomically via `gtm_record_outcome` (`replied` / `stopped`).
4. **Stage exact approved message & STOP RIGHT BEFORE `Send`:**
   - Open the verified target chat or opted-in community topic (`packet.target`).
   - Confirm no prior duplicate message was already sent in the thread.
   - Paste `packet.exactCopy` verbatim matching `packet.copySha256` into the message composer.
   - **HARD STOP RIGHT BEFORE CLICKING `Send` (or pressing `Enter`):** Leave the composer filled and unsubmitted, capture a full-window screenshot showing recipient name + exact message text + unclicked `Send` button, and call `gtm_record_outcome` with `status: "staged_ready_for_click"` and `screenshotPath`. A human operator presses `Send` and records `completed_by_human`.

## Conservative Pacing Budget

- **Hourly cap:** `2` supervised Telegram stages per hour.
- **Daily cap:** `6` supervised Telegram stages per 24 hours.
- **Minimum spacing:** `600` seconds (10 minutes) between stages to stay well below Telegram anti-spam thresholds.

## AI Disclosure & Non-Spam Norms

- Explicitly include clear AI disclosure whenever an AI assistant drafts or coordinates replies on behalf of a brand/host; never impersonate an undisclosed human peer.
- Zero unsolicited cold DMs to strangers, zero mass group-forwarding, zero fake urgency, and zero scraping of hidden member rosters.

## Hard CuaSafetyGates

- `pauseOnLogin: true` — Return `paused_login` on QR scan, phone code, session expiry, or 2FA cloud password prompt.
- `pauseOnCaptcha: true` — Return `paused_captcha` on any human verification or bot-check challenge.
- `pauseOnPayment: true` — Return `paused_payment` on Telegram Premium, Stars, Ads, or checkout dialogs.
- `pauseOnUnexpectedDialog: true` — Return `paused_dialog` on FloodWait banners, `@SpamBot` warnings, or group permission modals.
- `neverBypassSecurity: true` — Never script around authentication, rate limits, or Telegram anti-spam safeguards.
- `neverAutoResendOnUncertain: true` — Never auto-press Enter/Send and never retry ambiguously; inspect chat history first.

## Receipt Evidence Format

- **Staged before Send:** `telegram:staged:<actionId>` accompanied by `screenshotPath` showing filled composer and unclicked `Send` button.
- **Human-confirmed Sent:** Canonical `https://t.me/<channel>/<msgId>` or `telegram:dm:<handle>:<msgId>`.
- Record the simulated outcome with `gtm_record_outcome` on the selected rehearsal ledger. Never use it for a live receipt.
