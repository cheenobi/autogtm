import {
  type AccountRosterEntry,
  type ConsoleBootstrap,
  type ConsoleClient,
  type ConsoleMutationResponse,
  type GojiberrySnapshot,
  type HqPlaybooksSnapshot,
  type PortfolioRow,
  type ProductDetail,
  type ProspectingInput,
  type ProspectingView,
  type ProspectSocialInput,
  type ProspectSocialItem,
} from "./types.ts";

export type View = "inbox" | "people" | "results" | "accounts" | "settings";
export type Tone = "ok" | "warn" | "danger" | "neutral";
export type Hold = "locked" | "paused" | null;
export interface Notice { tone: "ok" | "error"; text: string }

type Unsigned<T> = T extends object ? Omit<T, "revision" | "reviewer"> : never;
export type ProspectChange = Unsigned<ProspectingInput>;

export interface Prospects {
  view: ProspectingView;
  social: ProspectSocialItem[];
}

export interface Desk {
  client: ConsoleClient;
  bootstrap: ConsoleBootstrap;
  detail: ProductDetail;
  snapshot: GojiberrySnapshot | null;
  playbooks: HqPlaybooksSnapshot | null;
  prospects: Prospects | null;
  prospectError: string;
  reviewer: string;
  busy: string | null;
  hold: Hold;
  run: <T>(key: string, work: () => Promise<T>, said?: string | ((result: T) => string)) => Promise<T | null>;
  decide: (key: string, work: () => Promise<ConsoleMutationResponse>, said: string) => Promise<boolean>;
  prospect: (input: ProspectChange) => Promise<boolean>;
  suggest: (input: ProspectSocialInput) => Promise<boolean>;
  setReviewer: (name: string) => void;
  setRoster: (accounts: AccountRosterEntry[]) => void;
  recheck: () => Promise<void>;
  refresh: () => Promise<boolean>;
  go: (view: View) => void;
  say: (notice: Notice | null) => void;
}

export function projectNeed(row: PortfolioRow): { tone: Tone; word: string } | null {
  if (row.locked) return { tone: "danger", word: "Stopped" };
  if (row.paused) return { tone: "warn", word: "Paused" };
  if (row.safety > 0) return { tone: "danger", word: "Safety check" };
  if (row.receipts > 0) return { tone: "warn", word: "Check a send" };
  return row.waiting ? { tone: "neutral", word: "To review" } : null;
}
