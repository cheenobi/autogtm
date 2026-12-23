// spec/engine/index.md, "Story: Run a local prospecting pipeline"
import { type Desk, type Tone } from "./desk.ts";
import { firstName, formatDay } from "./format.ts";
import { type ProspectingView, type ProspectPerson, type ProspectSegment, type ProspectSignal, type ProspectWave } from "./types.ts";

export const binding = { "data-story": 'spec/engine/index.md, "Story: Run a local prospecting pipeline"', "data-quint": "prospectDecision" };
export const DECISIONS = { prospect: "Prospect", relationship: "Existing relationship", excluded: "Excluded" } as const;
export const AUTHORITIES = ["buyer", "approver", "champion", "user", "blocker", "contributor"] as const;
export const SIGNALS = ["hiring", "funding", "competitor", "inbound", "engagement", "event", "change", "referral", "visit"] as const;
export const WARNINGS = {
  prospect: null,
  relationship: "Existing relationship. Check with the account owner.",
  excluded: "Company excluded from research.",
} as const;

export interface Word { tone: Tone; word: string }
export interface BuyerRow extends ProspectPerson { rank: number | null; state: Word | null; domain: string | null }

export const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

export function isLocked(desk: Desk): boolean {
  return desk.busy !== null || desk.hold !== null || desk.prospects?.view.observer === true;
}

export function nextStep(view: ProspectingView): string {
  return view.next.replaceAll("a segment", "an audience").replaceAll("segment", "audience");
}

export function waitsInInbox({ asOf, inbox, social, nativeMail, instantly, followups }: ProspectingView): boolean {
  const today = new Date(asOf).toISOString().slice(0, 10);
  return inbox.uncertain + inbox.unanswered + inbox.review + social.pending > 0 || !nativeMail.clear ||
    instantly.some((mail) => mail.status !== "clear") ||
    followups.some((item) => item.status === "open" && item.due <= today);
}

export function audienceId(name: string, taken: readonly string[]): string {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/gu, "-").replace(/^-|-$/gu, "").slice(0, 60) || "audience";
  let id = base;
  for (let copy = 2; taken.includes(id); copy++) id = `${base}-${copy}`;
  return id;
}

export function audienceState(row: ProspectSegment, view: ProspectingView): Word | null {
  if (row.status === "proposed") return { tone: "warn", word: "To review" };
  if (row.status === "disabled") return { tone: "neutral", word: "Off" };
  if (row.active) return row.status === "focused" ? { tone: "ok", word: "Focused" } : null;
  if (view.segments.some((item) => item.active)) return { tone: "neutral", word: "Outside focus" };
  return { tone: "warn", word: "Brief changed" };
}

export function latestSignals(view: ProspectingView, domain: string): ProspectSignal[] {
  return view.signals.filter((signal) => signal.domain === domain).sort((a, b) => b.observedOn.localeCompare(a.observedOn));
}

export function activeCompanies(view: ProspectingView) {
  return view.companies.filter((company) => company.status === "prospect" &&
    view.segments.some((item) => item.id === company.segment && item.active));
}

const HELD: Readonly<Record<string, Word>> = {
  "Workspace or product on hold": { tone: "warn", word: "On hold" },
  "Reconcile inbox coverage": { tone: "warn", word: "Check the inbox first" },
  "Daily outreach cap reached": { tone: "neutral", word: "Daily limit reached" },
  "Pending or same-day social interaction": { tone: "neutral", word: "Social step today" },
  "Review segment approval and focus": { tone: "warn", word: "Waiting for audience approval" },
  "Review employer and existing relationships": { tone: "warn", word: "Check the company" },
  "Choose a decision maker": { tone: "neutral", word: "Not a decision maker" },
  "Suppressed or restricted contact": { tone: "danger", word: "Do not contact" },
  "Review audience and market fit": { tone: "warn", word: "Check the audience fit" },
  "Verify a business mailbox and channel": { tone: "warn", word: "Needs a work email" },
  "Review the required introduction": { tone: "warn", word: "Needs an introduction" },
  "Verify this mailbox on an employer page": { tone: "warn", word: "Check the email address" },
  "Review the existing conversation or follow-up": { tone: "ok", word: "In conversation" },
  "A draft or unresolved attempt is outstanding": { tone: "neutral", word: "Message already waiting" },
  "Already contacted in this project": { tone: "neutral", word: "Already contacted" },
  "Wait 48 hours after the last company attempt": { tone: "neutral", word: "Wait 48 hours" },
};

function waveState(row: ProspectWave, view: ProspectingView): Word {
  if (row.ready) return { tone: "ok", word: "Ready" };
  if (row.reason === "A higher-ranked buyer is first") {
    const ahead = view.wave.find((item) => item.ready && item.domain === row.domain);
    return { tone: "neutral", word: `After ${ahead ? firstName(ahead.name) : "a colleague"}` };
  }
  const status = view.companies.find((company) => company.domain === row.domain)?.status;
  if (row.reason === "Review employer and existing relationships" && status && status !== "prospect") {
    return { tone: "warn", word: status === "relationship" ? "Existing relationship" : "Company excluded" };
  }
  return HELD[row.reason] ?? { tone: "warn", word: row.reason };
}

export function buyerRows(view: ProspectingView, inProgress: ReadonlySet<string>): BuyerRow[] {
  const open = activeCompanies(view);
  const plain = (name: string) => name.normalize("NFKC").toLowerCase().trim().replace(/\s+/gu, " ");
  const people = new Map(view.people.map((person) => [person.contactId, person]));
  const employer = (person: ProspectPerson) =>
    open.find((company) => company.segment === person.segment && plain(company.name) === plain(person.company))?.domain ?? null;
  const ranked = view.wave.map((row, index): BuyerRow => {
    const person = people.get(row.contactId) ?? { ...row, company: row.domain, role: row.authority, title: "" };
    return { ...person, rank: index + 1, state: waveState(row, view), domain: employer(person) };
  });
  const listed = new Set(view.wave.map((row) => row.contactId));
  const unranked = view.people
    .filter((person) => !listed.has(person.contactId) && (view.enabled || !inProgress.has(person.contactId)))
    .map((person): BuyerRow => {
      const domain = employer(person);
      return { ...person, rank: null, domain, state: view.companies.length
        ? { tone: "neutral", word: domain ? "Add their role" : "Add their company" } : null };
    });
  return [...ranked, ...unranked];
}

export function signalLine(signal: ProspectSignal): string {
  return `${capital(signal.kind)}, ${formatDay(signal.observedOn)}. ${signal.evidence}`;
}
