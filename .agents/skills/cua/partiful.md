---
platform: partiful
version: 1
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

# CUA Skill: Partiful (`partiful.com`)

## Target Surfaces & URLs

- **Primary (`browser` via `chrome-devtools`):**
  - Event home / host dashboard: `https://partiful.com/`
  - Public discovery (read-only): `https://partiful.com/discover`
  - Verified direct event URL: `https://partiful.com/e/<slug>` (clean HTTPS, no query/tracking params or private guest-list paths)
- **Secondary (`iphone-mirroring` via `lcu`):** Partiful iOS app inside macOS iPhone Mirroring for host check-ins and SMS-authenticated sessions.

## Safe Navigation, Event & Host Update Workflow

Stay within the owner's instructions for `packet.productId`. Submit only the exact approved action after the operator confirms the preview. A draft or rehearsal ends before live submission.

1. **Strict supervised-only norm:** Partiful has NO public write API. Every host update, event creation, or RSVP review is strictly supervised with the human operator watching.
2. **Verify isolated Chrome profile & host identity:** On `browser` surface, attach ONLY the product's isolated Chrome profile (`browserProfile.profileId`, `--user-data-dir=<profileDir>`, `singleAccountRequired: true`), confirm exactly 1 signed-in Partiful profile matching `packet.sender`, and confirm the page URL matches the exact verified `https://partiful.com/e/<slug>`. Never share profiles across products.
3. **Check safety gates first:** Partiful authenticates via SMS/phone verification codes — IMMEDIATELY pause (`paused_login`) whenever a phone-number or SMS OTP screen appears. Never enter OTP codes automatically.
4. **Owned-event update / public comment workflow:**
   - Navigate to the verified `packet.targetUrl` (`https://partiful.com/e/<slug>`).
   - Attach ONLY verified regular local flyer/cover media from `packet.media` if present (no symlinks, `<= 16252928` bytes, exact SHA-256).
   - Paste `packet.approvedCopy.body` verbatim matching `packet.contentSha256`. Use only the exact project destination in the approved copy. Never append a link or invitation.
   - Confirm event timing, venue, 18+ adult notice, and visibility with the human operator.
   - Submit ONCE.
5. **Strict Guest-List Privacy Fence:**
   - **NEVER** scrape, copy, screenshot-harvest, or export private Partiful guest lists, attendee phone numbers, or profiles.
   - **NEVER** cold-text or cold-message attendees from another host's event.

## Conservative Pacing Budget

- **Hourly cap:** `2` supervised actions per hour.
- **Daily cap:** `6` supervised actions per 24 hours.
- **Minimum spacing:** `900` seconds (15 minutes) between submissions.
- **Hard stop:** Pause immediately on any phone verification prompt, host-approval gate, or payment/chip-in screen.

## AI Disclosure & Non-Spam Norms

- Identify the actual host and disclose AI assistance in approved event copy. Keep gatherings adults only (18+) and any further contact opt-in.
- Never hijack third-party event comment walls with promotional spam.
- Never scrape or construct shadow profiles of Partiful guests.
- Honor every `STOP` or removal request immediately.

## Hard CuaSafetyGates

- `pauseOnLogin: true` — Return `paused_login` on phone/SMS OTP login or iPhone authentication prompts.
- `pauseOnCaptcha: true` — Return `paused_captcha` on any CAPTCHA, Turnstile, or bot verification prompt.
- `pauseOnPayment: true` — Return `paused_payment` on Venmo/CashApp/Stripe chip-in, ticket fee, or paid RSVP dialogs.
- `pauseOnUnexpectedDialog: true` — Return `paused_dialog` on host-approval modals, waitlist prompts, or unexpected overlays.
- `neverBypassSecurity: true` — Never automate SMS OTP entry or bypass host/platform gates.
- `neverAutoResendOnUncertain: true` — If a Partiful update or blast returns an ambiguous state, inspect the event activity log first; never resend a text blast automatically.

## Receipt Evidence Format

- **Verified event URL:** `https://partiful.com/e/<slug>`.
- **Specific action receipt:** `partiful:event:<slug>`, `partiful:rsvp:<slug>:<id>`, `partiful:comment:<slug>:<id>`, or `partiful:blast:<slug>:<id>`.
- Record the verified action via `pnpm gtm cua-runner PRODUCT '{"op":"outcome","state":"completed",...}'`. An event update or RSVP alone cannot establish attendance.
