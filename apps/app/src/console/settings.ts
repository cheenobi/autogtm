import { platformFamily } from "./accounts.ts";
import { type Tone } from "./desk.ts";
import { formatChannelName } from "./format.ts";
import {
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
  return checks.some((check) => check.state === "configured") ? "configured"
    : checks.some((check) => check.state === "check-setting") ? "check-setting" : "missing";
}

export function sortConnections(providers: readonly ProviderConnection[], channels: readonly string[]) {
  const wanted = new Set(channels.map(platformFamily));
  const isUsed = ({ provider }: ProviderConnection) =>
    wanted.has(platformFamily(provider)) || (provider === "eventbrite" && wanted.has("luma"));
  return { used: providers.filter(isUsed), unused: providers.filter((entry) => !isUsed(entry)) };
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

export function when(moment: number | string | null, withTime = false): string {
  const at = typeof moment === "string" ? Date.parse(moment) : moment ?? 0;
  if (!Number.isFinite(at) || at <= 0) return typeof moment === "string" && moment ? moment : "Date not recorded";
  return new Intl.DateTimeFormat("en-US", {
    month: "short", day: "numeric", year: "numeric",
    ...(withTime ? { hour: "numeric", minute: "2-digit" } : {}),
  }).format(at);
}

export function agentCommand(dbPath: string): string {
  return `pnpm -s gtm --db '${dbPath.replaceAll("'", "'\\''")}' mcp`;
}

export function download(text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "autogtm-shared-state-all-projects.json";
  link.click();
  URL.revokeObjectURL(url);
}
