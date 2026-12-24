// spec/engine/index.md, "Story: Run a local prospecting pipeline"
import { type Desk, type Tone } from "./desk.ts";
import { firstName, formatDay } from "./format.ts";
import { type ProspectCompany, type ProspectingView, type ProspectPerson, type ProspectSegment, type ProspectSignal, type ProspectWave } from "./types.ts";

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
export interface BuyerRow extends ProspectPerson {
  rank: number | null;
  state: Word;
  domain: string | null;
  firm: ProspectCompany | null;
  form: "role" | "company" | null;
}

export const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

export function isLocked(desk: Desk): boolean {
  return desk.busy !== null || desk.hold !== null || desk.prospects?.view.observer === true;
}

export function waitsInInbox({ asOf, inbox, social, nativeMail, instantly, followups }: ProspectingView): boolean {
  const today = new Date(asOf).toISOString().slice(0, 10);
  return inbox.uncertain + inbox.unanswered + inbox.review + social.pending > 0 || !nativeMail.clear ||
    instantly.some((mail) => mail.status !== "clear") ||
    followups.some((item) => item.status === "open" && item.due <= today);
}

export function nextStep(view: ProspectingView): string | null {
  const active = view.segments.some((item) => item.active);
  if (waitsInInbox(view)) return "Clear the inbox before you contact anyone new.";
  if (!active) return view.segments.some((item) => item.status === "proposed") ? "Approve an audience before you contact its buyers." : null;
  if (view.wave.some((item) => item.ready)) return "Your first buyers are ready to contact.";
  return view.companies.length ? null : "Add a company to find its buyers.";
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

const isApproved = (row: ProspectSegment | undefined) => row?.status === "approved" || row?.status === "focused";

export function openAudiences({ hold }: Desk, view: ProspectingView): ProspectSegment[] {
  return view.segments.filter((row) => row.active || (hold !== null && isApproved(row)));
}

export function companyHost(typed: string): string {
  const address = /^[a-z]+:\/\//iu.test(typed) ? typed : `https://${typed}`;
  return (URL.canParse(address) ? new URL(address).hostname : typed).toLowerCase().replace(/^www\./u, "");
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

function companyState(firm: ProspectCompany | undefined): Word {
  if (firm?.status === "relationship") return { tone: "warn", word: "Existing relationship" };
  return { tone: "warn", word: firm?.status === "excluded" ? "Company excluded" : "Check the company" };
}

function waveState(row: ProspectWave, view: ProspectingView): Word {
  if (row.ready) return { tone: "ok", word: "Ready" };
  if (row.reason === "A higher-ranked buyer is first") {
    const ahead = view.wave.find((item) => item.ready && item.domain === row.domain);
    return { tone: "neutral", word: `After ${ahead ? firstName(ahead.name) : "a colleague"}` };
  }
  if (row.reason === "Review employer and existing relationships") {
    return companyState(view.companies.find((company) => company.domain === row.domain));
  }
  return HELD[row.reason] ?? { tone: "warn", word: row.reason };
}

function plannedState(firm: ProspectCompany | undefined, domain: string | null, area: ProspectSegment | undefined): Word {
  if (domain) return { tone: "neutral", word: "Add their role" };
  if (!isApproved(area)) return { tone: "warn", word: "Waiting for audience approval" };
  if (!area?.active) return { tone: "neutral", word: "On hold" };
  return firm ? companyState(firm) : { tone: "neutral", word: "Add their company" };
}

export function buyerRows(view: ProspectingView, inProgress: ReadonlySet<string>): BuyerRow[] {
  const active = activeCompanies(view);
  const plain = (name: string) => name.normalize("NFKC").toLowerCase().trim().replace(/\s+/gu, " ");
  const people = new Map(view.people.map((person) => [person.contactId, person]));
  const rowOf = (person: ProspectPerson, rank: number | null, wave?: ProspectWave): BuyerRow => {
    const firm = view.companies.find((company) => plain(company.name) === plain(person.company));
    const area = view.segments.find((item) => item.id === person.segment);
    const domain = firm && firm.segment === person.segment && active.includes(firm) ? firm.domain : null;
    return {
      ...person, rank, domain, firm: firm ?? null,
      state: wave ? waveState(wave, view) : plannedState(firm, domain, area),
      form: domain ? "role" : area?.active ? "company" : null,
    };
  };
  const ranked = view.wave.filter((row) => !inProgress.has(row.contactId)).map((row, index) =>
    rowOf(people.get(row.contactId) ?? { ...row, company: row.domain, role: row.authority, title: "" }, index + 1, row));
  const listed = new Set([...inProgress, ...view.wave.map((row) => row.contactId)]);
  return [...ranked, ...view.people.filter((person) => !listed.has(person.contactId)).map((person) => rowOf(person, null))];
}

export function signalLine(signal: ProspectSignal): string {
  return `${capital(signal.kind)}, ${formatDay(signal.observedOn)}. ${signal.evidence}`;
}
