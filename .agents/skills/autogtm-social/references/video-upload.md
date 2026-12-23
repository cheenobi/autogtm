---
platform: video-upload
version: 3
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

# Video uploads

One finished cut on TikTok, YouTube, Instagram, X or Reddit. Make the video with `autogtm-content` first. Uploading already shares the file, so the person starts the upload.

On a real account the person performs every step that others can see. The steps below that an agent may click itself apply only to the local emulator.

## Warm-up touch

None. This page is for the project's own posts.

## Publish or send

1. Check the MP4: a regular file up to 15.5 MiB, matching the approved digest, with the video checks passed.
2. Check title, caption, tags, cover, captions file, visibility and the AI label.
3. The person opens the uploader: [TikTok](https://www.tiktok.com/tiktokstudio/upload), [YouTube](https://studio.youtube.com/), [Instagram](https://www.instagram.com/), [X](https://x.com/compose/post) or `https://www.reddit.com/submit`. They select the file and paste the text.
4. STOP BEFORE POST. The person compares the preview with the approved version and publishes.

**First Reply on X.** It is a second message with its own approval. Wait until the main post has a link, open that link, and check the parent before the person replies.

**Reddit.** No adverts. Use a raw screen or terminal recording with a plain title, how it works and its known limits.

## Replies

Comments are answered on each platform's own page.

## Limits

At most 2 actions an hour and 5 a day from one account, at least 20 minutes apart. These are ceilings, not targets. Stop at a copyright, age, karma or monetisation notice. Check the content tab before uploading again.

## AI disclosure

Label synthetic voices, faces and clips with the platform's own switch and in the caption. Check the project's `brief/claims.md` first.

## Safety gates

`pauseOnLogin: true`, `pauseOnCaptcha: true`, `pauseOnPayment: true`, `pauseOnUnexpectedDialog: true`, `neverBypassSecurity: true`, `neverAutoResendOnUncertain: true`. See [the shared rules](README.md) for what each one means.

## Receipt Evidence

The live video link, or `video-upload:published:ID`. A prepared upload on an emulator is `video-upload:staged:ACTION_ID`. An internal label alone does not prove publication.
