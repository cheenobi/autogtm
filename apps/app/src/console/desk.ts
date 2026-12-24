import {
  type AccountRosterEntry,
  type ConsoleBootstrap,
  type ConsoleClient,
  type ConsoleMutationResponse,
  type GojiberrySnapshot,
  type HqAgentPrompt,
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

export interface Unsaved {
  mark: () => void;
  clear: () => void;
  leave: (act: () => void) => void;
}

export interface Ledger {
  client: ConsoleClient;
  bootstrap: ConsoleBootstrap;
  busy: string | null;
  run: <T>(key: string, work: () => Promise<T>, said?: string | ((result: T) => string)) => Promise<T | null>;
  refresh: () => Promise<boolean>;
  say: (notice: Notice | null) => void;
}

export interface Desk extends Ledger {
  detail: ProductDetail;
  snapshot: GojiberrySnapshot | null;
  prompts: HqAgentPrompt[];
  prospects: Prospects | null;
  prospectError: string;
  opened: string | null;
  unsaved: Unsaved;
  reviewer: string;
  hold: Hold;
  decide: (key: string, work: () => Promise<ConsoleMutationResponse>, said: string) => Promise<boolean>;
  prospect: (...steps: ProspectChange[]) => Promise<boolean>;
  suggest: (input: ProspectSocialInput) => Promise<boolean>;
  setReviewer: (name: string) => void;
  setRoster: (accounts: AccountRosterEntry[]) => void;
  recheck: () => Promise<void>;
  clearProspectError: () => void;
  go: (view: View, itemId?: string) => void;
  select: (productId: string) => void;
}

export async function loadProspects(client: ConsoleClient, productId: string, simulated: boolean): Promise<Prospects | null> {
  if (!client.loadProspecting) return null;
  const [view, queue] = await Promise.all([client.loadProspecting(productId), client.loadProspectSocial?.(productId)]);
  if (view.productId !== productId || view.simulated !== simulated) {
    throw new Error("Check the selected project and ledger mode.");
  }
  return { view, social: queue?.items ?? [] };
}

export function projectRisk(row: PortfolioRow): { tone: Tone; word: string } | null {
  if (row.safety > 0) return { tone: "danger", word: "Safety check" };
  return row.receipts > 0 ? { tone: "warn", word: "Check a send" } : null;
}

export function projectNeed(row: PortfolioRow): { tone: Tone; word: string } | null {
  if (row.locked) return { tone: "danger", word: "Stopped" };
  if (row.paused) return { tone: "warn", word: "Paused" };
  return projectRisk(row) ?? (row.waiting ? { tone: "neutral", word: "To review" } : null);
}
