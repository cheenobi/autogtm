---
platform: gmail
version: 2
defaultSurface: browser
surfaces: [browser, mac-app]
driverBySurface:
  browser: chrome-devtools
  mac-app: lcu
targetUrls:
  inbox: https://mail.google.com/mail/u/0/#inbox
  compose: https://mail.google.com/mail/u/0/#inbox?compose=new
  sent: https://mail.google.com/mail/u/0/#sent
  drafts: https://mail.google.com/mail/u/0/#drafts
allowedHosts: [mail.google.com, accounts.google.com]
hourlyLimit: 3
dailyLimit: 10
minIntervalSeconds: 300
mediaMaxBytes: 16252928
receiptPattern: ^(?:https://mail\.google\.com/mail/u/\d+/#(?:sent|inbox|all|drafts)/[A-Za-z0-9_-]+|gmail:(?:staged|draft|sent|reply):[A-Za-z0-9_.:-]{4,120})$
---

# Gmail in the browser

For the project's own mailbox in its own Chrome profile. The commands and eligibility are in `autogtm-email`; this page covers only the screen.

On a real account the person performs every step that others can see. The steps below that an agent may click itself apply only to the local emulator.

## Warm-up touch

Email has no warm-up touch. Never fake one with "Re:" on a first message.

## Publish or send

1. The engine prepares the message in Gmail Drafts with `mail-draft`. The person reads it there.
2. Check that exactly one account is signed in and that **From** is the project's sender.
3. Check To, Subject and Body against the approved text. Change nothing. An edit goes back for approval.
4. STOP BEFORE SEND. The person sends it by running `mail-confirm`, which rechecks permission, hours and limits first.
5. If the window hangs, look in Sent and Drafts. Never press Send again to find out.

## Replies

Look at the inbox for replies, delivery failures and stop requests, then record them with `autogtm-inbox`. A reply holds the rest of that company. Never copy a mailbox out.

## Limits

At most 3 actions an hour and 10 a day from one account, at least 5 minutes apart. These are ceilings, not targets. The account's own cap may be lower. Company spacing is in `autogtm-email`.

## AI disclosure

Every message carries the real sender, a postal address and "Reply STOP to opt out." Say when an assistant writes for a named persona.

## Safety gates

`pauseOnLogin: true`, `pauseOnCaptcha: true`, `pauseOnPayment: true`, `pauseOnUnexpectedDialog: true`, `neverBypassSecurity: true`, `neverAutoResendOnUncertain: true`. See [the shared rules](README.md) for what each one means.

## Receipt Evidence

The Sent link `https://mail.google.com/mail/u/0/#sent/THREAD` or `gmail:sent:THREAD`. A draft on an emulator is `gmail:staged:ACTION_ID`.
