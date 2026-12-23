---
platform: x
version: 2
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

# X

X allows automation only through its official API. Scripting the website can end in permanent suspension. Follows and likes belong to the person, and cold direct messages are not allowed.

On a real account the person performs every step that others can see. The steps below that an agent may click itself apply only to the local emulator.

## Warm-up touch

- **Follow** the person from the project's account or the founder's, whichever will do the talking.
- **Like** one recent relevant post.
- **Reply** once, in public, with something useful. A second reply only after they answer.
- Give the person the profile or post link and the exact words.

## Publish or send

1. Prepare the text, the media and the alt text. Count the characters.
2. The person opens [the composer](https://x.com/compose/post), pastes, checks the link card and posts.
3. Ask for the status link. A first reply is a separate message with its own approval.

## Replies

Watch [notifications](https://x.com/notifications) and [messages](https://x.com/messages) when asked. Draft answers to people who wrote first. No keyword replies, no mass mentions, no engagement groups.

## Limits

At most 3 actions an hour and 10 a day from one account, at least 10 minutes apart. These are ceilings, not targets. Stop for the rest of the day at any rate-limit banner or security check.

## AI disclosure

Use the project's approved wording. Label an account that posts automatically through the official API as a bot.

## Safety gates

`pauseOnLogin: true`, `pauseOnCaptcha: true`, `pauseOnPayment: true`, `pauseOnUnexpectedDialog: true`, `neverBypassSecurity: true`, `neverAutoResendOnUncertain: true`. See [the shared rules](README.md) for what each one means.

## Receipt Evidence

`https://x.com/HANDLE/status/ID`. Otherwise `x:post:ID`, `x:reply:ID` or `x:dm:THREAD:ID`.
