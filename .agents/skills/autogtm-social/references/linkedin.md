---
platform: linkedin
version: 2
defaultSurface: browser
surfaces: [browser]
driverBySurface:
  browser: chrome-devtools
targetUrls:
  post: https://www.linkedin.com/feed/
  inbox: https://www.linkedin.com/messaging/
  notifications: https://www.linkedin.com/notifications/
allowedHosts: [linkedin.com]
hourlyLimit: 2
dailyLimit: 5
minIntervalSeconds: 1200
mediaMaxBytes: 16252928
receiptPattern: ^(?:https://(?:www\.)?linkedin\.com/(?:feed/update/urn:li:(?:activity|share|ugcPost):[A-Za-z0-9:_-]+|posts/[A-Za-z0-9._-]+)|linkedin:(?:post|comment|message):[A-Za-z0-9_.:-]{4,120})$
---

# LinkedIn

LinkedIn forbids tools that visit, connect, message, like, comment or share automatically. The person does all of it. The agent reads only what the person shows it or what is public, and prepares the text.

On a real account the person performs every step that others can see. The steps below that an agent may click itself apply only to the local emulator.

## Warm-up touch

- **Follow** for people who post in public. **Connect** when there is a real link, such as a shared event or an introduction.
- A connection note is optional. One sentence, no pitch: "I read your note on moving the bakery and work on the same problem."
- **Comment** on a recent post about their work with one fact or question.
- Give the person the profile or post link from the person's own website or a public page. Do not look people up in bulk.

## Publish or send

1. Prepare the text and any media. Check the file against the approved copy.
2. The person opens [the feed](https://www.linkedin.com/feed/), chooses the member or Page, pastes the text, checks who can see it, and posts.
3. Ask for the post's link.

## Replies

Read [messages](https://www.linkedin.com/messaging/) and [notifications](https://www.linkedin.com/notifications/) only when the person shares them. Draft answers to people who wrote first. No cold InMail, no message sequences, no endorsements.

## Limits

At most 2 actions an hour and 5 a day from one account, at least 20 minutes apart. These are ceilings, not targets. Stop at any restriction notice, identity check or weekly limit warning.

## AI disclosure

The member owns every word. Say so when an assistant helped answer a question about the product.

## Safety gates

`pauseOnLogin: true`, `pauseOnCaptcha: true`, `pauseOnPayment: true`, `pauseOnUnexpectedDialog: true`, `neverBypassSecurity: true`, `neverAutoResendOnUncertain: true`. See [the shared rules](README.md) for what each one means.

## Receipt Evidence

The post link: `https://www.linkedin.com/feed/update/urn:li:activity:ID/` or `https://www.linkedin.com/posts/SLUG`. Otherwise `linkedin:post:ID`, `linkedin:comment:ID` or `linkedin:message:THREAD:ID`. For a follow or connection, the person's confirmation and the time.
