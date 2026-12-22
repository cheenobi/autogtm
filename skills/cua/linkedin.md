---
platform: linkedin
version: 1
defaultSurface: browser
surfaces: [browser]
driverBySurface:
  browser: chrome-devtools
targetUrls:
  post: https://www.linkedin.com/feed/
  inbox: https://www.linkedin.com/messaging/
  notifications: https://www.linkedin.com/notifications/
allowedHosts: [linkedin.com]
hourlyLimit: 2
dailyLimit: 5
minIntervalSeconds: 1200
mediaMaxBytes: 16252928
receiptPattern: ^(?:https://(?:www\.)?linkedin\.com/(?:feed/update/urn:li:(?:activity|share|ugcPost):[A-Za-z0-9:_-]+|posts/[A-Za-z0-9._-]+)|linkedin:(?:post|comment|message):[A-Za-z0-9_.:-]{4,120})$
---

# CUA Skill: LinkedIn (`linkedin.com`)

## Target Surfaces & URLs

- **Primary (`browser` via `chrome-devtools`):**
  - Feed & Start a post: `https://www.linkedin.com/feed/`
  - Messaging inbox (replies to existing opt-in conversations only): `https://www.linkedin.com/messaging/`
  - Notifications & comments: `https://www.linkedin.com/notifications/`

## Safe Navigation, Inbox, Reply & Post Workflow

1. **Verify isolated Chrome profile & member identity:** Attach ONLY the product's isolated Chrome profile (`browserProfile.profileId`, `--user-data-dir=<profileDir>`, `singleAccountRequired: true`) and confirm exactly 1 signed-in LinkedIn profile or owned Page matching `packet.sender`. Never operate from an unowned, cross-product, or shared account.
2. **Check safety gates first:** Pause immediately on LinkedIn login, email/SMS challenge, Arkose/CAPTCHA check, identity verification, or Sales Navigator/Premium checkout dialogs.
3. **Member post workflow:**
   - Navigate to `https://www.linkedin.com/feed/` and click **Start a post**.
   - Attach ONLY the verified regular local file in `packet.media` if present (no symlinks, `<= 16252928` bytes, exact SHA-256).
   - Paste `packet.approvedCopy.body` verbatim matching `packet.contentSha256`.
   - Visually verify visibility setting (Anyone / Connections), link preview (`peon.biz/join` or `ntwrk.party/join`), and formatting with the human operator.
   - Click **Post** ONCE and copy the live activity/post permalink.
4. **Inbox / comment reply workflow:**
   - Observe incoming comments or opted-in messages read-only and ingest via `meta-network` `triage-ingest`.
   - Zero automated connection requests, zero cold InMail/DM sequences, zero profile scraping, and zero endorsement/comment bots.

## Conservative Pacing Budget

- **Hourly cap:** `2` supervised outbound actions per hour.
- **Daily cap:** `5` supervised outbound actions per 24 hours.
- **Minimum spacing:** `1200` seconds (20 minutes) between submissions.
- **Hard stop:** Pause immediately on any LinkedIn restriction notice, verification prompt, or weekly limit warning.

## AI Disclosure & Non-Spam Norms

- Explicitly disclose AI-assisted drafting/coordination when responding to inbound inquiries; the member owns and approves every word before posting.
- Never run connection automation, automated profile visits, bulk messaging, or scraping of member directories/emails.
- Focus LinkedIn distribution on the `career` (`peon.biz/join`) and `ntwrk` (`ntwrk.party/join`) doors for adults (18+) in NYC and SF.
- Honor every `STOP`, decline, or invitation refusal immediately and permanently.

## Hard CuaSafetyGates

- `pauseOnLogin: true` — Return `paused_login` on sign-in, session expiry, or 2FA verification.
- `pauseOnCaptcha: true` — Return `paused_captcha` on LinkedIn CAPTCHA, Turnstile, or Arkose puzzles.
- `pauseOnPayment: true` — Return `paused_payment` on Premium, Boost, Campaign Manager, or billing dialogs.
- `pauseOnUnexpectedDialog: true` — Return `paused_dialog` on account restriction notices, ID verification modals, or unexpected overlays.
- `neverBypassSecurity: true` — Never script around LinkedIn security challenges or automation detectors.
- `neverAutoResendOnUncertain: true` — If publishing stalls, inspect the member's Recent Activity feed first; never submit twice automatically.

## Receipt Evidence Format

- **Browser post:** `https://www.linkedin.com/feed/update/urn:li:activity:<id>/` or `https://www.linkedin.com/posts/<slug>`.
- **Comment / reply fallback:** `linkedin:post:<id>`, `linkedin:comment:<id>`, or `linkedin:message:<thread_id>:<msg_id>`.
- Record atomically via `pnpm gtm cua-runner PRODUCT '{"op":"outcome","state":"completed",...}'`.
