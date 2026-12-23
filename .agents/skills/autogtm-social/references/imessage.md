---
platform: imessage
version: 2
defaultSurface: mac-app
surfaces: [mac-app, iphone-mirroring]
driverBySurface:
  mac-app: lcu
  iphone-mirroring: lcu
targetUrls:
  reference: https://support.apple.com/guide/messages/welcome/mac
allowedHosts: [support.apple.com, apple.com]
hourlyLimit: 2
dailyLimit: 5
minIntervalSeconds: 900
mediaMaxBytes: 16252928
receiptPattern: ^imessage:(?:staged|sent|reply):[A-Za-z0-9_.:-]{4,120}$
---

# iMessage and text messages

Warm / explicitly opted-in contacts only. A promotional text to someone who did not agree in writing can be illegal, and it is always unwelcome.

On a real account the person performs every step that others can see. The steps below that an agent may click itself apply only to the local emulator.

## Warm-up touch

No warm-up touch. Use this only for people who gave the person their number and expect to hear from them.

## Publish or send

1. Open the existing one-to-one conversation. Check for an earlier STOP and for a duplicate.
2. Put the approved text in the message field.
3. STOP BEFORE SEND. The person reads it and presses Return. Never script the send.

## Replies

Read a conversation only when the person chooses it. Keep its text out of the ledger. Record a short summary with their agreement.

## Limits

At most 2 actions an hour and 5 a day from one account, at least 15 minutes apart. These are ceilings, not targets. Stop at "Not Delivered", an unknown-sender filter or any system permission request.

## AI disclosure

Say who is writing. Never invent an earlier conversation.

## Safety gates

`pauseOnLogin: true`, `pauseOnCaptcha: true`, `pauseOnPayment: true`, `pauseOnUnexpectedDialog: true`, `neverBypassSecurity: true`, `neverAutoResendOnUncertain: true`. See [the shared rules](README.md) for what each one means.

## Receipt Evidence

`imessage:sent:THREAD:TIME` or `imessage:reply:THREAD:TIME`. A draft on an emulator is `imessage:staged:ACTION_ID`.
