import { platformFamily } from "./accounts.ts";
import { type Tone } from "./desk.ts";
import { formatChannelName } from "./format.ts";
import {
  type PlanTask,
  type ProductDetail,
  type ProviderConnection,
  type ProviderSetting,
  type SuppressionEntry,
} from "./types.ts";

export const REVIEWERS: readonly string[] = ["nubs-operator", "local-console-operator"];

export const CONNECTION_WORDS: Readonly<Record<ProviderSetting["state"], { word: string; tone: Tone }>> = {
  configured: { word: "Connected", tone: "ok" },
  missing: { word: "Not set up", tone: "neutral" },
  "check-setting": { word: "Check", tone: "warn" },
};

export function providerName(provider: string): string {
  const name = formatChannelName(provider);
  return name === provider ? provider.charAt(0).toUpperCase() + provider.slice(1) : name;
}

export function connectionState({ checks }: ProviderConnection): ProviderSetting["state"] {
  return checks.some((check) => check.state === "check-setting") ? "check-setting"
    : checks.some((check) => check.state === "configured") ? "configured" : "missing";
}

export function usedConnections(providers: readonly ProviderConnection[], channels: readonly string[]): ProviderConnection[] {
  const wanted = new Set(channels.map(platformFamily));
  return providers.filter(({ provider }) => wanted.has(platformFamily(provider)) || (provider === "eventbrite" && wanted.has("luma")));
}

interface StopRow { id: string; at: number; reason: string; scope: string; fact: string }

const STOP_REASONS: Readonly<Record<string, string>> = {
  stop: "Asked to stop",
  imported: "Earlier opt-out",
  "network-stop": "Asked to stop",
  "shared-state-import": "Copied from a snapshot",
};

export function stopRows(suppressions: readonly SuppressionEntry[], optOuts: ProductDetail["optOuts"]): StopRow[] {
  return [
    ...suppressions.map((entry) => ({
      id: entry.key,
      at: entry.at,
      reason: STOP_REASONS[entry.reason] ?? entry.reason,
      scope: entry.personalOnly ? "This person, every project" : "Person and company, every project",
      fact: entry.key,
    })),
    ...optOuts.map((entry) => ({
      id: `${entry.actionId}:${entry.at}`,
      at: entry.at,
      reason: "Asked to stop",
      scope: "This project",
      fact: entry.actionId,
    })),
  ].sort((a, b) => b.at - a.at || a.id.localeCompare(b.id));
}

export function agentCommand(dbPath: string): string {
  return `pnpm -s gtm --db '${dbPath.replaceAll("'", "'\\''")}' mcp`;
}

export function readSnapshot(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch (cause) {
    throw new Error("That is not a snapshot.", { cause });
  }
}

export function download(text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "autogtm-shared-state-all-projects.json";
  link.click();
  URL.revokeObjectURL(url);
}

interface PlanGroup { word: string; tasks: PlanTask[] }

const PLAN: ReadonlyArray<{ word: string; status: string }> = [
  { word: "Blocked", status: "blocked" },
  { word: "Out of date", status: "stale" },
  { word: "In progress", status: "leased" },
  { word: "Next", status: "available" },
  { word: "Paused", status: "paused" },
  { word: "Waiting", status: "waiting" },
  { word: "Done", status: "ready" },
];

export function taskTitle(task: PlanTask): string {
  const prefix = `${task.audienceId ?? ""} · `;
  return task.title.startsWith(prefix) ? task.title.slice(prefix.length) : task.title;
}

// spec/engine/index.md, "Story: Coordinate parallel agents"
export function planGroups(tasks: readonly PlanTask[]): PlanGroup[] {
  const known = (status: string) => PLAN.some((group) => group.status === status) ? status : "waiting";
  return PLAN.map(({ word, status }) => ({ word, tasks: tasks.filter((task) => known(task.status) === status) }))
    .filter((group) => group.tasks.length > 0);
}
