---
platform: tiktok
version: 2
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

# TikTok

Useful for creators and product demonstrations. A weak place to reach a business buyer.

On a real account the person performs every step that others can see. The steps below that an agent may click itself apply only to the local emulator.

## Warm-up touch

- **Follow** and **like** a video about their work. The person does both.
- **Comment** with a specific question or a detail from the video.
- Skip accounts that look like they belong to someone under 18.

## Publish or send

1. Prepare the MP4, caption and cover. Check the sound and the captions with the volume off.
2. The person opens [TikTok Studio](https://www.tiktok.com/tiktokstudio/upload), selects the file, turns on **AI-generated content** when it applies, checks the preview, and posts.
3. Ask for the video link.

## Replies

Read [comments](https://www.tiktok.com/tiktokstudio/comment) when asked and draft replies for the person. No unsolicited messages and no pasted comments on other people's videos.

## Limits

At most 2 actions an hour and 5 a day from one account, at least 20 minutes apart. These are ceilings, not targets. Stop at a slider puzzle, a review hold or a rate-limit notice.

## AI disclosure

Always turn on the AI-generated label for a synthetic voice or picture. Use only music and footage you have the right to use.

## Safety gates

`pauseOnLogin: true`, `pauseOnCaptcha: true`, `pauseOnPayment: true`, `pauseOnUnexpectedDialog: true`, `neverBypassSecurity: true`, `neverAutoResendOnUncertain: true`. See [the shared rules](README.md) for what each one means.

## Receipt Evidence

`https://www.tiktok.com/@HANDLE/video/ID`. Otherwise `tiktok:video:ID`, `tiktok:post:ID`, `tiktok:comment:ID` or `tiktok:dm:THREAD:ID`.
