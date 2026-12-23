---
platform: gmail
version: 1
defaultSurface: browser
surfaces: [browser, mac-app]
driverBySurface:
  browser: chrome-devtools
  mac-app: lcu
targetUrls:
  inbox: https://mail.google.com/mail/u/0/#inbox
  compose: https://mail.google.com/mail/u/0/#inbox?compose=new
  sent: https://mail.google.com/mail/u/0/#sent
  drafts: https://mail.google.com/mail/u/0/#drafts
allowedHosts: [mail.google.com, accounts.google.com]
hourlyLimit: 3
dailyLimit: 10
minIntervalSeconds: 300
mediaMaxBytes: 16252928
receiptPattern: ^(?:https://mail\.google\.com/mail/u/\d+/#(?:sent|inbox|all|drafts)/[A-Za-z0-9_-]+|gmail:(?:staged|draft|sent|reply):[A-Za-z0-9_.:-]{4,120})$
---

# CUA Skill: Gmail Web & Local Gmail Emulator (`mail.google.com`)

For a packet from `gtm_next_action`, use only an isolated local simulator. Stop at packet review if no twin exists. Never paste rehearsal data into a real site, app or account. For separate authorized work follow the [project and approval checks](README.md#check-the-project-before-acting).

## Target Surfaces & URLs

- **Primary (`browser` via `chrome-devtools`):**
  - Inbox & reply/bounce/STOP check: `https://mail.google.com/mail/u/0/#inbox`
  - Compose new message: `https://mail.google.com/mail/u/0/#inbox?compose=new`
  - Drafts review: `https://mail.google.com/mail/u/0/#drafts`
  - Sent verification: `https://mail.google.com/mail/u/0/#sent`
  - Local loopback rehearsal twin: AutoGTM `gmail-web-emulator.vibe` (`http://127.0.0.1:<port>/gmail/mail/u/0/#inbox?compose=new`)
- **Secondary (`mac-app` via `lcu`):** Apple Mail desktop window bound to the single product mailbox.

## Safe Supervised Compose & Inbox Workflow (STOP BEFORE SEND)

1. **Verify isolated Chrome profile & single mailbox identity:** Launch ONLY the product's isolated Chrome profile (`browserProfileId`, `--user-data-dir=<profileDir>`, `singleAccountRequired: true`) and confirm exactly 1 signed-in Google Account matching the project sender. Never operate across mixed personal/product mailboxes.
2. **Check safety gates first:** Pause immediately on Google login, Passkey/2FA prompt, CAPTCHA, workspace billing dialog, or account warning banner.
3. **Supervised cold-email staging workflow (NEVER auto-click Send):**
   - Open `#inbox?compose=new` and locate the Compose dialog (`[role="dialog"]` containing `[name="subjectbox"]`).
   - Fill `To` (`[aria-label="To recipients"]`) with `packet.target` and press Enter.
   - Fill `Subject` (`[name="subjectbox"]`) with `packet.subject` verbatim.
   - Fill `Message Body` (`[aria-label="Message Body"]`) with `packet.exactCopy` verbatim matching `packet.copySha256`.
   - **HARD STOP RIGHT BEFORE CLICKING `Send` (`[role="button"][aria-label^="Send"]`):** Leave the compose modal visible with `To`, `Subject`, and `Body` pre-filled, capture a full-window screenshot, and call `gtm_record_outcome` with `status: "staged_ready_for_click"` and `screenshotPath`. A human operator clicks `Send` (or records `completed_by_human`).
4. **Inbox reply / bounce / STOP check workflow:**
   - Read `#inbox` for human replies, delivery failure notices (`550` / `Address not found`), or `STOP` / `unsubscribe` requests.
   - Immediately call `gtm_record_outcome` with `status: "replied"` (auto-pauses remaining company waves), `status: "bounced"` (auto-fences domain), or `status: "stopped"` (permanently fences entire company domain + global suppression list).
5. **Instantly / Apollo CSV handoff notes:**
   - Use AutoGTM's local `target-list-import`, `enrich`, and `waves` engine to keep company wave pacing (max 1 contact/company/7d) and copy-variant (`A`/`B`) attribution in SQLite. Never upload raw unsuppressed CSVs into external auto-blasters without exporting AutoGTM suppression digests first.

## Conservative Pacing Budget

- **Hourly cap:** `3` supervised outbound stages per hour.
- **Daily cap:** `10` supervised outbound stages per 24 hours (enforcing company wave pacing: max 1 contact per company per 7-day window).
- **Minimum spacing:** `300` seconds (5 minutes) between supervised compose stages.

## AI Disclosure & Non-Spam Norms

- Never send deceptive headers, fabricated prior threads (`Re:` on cold outreach), or bulk unpaced blasts across multiple teammates at the same company.
- Include accurate sender identity, postal address, and clear opt-out instructions (`Reply STOP to opt out`) on every outreach draft. Explicitly disclose AI-assisted drafting/coordination whenever acting as an AI persona (such as Cami).
- Honor every `STOP`, unsubscribe, decline, or under-18 signal globally and permanently.

## Hard CuaSafetyGates

- `pauseOnLogin: true` — Return `paused_login` on Google sign-in, session expiry, or 2FA challenge.
- `pauseOnCaptcha: true` — Return `paused_captcha` on Google reCAPTCHA or suspicious-activity verification.
- `pauseOnPayment: true` — Return `paused_payment` on Google Workspace billing or storage upgrade prompts.
- `pauseOnUnexpectedDialog: true` — Return `paused_dialog` on bounce-rate warnings, send-limit banners, or unexpected modals.
- `neverBypassSecurity: true` — Never script around authentication, CAPTCHA, or sending safeguards.
- `neverAutoResendOnUncertain: true` — Never click `Send` automatically and never retry ambiguously; inspect `#sent` and `#drafts` first.

## Receipt Evidence Format

- **Staged before Send:** `gmail:staged:<actionId>` accompanied by `screenshotPath` showing pre-filled `To`, `Subject`, `Body` and unclicked `Send` button.
- **Human-confirmed Sent:** `https://mail.google.com/mail/u/0/#sent/<threadId>` or `gmail:sent:<threadId>`.
- Record the simulated outcome with `gtm_record_outcome` on the selected rehearsal ledger. Never use it for a live receipt.
