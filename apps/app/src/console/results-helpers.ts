import { type Tone } from "./desk.ts";
import {
  type AudienceSummary,
  type CreativeAsset,
  type GojiberrySnapshot,
  type GojiberryVariantMetric,
  type GojiberryWowTracker,
  type MetaCuaSnapshot,
  type PlanTask,
  type PortfolioRow,
  type ProductDetail,
  type SupplyDeficitsSnapshot,
} from "./types.ts";

export const SENDS_TO_COMPARE = 100;
const SMALLEST_GROUP = 5;
const WEEKS_AHEAD = 4;

export const count = (value: number) => value.toLocaleString("en-US");
export const share = (part: number, whole: number) => whole > 0 ? Math.min(1, part / whole) : 0;
export const percent = (part: number) => `${(part * 100).toLocaleString("en-US", { maximumFractionDigits: 1 })}%`;
export const sentence = (text: string) => (text[0]?.toUpperCase() ?? "") + text.slice(1).replaceAll(/[_-]+/gu, " ");

export interface Reach {
  sent: number;
  reached: number;
  replied: number;
  positive: number | null;
  goal: number | null;
  unmatched: number;
}

// spec/engine/index.md, "Story: Measure acquisition"
export function reachOf(detail: ProductDetail, row: PortfolioRow | undefined, variants: readonly GojiberryVariantMetric[]): Reach {
  const { sent, delivered, replies, positive, acquisitions } = detail.totals;
  if (sent > 0 || delivered > 0) {
    return { sent, reached: delivered, replied: replies, positive, goal: acquisitions, unmatched: row?.outreach.ambiguousReplies ?? 0 };
  }
  const contacted = variants.reduce((sum, item) => sum + item.sent, 0);
  return {
    sent: contacted,
    reached: contacted,
    replied: variants.reduce((sum, item) => sum + item.replies, 0),
    positive: null,
    goal: null,
    unmatched: 0,
  };
}

export function reachSentence({ sent, replied, positive }: Reach): string {
  if (replied === 0) return `${count(sent)} sent. No replies yet.`;
  return `${[`${count(sent)} sent`, `${count(replied)} replied`, positive === null ? "" : `${count(positive)} positive`].filter(Boolean).join(", ")}.`;
}

interface RankedAudience {
  audience: AudienceSummary;
  rate: number | null;
  comparable: boolean;
}

export function rankAudiences(audiences: readonly AudienceSummary[]): RankedAudience[] {
  return audiences
    .filter((audience) => audience.delivered > 0 || audience.successes > 0)
    .map((audience) => ({
      audience,
      rate: audience.delivered > 0 && audience.ambiguousReplies === 0 ? share(audience.replies, audience.delivered) : null,
      comparable: audience.delivered >= SENDS_TO_COMPARE,
    }))
    .sort((a, b) =>
      Number(b.comparable) - Number(a.comparable) ||
      (b.rate ?? -1) - (a.rate ?? -1) ||
      b.audience.successes - a.audience.successes);
}

export interface Growth {
  target: { week: number; users: number }[];
  now: { week: number; users: number };
  start: number;
  sentence: string;
}

export function growthOf(wow: GojiberryWowTracker): Growth {
  const at = (week: number) => Math.round(wow.baselineUsers * (1 + wow.weeklyRateBps / 10_000) ** week);
  const planned = wow.milestones.map(({ week, targetUsers }) => ({ week, users: targetUsers }));
  const weeks = planned.length > 0 ? planned
    : Array.from({ length: wow.currentWeek + WEEKS_AHEAD + 1 }, (_, week) => ({ week, users: at(week) }));
  const end = weeks.find(({ week }) => week >= wow.currentWeek + WEEKS_AHEAD)?.week ?? Infinity;
  const due = weeks.find(({ week }) => week === wow.currentWeek)?.users ?? at(wow.currentWeek);
  const gap = wow.currentUsers - due;
  const against = gap === 0 ? "on target" : `${count(Math.abs(gap))} ${gap > 0 ? "above" : "below"} target`;
  return {
    target: weeks.filter(({ week }) => week <= end),
    now: { week: wow.currentWeek, users: wow.currentUsers },
    start: wow.baselineUsers,
    sentence: `${count(wow.currentUsers)} users in week ${wow.currentWeek}, ${against}. The goal is ${count(wow.targetUsers)}.`,
  };
}

