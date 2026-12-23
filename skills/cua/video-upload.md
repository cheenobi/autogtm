---
platform: video-upload
version: 2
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
  reddit: https://www.reddit.com/submit
allowedHosts: [tiktok.com, studio.youtube.com, instagram.com, x.com, reddit.com]
hourlyLimit: 2
dailyLimit: 5
minIntervalSeconds: 1200
mediaMaxBytes: 16252928
receiptPattern: ^(?:https://(?:www\.)?(?:tiktok\.com/@[A-Za-z0-9._]+/video/\d+|youtube\.com/shorts/[A-Za-z0-9_-]+|instagram\.com/reel/[A-Za-z0-9_-]+/|x\.com/[A-Za-z0-9_]{1,15}/status/\d+|reddit\.com/r/[A-Za-z0-9_]+/comments/[A-Za-z0-9]+(?:/[^\s]*)?)|video-upload:(?:staged|published):[A-Za-z0-9_.:-]{4,120})$
---

# CUA Skill: Launch & Viral Video Upload (`TikTok Studio / YouTube Shorts / Instagram / X / Reddit`)

## Target Surfaces & URLs

- **Primary (`browser` via `chrome-devtools`, `agent-browser`, or `chrome-devtools-mcp`):**
  - TikTok Studio upload: `https://www.tiktok.com/tiktokstudio/upload`
  - YouTube Shorts upload: `https://studio.youtube.com/`
  - Instagram Reel web composer: `https://www.instagram.com/`
  - X video composer (Main Post + First Reply): `https://x.com/compose/post`
  - Reddit raw-proof video submission: `https://www.reddit.com/submit`
- **Secondary (`iphone-mirroring` via `lcu` / `freefall`):** Mobile upload flow for Reels/Shorts when desktop composer lacks audio/cover options.

## Safe Video Upload Staging Workflow (STOP BEFORE POST / PUBLISH)

1. **Verify isolated Chrome profile & single channel identity:** Launch ONLY the product's isolated Chrome profile (`browserProfileId`, `--user-data-dir=<profileDir>`, `singleAccountRequired: true`) and confirm the exact single signed-in channel/brand handle.
2. **Verify local media file integrity first:** Confirm `packet.mediaPath` is a regular non-symlink local file (`<= 16252928` bytes / 15.5 MiB for short-form social upload or verified registered digest) rendered from an approved HyperFrames, `launch-videos` Remotion, or Cold Open cut.
3. **Check safety gates first:** Pause immediately on login, 2FA, CAPTCHA, copyright/music claim prompt, monetization/boost checkout dialog, or unexpected overlay.
4. **Upload, fill caption/tags & STOP RIGHT AT `Post` / `Publish`:**
   - Open the target studio uploader (`TikTok Studio`, `YouTube Studio`, `Instagram`, `X`, or `Reddit`).
   - Select ONLY the verified local video file (`packet.mediaPath`) and wait for upload/transcode preview to finish.
   - Fill `Title` / `Caption` / `Tags` verbatim from `packet.subject` and `packet.exactCopy` matching `packet.copySha256`.
   - Toggle required synthetic/AI-generated content disclosures truthfully whenever uploading AI persona (e.g. Cami) or synthetic voice/video clips.
   - Verify visibility (`Public` / `Unlisted` as specified), thumbnail frame (`posterPath`), and captions (`soundOffCaptionedPath` / `srtPath`) visually.
   - **HARD STOP RIGHT BEFORE CLICKING `Post` / `Publish` / `Reply`:** Capture a full-window screenshot showing the uploaded video preview, filled caption, and unclicked `Post`/`Publish`/`Reply` button, then call `gtm_record_outcome` with `status: "staged_ready_for_click"` and `screenshotPath`.

## X Main Post + First Reply Two-Step Staging

Keep the main X post punchy and repostable while putting GitHub/APK/Luma/UTM proof receipts in the First Reply (zero link penalty on the main post):

1. **Step 1 — Main Video Post (`x.com/compose/post`):**
   - Attach the verified local MP4 (`<= 15.5 MiB`, `9:16`, `16:9`, or `4:3`), paste the approved deadpan lowercase `exactCopy` (matching `copySha256`), and confirm preview playback + sound-off legibility.
   - **HARD STOP BEFORE `Post`:** Capture screenshot and log `staged_ready_for_click`. Wait for the human to click `Post` and record the live status permalink (`https://x.com/<handle>/status/<id>`).
2. **Step 2 — First Reply Receipt (`x.com/<handle>/status/<id>`):**
   - Only AFTER the human publishes Step 1, open the recorded live status URL inside the same isolated Chrome profile.
   - Click into the reply composer and fill `firstReplyText` verbatim (proof receipt, GitHub/APK/Luma/UTM link, honest limitations note).
   - **HARD STOP BEFORE `Reply`:** Capture screenshot showing the parent post + filled First Reply + unclicked `Reply` button, and log `staged_ready_for_click` via `gtm_record_outcome`.

## Reddit Raw-Proof Staging (`reddit.com/submit`)

- **Strict anti-slop rule:** Never stage retro commercials or hype ads on Reddit. Stage **raw technical proof clips** (`16:9`, `<= 15.5 MiB`, e.g. real offline terminal/APK capture or live product screen recording) paired with a plain-spoken technical title, concrete architecture notes, and honest known limitations.
- Open `https://www.reddit.com/submit` (or `https://www.reddit.com/r/<subreddit>/submit`) inside the isolated product Chrome profile (`singleAccountRequired: true`).
- Select the target community (e.g. `r/LocalLLaMA`, `r/Android`, `r/selfhosted`, `r/SideProject`), choose the **Images & Video** tab, attach ONLY the verified local MP4 (`packet.mediaPath`), fill `Title` and body verbatim from the approved SHA-256 copy, and apply required community flair.
- **HARD STOP BEFORE `Post`:** Capture full-window screenshot showing selected subreddit, video preview, filled title/body, and unclicked `Post` button; call `gtm_record_outcome` with `status: "staged_ready_for_click"`.

## Conservative Pacing Budget

- **Hourly cap:** `2` supervised video upload stages per hour.
- **Daily cap:** `5` supervised video upload stages per 24 hours.
- **Minimum spacing:** `1200` seconds (20 minutes) between upload stages.

## AI Disclosure & Non-Spam Norms

- Truthfully label AI-generated voices, avatars, or synthetic clips using each platform's native AI disclosure toggle AND explicit caption note (AI disclosure required).
- Upload original, verified product explainers/tutorials only (never stolen clips, copyright-infringing audio, or unverified claims).
- Keep all Alpha Phone videos strictly compliant with `brief/claims.md` ("on-device agent" and "offline chat", never "offline agent").
- Keep all `the-network-vip` videos strictly 18+ (`21+` venues) with double opt-in and `reply STOP anytime`.

## Hard CuaSafetyGates

- `pauseOnLogin: true` — Return `paused_login` on studio sign-in or 2FA prompt.
- `pauseOnCaptcha: true` — Return `paused_captcha` on TikTok/Google/Meta/X/Reddit CAPTCHA or puzzle gates.
- `pauseOnPayment: true` — Return `paused_payment` on Promote/Boost/Ad checkout dialogs.
- `pauseOnUnexpectedDialog: true` — Return `paused_dialog` on copyright checks, age-restriction warnings, subreddit karma/rule modals, or policy strikes.
- `neverBypassSecurity: true` — Never automate around upload security challenges or verification dialogs.
- `neverAutoResendOnUncertain: true` — Never auto-click Publish/Post/Reply and never re-upload on uncertain state; inspect Drafts/Content tab first.

## Receipt Evidence Format

- **Staged before Post/Publish/Reply:** `video-upload:staged:<actionId>` accompanied by `screenshotPath`.
- **Human-confirmed Published:** Exact live video permalink (`tiktok.com/@.../video/...`, `youtube.com/shorts/...`, `instagram.com/reel/...`, `x.com/.../status/...`, `reddit.com/r/.../comments/...`) or `video-upload:published:<id>`.
- Record atomically via `gtm_record_outcome` (MCP) or `pnpm -s gtm record-outcome`.
