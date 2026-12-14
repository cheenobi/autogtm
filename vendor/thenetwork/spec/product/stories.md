## Story F59 — Enforce marketing policy, spend caps, anti-fraud, brand isolation, and Craigslist zero-outbound rules

> As a campaign operator, I want marketing spend, human proofs, payouts, BD deals, bandit arms, supply reporting, and discovery channels to fail closed on every safety and compliance boundary.

### Marketing operations stay inside adult-only, capped, FTC-verified, brand-isolated, and zero-outbound rules

Paid marketing participants must be verified adults aged 18 to 120. Tier 3 and Tier 4 spend requires `billingArmed` and `lockdown == false`, and `slop.cash` stays locked off except for approved open-source developer bounties. Proof approval requires evidence, FTC `#Ad` disclosure, valid geolocation and time, verified signups or completed shift, and signed commercial likeness releases where required. Anti-fraud checks block VoIP lines, cap prepaid/MVNO and lifetime consumer bonuses, require W-9 above $500 annually, and quarantine duplicate media or Sybil clusters. BD venue deals require a 6-digit DTMF callback PIN and signed contract before shipping kits or going live. `slop.date` and `peon.biz` stay strictly air-gapped. Supply and demand reporting suppresses any cell with fewer than 5 adults or any minor (`k >= 5`). Craigslist stays strictly read-only with zero automated outbound contact.

Acceptance:

- Emergency lockdown halts Tier 3/4 spend, automated outreach, paid ad dispatch, and autopilot actions across the Command Center.
- Proof approval stays disabled whenever FTC disclosure is missing.
- Bandit arms report CPA against target CPA, STOP rate, and FTC fail counts, and stop spend when ceilings break.
- Craigslist discovery never sends automated replies, emails, or scraped-contact outreach.

Models: [marketing policy](../marketingPolicy.md), [marketing campaign flow](../models/marketing_campaign.md).

## Story F60 — Keep local marketing devices and sessions safe under warm-up and human takeover rules

> As an operator running local device and Gmail sessions, I want single-holder leases, progressive warm-up caps, thermal and battery guards, and zero-click human takeover so no device or account is abused or locked out.

### Local devices obey lease ownership, progressive warm-up, thermal limits, and explicit takeover resolution

Each registered device accepts one lease holder at a time, enforces a 14-day progressive daily action cap, and stops when battery drops below floor or temperature exceeds limit. Any CAPTCHA, 2FA challenge, security lock, or session failure pauses automation immediately into `needs_takeover` with zero automated bypass attempts. An operator clears takeover explicitly in live mode (`POST /api/devices/:id/resolve-takeover`) or simulation mode after resolving the prompt by hand.

Acceptance:

- No device runs automated actions while in `needs_takeover`, `thermal_cooldown`, or without an active lease.
- No automated script attempts to click, solve, or bypass a CAPTCHA or anti-bot gate.
- Resolving takeover persists the device state and logs an audit entry before resuming.

Models: [marketing device safety](../marketingDevice.md), [marketing policy](../marketingPolicy.md), [marketing campaign flow](../models/marketing_campaign.md).
