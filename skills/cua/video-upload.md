---
platform: video-upload
version: 1
defaultSurface: browser
surfaces: [browser, iphone-mirroring]
driverBySurface:
  browser: chrome-devtools
  iphone-mirroring: lcu
targetUrls:
  tiktok: https://www.tiktok.com/tiktokstudio/upload
  youtube: https://studio.youtube.com/
  instagram: https://www.instagram.com/
  x: https://x.com/compose/post
allowedHosts: [tiktok.com, studio.youtube.com, instagram.com, x.com]
hourlyLimit: 2
dailyLimit: 5
minIntervalSeconds: 1200
mediaMaxBytes: 16252928
receiptPattern: ^(?:https://(?:www\.)?(?:tiktok\.com/@[A-Za-z0-9._]+/video/\d+|youtube\.com/shorts/[A-Za-z0-9_-]+|instagram\.com/reel/[A-Za-z0-9_-]+/|x\.com/[A-Za-z0-9_]{1,15}/status/\d+)|video-upload:(?:staged|published):[A-Za-z0-9_.:-]{4,120})$
---

# CUA Skill: Launch & Astro Video Upload (`TikTok Studio / YouTube Shorts / Instagram / X`)

## Target Surfaces & URLs

- **Primary (`browser` via `chrome-devtools`):**
  - TikTok Studio upload: `https://www.tiktok.com/tiktokstudio/upload`
  - YouTube Shorts upload: `https://studio.youtube.com/`
  - Instagram Reel web composer: `https://www.instagram.com/`
  - X video composer: `https://x.com/compose/post`
- **Secondary (`iphone-mirroring` via `lcu`):** Mobile upload flow for Reels/Shorts when desktop composer lacks audio/cover options.

## Safe Video Upload Staging Workflow (STOP BEFORE POST / PUBLISH)

1. **Verify isolated Chrome profile & single channel identity:** Launch ONLY the product's isolated Chrome profile (`browserProfileId`, `--user-data-dir=<profileDir>`, `singleAccountRequired: true`) and confirm the exact single signed-in channel/brand handle.
2. **Verify local media file integrity first:** Confirm `packet.mediaPath` is a regular non-symlink local file (`<= 16252928` bytes / 15.5 MiB for short-form social upload or verified registered digest) rendered from an approved Astro/Hyperframes/EffectCraft video cut.
3. **Check safety gates first:** Pause immediately on login, 2FA, CAPTCHA, copyright/music claim prompt, monetization/boost checkout dialog, or unexpected overlay.
4. **Upload, fill caption/tags & STOP RIGHT AT `Post` / `Publish`:**
   - Open the target studio uploader (`TikTok Studio`, `YouTube Studio`, `Instagram`, or `X`).
   - Select ONLY the verified local video file (`packet.mediaPath`) and wait for upload/transcode preview to finish.
   - Fill `Title` / `Caption` / `Tags` verbatim from `packet.subject` and `packet.exactCopy` matching `packet.copySha256`.
   - Toggle required synthetic/AI-generated content disclosures truthfully whenever uploading AI persona (e.g. Cami) or synthetic voice/video clips.
   - Verify visibility (`Public` / `Unlisted` as specified), thumbnail frame, and captions visually.
   - **HARD STOP RIGHT BEFORE CLICKING `Post` / `Publish`:** Capture a full-window screenshot showing the uploaded video preview, filled caption, and unclicked `Post`/`Publish` button, then call `gtm_record_outcome` with `status: "staged_ready_for_click"` and `screenshotPath`.

## Conservative Pacing Budget

- **Hourly cap:** `2` supervised video upload stages per hour.
- **Daily cap:** `5` supervised video upload stages per 24 hours.
- **Minimum spacing:** `1200` seconds (20 minutes) between upload stages.

## AI Disclosure & Non-Spam Norms

- Truthfully label AI-generated voices, avatars, or synthetic clips using each platform's native AI disclosure toggle AND explicit caption note (AI disclosure required).
- Upload original, verified product explainers/tutorials only (never stolen clips, copyright-infringing audio, or unverified claims).
- Keep all Alpha Phone videos strictly compliant with `brief/claims.md` ("on-device agent" and "offline chat", never "offline agent").

## Hard CuaSafetyGates

- `pauseOnLogin: true` — Return `paused_login` on studio sign-in or 2FA prompt.
- `pauseOnCaptcha: true` — Return `paused_captcha` on TikTok/Google/Meta/X CAPTCHA or puzzle gates.
- `pauseOnPayment: true` — Return `paused_payment` on Promote/Boost/Ad checkout dialogs.
- `pauseOnUnexpectedDialog: true` — Return `paused_dialog` on copyright checks, age-restriction warnings, or policy strikes.
- `neverBypassSecurity: true` — Never automate around upload security challenges or verification dialogs.
- `neverAutoResendOnUncertain: true` — Never auto-click Publish/Post and never re-upload on uncertain state; inspect Drafts/Content tab first.

## Receipt Evidence Format

- **Staged before Post/Publish:** `video-upload:staged:<actionId>` accompanied by `screenshotPath`.
- **Human-confirmed Published:** Exact live video permalink (`tiktok.com/@.../video/...`, `youtube.com/shorts/...`, `instagram.com/reel/...`, `x.com/.../status/...`) or `video-upload:published:<id>`.
- Record atomically via `gtm_record_outcome` (MCP) or `pnpm -s gtm record-outcome`.
