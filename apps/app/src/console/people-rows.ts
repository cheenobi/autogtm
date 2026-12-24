import { type Tone } from "./desk.ts";
import { firstName, formatDay } from "./format.ts";
import { needsSignOff } from "./posts.ts";
import {
  type GojiberryCompanyWave,
  type GojiberrySignalItem,
  type GojiberrySnapshot,
  type GojiberryWaveSlot,
} from "./types.ts";

export type Step = "done" | "now" | "later" | "skipped" | "halted";

export interface PersonRow {
  id: string;
  contactId: string | null;
  name: string;
  role: string;
  company: string;
  planned: boolean;
  steps: Step[];
  next: string;
  tone: Tone | null;
  state: "active" | "replied" | "stopped";
  waiting: string | null;
  hold: string | null;
  why: string | null;
  facts: string[];
  copy: string | null;
  email: string | null;
  linkedin: string | null;
  xHandle: string | null;
}

function cleanDisplayText(raw: string): string {
  return raw
    .replace(/\s*\[(?:NEEDS IR REVIEW|IR CLEAR|Copy [A-C]|W\d-\d{3}|OPEN-SOURCE[^\]]*)\]\s*/giu, " ")
    .replace(/\s*\[(?:OWNER|ENG|LEGAL|IR|PR|SALES|TODO|TBD)(?::[^\]]*)?\]/giu, "")
    .replace(/^W\d-\d{3}\s+/u, "")
    .replace(/\s*\(Wave\s+\d+,\s*Copy\s+[A-C]\)/giu, "")
    .replace(/\s*\(Copy\s+A\/B\)/giu, "")
    .replace(/\s+/gu, " ")
    .trim();
}

function cleanHumanSummary(raw: string): string {
  return raw
    .replace(/^\[(?:NEEDS IR REVIEW|IR CLEAR)\]\s*/giu, "")
    .replace(/^\[W\d-\d{3}\]\s*/giu, "")
    .replace(/^\[[^\]]+\]\s*—\s*/u, "")
    .replace(/\s*—\s*Route:.*$/iu, "")
    .replace(/\s*—\s*Depends on:.*$/iu, "")
    .replace(/\s*—\s*Ask:\s*/iu, " Ask: ")
    .replace(/\s*\[(?:OWNER|ENG|LEGAL|IR|PR|SALES|TODO|TBD)(?::[^\]]*)?\]/giu, "")
    .replace(/\s*copySha256[^.\n]*\.?/giu, "")
    .replace(/\s*Claims:\s*S\d+(?:,\s*S\d+)*/giu, "")
    .replace(/\s+([.,;])/gu, "$1")
    .replace(/\s+/gu, " ")
    .trim();
}

const SLOT_OPEN = new Set(["queued", "warm_staged", "warm_completed"]);
const HOLD_REASONS: ReadonlyArray<readonly [RegExp, string]> = [
  [/^Company-wide STOP/u, "Someone there asked to stop."],
  [/STOP list/u, "They are on the do not contact list."],
  [/^Domain bounce/u, "The email address does not work."],
  [/^Human reply/u, "They replied."],
];

function cleanWhyList(list: readonly string[]): string[] {
  return list
    .filter((entry) => !/\bAuthority\s+\d+\b|IR:(?:yes|no)/iu.test(entry))
    .map((entry) => cleanDisplayText(entry))
    .filter(Boolean);
}

function nextInWave({ slots, requireWarmTouch }: GojiberryCompanyWave): GojiberryWaveSlot | undefined {
  return slots
    .filter((slot) => SLOT_OPEN.has(slot.status) && (slot.email ||
      (requireWarmTouch && (slot.linkedin ?? slot.xHandle) && !slot.warmSkipped && slot.status !== "warm_completed")))
    .sort((a, b) => a.waveTier - b.waveTier || b.signalScore - a.signalScore || a.id.localeCompare(b.id))[0];
}

