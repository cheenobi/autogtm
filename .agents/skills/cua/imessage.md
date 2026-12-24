---
platform: imessage
version: 1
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

# CUA Skill: Apple Messages / iMessage (`Messages.app` via `lcu`)

For a packet from `gtm_next_action`, use only an isolated local simulator. Stop at packet review if no twin exists. Never paste rehearsal data into a real site, app or account. For separate authorized work follow the [project and approval checks](README.md#check-the-project-before-acting).

## Target Surfaces & Driver

- **Primary (`mac-app` via `lcu`):** Native macOS `Messages.app` bound strictly to the operator's dedicated single Apple Account / product line.
- **Secondary (`iphone-mirroring` via `lcu`):** macOS iPhone Mirroring for SMS/RCS threads that require the paired handset.
- **Reference docs:** `https://support.apple.com/guide/messages/welcome/mac`

## Strict Opt-In, Warm-Only & TCPA Safety Rules (ZERO Cold iMessage Blasts)

- **Warm / explicitly opted-in contacts ONLY:** NEVER send cold unsolicited promotional iMessages or SMS blasts. Stage a message ONLY when the contact has an established 1-to-1 warm relationship, explicit written opt-in, or an active inbound thread requesting info/links.
- **Zero automated sending:** Never press `Return` / `Send` programmatically and never invoke background AppleScript `send` commands. Every iMessage draft stays staged in the visible compose field for explicit human review and manual press of `Return`.
- **Adults (18+) & Global STOP:** Never text minors. On any `STOP`, `unsubscribe`, or decline message, immediately call `gtm_record_outcome` with `status: "stopped"` and permanently suppress the contact across all channels.

## Safe Supervised Compose Workflow (STOP BEFORE SEND)

1. **Verify dedicated Messages identity:** Confirm `Messages.app` is signed into the expected single Apple ID / sending alias (`singleAccountRequired: true`). Never operate on an unverified personal inbox or mixed family device.
2. **Check safety gates first:** Pause immediately on Apple Account sign-in, macOS Touch ID / password prompt, Screen Time / Focus restriction, unknown-sender filter warning, or any system permission modal.
3. **Verify warm thread context (read-only):**
   - Open ONLY the existing warm thread for `packet.target` and confirm recent context plus zero prior `STOP` / decline messages and zero duplicate sends.
4. **Stage exact approved draft & STOP RIGHT BEFORE `Send`:**
   - Focus the `iMessage` / `Text Message` compose box for the verified recipient.
   - Insert `packet.exactCopy` verbatim matching `packet.copySha256` without sending.
   - **HARD STOP RIGHT BEFORE PRESSING `Return` / CLICKING `Send`:** Leave the draft visibly filled in the compose field, capture a window screenshot verifying recipient header + exact draft copy + unsent state, and call `gtm_record_outcome` with `status: "staged_ready_for_click"` and `screenshotPath`.
   - Wait for the human operator to review, press `Return` manually, and record `completed_by_human`.

## Conservative Pacing Budget

- **Hourly cap:** `2` supervised iMessage stages per hour.
- **Daily cap:** `5` supervised iMessage stages per 24 hours.
- **Minimum spacing:** `900` seconds (15 minutes) between supervised stages.

## AI Disclosure & Non-Spam Norms

- Clearly identify who is writing and apply truthful AI disclosure whenever an AI assistant helped draft a warm operational update; never spoof a personal relationship or fake prior texts.
- Zero bulk texting, zero purchased phone lists, zero cold SMS blasts, and zero automated retry loops.

## Hard CuaSafetyGates

- `pauseOnLogin: true` — Return `paused_login` on Apple Account login, 2FA code, Touch ID, or Face ID prompt.
- `pauseOnCaptcha: true` — Return `paused_captcha` on any Apple verification or carrier anti-spam challenge.
- `pauseOnPayment: true` — Return `paused_payment` on Apple Cash, Apple Pay, or carrier billing dialogs.
- `pauseOnUnexpectedDialog: true` — Return `paused_dialog` on macOS Accessibility/Automation prompts, "Not Delivered" alerts, or unexpected system sheets.
- `neverBypassSecurity: true` — Never bypass macOS TCC permissions, Apple anti-spam gates, or carrier opt-in rules.
- `neverAutoResendOnUncertain: true` — Never auto-press Return/Send and never resend on uncertain delivery status; inspect thread delivery receipt first.

## Receipt Evidence Format

- **Staged before Send:** `imessage:staged:<actionId>` accompanied by `screenshotPath` showing recipient + staged text + unsent compose field.
- **Human-confirmed Sent:** `imessage:sent:<threadSlug>:<timestamp>` or `imessage:reply:<threadSlug>:<timestamp>`.
- Record the simulated outcome with `gtm_record_outcome` on the selected rehearsal ledger. Never use it for a live receipt.
