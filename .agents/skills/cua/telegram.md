---
platform: telegram
version: 2
defaultSurface: browser
surfaces: [browser, mac-app]
driverBySurface:
  browser: chrome-devtools
  mac-app: lcu
targetUrls:
  web: https://web.telegram.org/a/
  direct: https://t.me/
allowedHosts: [web.telegram.org, t.me]
hourlyLimit: 2
dailyLimit: 6
minIntervalSeconds: 600
mediaMaxBytes: 16252928
receiptPattern: ^(?:https://t\.me/[A-Za-z0-9_]{3,64}/\d+|telegram:(?:staged|dm|group|reply):[A-Za-z0-9_.:-]{4,120})$
---

# Telegram

Only for people who opted in, wrote first, or share a group where contact is welcome. Unsolicited messages get accounts limited.

On a real account the person performs every step that others can see. The steps below that an agent may click itself apply only to the local emulator.

## Warm-up touch

No warm-up touch. Join the group, read its rules, and answer questions in public.

## Publish or send

1. Open the existing chat or the permitted topic. Check that the same message was not sent before.
2. Paste the approved text and check the recipient's name.
3. STOP BEFORE SEND. The person presses Send.

## Replies

Read replies in existing chats when asked. Never copy a member list or forward one message to many groups.

## Limits

At most 2 actions an hour and 6 a day from one account, at least 10 minutes apart. These are ceilings, not targets. Stop at a FloodWait notice or a message from SpamBot.

## AI disclosure

Say who is writing and that an assistant helped. Never pose as another member.

## Safety gates

`pauseOnLogin: true`, `pauseOnCaptcha: true`, `pauseOnPayment: true`, `pauseOnUnexpectedDialog: true`, `neverBypassSecurity: true`, `neverAutoResendOnUncertain: true`. See [the shared rules](README.md) for what each one means.

## Receipt Evidence

`https://t.me/CHANNEL/ID` or `telegram:dm:HANDLE:ID`. A draft on an emulator is `telegram:staged:ACTION_ID`.
