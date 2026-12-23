---
platform: freefall
version: 2
defaultSurface: mac-app
surfaces: [mac-app, browser, iphone-mirroring]
driverBySurface:
  mac-app: lcu
  browser: chrome-devtools
  iphone-mirroring: lcu
targetUrls:
  repo: https://github.com/walidboulanouar/freefall
  gmail: https://mail.google.com/mail/u/0/#inbox
  linkedin: https://www.linkedin.com/feed/
  x: https://x.com/home
allowedHosts: [github.com, mail.google.com, linkedin.com, x.com]
hourlyLimit: 3
dailyLimit: 10
minIntervalSeconds: 300
mediaMaxBytes: 16252928
receiptPattern: ^freefall:(?:staged|dry-run|sweep|paused):[A-Za-z0-9_.:-]{4,120}$
---

# Freefall, an outside screen operator

[Freefall](https://github.com/walidboulanouar/freefall) (`walidboulanouar/freefall`) can move the mouse and type on a Mac. Use it only for rehearsals on the local emulators.

On a real account the person performs every step that others can see. The steps below that an agent may click itself apply only to the local emulator.

## Warm-up touch

None. It never acts on a real account.

## Publish or send

1. Check the installed version and its documentation. Test preview mode, `SecureFieldMask` and the `Esc×2` stop on a throwaway screen. If one fails, rehearse with text only.
2. Connect it to the practice server described in `autogtm-simulate`, with a fresh browser profile for each project and one system user for each brand.
3. Let it fill the emulator form with the approved text, then stop before the final button.
4. Check the masked screenshot and record the outcome.

## Replies

None. Read real inboxes through `autogtm-inbox`.

## Limits

At most 3 actions an hour and 10 a day from one account, at least 5 minutes apart. These are ceilings, not targets. The platform's own lower limit wins.

## AI disclosure

Practice messages use fictional people and keep the same disclosure as a real one.

## Safety gates

`pauseOnLogin: true`, `pauseOnCaptcha: true`, `pauseOnPayment: true`, `pauseOnUnexpectedDialog: true`, `neverBypassSecurity: true`, `neverAutoResendOnUncertain: true`. See [the shared rules](README.md) for what each one means.

## Receipt Evidence

`freefall:staged:ACTION_ID`, `freefall:dry-run:ACTION_ID`, `freefall:sweep:DOMAIN:TIME` or `freefall:paused:GATE:ACTION_ID`. None of these proves a real action.
