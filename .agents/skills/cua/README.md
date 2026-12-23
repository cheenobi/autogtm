# Shared rules for every platform

Read this once, then the file for the platform you need. It applies to social sites, browser Gmail, chat apps and video uploads.

## Who does what

- **On a real site** the agent prepares the exact text, the link, the file and the account to use. The person signs in and performs every follow, like, comment, connection, message and post. Approval of the words does not let an agent click.
- **On a local emulator** an agent may drive the browser from start to finish, including the last button, with fictional people. That is how a flow is tested before a person does it for real.
- If you cannot tell which one you are on, stop. Check the address bar. Emulators run on `127.0.0.1`.

The platforms' own terms are the reason. Sources and dates are in the sending rules of `autogtm-email`.

## One browser profile per project

Each project and account has its own signed-in Chrome profile. Before anything is prepared, check that exactly one account is signed in and that it matches the project's sender. A second account, a wrong handle or another project's profile ends the task. Never copy cookies or a profile folder to another machine.

`cua-runner PRODUCT '{"op":"profiles"}'` lists the profile for each account. `cua-runner PRODUCT '{"op":"profile-check","platform":"x","observedAccounts":["@handle"]}'` compares it with what you see.

## Six gates

Stop and hand over to the person at the first of these:

1. `pauseOnLogin: true`. Any sign-in, two-step code, passkey, Touch ID or device passcode. Record `paused_login`.
2. `pauseOnCaptcha: true`. Any CAPTCHA or human check. Record `paused_captcha`.
3. `pauseOnPayment: true`. Any billing, boost, ticket or checkout screen. Record `paused_payment`.
4. `pauseOnUnexpectedDialog: true`. Any warning, strike, permission request or window you did not expect. Record `paused_dialog`.
5. `neverBypassSecurity: true`. Never solve, script around or click through a check or a limit.
6. `neverAutoResendOnUncertain: true`. One attempt. If the result is unclear, look at the account's history and ask.

## Conduct

- Adults only. End the conversation at any sign that someone is under 18.
- STOP, a decline or a block counts everywhere and for good. Record it before anything else.
- Say that an assistant helped when you answer someone. Never pose as another person or invent a relationship.
- No bulk messages, vote or like trading, repeated comments, or copying of follower, member or guest lists.
- Use only the approved text, link and file. If something must change, it goes back for approval.
- Attach only a regular file of at most 15.5 MiB whose SHA-256 matches the approved one.
- Keep screenshots private and free of unrelated people.

## Pacing

One warm touch per person per day, whatever the platform. Each file gives the ceiling for one account. Email spacing is separate: one first email per person. At least 48 hours between two people at the same company. One follow-up per person, at least 14 days after the first email and only after everyone on the list has had theirs. Never a third.

## Universal Computer Use (lcu / Codex CUA / iPhone Mirroring) Loop

For a rehearsal on an emulator, or for preparing a screen the person will finish.

1. Check the route with `interfaces CHANNEL`. Preview the packet with `cua-handoff PRODUCT` and `{"op":"prepare","previewOnly":true,"id":"ID","fingerprint":"SHA256"}`. Preparing without `previewOnly` reserves the action.
2. Preview the plan with `cua-runner PRODUCT` and `{"op":"plan","actionId":"ID","fingerprint":"SHA256","dryRun":true}`.
3. Fill in the approved text. Compare the account, recipient, text and file with the packet.
4. HARD PAUSE before the final button on any real site, on the desktop and on iPhone Mirroring. The person takes over. At a sign-in, identity check, CAPTCHA, payment or unknown window, pause earlier.
5. Record what happened with `cua-runner PRODUCT` and `{"op":"outcome", ...}`. Use `completed` only with evidence of this action. Verify the account again first.

Drivers: `chrome-devtools` for a browser profile, `lcu` for a Mac app or iPhone Mirroring. Browser Gmail does not use this loop. It has `mail-signin`, `mail-verify`, `mail-draft` and the person's own `mail-confirm`.

A receipt from a rehearsal never counts as a real action. Never repeat a submission to get a better receipt.
