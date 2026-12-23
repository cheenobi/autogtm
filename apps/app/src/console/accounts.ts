import { type Desk } from "./desk.ts";
import { formatChannelName } from "./format.ts";
import {
  type AccountRosterEntry,
  type AccountRosterStatus,
  type AccountSummary,
  type CuaSkillSummary,
  type DomainAuditItem,
  type DomainDeliverabilityFix,
  type ProviderDnsRecordBlueprint,
  type ProviderSetupBlueprint,
  type UpsertAccountRosterInput,
} from "./types.ts";

type AccountState = "Signed out" | "Suspended" | "Needs you" | "Warming up";

export interface AccountRow {
  key: string;
  platform: string;
  handle: string;
  state: AccountState | null;
  problem: string | null;
  roster: AccountRosterEntry | null;
  ledger: AccountSummary | null;
  skill: CuaSkillSummary | null;
}

const MAX_REPORT_RISK = 24;
const FAMILIES: Readonly<Record<string, string>> = { gmail: "email", twitter: "x", events: "luma", partiful: "luma" };

export const PLATFORMS: readonly string[] = [
  "gmail", "x", "instagram", "linkedin", "luma", "reddit", "github", "apollo", "meta-ads", "telegram", "imessage",
  "discord", "facebook", "youtube",
];

export function platformName(raw: string): string {
  if (raw === "apollo") return "Apollo or Instantly";
  if (raw === "meta-ads") return "Meta or X ads";
  return formatChannelName(raw);
}

export function platformFamily(raw: string): string {
  const platform = raw.trim().toLowerCase();
  return FAMILIES[platform] ?? platform;
}

