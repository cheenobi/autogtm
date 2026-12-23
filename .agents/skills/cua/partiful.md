---
platform: partiful
version: 2
defaultSurface: browser
surfaces: [browser, iphone-mirroring]
driverBySurface:
  browser: chrome-devtools
  iphone-mirroring: lcu
targetUrls:
  post: https://partiful.com/
  discover: https://partiful.com/discover
allowedHosts: [partiful.com]
hourlyLimit: 2
dailyLimit: 6
minIntervalSeconds: 900
mediaMaxBytes: 16252928
receiptPattern: ^(?:https://(?:www\.)?partiful\.com/e/[A-Za-z0-9_-]{4,64}|partiful:(?:event|rsvp|comment|blast):[A-Za-z0-9_.:-]{4,120})$
---

# Partiful

For events the project hosts. There is no public write API, and guests expect their list to stay private.

On a real account the person performs every step that others can see. The steps below that an agent may click itself apply only to the local emulator.

## Warm-up touch

There is no warm-up touch here. Ask the host for an introduction instead.

## Publish or send

1. Prepare the event text, cover, time, place, capacity and who it is for. State that it is for adults.
2. The person opens the project's own event at `https://partiful.com/e/SLUG`, checks the host profile, pastes and publishes.
3. Ask for the event link.

## Replies

Draft host updates for people who accepted. Never copy a guest list, a phone number or a profile, and never write to another host's guests.

## Limits

At most 2 actions an hour and 6 a day from one account, at least 15 minutes apart. These are ceilings, not targets. Stop at any phone verification, host approval or payment screen. Partiful signs in by text message, so the person signs in.

## AI disclosure

Name the real host. Say when an assistant helped with the text. Keep any later contact opt-in.

## Safety gates

`pauseOnLogin: true`, `pauseOnCaptcha: true`, `pauseOnPayment: true`, `pauseOnUnexpectedDialog: true`, `neverBypassSecurity: true`, `neverAutoResendOnUncertain: true`. See [the shared rules](README.md) for what each one means.

## Receipt Evidence

`https://partiful.com/e/SLUG`, or `partiful:event:SLUG`, `partiful:rsvp:SLUG:ID`, `partiful:comment:SLUG:ID` or `partiful:blast:SLUG:ID`. A reply to an invitation does not show that someone came.
