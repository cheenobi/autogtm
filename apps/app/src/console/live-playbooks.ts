// spec/app/index.md, "Story: Browse the workspace"
import { type HqPlaybooksSnapshot } from "./gojiberry-types.ts";

export function livePlaybooks(path?: string): HqPlaybooksSnapshot {
  const dbPath = path?.trim() || "~/.autogtm/live.sqlite";
  const escapedDbPath = dbPath.replaceAll("'", "'\\''");
  const liveCommand = `pnpm -s gtm --live --db '${escapedDbPath}' mcp`;
  return {
    projectPlaybooks: {},
    networkGuerrilla: {
      northStar: "",
      venues: [],
      plays: [],
      irlClubs: { title: "", communities: [], feedbackLoop: "" },
      stickers: [],
    },
    agentPrompts: [
      {
        id: "skydive",
        client: "Skydive",
        command: liveCommand,
        prompt: `Connect to the live zero-mock AutoGTM MCP server (${liveCommand}) and inspect {{project}} with gtm_next_action, gtm_triage, and gtm_crm_summary. Use only the project's isolated Chrome profile from gtm_accounts. Stop before Send, Post, or Publish and record staged_ready_for_click or paused_* with gtm_record_outcome. Always keep armed: false, autoSend: false, 0 autonomous sends.`,
      },
      {
        id: "codex",
        client: "Codex",
        command: liveCommand,
        prompt: `Connect to the live zero-mock AutoGTM MCP server (${liveCommand}) and inspect gtm_accounts, gtm_signals, gtm_triage, and gtm_crm_summary for {{project}}. Verify isolated Chrome profile bindings before staging any draft. Always stop before Send or Post (armed: false, autoSend: false, 0 autonomous sends).`,
      },
      {
        id: "antigravity",
        client: "Antigravity",
        command: liveCommand,
        prompt: `Connect to the live zero-mock AutoGTM MCP server (${liveCommand}) and review {{project}} using gtm_activity, gtm_triage, gtm_crm_summary, and gtm_next_action. Stage only in the assigned isolated Chrome profile, stop before Send or Post, and persist the observed outcome with gtm_record_outcome (armed: false, autoSend: false, 0 autonomous sends).`,
      },
      {
        id: "claude",
        client: "Claude",
        command: liveCommand,
        prompt: `Connect to the live zero-mock AutoGTM MCP server (${liveCommand}) and review pending items in gtm_approval_queue, gtm_triage, and gtm_crm_summary for {{project}}. Draft copy and triage replies without sending; use only the assigned isolated Chrome profile when staging (armed: false, autoSend: false, 0 autonomous sends).`,
      },
    ],
  };
}
