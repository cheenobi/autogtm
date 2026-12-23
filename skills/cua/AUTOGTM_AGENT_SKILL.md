# AutoGTM Master Agent-CUA Skill (`AUTOGTM_AGENT_SKILL`)

Drop-in operational playbook for **Skydive, Antigravity, Claude Code, and Codex** to drive AutoGTM's local SQLite ledger + Gojiberry signal/wave engine via MCP (`gtm mcp`) and supervised Computer Use (CUA) with **0 autonomous live sends**.

## 1. Connect to AutoGTM Local MCP Server

Start the stdio JSON-RPC 2.0 MCP server against your local SQLite ledger (outside the repo, e.g. `~/.autogtm/simulation.sqlite`):

```bash
pnpm -s gtm --db ~/.autogtm/simulation.sqlite mcp
```

Exposed 12 MCP tools (always `armed: false`, `autoSend: false`, `sends: 0`):
- `gtm_projects` — list projects, seed simulation briefs (`alpha-phone`, `the-network-vip`, `slop-tech`, `meat-proxy`, `slop-cash`), export/import zero-secret JSON sync, update 10% WoW tracker
- `gtm_signals` — ingest/score buying signals (`relevance`, `authority`, `intent`, `compositeScore`) + hyper-specific ICP cohort filters (`employeeRange`, `foundedYear`, `activelyHiring`, `geography`) + `scan-luma`
- `gtm_enrich` — local waterfall enrichment (Apollo emulator + CSV + public bundle) into Wave 1/2/3 buying committees
- `gtm_waves` — enforce max 1 contact/company/wave window, warm social touch prerequisite, company-wide STOP/reply/bounce fences, and low-volume `copyVariant` (`A`/`B`) metrics
- `gtm_pixel_events` — `<3s` instant-scanner & Proofpoint/Mimecast bot filter + `>=3x` repeat high-intent alerts
- `gtm_approval_queue` — unified SHA-256 approval/skip queue across drafts, warm touches, and content items
- `gtm_next_action` — pull the single next ready, non-fenced CUA packet
- `gtm_record_outcome` — persist staged/paused/human-completed/replied/stopped/bounced outcomes back into SQLite + live HQ console
- `gtm_accounts` — list, seed, upsert, or remove zero-password Accounts & Chrome Profile bindings (`vaultRef` only; strictly rejects passwords/secrets)
- `gtm_verify_email` — verify email syntax, disposable/role risk, and live DNS MX records OR audit a sending domain's MX/SPF/DMARC/DKIM grade (`A+` to `F`) with copy-paste DNS fixes
- `gtm_research_account` — build & persist a Claygent-style local Account Research Dossier from SQLite signals/waves/leads + 1-sweep Freefall/Skydive/Crawl4AI checklist
- `gtm_simulate_e2e` — run the full loopback simulator end-to-end proof (`liveSends: 0`)

## 2. The 5-Step Supervised Agent-CUA Loop

1. **Pull Next Action (`gtm_next_action`):**
   Call `gtm_next_action` with `{ "projectId": "alpha-phone" }` (or `{}` across all projects).
   Inspect the returned packet:
   - `actionId`, `projectId`, `platform`, `actionType`, `target`, `companyDomain`, `waveNumber`, `copyVariant`
   - `subject`, `exactCopy`, `copySha256`, `mediaPath`
   - `browserProfileId`, `skillPath`, `stopBeforeButton`, `safetyGates`
2. **Read the Bound Platform Playbook (`skillPath`):**
   Load `skillPath` (`skills/cua/gmail.md`, `skills/cua/linkedin.md`, `skills/cua/x.md`, `skills/cua/facebook.md`, `skills/cua/instagram.md`, `skills/cua/tiktok.md`, `skills/cua/reddit.md`, `skills/cua/partiful.md`, `skills/cua/video-upload.md`, `skills/cua/telegram.md`, `skills/cua/imessage.md`, or `skills/cua/freefall.md`).
3. **Open Isolated Chrome Profile & Check Safety Gates:**
   Use ONLY the dedicated per-product Chrome profile (`browserProfileId`, `--user-data-dir=<profileDir>`).
   If you encounter login/2FA, CAPTCHA/Turnstile, payment/boost prompts, or policy dialogs, **STOP IMMEDIATELY** and call `gtm_record_outcome` with `status: "paused_login" | "paused_captcha" | "paused_dialog"`. Never bypass security gates.
4. **Stage Exact Approved Copy & STOP BEFORE `stopBeforeButton`:**
   Fill `target`, `subject`, `exactCopy` (matching `copySha256` verbatim), and `mediaPath` (if present).
   **NEVER CLICK `stopBeforeButton` (`Send`, `Post`, `Publish`, `Follow`) AUTONOMOUSLY.** Capture a full-window screenshot showing the pre-filled UI and unclicked submit button.
5. **Write Outcome Back to SQLite (`gtm_record_outcome`):**
   Call `gtm_record_outcome`:
   ```json
   {
     "actionId": "<packet.actionId>",
     "status": "staged_ready_for_click",
     "screenshotPath": "/absolute/path/to/screenshot.png",
     "notes": "Pre-filled To/Subject/Body verified against copySha256; paused before Send for 1-click human confirmation."
   }
   ```
   When a human later sends or observes inbox activity, record `completed_by_human`, `replied` (auto-pauses company waves + updates variant reply %), `stopped` (permanent company-wide fence + global STOP), or `bounced` (domain fence).

## 3. JSON CLI Equivalents

```bash
pnpm -s gtm --db ~/.autogtm/gojiberry-v2-preview.sqlite next-action alpha-phone '{}'
pnpm -s gtm --db ~/.autogtm/gojiberry-v2-preview.sqlite record-outcome alpha-phone '{"actionId":"...","status":"staged_ready_for_click","screenshotPath":"..."}'
```
