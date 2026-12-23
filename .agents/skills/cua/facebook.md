---
platform: facebook
version: 2
defaultSurface: browser
surfaces: [browser, iphone-mirroring]
driverBySurface:
  browser: chrome-devtools
  iphone-mirroring: lcu
targetUrls:
  home: https://www.facebook.com/
  messages: https://www.facebook.com/messages/t/
  groups: https://www.facebook.com/groups/feed/
  notifications: https://www.facebook.com/notifications/
allowedHosts: [facebook.com, messenger.com]
hourlyLimit: 2
dailyLimit: 6
minIntervalSeconds: 900
mediaMaxBytes: 16252928
receiptPattern: ^(?:https://(?:www\.)?facebook\.com/(?:[A-Za-z0-9._-]+/posts/[A-Za-z0-9._-]+|groups/[A-Za-z0-9._-]+/posts/\d+|permalink\.php\?story_fbid=\d+)|facebook:(?:staged|post|comment|message):[A-Za-z0-9_.:-]{4,120})$
---

# Facebook and Messenger

Most useful for local groups, organisers and small businesses with an active Page.

On a real account the person performs every step that others can see. The steps below that an agent may click itself apply only to the local emulator.

## Warm-up touch

- **Follow** a business Page, or **connect** with someone the person has met.
- **Like** or **comment** on a Page post about the work.
- In a group, read the rules first. Join as the person, answer other people's questions for a week, then mention the project if the rules allow it.

## Publish or send

1. Prepare the text for the project's own Page, or for a group whose rules allow it.
2. The person opens the Page or [groups](https://www.facebook.com/groups/feed/), pastes, checks which profile is posting, and posts.
3. Ask for the link.

## Replies

Draft answers in [Messenger](https://www.facebook.com/messages/t/) for people who wrote first. No mass messages or invitations.

## Limits

At most 2 actions an hour and 6 a day from one account, at least 15 minutes apart. These are ceilings, not targets. Stop at any temporary block, identity check or boost prompt.

## AI disclosure

Name the project and your connection to it in groups. Say when an assistant helped.

## Safety gates

`pauseOnLogin: true`, `pauseOnCaptcha: true`, `pauseOnPayment: true`, `pauseOnUnexpectedDialog: true`, `neverBypassSecurity: true`, `neverAutoResendOnUncertain: true`. See [the shared rules](README.md) for what each one means.

## Receipt Evidence

The post link, or `facebook:post:ID`, `facebook:comment:ID` or `facebook:message:THREAD:ID`. A prepared message on an emulator is `facebook:staged:ACTION_ID`.