function identity(platform: string, handle: string): string {
  const name = handle.trim().toLowerCase()
    .replace(/^https?:\/\/(?:www\.)?/u, "")
    .replace(/^(?:x\.com|twitter\.com|instagram\.com|github\.com|reddit\.com|t\.me|lu\.ma|linkedin\.com\/(?:company|in))\//u, "")
    .replace(/^@/u, "")
    .replace(/\/+$/u, "");
  return `${platformFamily(platform)}:${name}`;
}

function judge(row: Pick<AccountRow, "roster" | "ledger" | "skill">): Pick<AccountRow, "state" | "problem"> {
  const { roster, ledger, skill } = row;
  if (ledger?.suspended) return { state: "Suspended", problem: "Nothing goes out until it is restored." };
  if (roster?.loginStatus === "needs_login") return { state: "Signed out", problem: null };
  if (ledger?.takeover) return { state: "Needs you", problem: "Open it and finish the check it is asking for, then ask your agent to resolve the hold." };
  if (ledger && ledger.risk > MAX_REPORT_RISK) return { state: "Needs you", problem: "It is getting too many reports. Let it rest before sending more." };
  if (ledger && ledger.warmupDay < 1) return { state: "Needs you", problem: "Its warm-up has not started, so it cannot send yet." };
  if (skill && !skill.safetyGatesVerified) return { state: "Needs you", problem: "Its browser steps failed a safety check. Post by hand until they are fixed." };
  if (!ledger && roster?.loginStatus === "warm") return { state: "Warming up", problem: null };
  return { state: null, problem: null };
}

export function isBroken(row: AccountRow): boolean {
  return row.state !== null && row.state !== "Warming up";
}

export function accountRows(desk: Desk): AccountRow[] {
  const { detail, snapshot } = desk;
  const rows = new Map<string, AccountRow>();
  const place = (platform: string, handle: string, part: Partial<AccountRow>) => {
    const key = identity(platform, handle);
    rows.set(key, { key, platform, handle, state: null, problem: null, roster: null, ledger: null, skill: null, ...rows.get(key), ...part });
  };
  for (const ledger of detail.accounts) {
    const skill = detail.metaCua?.skills.find((entry) => entry.browserProfile.accountId === ledger.id) ?? null;
    place(ledger.channel, ledger.sender, { ledger, skill });
  }
  for (const roster of snapshot?.accountRoster ?? []) {
    if (roster.projectId === detail.productId) {
      place(roster.platform, roster.handleOrEmail, { roster, platform: roster.platform, handle: roster.handleOrEmail });
    }
  }
  return [...rows.values()]
    .map((row) => ({ ...row, ...judge(row) }))
    .sort((a, b) => Number(isBroken(b)) - Number(isBroken(a)) ||
      platformName(a.platform).localeCompare(platformName(b.platform)) || a.handle.localeCompare(b.handle));
}

export function needsLogin(desk: Desk): boolean {
  return accountRows(desk).some(isBroken);
}

const SAME_LOGIN: ReadonlyArray<readonly string[]> = [["x", "twitter"], ["github", "hackernews"]];
const PERSONA = new Set(["x", "twitter", "youtube", "instagram", "tiktok", "facebook"]);

export function accountFor(accounts: readonly AccountRosterEntry[], channel: string, hint: string): AccountRosterEntry | null {
  const wanted = channel.trim().toLowerCase();
  const on = (...platforms: readonly string[]) => accounts.filter((account) => platforms.includes(account.platform.toLowerCase()));
  const pick = (list: readonly AccountRosterEntry[]) => list.find((account) => account.loginStatus === "ready") ?? list[0] ?? null;
  if (wanted === "email" || wanted === "gmail") {
    return pick(on("gmail")) ?? pick(on("email")) ?? pick(on("apollo", "instantly"));
  }
  const found = on(...SAME_LOGIN.find((names) => names.includes(wanted)) ?? [wanted]);
  if (!PERSONA.has(wanted)) return pick(found);
  const cami = hint.toLowerCase().includes("cami");
  return pick(found.filter(({ id, label, handleOrEmail }) => `${id} ${label} ${handleOrEmail}`.toLowerCase().includes("cami") === cami)) ?? pick(found);
}

export function accountDemand(desk: Desk, rows: readonly AccountRow[]) {
  const waiting = new Map<string, number>();
  const missing = new Map<string, number>();
  const add = (into: Map<string, number>, key: string) => into.set(key, (into.get(key) ?? 0) + 1);
  for (const draft of desk.detail.drafts) {
    const row = rows.find((entry) => entry.ledger?.id === draft.packet.accountId);
    if (row && !draft.erased && (draft.phase === "Draft" || draft.phase === "Approved")) add(waiting, row.key);
  }
  if (desk.snapshot) {
    const roster = rows.flatMap((row) => row.roster ?? []);
    const staged = desk.snapshot.cuaActions
      .filter((action) => action.projectId === desk.detail.productId && action.status === "staged_ready_for_click")
      .map((action) => ({ platform: action.platform, hint: `${action.target} ${action.subject ?? ""}` }));
    const queued = desk.snapshot.approvalQueue
      .filter((item) => item.kind !== "outreach_draft" && item.status !== "skipped" && item.rawStatus !== "completed")
      .map((item) => ({ platform: item.channel, hint: `${item.target} ${item.title}` }));
    for (const { platform, hint } of [...staged, ...queued]) {
      const account = accountFor(roster, platform, hint);
      const row = rows.find((entry) => account && entry.roster?.id === account.id) ??
        rows.find((entry) => platformFamily(entry.platform) === platformFamily(platform));
      if (row) add(waiting, row.key);
      else add(missing, platformFamily(platform));
    }
  }
  const held = new Set(rows.map((row) => platformFamily(row.platform)));
  for (const channel of desk.detail.channels) {
    const family = platformFamily(channel);
    if (!held.has(family) && !missing.has(family) && formatChannelName(channel) !== channel) missing.set(family, 0);
  }
  return { waiting, missing };
}

export function dailyLimit({ ledger, skill }: AccountRow): number | null {
  const limits = [ledger?.dailyCap, skill?.dailyLimit].filter((limit) => limit !== undefined);
  return limits.length ? Math.min(...limits) : null;
}

function gap(seconds: number): string {
  return seconds < 120 ? `${seconds} seconds apart` : `${Math.round(seconds / 60)} minutes apart`;
}

export function pace(row: AccountRow): string | null {
  const daily = dailyLimit(row);
  if (daily === null) return null;
  const { skill } = row;
  return [
    `${daily} a day`,
    ...(skill ? [`${skill.hourlyLimit} an hour`, gap(skill.minIntervalSeconds)] : []),
  ].join(", ");
}

export function vaultParts(reference: string): { item: string; path: string } {
  const path = reference.replace(/^1Password\s*·\s*/u, "").trim();
  return { item: path.split(" / ").at(-1)?.trim() || path, path };
}

export function placeOf(roster: AccountRosterEntry): { label: string; value: string } {
  const onMac = /^Mac\s*·\s*/u.exec(roster.chromeProfile);
  return onMac
    ? { label: "On the Mac", value: roster.chromeProfile.slice(onMac[0].length) }
    : { label: "Chrome profile", value: roster.chromeProfile };
}

async function saveAccount(desk: Desk, input: UpsertAccountRosterInput, said: string): Promise<boolean> {
  const { client, detail } = desk;
  const saved = await desk.run("account-save", async () => {
    if (!client.upsertAccount || input.projectId !== detail.productId) throw new Error("Accounts cannot be changed here.");
    return client.upsertAccount(input);
  }, said);
  if (saved) desk.setRoster(saved.accounts);
  return saved !== null;
}

export function setLogin(desk: Desk, { id, projectId, platform, label, handleOrEmail, chromeProfile, owner, vaultRef, notes }: AccountRosterEntry,
  loginStatus: AccountRosterStatus, said: string): Promise<boolean> {
  return saveAccount(desk, { id, projectId, platform, label, handleOrEmail, chromeProfile, owner, loginStatus, vaultRef, notes }, said);
}

export function projectDomains(domains: readonly DomainAuditItem[], productId: string, asked: string | null): DomainAuditItem[] {
  return domains.filter((item) => item.projectId === productId || item.projectId === null || item.domain === asked)
    .sort((a, b) => Number(a.projectId === null) - Number(b.projectId === null));
}

const FIX_WORDS: Readonly<Record<DomainDeliverabilityFix["recordType"], string>> = {
  MX: "Lets replies reach you.",
  SPF: "Says who may send for this domain.",
  DMARC: "Gmail and Yahoo refuse bulk mail without it.",
  DKIM: "Proves the mail is really yours.",
};

export function fixWords({ issue, recordType }: DomainDeliverabilityFix): string {
  return /^(?:missing|no )/iu.test(issue) ? FIX_WORDS[recordType] : issue;
}

export function fixRecord(fix: DomainDeliverabilityFix): { type: string; host: string; value: string } {
  const line = /^(\S+)\s+\d+\s+IN\s+([A-Z]+)\s+(?:"(.*)"|(.+))$/u.exec(fix.suggestedRecord);
  return {
    type: line?.[2] ?? (fix.recordType === "MX" ? "MX" : "TXT"),
    host: fix.host,
    value: line?.[3] ?? line?.[4] ?? fix.suggestedRecord,
  };
}

function zoneLine({ host, ttl, type, value, priority }: ProviderDnsRecordBlueprint): string {
  const content = type === "MX" ? `${priority ?? 10} ${value}` : type === "TXT" ? `"${value}"` : value;
  return `${host.replace(/\.?$/u, ".")} ${ttl} IN ${type} ${content}`;
}

export function zoneFile({ name, records }: ProviderSetupBlueprint): string {
  return [`; ${name}`, ...records.map(zoneLine)].join("\n");
}
