---
platform: instagram
version: 1
defaultSurface: browser
surfaces: [browser, iphone-mirroring]
driverBySurface:
  browser: chrome-devtools
  iphone-mirroring: lcu
targetUrls:
  post: https://www.instagram.com/
  inbox: https://www.instagram.com/direct/inbox/
  explore: https://www.instagram.com/explore/
allowedHosts: [instagram.com]
hourlyLimit: 2
dailyLimit: 6
minIntervalSeconds: 900
mediaMaxBytes: 16252928
receiptPattern: ^(?:https://(?:www\.)?instagram\.com/(?:p|reel|stories)/[A-Za-z0-9._/-]+|instagram:(?:post|reel|story|dm|comment):[A-Za-z0-9_.:-]{4,120})$
---

# CUA Skill: Instagram (`instagram.com`)

## Target Surfaces & URLs

- **Primary (`browser` via `chrome-devtools`):**
  - Feed & Create modal: `https://www.instagram.com/`
  - Direct inbox: `https://www.instagram.com/direct/inbox/`
  - Public discovery (read-only): `https://www.instagram.com/explore/`
- **Secondary (`iphone-mirroring` via `lcu`):** Instagram iOS app inside macOS iPhone Mirroring for Stories, Reels audio checks, and mobile-only flows.

## Safe Navigation, Inbox, Reply & Post Workflow

Stay within the owner's instructions for `packet.productId`. Submit only the exact approved action after the operator confirms the preview. A draft or rehearsal ends before live submission.

1. **Verify isolated Chrome profile & account identity:** On `browser` surface, attach ONLY the product's isolated Chrome profile (`browserProfile.profileId`, `--user-data-dir=<profileDir>`, `singleAccountRequired: true`) and confirm exactly 1 signed-in Instagram username matching `packet.sender`. Never share profiles across products.
2. **Check safety gates first:** Watch for Meta login prompts, SMS/authenticator 2FA, checkpoint verification, "Suspicious Login Attempt" screens, or Boost/Ad payment prompts.
3. **Post / Reel / Story workflow:**
   - Open `https://www.instagram.com/` (or focus `iPhone Mirroring` -> Instagram app).
   - Open **Create** and select ONLY the verified regular local media file from `packet.media` (no symlinks, `<= 16252928` bytes, matching SHA-256).
   - Paste `packet.approvedCopy.body` verbatim matching `packet.contentSha256` into caption/alt text fields; confirm AI/synthetic label if applicable.
   - Verify the crop, captions, destination account and any link with the human operator. Use only the exact project link in the approved copy. Leave a link-free caption unchanged.
   - Submit ONCE and wait for the live permalink (`/p/...` or `/reel/...`).
4. **Inbox / comment reply workflow:**
   - Read inbound DMs or comments only within the owner's scope. Use the project's approved inbox workflow for any follow-up.
   - Never cold-DM followers, likers, or viewers. Only reply to people who directly commented or messaged first, after explicit human approval.
   - Immediately suppress and exit on `STOP`, opt-out, or minor indicators.

## Conservative Pacing Budget

- **Hourly cap:** `2` supervised outbound actions per hour.
- **Daily cap:** `6` supervised outbound actions per 24 hours.
- **Minimum spacing:** `900` seconds (15 minutes) between submissions.
- **Hard stop:** Pause immediately on any "Try Again Later" or action-block dialog.

## AI Disclosure & Non-Spam Norms

- Disclose AI-assisted operator support transparently in DM/comment replies and apply Instagram's AI info disclosure toggle when publishing synthetic media.
- Zero follower scraping, zero automated follow/unfollow or like loops, zero cold DM blasts, zero link-spam comments on unrelated posts.
- Adults (18+) only. A post or reply never authorizes changes to the account bio.

## Hard CuaSafetyGates

- `pauseOnLogin: true` — Return `paused_login` on Meta login, 2FA, or iPhone Touch ID/Face ID/passcode prompts.
- `pauseOnCaptcha: true` — Return `paused_captcha` on Meta checkpoint, selfie/video verification, or CAPTCHA challenges.
- `pauseOnPayment: true` — Return `paused_payment` on Boost Post, Meta Ads, or subscription billing screens.
- `pauseOnUnexpectedDialog: true` — Return `paused_dialog` on "Action Blocked", policy warning, or unexpected permission modals.
- `neverBypassSecurity: true` — Never automate around Meta checkpoints, CAPTCHAs, or device unlock gates.
- `neverAutoResendOnUncertain: true` — If upload or publish stalls, inspect the profile grid/Reels tab before any human decision; never re-submit automatically.

## Receipt Evidence Format

- **Browser post / Reel:** `https://www.instagram.com/p/<shortcode>/` or `https://www.instagram.com/reel/<shortcode>/`.
- **iPhone Mirroring / Story / DM / Comment:** `instagram:reel:<id>`, `instagram:story:<id>`, `instagram:post:<id>`, `instagram:comment:<id>`, or `instagram:dm:<thread_id>:<msg_id>`.
- Record atomically via `pnpm gtm cua-runner PRODUCT '{"op":"outcome","state":"completed",...}'`.