function slotProgress(wave: GojiberryCompanyWave, slot: GojiberryWaveSlot, snapshot: GojiberrySnapshot, now: number):
  Pick<PersonRow, "steps" | "next" | "tone" | "state" | "waiting" | "hold"> {
  const follows = wave.requireWarmTouch && !slot.warmSkipped && Boolean(slot.linkedin ?? slot.xHandle);
  const followed: Step = slot.warmCompletedAt !== null || slot.status === "warm_completed" ? "done" : "skipped";
  const emailed = slot.lastContactedAt !== null || slot.status === "sent" || slot.status === "replied";
  const pending = snapshot.approvalQueue.filter((item) => item.status === "pending");
  const stopped = wave.status === "fenced_stopped" || wave.status === "fenced_bounced";
  const hold = wave.status === "active" || !wave.fenceReason ? null
    : HOLD_REASONS.find(([pattern]) => pattern.test(wave.fenceReason ?? ""))?.[1] ?? wave.fenceReason;
  const base = { tone: null, state: "active" as const, waiting: null, hold };

  if (stopped || slot.status === "stopped" || slot.status === "bounced") {
    const next = slot.status === "bounced" ? "Email bounced" : slot.status === "stopped" ? "Asked to stop, do not contact" : "Do not contact";
    return { ...base, steps: [followed, emailed ? "done" : "halted", emailed ? "halted" : "later"], next, tone: "danger", state: "stopped" };
  }
  if (slot.status === "replied") {
    return { ...base, steps: [followed, "done", "done"], next: "Replied, stop outreach", tone: "ok", state: "replied" };
  }
  if (slot.status === "sent") return { ...base, steps: [followed, "done", "now"], next: "Waiting for a reply" };

  const at: Step = wave.status === "active" ? "now" : "later";
  const steps: Step[] = follows && slot.status !== "warm_completed" ? [at, "later", "later"] : [followed, at, "later"];
  if (wave.status === "paused_replied") return { ...base, steps, next: "On hold, a colleague replied" };
  if (slot.status === "skipped") return { ...base, steps: ["skipped", "skipped", "later"], next: "Skipped" };
  const site = slot.linkedin ? "LinkedIn" : "X";
  const touch = pending.find((item) => item.id === slot.warmTouchId);
  if (touch) return { ...base, steps, next: `${site} follow is waiting for approval`, waiting: touch.id };
  const draft = pending.find((item) => item.kind === "outreach_draft" && (item.id === slot.actionId || item.target === slot.email));
  if (draft) return { ...base, steps: [follows && followed === "skipped" ? "later" : followed, at, "later"], next: "Email 1 is waiting for approval", waiting: draft.id };
  const first = nextInWave(wave);
  if (first && first.id !== slot.id) {
    return { ...base, steps: steps.map((step) => step === "now" ? "later" : step), next: `After ${firstName(first.name)}` };
  }
  if (wave.nextWaveUnlockAt !== null && wave.nextWaveUnlockAt > now) {
    return { ...base, steps, next: `Wait until ${formatDay(wave.nextWaveUnlockAt)}` };
  }
  if (follows && slot.status !== "warm_completed") {
    return { ...base, steps, next: slot.warmTouchId ? `Agent will follow on ${site}` : `Agent will draft ${slot.linkedin ? "a LinkedIn" : "an X"} follow` };
  }
  const opens = follows ? (slot.warmCompletedAt ?? 0) + wave.warmDelayHours * 3_600_000 : 0;
  if (!slot.email) return { ...base, steps, next: "Agent will find an email address" };
  return { ...base, steps, next: opens > now ? `Email 1 on ${formatDay(opens)}` : "Agent will draft email 1" };
}

export function buildPipelineRows(snapshot: GojiberrySnapshot, now: number): PersonRow[] {
  const planned = new Set<string>();
  const signals = new Map<string, GojiberrySignalItem>();
  for (const signal of snapshot.signals) {
    const domain = signal.companyDomain?.toLowerCase();
    if (domain && !signals.has(domain)) signals.set(domain, signal);
  }
  const keysOf = (person: string, ...companies: (string | null)[]) =>
    companies.flatMap((company) => company ? [`${company}::${person}`.toLowerCase()] : []);
  const held = (signal: GojiberrySignalItem | undefined, text = "") =>
    needsSignOff(`${text} ${signal?.vertical ?? ""} ${signal?.summary ?? ""}`, signal?.keywords);

  const rows = snapshot.waves.flatMap((wave) => {
    const signal = signals.get(wave.companyDomain.toLowerCase());
    return wave.slots.map((slot): PersonRow => {
      for (const key of keysOf(slot.name, wave.companyDomain, wave.companyName)) planned.add(key);
      const at = slotProgress(wave, slot, snapshot, now);
      const review = at.state === "active" && slot.status !== "sent" && held(signal, `${slot.name} ${slot.title}`);
      return {
        id: `${wave.companyDomain}:${slot.id}`,
        contactId: slot.contactId,
        name: cleanDisplayText(slot.name),
        role: cleanDisplayText(slot.title),
        company: cleanDisplayText(wave.companyName),
        planned: true,
        ...at,
        ...(review ? { next: "Needs sign-off", tone: "warn" } : {}),
        why: signal ? cleanHumanSummary(signal.summary) : null,
        facts: signal ? cleanWhyList(signal.whySurfaced) : [],
        copy: slot.copyVariant,
        email: slot.email,
        linkedin: slot.linkedin,
        xHandle: slot.xHandle,
      };
    });
  });

  for (const signal of snapshot.signals) {
    const person = signal.personName ?? signal.personTitle ?? "Team lead";
    const keys = keysOf(person, signal.companyDomain, signal.company);
    if (keys.some((key) => planned.has(key))) continue;
    for (const key of keys) planned.add(key);
    const named = /^(.*?)\s*\((.+)\)$/u.exec(person);
    rows.push({
      id: signal.id,
      contactId: null,
      name: cleanDisplayText(named?.[1] ?? person),
      role: named?.[2] ?? (signal.personName ? cleanDisplayText(signal.personTitle ?? "") : ""),
      company: signal.company === person ? "" : cleanDisplayText(signal.company),
      planned: false,
      steps: [],
      next: signal.excluded ? "Excluded by the brief" : held(signal) ? "Needs sign-off" : "",
      tone: signal.excluded ? "neutral" : "warn",
      state: signal.excluded ? "stopped" : "active",
      waiting: null,
      hold: null,
      why: cleanHumanSummary(signal.summary),
      facts: cleanWhyList(signal.whySurfaced),
      copy: null,
      email: signal.email,
      linkedin: signal.linkedin,
      xHandle: signal.xHandle,
    });
  }
  return rows;
}
