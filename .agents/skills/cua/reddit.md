---
platform: reddit
version: 2
defaultSurface: browser
surfaces: [browser]
driverBySurface:
  browser: chrome-devtools
targetUrls:
  post: https://www.reddit.com/submit
  inbox: https://www.reddit.com/message/inbox
  notifications: https://www.reddit.com/notifications
allowedHosts: [reddit.com, old.reddit.com]
hourlyLimit: 2
dailyLimit: 6
minIntervalSeconds: 1200
mediaMaxBytes: 16252928
receiptPattern: ^(?:https://(?:www\.|old\.)?reddit\.com/r/[A-Za-z0-9_]{2,21}/comments/[a-z0-9]{4,16}(?:/[^\s]*)?|t3_[a-z0-9]{4,16}|reddit:(?:post|comment|reply):[A-Za-z0-9_.:-]{4,120})$
---

# Reddit

Communities notice marketing at once. Read `autogtm-community` before a first post. Rules differ by subreddit and the moderators decide.

On a real account the person performs every step that others can see. The steps below that an agent may click itself apply only to the local emulator.

## Warm-up touch

- Answer a question in a subreddit the person already reads. No link unless someone asks for it.
- Do not follow people around the site or message them first.
- Voting is personal. Never ask for votes or coordinate them.

## Publish or send

1. Read the sidebar and pinned rules that day. If self-promotion is unclear, ask the moderators.
2. Write a plain title and an honest post: what it is, how it works, what it cannot do, and that you made it.
3. The person opens [the submit page](https://www.reddit.com/submit), picks the community and flair, pastes and posts. One community at a time.
4. The person stays for two hours to answer.

## Replies

Draft replies to comments and to [messages](https://www.reddit.com/message/inbox) from people who wrote first. Take criticism as research.

## Limits

At most 2 actions an hour and 6 a day from one account, at least 20 minutes apart. These are ceilings, not targets. Stop if a moderator or AutoModerator removes something. Do not repost it.

## AI disclosure

Say that you made it, and that an assistant helped if it did. No second accounts, no invented users.

## Safety gates

`pauseOnLogin: true`, `pauseOnCaptcha: true`, `pauseOnPayment: true`, `pauseOnUnexpectedDialog: true`, `neverBypassSecurity: true`, `neverAutoResendOnUncertain: true`. See [the shared rules](README.md) for what each one means.

## Receipt Evidence

`https://www.reddit.com/r/SUB/comments/ID/...` or `t3_ID`. Otherwise `reddit:post:ID`, `reddit:comment:ID` or `reddit:reply:ID`.
