---
platform: facebook
version: 1
defaultSurface: browser
surfaces: [browser, iphone-mirroring]
driverBySurface:
  browser: chrome-devtools
  iphone-mirroring: lcu
targetUrls:
  home: https://www.facebook.com/
  messages: https://www.facebook.com/messages/t/
  groups: https://www.facebook.com/groups/feed/
  notifications: https://www.facebook.com/notifications/
allowedHosts: [facebook.com, messenger.com]
hourlyLimit: 2
dailyLimit: 6
minIntervalSeconds: 900
mediaMaxBytes: 16252928
receiptPattern: ^(?:https://(?:www\.)?facebook\.com/(?:[A-Za-z0-9._-]+/posts/[A-Za-z0-9._-]+|groups/[A-Za-z0-9._-]+/posts/\d+|permalink\.php\?story_fbid=\d+)|facebook:(?:staged|post|comment|message):[A-Za-z0-9_.:-]{4,120})$
---

# CUA Skill: Facebook & Messenger (`facebook.com`)

For a packet from `gtm_next_action`, use only an isolated local simulator. Stop at packet review if no twin exists. Never paste rehearsal data into a real site, app or account. For separate authorized work follow the [project and approval checks](README.md#check-the-project-before-acting).

## Target Surfaces & URLs

- **Primary (`browser` via `chrome-devtools`):**
  - Messenger inbox check: `https://www.facebook.com/messages/t/`
  - Group feed & community threads: `https://www.facebook.com/groups/feed/`
  - Notifications & replies: `https://www.facebook.com/notifications/`
- **Secondary (`iphone-mirroring` via `lcu`):** Facebook / Messenger iOS app inside macOS iPhone Mirroring for mobile-only alerts.

## Safe Inbox Check, Group Engagement & Reply Drafting (STOP BEFORE SEND)

1. **Verify isolated Chrome profile & Page/member identity:** Attach ONLY the product's isolated Chrome profile (`browserProfileId`, `--user-data-dir=<profileDir>`, `singleAccountRequired: true`) and confirm exactly 1 signed-in Facebook account or owned Page matching the product sender.
2. **Check safety gates first:** Pause immediately on Facebook login, 2FA/checkpoint approval, CAPTCHA/human check, Meta Business payment dialog, or account restriction banner.
3. **Inbox & Messenger triage workflow:**
   - Inspect `https://www.facebook.com/messages/t/` and `https://www.facebook.com/notifications/` read-only for inbound inquiries, questions, or `STOP` opt-outs.
   - Immediately call `gtm_record_outcome` with `status: "stopped"` on any opt-out or under-18 signal without replying.
4. **Group engagement & reply staging workflow (NEVER auto-click Send/Post):**
   - Navigate to the verified target group thread or Messenger conversation (`packet.target`).
   - Paste `packet.exactCopy` verbatim matching `packet.copySha256` into the comment or reply composer.
   - Visually verify group rules, link preview, and disclosure text.
   - **HARD STOP RIGHT BEFORE CLICKING `Send` / `Post` / `Comment`:** Capture a screenshot and call `gtm_record_outcome` with `status: "staged_ready_for_click"` and `screenshotPath` for 1-click human confirmation.

## Conservative Pacing Budget

- **Hourly cap:** `2` supervised stages per hour.
- **Daily cap:** `6` supervised stages per 24 hours.
- **Minimum spacing:** `900` seconds (15 minutes) between supervised actions.

## AI Disclosure & Non-Spam Norms

- Explicitly disclose AI-assisted drafting when answering inbound Messenger questions or group inquiries; never pretend to be an undisclosed human peer.
- Zero unsolicited cold Messenger blasts, zero group link-spamming, zero automated friend-request farming, and zero scraping of private group member rosters.
- Adults (18+) only; honor `STOP` globally and permanently.

## Hard CuaSafetyGates

- `pauseOnLogin: true` — Return `paused_login` on Facebook login, checkpoint, or 2FA prompt.
- `pauseOnCaptcha: true` — Return `paused_captcha` on Meta human verification or CAPTCHA puzzles.
- `pauseOnPayment: true` — Return `paused_payment` on Boost Post, Meta Ads billing, or payment dialogs.
- `pauseOnUnexpectedDialog: true` — Return `paused_dialog` on group admin warning modals, rate-limit notices, or policy popups.
- `neverBypassSecurity: true` — Never script around Meta checkpoints, CAPTCHA, or group-membership gates.
- `neverAutoResendOnUncertain: true` — Never auto-click Post/Send and never double-submit on lag; check thread history first.

## Receipt Evidence Format

- **Staged before Send/Post:** `facebook:staged:<actionId>` accompanied by `screenshotPath`.
- **Human-confirmed Post/Reply:** Canonical `https://www.facebook.com/.../posts/<id>` URL or `facebook:message:<thread_id>:<msg_id>`.
- Record the simulated outcome with `gtm_record_outcome` on the selected rehearsal ledger. Never use it for a live receipt.
