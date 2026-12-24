---
name: cua
description: Rehearse supervised computer-use handoffs against AutoGTM's local MCP server and simulation ledger, and find the per-platform guide for Gmail, LinkedIn, X, Facebook, Instagram, TikTok, Reddit, Partiful, Telegram, iMessage or video uploads. Use for local rehearsals with synthetic data. For real projects start with the autogtm skill.
---

# AutoGTM Master Agent-CUA Skill

Use these tools only for local rehearsals with synthetic data. For real projects, start with the [operator skill](../autogtm/SKILL.md) and the [project-bound connection](../../../README.md#local-agent-connection). Never enter sample copy, media or recipients into a real service, including a draft composer. A simulation receipt cannot authorize a live action.

## 1. Connect to AutoGTM Local MCP Server

Start the stdio JSON-RPC server with the same private, disposable database selected in the [HQ rehearsal](../../../README.md#rehearse-a-multi-project-pipeline-in-hq). Supply the actual absolute path as a client argument. The tools have access to every project on that ledger.

```bash
pnpm -s gtm --db "$HQ_DB" mcp
```

These 12 MCP tools operate on simulation data.
- `gtm_projects` — list projects, seed simulation briefs (`alpha-phone`, `the-network-vip`, `slop-tech`, `meat-proxy`, `slop-cash`), export sensitive example records and import them for offline review, update 10% WoW tracker
- `gtm_signals` — ingest/score buying signals (`relevance`, `authority`, `intent`, `compositeScore`) + hyper-specific ICP cohort filters (`employeeRange`, `foundedYear`, `activelyHiring`, `geography`) + `scan-luma`
- `gtm_enrich` — local waterfall enrichment (Apollo emulator + CSV + public bundle) into Wave 1/2/3 buying committees
- `gtm_waves` — enforce max 1 contact/company/wave window, warm social touch prerequisite, company-wide STOP/reply/bounce fences, and low-volume `copyVariant` (`A`/`B`) metrics
- `gtm_pixel_events` — `<3s` instant-scanner & Proofpoint/Mimecast bot filter + `>=3x` repeat high-intent alerts
- `gtm_approval_queue` — unified SHA-256 approval/skip queue across drafts, warm touches, and content items
- `gtm_next_action` — pull the single next ready, non-fenced CUA packet
- `gtm_record_outcome` — persist staged/paused/human-completed/replied/stopped/bounced outcomes back into SQLite and the HQ rehearsal
- `gtm_accounts` — list, seed, upsert, or remove zero-password Accounts & Chrome Profile bindings (`vaultRef` only; strictly rejects passwords/secrets)
- `gtm_verify_email` — verify email syntax, disposable/role risk, and live DNS MX records (use `checkMx: false` offline) or audit a sending domain's MX/SPF/DMARC/DKIM grade (`A+` to `F`) with copy-paste DNS fixes
- `gtm_research_account` — build & persist a Claygent-style local Account Research Dossier from SQLite signals/waves/leads + 1-sweep Freefall/Skydive/Crawl4AI checklist
- `gtm_simulate_e2e` — run the full loopback scenario on an empty simulation ledger (`liveSends: 0`)

## 2. The 5-Step Supervised Agent-CUA Loop

1. **Pull Next Action (`gtm_next_action`):**
   Call `gtm_next_action` with `{ "projectId": "alpha-phone" }` for the selected example project.
   Inspect the returned packet:
   - `actionId`, `projectId`, `platform`, `actionType`, `target`, `companyDomain`, `waveNumber`, `copyVariant`
   - `subject`, `exactCopy`, `copySha256`, `mediaPath`
   - `browserProfileId`, `skillPath`, `stopBeforeButton`, `safetyGates`
2. **Read the Bound Platform Playbook (`skillPath`):**
   Load `skillPath` (`.agents/skills/cua/gmail.md`, `.agents/skills/cua/linkedin.md`, `.agents/skills/cua/x.md`, `.agents/skills/cua/facebook.md`, `.agents/skills/cua/instagram.md`, `.agents/skills/cua/tiktok.md`, `.agents/skills/cua/reddit.md`, `.agents/skills/cua/partiful.md`, `.agents/skills/cua/video-upload.md`, `.agents/skills/cua/telegram.md`, `.agents/skills/cua/imessage.md`, or `.agents/skills/cua/freefall.md`).
3. **Open Isolated Chrome Profile & Check Safety Gates:**
   Use an isolated local test profile and a loopback emulator. If there is no local twin, stop at packet review.
   If you encounter login/2FA, CAPTCHA/Turnstile, payment/boost prompts, or policy dialogs, **STOP IMMEDIATELY** and call `gtm_record_outcome` with `status: "paused_login" | "paused_captcha" | "paused_dialog" | "paused_payment"`. Never bypass security gates.
4. **Rehearse the reviewed copy and stop before `stopBeforeButton`:**
   Fill `target`, `subject`, `exactCopy` (matching `copySha256` verbatim), and `mediaPath` (if present).
   **NEVER CLICK `stopBeforeButton` (`Send`, `Post`, `Publish`, `Follow`) AUTONOMOUSLY.** If needed, capture only the synthetic preview. Keep that image under `screenshots/PROJECT_ID/` beside this ledger.
5. **Write Outcome Back to SQLite (`gtm_record_outcome`):**
   Call `gtm_record_outcome`:
   ```json
   {
     "actionId": "<packet.actionId>",
     "status": "staged_ready_for_click",
     "screenshotPath": "/absolute/ledger-directory/screenshots/alpha-phone/preview.png",
     "notes": "Pre-filled To/Subject/Body verified against copySha256; paused before Send for 1-click human confirmation."
   }
   ```
   After observing the corresponding simulated event, record `completed_by_human`, `replied` (auto-pauses company waves + updates variant reply %), `stopped` (permanent company-wide fence + global STOP), or `bounced` (domain fence).

## 3. JSON CLI Equivalents

```bash
pnpm -s gtm --db "$HQ_DB" next-action alpha-phone '{}'
pnpm -s gtm --db "$HQ_DB" record-outcome alpha-phone '{"actionId":"...","status":"staged_ready_for_click","screenshotPath":"..."}'
```
