---
platform: x
version: 1
defaultSurface: browser
surfaces: [browser, mac-app, iphone-mirroring]
driverBySurface:
  browser: chrome-devtools
  mac-app: lcu
  iphone-mirroring: lcu
targetUrls:
  post: https://x.com/compose/post
  inbox: https://x.com/messages
  notifications: https://x.com/notifications
  search: https://x.com/search?f=live
allowedHosts: [x.com, twitter.com]
hourlyLimit: 3
dailyLimit: 10
minIntervalSeconds: 600
mediaMaxBytes: 16252928
receiptPattern: ^(?:https://(?:www\.)?(?:x|twitter)\.com/[A-Za-z0-9_]{1,15}/status/\d+|x:(?:post|reply|dm):[A-Za-z0-9_.:-]{4,120})$
---

# CUA Skill: X (`x.com`)

## Target Surfaces & URLs

- **Primary (`browser` via `chrome-devtools`):**
  - Compose post: `https://x.com/compose/post`
  - Inbox / DMs: `https://x.com/messages`
  - Mentions & replies: `https://x.com/notifications`
  - Public live search (read-only scout): `https://x.com/search?f=live`
- **Secondary (`iphone-mirroring` via `lcu`):** X iOS app inside macOS iPhone Mirroring for mobile-only media or thread checks.

## Safe Navigation, Inbox, Reply & Post Workflow

Stay within the owner's instructions for `packet.productId`. Submit only the exact approved action after the operator confirms the preview. A draft or rehearsal ends before live submission.

1. **Verify isolated Chrome profile & account identity:** On `browser` surface, attach ONLY the product's isolated Chrome profile (`browserProfile.profileId`, `--user-data-dir=<profileDir>`, `singleAccountRequired: true`) and confirm exactly 1 signed-in X handle matching `packet.sender`. Never share profiles across products or switch accounts autonomously.
2. **Check safety gates first:** Inspect the viewport for login walls, email/SMS 2FA, Arkose/Turnstile verification, lock notices, or X Premium payment upsells.
3. **Post workflow:**
   - Open `https://x.com/compose/post` (or the verified `packet.targetUrl`).
   - Attach ONLY the verified local regular file in `packet.media` (never a symlink; verify byte size `<= 16252928` and exact SHA-256).
   - Paste `packet.approvedCopy.body` verbatim matching `packet.contentSha256` without altering URLs, UTM tags, or disclosures.
   - Confirm character count and audience with the human operator. Check any link card against the exact project destination in the approved copy. Never append a link.
   - Click **Post** ONCE. Wait for navigation or toast confirming the live status URL.
4. **Inbox / reply workflow:**
   - Read-only observe mentions in `https://x.com/notifications` or requested DMs in `https://x.com/messages`.
   - Follow the owner's inbox instructions for this project. Never reply without an approved action and exact SHA-256 fingerprint.
   - On any `STOP`, `unsubscribe`, `leave me alone`, or under-18 signal, immediately suppress and exit the thread without replying.

## Conservative Pacing Budget

- **Hourly cap:** `3` supervised outbound actions per hour.
- **Daily cap:** `10` supervised outbound actions per 24 hours.
- **Minimum spacing:** `600` seconds (10 minutes) between consecutive submissions.
- **Hard stop:** Pause the rest of the day on any rate-limit banner, shadow-throttle warning, or security check.

## AI Disclosure & Non-Spam Norms

- Clearly identify AI-assisted operator replies to public questions or DMs. Use the project's approved voice and disclosure verbatim.
- Never send cold bulk DMs, keyword-auto-replies, repeated copy across threads, mass `@mentions`, or engagement-pod amplification.
- Never scrape private follower lists or build shadow profiles of non-consenting users.
- Adults (18+) only; honor `STOP` globally and permanently.

## Hard CuaSafetyGates

- `pauseOnLogin: true` — Return `paused_login` on login, SSO, 2FA, or passcode prompts.
- `pauseOnCaptcha: true` — Return `paused_captcha` on CAPTCHA, Cloudflare Turnstile, or Arkose challenges.
- `pauseOnPayment: true` — Return `paused_payment` on X Premium, Ads, or billing modals.
- `pauseOnUnexpectedDialog: true` — Return `paused_dialog` on account lock, rate-limit, or policy dialogs.
- `neverBypassSecurity: true` — Never solve or bypass challenges or automation defenses.
- `neverAutoResendOnUncertain: true` — If submission hangs or errors ambiguously, inspect the profile timeline first; never click Post a second time automatically.

## Receipt Evidence Format

- **Browser post / reply:** Exact canonical HTTPS status URL matching `https://x.com/<handle>/status/<numeric_id>`.
- **Native / DM / iPhone Mirroring fallback:** `x:post:<id>`, `x:reply:<id>`, or `x:dm:<thread_id>:<msg_id>`.
- Record immediately via `pnpm gtm cua-runner PRODUCT '{"op":"outcome","state":"completed",...}'`.