// spec/engine/index.md, "Story: Measure acquisition"
export function demandOf(deficits: SupplyDeficitsSnapshot | null) {
  if (!deficits) return [];
  const floor = Math.max(SMALLEST_GROUP, deficits.kFloor);
  return deficits.cohorts
    .filter(({ activeAdults, waitingAdults }) => activeAdults >= floor && (waitingAdults === 0 || waitingAdults >= floor))
    .sort((a, b) => b.waitingAdults - a.waitingAdults || b.activeAdults - a.activeAdults);
}

export function hasJoinLinks(meta: MetaCuaSnapshot | undefined): meta is MetaCuaSnapshot {
  return meta !== undefined &&
    ((meta.supplyDeficits?.cohorts.length ?? 0) > 0 || meta.triageItems.length > 0 || meta.scoutRuns.length > 0 || meta.defaultHandoffPreview !== null);
}

export const DOORS: Readonly<Record<string, string>> = {
  ntwrk: "Curated rooms", friendship: "Friendship", love: "Dating", career: "Career and gigs",
};
export const CITIES: Readonly<Record<string, string>> = {
  nyc: "New York", sf: "San Francisco", la: "Los Angeles", chicago: "Chicago", miami: "Miami",
};
export const PLATFORMS: Readonly<Record<string, string>> = {
  x: "X", instagram: "Instagram", tiktok: "TikTok", linkedin: "LinkedIn", partiful: "Partiful", reddit: "Reddit",
};
export const TAGS: Readonly<Record<string, string>> = {
  "": "None",
  weekend_run_club: "Weekend run club",
  supper_club: "Supper club",
  indie_film: "Indie film",
  founder_coffee: "Founder coffee",
  open_salon: "Open salon",
};

export type PlanState = "done" | "doing" | "next" | "blocked" | "stale" | "paused" | "waiting";
export interface PlanGroup { state: PlanState; word: string; tasks: PlanTask[] }

const PLAN: ReadonlyArray<{ state: PlanState; word: string; statuses: readonly string[] }> = [
  { state: "done", word: "Done", statuses: ["ready"] },
  { state: "doing", word: "In progress", statuses: ["leased"] },
  { state: "next", word: "Next", statuses: ["available"] },
  { state: "blocked", word: "Blocked", statuses: ["blocked"] },
  { state: "stale", word: "Out of date", statuses: ["stale"] },
  { state: "paused", word: "Paused", statuses: ["paused"] },
];

export function taskTitle(task: PlanTask): string {
  const prefix = `${task.audienceId ?? ""} · `;
  return task.title.startsWith(prefix) ? task.title.slice(prefix.length) : task.title;
}

// spec/engine/index.md, "Story: Coordinate parallel agents"
export function planGroups(tasks: readonly PlanTask[]): PlanGroup[] {
  const named = PLAN.flatMap(({ statuses }) => statuses);
  return [
    ...PLAN.map(({ state, word, statuses }) => ({ state, word, tasks: tasks.filter((task) => statuses.includes(task.status)) })),
    { state: "waiting" as const, word: "Waiting", tasks: tasks.filter((task) => !named.includes(task.status)) },
  ].filter((group) => group.tasks.length > 0);
}

export function campaignState(status: string): { tone: Tone; word: string } {
  if (status === "Active" || status === "Tracking") return { tone: "ok", word: "Running" };
  if (status === "Done" || status === "Completed") return { tone: "neutral", word: "Done" };
  return { tone: "neutral", word: "Not started" };
}

export function looseAssets(assets: readonly CreativeAsset[], snapshot: GojiberrySnapshot | null): CreativeAsset[] {
  const posts = new Set([...snapshot?.contentQueue ?? [], ...snapshot?.approvalQueue ?? []].map((item) => item.id));
  return assets.filter((asset) => asset.linkedDraftIds.length === 0 && !posts.has(asset.id));
}
