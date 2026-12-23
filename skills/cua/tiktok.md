---
platform: tiktok
version: 1
defaultSurface: browser
surfaces: [browser, iphone-mirroring]
driverBySurface:
  browser: chrome-devtools
  iphone-mirroring: lcu
targetUrls:
  post: https://www.tiktok.com/tiktokstudio/upload
  inbox: https://www.tiktok.com/messages
  comments: https://www.tiktok.com/tiktokstudio/comment
allowedHosts: [tiktok.com]
hourlyLimit: 2
dailyLimit: 5
minIntervalSeconds: 1200
mediaMaxBytes: 16252928
receiptPattern: ^(?:https://(?:www\.)?tiktok\.com/@[A-Za-z0-9._]{2,24}/video/\d+|tiktok:(?:video|post|comment|dm):[A-Za-z0-9_.:-]{4,120})$
---

# CUA Skill: TikTok (`tiktok.com`)

## Target Surfaces & URLs

- **Primary (`browser` via `chrome-devtools`):**
  - TikTok Studio upload: `https://www.tiktok.com/tiktokstudio/upload`
  - Comment inbox: `https://www.tiktok.com/tiktokstudio/comment`
  - Direct messages: `https://www.tiktok.com/messages`
- **Secondary (`iphone-mirroring` via `lcu`):** TikTok iOS app inside macOS iPhone Mirroring for creator-inbox completion, sound check, and mobile-only publishing.

## Safe Navigation, Inbox, Reply & Post Workflow

Stay within the owner's instructions for `packet.productId`. Submit only the exact approved action after the operator confirms the preview. A draft or rehearsal ends before live submission.

1. **Verify isolated Chrome profile & creator identity:** On `browser` surface, attach ONLY the product's isolated Chrome profile (`browserProfile.profileId`, `--user-data-dir=<profileDir>`, `singleAccountRequired: true`) and confirm exactly 1 signed-in TikTok handle matching `packet.sender` in TikTok Studio (or confirm the active handle in the iOS app). Never share profiles across products.
2. **Check safety gates first:** Pause immediately on login QR/SMS prompts, puzzle/slider CAPTCHA, age/identity checks, or TikTok Promote payment prompts.
3. **Upload & post workflow:**
   - Open `https://www.tiktok.com/tiktokstudio/upload` (or iPhone Mirroring -> TikTok drafts/inbox).
   - Select ONLY the verified regular local MP4 file from `packet.media` (no symlinks, `<= 16252928` bytes, exact SHA-256 verified against QA-approved asset).
   - Paste `packet.approvedCopy.body` verbatim matching `packet.contentSha256` into the caption box.
   - Enable TikTok's **AI-generated content** disclosure toggle whenever synthetic voice/video elements are present.
   - Confirm the adult audience, video preview, audio sync and caption with the human operator. Check any link against the exact approved project destination. Never add a link or change the creator's bio.
   - Click **Post** ONCE and wait for the live video permalink or TikTok Studio confirmation.
4. **Comment / DM triage workflow:**
   - Read public comments in `https://www.tiktok.com/tiktokstudio/comment` only within the owner's scope. Use this project's approved review process for proposed replies.
   - Reply only with explicit human approval and never send unsolicited cold DMs.

## Conservative Pacing Budget

- **Hourly cap:** `2` supervised outbound actions per hour.
- **Daily cap:** `5` supervised outbound actions per 24 hours.
- **Minimum spacing:** `1200` seconds (20 minutes) between submissions.
- **Hard stop:** Pause on any slider CAPTCHA, video-under-review hold, or rate-limit toast.

## AI Disclosure & Non-Spam Norms

- Always toggle TikTok's AI-generated content label for AI-rendered clips or synthetic narration, and disclose AI-assisted replies honestly.
- Adults (18+) only. Never target minors or teen-focused hashtags or communities.
- Never use engagement bait, copy-paste comment spam on other creators' videos, or unauthorized music/footage.
- Honor every `STOP` or opt-out immediately across all platforms.

## Hard CuaSafetyGates

- `pauseOnLogin: true` — Return `paused_login` on QR code, SMS, email, or OAuth login screens.
- `pauseOnCaptcha: true` — Return `paused_captcha` on TikTok puzzle/slider/object-match CAPTCHA or Cloudflare Turnstile challenges.
- `pauseOnPayment: true` — Return `paused_payment` on TikTok Promote, Coins, or Ads billing dialogs.
- `pauseOnUnexpectedDialog: true` — Return `paused_dialog` on content-violation warnings, copyright strikes, or unexpected popups.
- `neverBypassSecurity: true` — Never attempt to drag/solve TikTok slider CAPTCHAs or bypass verification.
- `neverAutoResendOnUncertain: true` — If upload finishes processing with an ambiguous UI state, check TikTok Studio -> Posts before any retry; never double-upload automatically.

## Receipt Evidence Format

- **Browser video post:** `https://www.tiktok.com/@<handle>/video/<numeric_id>`.
- **Native / Comment / DM fallback:** `tiktok:video:<id>`, `tiktok:post:<id>`, `tiktok:comment:<id>`, or `tiktok:dm:<thread_id>:<msg_id>`.
- Record atomically via `pnpm gtm cua-runner PRODUCT '{"op":"outcome","state":"completed",...}'`.
