---
platform: reddit
version: 1
defaultSurface: browser
surfaces: [browser]
driverBySurface:
  browser: chrome-devtools
targetUrls:
  post: https://www.reddit.com/submit
  inbox: https://www.reddit.com/message/inbox
  notifications: https://www.reddit.com/notifications
allowedHosts: [reddit.com, old.reddit.com]
hourlyLimit: 2
dailyLimit: 6
minIntervalSeconds: 1200
mediaMaxBytes: 16252928
receiptPattern: ^(?:https://(?:www\.|old\.)?reddit\.com/r/[A-Za-z0-9_]{2,21}/comments/[a-z0-9]{4,16}(?:/[^\s]*)?|t3_[a-z0-9]{4,16}|reddit:(?:post|comment|reply):[A-Za-z0-9_.:-]{4,120})$
---

# CUA Skill: Reddit (`reddit.com`)

## Target Surfaces & URLs

- **Primary (`browser` via `chrome-devtools`):**
  - Submit post: `https://www.reddit.com/submit` or `https://www.reddit.com/r/<subreddit>/submit`
  - Inbox & replies: `https://www.reddit.com/message/inbox`
  - Notifications: `https://www.reddit.com/notifications`
  - Note: Prefer read-only `pnpm gtm reddit PRODUCT '{"op":"scan",...}'` for public subreddit signal discovery before opening CUA.

## Safe Navigation, Inbox, Reply & Post Workflow

Stay within the owner's instructions for `packet.productId`. Submit only the exact approved action after the operator confirms the preview. A draft or rehearsal ends before live submission.

1. **Verify isolated Chrome profile, account & subreddit rules:** Attach ONLY the product's isolated Chrome profile (`browserProfile.profileId`, `--user-data-dir=<profileDir>`, `singleAccountRequired: true`), confirm exactly 1 signed-in Reddit username matching `packet.sender`, AND confirm the target subreddit `r/<sub_name>` is explicitly allowlisted and its sidebar self-promotion rules permit the post or reply. Never share profiles across products.
2. **Check safety gates first:** Pause immediately on Reddit login, 2FA, reCAPTCHA/Turnstile, rate-limit timer ("you are doing that too much"), or Reddit Premium/Gold payment dialogs.
3. **Post / reply workflow:**
   - Open the verified `packet.targetUrl` (`https://www.reddit.com/r/<sub>/submit` or specific thread URL).
   - Select required flair if the subreddit enforces flair rules (pause via `paused_dialog` if flair policy is unclear).
   - Attach ONLY the verified regular local file in `packet.media` if present (no symlinks, `<= 16252928` bytes, exact SHA-256).
   - Paste `packet.approvedCopy.subject` (title) and `packet.approvedCopy.body` verbatim matching `packet.contentSha256`.
   - Visually verify disclosure, formatting, and subreddit fit with the human operator.
   - Click **Post** / **Comment** ONCE and capture the live permalink or `t3_<id>`.
4. **Inbox triage workflow:**
   - Read replies in `https://www.reddit.com/message/inbox` only within the owner's scope. Return any proposed response to this project's review queue before replying.
   - Never cold-DM Reddit users who did not ask for a link or invite.

## Conservative Pacing Budget

- **Hourly cap:** `2` supervised outbound actions per hour.
- **Daily cap:** `6` supervised outbound actions per 24 hours.
- **Minimum spacing:** `1200` seconds (20 minutes) between submissions.
- **Hard stop:** Pause immediately on any AutoModerator removal, moderator warning, or Reddit rate-limit cooldown.

## AI Disclosure & Non-Spam Norms

- Disclose the actual project affiliation and AI assistance. Answer the thread's question directly. Include a link only when the subreddit permits it and the exact project destination appears in the approved copy.
- Zero cross-posting blasts across multiple subreddits, zero vote manipulation or astroturfing, zero unsolicited chat/DM spam, zero scraping of user histories into shadow profiles.
- Adults (18+) only; respect every subreddit rule and abstain when moderator permission is unclear.
- Honor every `STOP` or negative reply immediately and permanently.

## Hard CuaSafetyGates

- `pauseOnLogin: true` — Return `paused_login` on Reddit login, Google/Apple SSO, or 2FA screens.
- `pauseOnCaptcha: true` — Return `paused_captcha` on reCAPTCHA, Cloudflare Turnstile, or human verification prompts.
- `pauseOnPayment: true` — Return `paused_payment` on Reddit Premium, Gold, or Ads checkout dialogs.
- `pauseOnUnexpectedDialog: true` — Return `paused_dialog` on moderator bans, subreddit rule popups, flair errors, or rate-limit modals.
- `neverBypassSecurity: true` — Never solve CAPTCHAs, rotate accounts to evade bans, or bypass cooldown timers.
- `neverAutoResendOnUncertain: true` — If submission times out or hangs, check the user profile's Submitted/Comments tab first; never resubmit automatically.

## Receipt Evidence Format

- **Browser post / comment:** `https://www.reddit.com/r/<sub>/comments/<id>/...` or `t3_<id>`.
- **Comment / reply fallback:** `reddit:post:<id>`, `reddit:comment:<id>`, or `reddit:reply:<id>`.
- Record atomically via `pnpm gtm cua-runner PRODUCT '{"op":"outcome","state":"completed",...}'`.
