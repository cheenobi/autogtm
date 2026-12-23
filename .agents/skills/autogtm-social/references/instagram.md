---
platform: instagram
version: 2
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

# Instagram

Instagram forbids automated access and collection without written permission. Apps that gain likes or followers can cost the account.

On a real account the person performs every step that others can see. The steps below that an agent may click itself apply only to the local emulator.

## Warm-up touch

- **Follow** and **like** one relevant post. The person does both.
- **Comment** only on work, never on family, appearance or location.
- Prefer business and creator accounts that link to a company site.

## Publish or send

1. Prepare the image or video, caption, alt text and cover. Mark synthetic media.
2. The person opens [Instagram](https://www.instagram.com/) or the phone app, chooses **Create**, selects the file, checks the crop and account, and shares.
3. Ask for the post or reel link. Never change the bio as part of a post.

## Replies

Answer people who commented or wrote first in [direct messages](https://www.instagram.com/direct/inbox/). Never write to followers, likers or viewers who did not.

## Limits

At most 2 actions an hour and 6 a day from one account, at least 15 minutes apart. These are ceilings, not targets. Stop at "Try Again Later" or any action block.

## AI disclosure

Turn on Instagram's AI label for synthetic media. Say when an assistant helped with a reply.

## Safety gates

`pauseOnLogin: true`, `pauseOnCaptcha: true`, `pauseOnPayment: true`, `pauseOnUnexpectedDialog: true`, `neverBypassSecurity: true`, `neverAutoResendOnUncertain: true`. See [the shared rules](README.md) for what each one means.

## Receipt Evidence

`https://www.instagram.com/p/CODE/` or `https://www.instagram.com/reel/CODE/`. Otherwise `instagram:post:ID`, `instagram:reel:ID`, `instagram:story:ID`, `instagram:comment:ID` or `instagram:dm:THREAD:ID`.
