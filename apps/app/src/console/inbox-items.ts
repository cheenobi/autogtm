import { accountFor } from "./accounts.ts";
import { type Desk, type Tone } from "./desk.ts";
import { formatChannelName, formatDay, when } from "./format.ts";
import { buildPipelineRows } from "./people-rows.ts";
import { collectPosts, copyHold, type CopyHold, type PostSources, sourceHold, splitPostAndFirstReply } from "./posts.ts";
import {
  type AccountSummary,
  type CreativeAsset,
  type DraftAction,
  type GojiberryApprovalItem,
  type GojiberryCuaAction,
  type MetaTriageItem,
  type PortfolioRow,
  type ProductDetail,
  type ProspectFollowup,
  type ProspectingView,
  type ProspectSocialItem,
  type ProspectThread,
} from "./types.ts";

type InboxGroup = "check" | "reply" | "approve" | "follow" | "later" | "done";
export const GROUPS: ReadonlyArray<{ group: InboxGroup; title: string }> = [
  { group: "check", title: "Check first" },
  { group: "reply", title: "Reply" },
  { group: "approve", title: "Approve" },
  { group: "follow", title: "Follow first" },
  { group: "later", title: "Later" },
];

interface Told { tone: Tone; text: string }
export type InboxAct =
  | { kind: "none" }
  | { kind: "draft"; draft: DraftAction }
  | { kind: "queue"; entry: GojiberryApprovalItem }
  | { kind: "triage"; triage: MetaTriageItem; accounts: AccountSummary[] }
  | { kind: "social"; social: ProspectSocialItem }
  | { kind: "person"; contactId: string | null; followup: ProspectFollowup | null; next: string; finish: "Answered" | "Mark done" };

export interface InboxItem {
  id: string;
  group: InboxGroup;
  at: number;
  who: string;
  line: string;
  channel: string;
  word: Told | null;
  title: string;
  meta: string;
  why: string | null;
  incoming: string | null;
  body: string;
  firstReply: string | null;
  hold: Told | null;
  notes: string[];
  signedOut: string | null;
  links: ReadonlyArray<{ label: string; href: string }>;
  copies: ReadonlyArray<{ label: string; value: string }>;
  asset: CreativeAsset | null;
  screenshot: string | null;
  outcome: string | null;
  act: InboxAct;
  details: ReadonlyArray<readonly [string, string]>;
}

export type InboxSource = Pick<Desk, "detail" | "snapshot" | "prospects">;
type Draftable = Pick<InboxItem, "id" | "group" | "at" | "who" | "channel"> & Partial<InboxItem>;

function entry(given: Draftable): InboxItem {
  return {
    line: "", word: null, title: given.who, meta: "", why: null, incoming: null, body: "", firstReply: null,
    hold: null, notes: [], signedOut: null, links: [], copies: [], asset: null, screenshot: null, outcome: null,
    act: { kind: "none" }, details: [], ...given,
  };
}

function facts(rows: Record<string, string | null | undefined>): Array<readonly [string, string]> {
  return Object.entries(rows).flatMap(([label, value]) => value ? [[label, value] as const] : []);
}

const REASONS: Readonly<Record<string, string>> = {
  "Copy needs revision before release": "The copy needs work",
  "Rights or synthetic disclosure verification pending": "Rights or AI disclosure is missing",
  "Creative pacing or caption check failed": "The pacing or captions are off",
  "Hold pending audience and channel timing": "Wrong time or audience",
  "Superseded by newer cut": "A newer version replaces it",
};
export const REJECT_REASONS = Object.entries(REASONS).map(([reason, label]) => ({ reason, label }));

const EMAIL = new Set(["gmail", "apollo", "instantly", "sales"]);
export function channelWord(raw: string): string {
  const key = raw.trim().toLowerCase();
  if (EMAIL.has(key)) return "Email";
  if (key === "video-upload") return "Video";
  const word = formatChannelName(raw);
  return word === "iMessage" ? word : word.charAt(0).toUpperCase() + word.slice(1);
}

function via(channel: string): string {
  const word = channelWord(channel);
  return word === "Email" ? "by email" : word === "iMessage" ? "by iMessage" : `on ${word}`;
}

function sentence(...parts: Array<string | null | false | undefined>): string {
  const text = parts.filter(Boolean).join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const oneLine = (text: string) => text.replace(/\s+/gu, " ").trim().slice(0, 160);

interface Person { name: string; company: string; about: string; why: string | null }
type Book = (...keys: Array<string | null | undefined>) => Person | null;

function addressBook({ snapshot, prospects, detail }: InboxSource): Book {
  const rows = snapshot ? buildPipelineRows(snapshot, Date.parse(detail.asOf)) : [];
  const view = prospects?.view;
  return (...given) => {
    const keys = new Set(given.filter((key) => typeof key === "string" && key !== ""));
    const row = rows.find((person) => [person.contactId, person.email, person.linkedin, person.xHandle].some((key) => key && keys.has(key)));
    const known = view?.people.find((person) => keys.has(person.contactId) || person.contactId === row?.contactId);
    const domain = view?.buyers.find((buyer) => buyer.contactId === known?.contactId)?.domain;
    const signal = view?.signals.find((entry) => entry.current && entry.domain === domain);
    if (!row && !known) return null;
    const company = row?.company ?? known?.company ?? "";
    return {
      name: row?.name ?? known?.name ?? "",
      company,
      about: sentence(row?.role ?? known?.title, company),
      why: row?.why ?? signal?.evidence ?? null,
    };
  };
}

const named = (person: Person) => person.company ? `${person.name} (${person.company})` : person.name;

function signOff(texts: ReadonlyArray<string | null | undefined>): string {
  const text = texts.filter(Boolean).join("\n");
  const waiting = /Depends on:\s*([^\n]+)/iu.exec(text)?.[1] ?? /\[(?:OWNER|ENG|LEGAL|IR|PR|SALES):[^\]]+\]/iu.exec(text)?.[0];
  const left = waiting?.replace(/\[(?:[a-z]+:)?\s*([^\]]*)\]/giu, "$1").replace(/\.+$/u, "").trim();
  return left ? `Needs sign-off: ${left}.` : "Needs sign-off.";
}

const CHECKS: Readonly<Record<string, string>> = { VideoScript: "script", VideoVoiceRender: "voice", VideoQa: "final check" };
function videoHold(asset: CreativeAsset | null | undefined): string {
  if (asset && !asset.streamAvailable) return "The video file is not on this Mac.";
  const left = asset?.gates.filter((gate) => !gate.passed).map((gate) => CHECKS[gate.stage]) ?? [];
  return left.length ? `Check the video first: ${left.join(", ")}.` : "The video has not been checked.";
}

function holding(hold: CopyHold | null, texts: ReadonlyArray<string | null | undefined>, asset?: CreativeAsset | null): Pick<InboxItem, "hold" | "word"> {
  if (!hold) return { hold: null, word: null };
  const text = hold === "review" ? signOff(texts) : hold === "video" ? videoHold(asset) : "The copy changed after review.";
  return { hold: { tone: "warn", text }, word: { tone: "warn", text: hold === "review" ? "Needs sign-off" : "On hold" } };
}

const CONFLICT: Pick<InboxItem, "hold" | "word"> = {
  hold: { tone: "warn", text: "This matches more than one message." },
  word: { tone: "warn", text: "On hold" },
};

const MAX_VIDEO_BYTES = 16 * 1024 * 1024;
function videoFacts(asset: CreativeAsset | null | undefined) {
  if (!asset) return {};
  const file = (path: string | null | undefined) => path?.split(/[\\/]/u).at(-1);
  return {
    Video: asset.description,
    "Video ID": asset.id,
    Script: asset.gates.find((gate) => gate.stage === "VideoScript")?.evidence ?? asset.lintEvidence,
    Voice: asset.gates.find((gate) => gate.stage === "VideoVoiceRender")?.evidence,
    "Final check": asset.gates.find((gate) => gate.stage === "VideoQa")?.evidence ?? asset.qaEvidence,
    "Caption files": [file(asset.soundOffCaptionedPath), file(asset.srtPath)].filter(Boolean).join(", "),
    "Video fingerprint": asset.digest,
  };
}

function mediaNotes(asset: CreativeAsset | null | undefined): string[] {
  return asset?.fileBytes && asset.fileBytes > MAX_VIDEO_BYTES ? ["The video is over 16 MB, too large to post."] : [];
}

const NOT_SENT = "It was not sent";
function lastReceipt({ receipt, result, verifiedAt }: DraftAction): string | null {
  const told = (receipt ?? result)?.replace(/\.$/u, "");
  return [told && !/[0-9a-f]{32}/iu.test(told) && told, verifiedAt !== null && when(verifiedAt, true)].filter(Boolean).join(". ") || null;
}

function draftOutcome(draft: DraftAction): Pick<InboxItem, "group" | "word" | "hold" | "outcome"> {
  switch (draft.phase) {
    case "Draft": return { group: "approve", word: null, hold: null, outcome: null };
    case "Approved": return { group: "done", word: null, hold: null, outcome: sentence(`Approved by ${draft.reviewedBy ?? "a reviewer"}`) };
    case "Confirmed": return { group: "done", word: { tone: "ok", text: "Sent" }, hold: null, outcome: "Sent" };
    case "Cancelled": {
      if (draft.result === NOT_SENT) return { group: "done", word: { tone: "neutral", text: "Not sent" }, hold: null, outcome: "Not sent" };
      const why = draft.result && (REASONS[draft.result] ?? draft.result);
      return { group: "done", word: { tone: "neutral", text: "Rejected" }, hold: null, outcome: why ? `Rejected. ${why}` : "Rejected" };
    }
    case "Reserved":
    case "Uncertain": return {
      group: "check", word: { tone: "warn", text: "May have sent" }, outcome: lastReceipt(draft),
      hold: { tone: "warn", text: "Check the receipt. Do not send it again." },
    };
  }
}

function draftItem(draft: DraftAction, detail: ProductDetail, book: Book, inbound: MetaTriageItem | undefined, stale: boolean): InboxItem {
  const { packet } = draft;
  const person = book(packet.contactId, packet.target);
  const personal = Boolean(person) || packet.kind === "message" || packet.kind === "reply";
  const asset = detail.assets.find((file) => file.id === packet.asset) ?? null;
  const video = asset?.format.startsWith("video/") ? asset : null;
  const who = person?.name ?? (personal ? packet.target : packet.subject ?? `Post ${via(packet.channel)}`);
  const media = Boolean(packet.asset ?? packet.videoUrl ?? packet.imageUrl);
  const state = draftOutcome(draft);
  const texts = [packet.subject, packet.body];
  const conflict = packet.asset !== null && (!asset || (packet.assetHash !== null && packet.assetHash !== asset.digest));
  const held = holding(copyHold({ texts, asset: video ?? undefined, changed: stale }), texts, video);
  const open = draft.phase === "Draft";
  const planned = packet.dueAt !== null && (open || draft.phase === "Approved");
  return entry({
    id: `draft:${draft.id}`, at: draft.created, who, channel: packet.channel,
    line: oneLine(personal && packet.subject ? packet.subject : packet.body),
    title: packet.subject ?? (personal ? `Message to ${who}` : who),
    meta: sentence(personal && `to ${person ? named(person) : packet.target}`, `from ${packet.sender} ${via(packet.channel)}`,
      planned && `goes out ${when(packet.dueAt, true)}`, packet.synthetic && "made with AI"),
    why: person?.why ?? null,
    incoming: inbound ? theirWords(inbound) : null,
    body: packet.body,
    notes: open ? [
      ...(media && !packet.rights ? ["No usage rights on record."] : []),
      ...mediaNotes(video),
    ] : [],
    asset: video,
    act: open || draft.phase === "Approved" || draft.phase === "Uncertain" ? { kind: "draft", draft } : { kind: "none" },
    details: facts({
      Campaign: packet.campaign,
      "Goes out": packet.dueAt && !planned ? when(packet.dueAt, true) : null,
      Rights: packet.rights,
      "Review note": packet.review,
      "Channel rule": draft.channelRule,
      Visibility: packet.privacy,
      "Do not claim": detail.exclusions.join(", "),
      Source: packet.source,
      ...videoFacts(video),
      Receipt: draft.receipt ?? (draft.phase === "Uncertain" ? draft.result : null),
      Sending: draft.execution ? `${draft.execution.method}, ${draft.execution.proof}` : null,
      Written: when(draft.created, true),
      Checked: draft.verifiedAt ? when(draft.verifiedAt, true) : null,
      "Message ID": draft.id,
      "Account ID": packet.accountId,
      Fingerprint: draft.fingerprint,
    }),
    ...state,
    ...(open ? conflict ? {
      hold: { tone: "warn", text: "The video does not match its record." }, word: CONFLICT.word,
    } : held : {}),
  });
}

function sender(desk: InboxSource, channel: string, hint: string): { from: string | null; signedOut: string | null } {
  const account = accountFor(desk.snapshot?.accountRoster ?? [], channel, hint);
  if (account) return { from: account.handleOrEmail, signedOut: account.loginStatus === "needs_login" ? account.handleOrEmail : null };
  const own = desk.detail.accounts.find((row) => channelWord(row.channel) === channelWord(channel));
  return { from: own?.sender ?? null, signedOut: null };
}

const HEADER = /^(?:Target|Subject|Claims|Route|Depends on|Needs IR\/Legal Review)\s*:/iu;
function readPost(title: string, raw: string, explicitReply?: string | null) {
  const lines = raw.split(/\r?\n/u);
  const start = lines.findIndex((line) => line.trim() !== "" && !HEADER.test(line.trim()));
  const head = start < 0 ? lines : lines.slice(0, start);
  const value = (name: string) => head.map((line) => new RegExp(`^${name}:\\s*(.+)$`, "iu").exec(line.trim())?.[1]).find(Boolean);
  const tidy = (text: string) => splitPostAndFirstReply(text.replace(/\[(?:NEEDS IR REVIEW|OWNER|ENG|LEGAL|IR|PR|SALES|TODO|TBD)(?::[^\]]*)?\]/giu, "")).mainPost
    .replace(/\s*\(Copy\s+[A-C](?:\/[A-C])?\)/giu, "");
  const to = value("Target")?.split("·")[0]?.replace(/\s*\(simulated\)\s*$/iu, "").trim();
  return {
    to: to ?? null,
    title: tidy(value("Subject") ?? title),
    ...splitPostAndFirstReply(start < 0 ? "" : lines.slice(start).join("\n"), explicitReply),
  };
}

const STATUS_GROUP = { pending: "approve", approved: "done", skipped: "done" } as const;
const decided = (status: GojiberryApprovalItem["status"], by: string | null | undefined): Pick<InboxItem, "word" | "outcome"> =>
  status === "pending" ? { word: null, outcome: null }
    : status === "approved" ? { word: null, outcome: by ? `Approved by ${by}` : "Approved" }
      : { word: { tone: "neutral", text: "Rejected" }, outcome: by ? `Rejected by ${by}` : "Rejected" };

function postItem(desk: InboxSource, sources: PostSources, book: Book): InboxItem {
  const { id, asset, content, approval, action, ambiguous } = sources;
  const raw = content?.body ?? approval?.body ?? action?.exactCopy ?? approval?.preview ?? "";
  const read = readPost(content?.title ?? approval?.title ?? action?.subject ?? asset?.description ?? "Video", raw, asset?.firstReplyText);
  const channel = content?.channel ?? approval?.channel ?? action?.platform ?? "video-upload";
  const name = read.to?.replace(/\s*\([^)]*\)\s*$/u, "");
  const { from, signedOut } = sender(desk, channel, `${content?.persona ?? approval?.target ?? ""} ${read.title}`);
  const status = approval?.status ?? (content?.status === "approved" || content?.status === "skipped" ? content.status : undefined);
  const texts = [content?.title, content?.body, approval?.title, approval?.body, asset?.description, asset?.firstReplyText];
  const undisclosed = content?.aiDisclosed === false && (content.persona === "cami-ai" || content.persona === "astro-video");
  const waiting = status === "pending";
  const lone = !content && !approval && !action;
  return entry({
    id, channel, asset: asset ?? null,
    group: status ? STATUS_GROUP[status] : "done",
    at: content?.createdAt ?? approval?.createdAt ?? asset?.created ?? 0,
    who: name ?? read.title,
    line: oneLine(name ? read.title : read.mainPost),
    title: read.title,
    meta: lone ? "" : sentence(read.to && `to ${read.to}`, from ? `from ${from} ${via(channel)}` : via(channel)),
    why: name ? book(name)?.why ?? null : null,
    body: read.mainPost,
    firstReply: read.firstReply,
    signedOut: waiting ? signedOut : null,
    notes: waiting ? mediaNotes(asset) : [],
    copies: read.to || sourceHold(sources) || ambiguous ? [] : [
      ...(read.mainPost ? [{ label: "Copy post", value: read.mainPost }] : []),
      ...(read.firstReply ? [{ label: "Copy first reply", value: read.firstReply }] : []),
    ],
    act: approval && waiting ? { kind: "queue", entry: approval } : { kind: "none" },
    details: facts({
      "Full text": raw === read.mainPost ? null : raw,
      "Do not claim": desk.detail.exclusions.join(", "),
      ...videoFacts(asset),
      Written: when(content?.createdAt ?? approval?.createdAt ?? asset?.created ?? null, true),
      "Message ID": content?.id ?? approval?.id,
      Fingerprint: approval?.fingerprint ?? content?.contentFingerprint,
    }),
    ...(status ? decided(status, content?.reviewer) : { word: { tone: "neutral", text: lone ? "No post yet" : "On hold" }, outcome: lone ? "No post uses this video yet." : null }),
    ...(waiting ? holding(sourceHold(sources), texts, asset) : {}),
    ...(waiting && undisclosed && !sourceHold(sources) ? { hold: { tone: "warn", text: "Say that this was made with AI first." }, word: { tone: "warn", text: "On hold" } } : {}),
    ...(waiting && ambiguous ? CONFLICT : {}),
  });
}

function outreachItem(desk: InboxSource, item: GojiberryApprovalItem, book: Book): InboxItem {
  const person = book(item.target);
  const { from, signedOut } = sender(desk, item.channel, item.target);
  const body = item.body ?? item.preview;
  const waiting = item.status === "pending";
  return entry({
    id: `queue:${item.id}`, group: STATUS_GROUP[item.status], at: item.createdAt, channel: item.channel,
    who: person?.name ?? item.target, line: oneLine(item.title), title: item.title, body,
    meta: sentence(`to ${person ? named(person) : item.target}`, from ? `from ${from} ${via(item.channel)}` : via(item.channel)),
    why: person?.why ?? null,
    signedOut: waiting ? signedOut : null,
    act: waiting ? { kind: "queue", entry: item } : { kind: "none" },
    details: facts({
      "Do not claim": desk.detail.exclusions.join(", "), Written: when(item.createdAt, true),
      "Message ID": item.id, Fingerprint: item.fingerprint,
    }),
    ...decided(item.status, null),
    ...(waiting ? holding(copyHold({ texts: [item.title, body] }), [item.title, body]) : {}),
  });
}

function followItem(desk: InboxSource, item: GojiberryApprovalItem, book: Book): InboxItem {
  const warm = desk.snapshot?.warmTouches.find((touch) => touch.id === item.id);
  const wave = desk.snapshot?.waves.find((row) => row.companyDomain === warm?.companyDomain);
  const person = book(item.target, wave?.slots.find((slot) => slot.id === warm?.slotId)?.contactId);
  const name = person?.name ?? warm?.name ?? item.target;
  const like = warm?.touchKind === "like";
  const { from, signedOut } = sender(desk, item.channel, item.title);
  const waiting = item.status === "pending";
  return entry({
    id: `queue:${item.id}`, group: waiting ? "follow" : "done", at: item.createdAt, channel: item.channel,
    who: name, line: person?.company ? `${like ? "Like a post" : "Follow"}, ${person.company}` : like ? "Like a post" : "Follow",
    title: like ? `Like a recent post by ${name}` : `Follow ${name}`,
    meta: sentence(person?.about, from ? `from ${from} ${via(item.channel)}` : via(item.channel)),
    why: person?.why ?? null,
    body: waiting ? `The first email can go out ${String(wave?.warmDelayHours ?? 24)} hours later.` : "",
    links: item.target.startsWith("https://") ? [{ label: "Open profile", href: item.target }] : [],
    signedOut: waiting ? signedOut : null,
    act: waiting ? { kind: "queue", entry: item } : { kind: "none" },
    details: facts({ Profile: item.target, Written: when(item.createdAt, true), "Step ID": item.id, Fingerprint: item.fingerprint }),
    ...decided(item.status, warm?.reviewer),
    ...(item.rawStatus === "completed" ? { word: { tone: "ok", text: "Followed" }, outcome: "Followed" } : {}),
  });
}

const PAUSED: Readonly<Record<string, string>> = {
  paused_login: "Sign in to continue.",
  paused_captcha: "A captcha needs a person.",
  paused_dialog: "An unexpected window is open.",
  paused_payment: "It is asking for a payment.",
};

function agentState(action: GojiberryCuaAction): Partial<InboxItem> & Pick<InboxItem, "group"> {
  const { status, replyText } = action;
  if (status === "staged_ready_for_click") {
    return { group: "approve", word: { tone: "ok", text: "Ready to send" }, hold: { tone: "ok", text: `Press ${action.stopBeforeButton || "Send"} in Chrome to finish.` } };
  }
  if (status === "replied") return { group: "reply", word: null, hold: null, incoming: replyText };
  if (status === "completed_by_human") return { group: "done", word: { tone: "ok", text: "Sent" }, hold: null, outcome: action.reviewer ? `Sent by ${action.reviewer}` : "Sent" };
  if (status === "skipped") return { group: "done", word: { tone: "neutral", text: "Skipped" }, hold: null, outcome: "Skipped" };
  const stopped = status === "stopped" ? { word: "Asked to stop", text: "They asked to stop. Do not write again." }
    : status === "bounced" ? { word: "Bounced", text: "The address does not work. Do not retry it." }
      : { word: "Agent stopped", text: PAUSED[status] ?? "The agent stopped before finishing." };
  const closed = (status === "stopped" || status === "bounced") && action.companyDomain;
  return {
    group: closed ? "done" : "check", word: { tone: status.startsWith("paused_") ? "warn" : "danger", text: stopped.word },
    hold: { tone: "warn", text: stopped.text }, incoming: replyText, notes: action.notes ? [action.notes] : [],
  };
}

function withAgent(item: InboxItem, action: GojiberryCuaAction, changed: boolean): InboxItem {
  const state = agentState(action);
  const stale = changed && action.status === "staged_ready_for_click";
  return {
    ...item, act: { kind: "none" }, signedOut: null, copies: [], ...state, at: action.recordedAt ?? action.issuedAt,
    screenshot: action.screenshotUrl ?? null,
    details: [...item.details, ...facts({
      Notes: state.notes ? null : action.notes, Campaign: null, "Chrome profile": action.browserProfileId, Steps: action.skillPath,
      "Run ID": action.actionId, "Copy fingerprint": action.copySha256,
    })],
    ...(stale ? holding("changed", []) : {}),
  };
}

function agentItem(action: GojiberryCuaAction, desk: InboxSource, book: Book): InboxItem {
  const person = book(action.target);
  const follow = action.actionType === "warm_social_touch";
  const read = readPost(action.subject ?? `Message ${via(action.platform)}`, action.exactCopy);
  const personal = follow || action.actionType === "cold_email_draft" || Boolean(person);
  const { from } = sender(desk, action.platform, action.target);
  const who = person?.name ?? (personal ? action.target : read.title);
  const base = entry({
    id: `run:${action.actionId}`, group: "check", at: 0, channel: action.platform, who,
    line: follow ? "Follow" : oneLine(personal ? read.title : read.mainPost),
    title: follow ? `Follow ${who}` : read.title,
    meta: sentence(personal && !follow && `to ${person ? named(person) : action.target}`, from ? `from ${from} ${via(action.platform)}` : via(action.platform)),
    why: person?.why ?? null,
    body: follow ? "" : read.mainPost,
    firstReply: read.firstReply,
    links: follow && action.target.startsWith("https://") ? [{ label: "Open profile", href: action.target }] : [],
  });
  return withAgent(base, action, false);
}

interface Pipeline { items: InboxItem[]; replies: Map<string, GojiberryCuaAction> }
interface Match { target: string | null; title: string; body: string; follow: boolean }

function pairAgents(desk: InboxSource, items: InboxItem[], used: ReadonlySet<string>, book: Book): Pipeline {
  const replies = new Map<string, GojiberryCuaAction>();
  const result = [...items];
  const matchOf = ({ act }: InboxItem): Match | null => act.kind === "draft" && act.draft.phase !== "Uncertain"
    ? { target: act.draft.packet.target, title: act.draft.packet.subject ?? "", body: act.draft.packet.body, follow: false }
    : act.kind === "queue"
      ? { target: act.entry.kind === "content_item" ? null : act.entry.target, title: act.entry.title, body: act.entry.body ?? act.entry.preview, follow: act.entry.kind === "warm_touch" }
      : null;
  const matches = items.map((item) => ({ item, match: matchOf(item) }));
  const claimed = new Set<string>();
  for (const action of desk.snapshot?.cuaActions ?? []) {
    if (action.projectId !== desk.detail.productId || action.status === "issued" || used.has(action.actionId)) continue;
    const thread = action.status === "replied" && desk.prospects?.view.inbox.threads.find((row) =>
      row.contactId && desk.snapshot?.waves.some((wave) => wave.slots.some((slot) => slot.contactId === row.contactId &&
        (slot.email === action.target || slot.linkedin === action.target || slot.xHandle === action.target))));
    if (thread) {
      replies.set(thread.actionId, action);
      continue;
    }
    const same = matches.filter(({ item, match }) => match && channelWord(item.channel) === channelWord(action.platform) &&
      (match.target === null || match.target === action.target) &&
      (match.follow ? action.actionType === "warm_social_touch" : match.title === action.subject || match.body === action.exactCopy));
    const [only] = same;
    if (only && same.length === 1 && !claimed.has(only.item.id)) {
      claimed.add(only.item.id);
      const changed = !only.match?.follow && (only.match?.title !== action.subject || only.match.body !== action.exactCopy);
      result[items.indexOf(only.item)] = withAgent(only.item, action, changed);
      continue;
    }
    for (const { item } of same) {
      const at = items.indexOf(item);
      const current = result[at];
      if (current?.group !== "done") result[at] = { ...item, ...CONFLICT };
    }
    result.push({ ...agentItem(action, desk, book), ...(same.length ? CONFLICT : {}) });
  }
  return { items: result, replies };
}

function pipeline(desk: InboxSource, book: Book): Pipeline {
  const { detail, snapshot } = desk;
  const queued = new Map(snapshot?.approvalQueue.filter((item) => item.kind === "outreach_draft").map((item) => [item.id, item]));
  const inbound = new Map(triageOf(detail).flatMap((row) => row.actionId ? [[row.actionId, row] as const] : []));
  const drafts = detail.drafts.filter((draft) => !draft.erased);
  const items = drafts.map((draft) => {
    const twin = queued.get(draft.id);
    return draftItem(draft, detail, book, inbound.get(draft.id), Boolean(twin && twin.fingerprint !== draft.fingerprint));
  });
  const known = new Set(drafts.map((draft) => draft.id));
  const usedAssets = new Set(drafts.map((draft) => draft.packet.asset));
  const posts: PostSources[] = snapshot
    ? collectPosts(detail.assets, snapshot)
    : detail.assets.filter((asset) => asset.format.startsWith("video/")).map((asset) => ({ id: `asset:${asset.id}`, asset }));
  const used = new Set<string>();
  for (const sources of posts) {
    if (sources.asset && !sources.content && !sources.approval && !sources.action && usedAssets.has(sources.asset.id)) continue;
    const item = postItem(desk, sources, book);
    if (sources.action) used.add(sources.action.actionId);
    if (sources.action?.status === "issued" || !sources.action) items.push(item);
    else {
      const linked = withAgent(item, sources.action, sourceHold(sources) === "changed");
      const hold = sources.action.status === "staged_ready_for_click" && !sources.ambiguous ? sourceHold(sources) : null;
      items.push({ ...linked, ...(hold ? holding(hold, [sources.content?.title, sources.content?.body, sources.action.exactCopy], sources.asset) : {}), ...(sources.ambiguous ? CONFLICT : {}) });
    }
  }
  for (const item of snapshot?.approvalQueue ?? []) {
    if (item.kind === "warm_touch") items.push(followItem(desk, item, book));
    else if (item.kind === "outreach_draft" && !known.has(item.id)) items.push(outreachItem(desk, item, book));
  }
  return pairAgents(desk, items, used, book);
}

const CITIES: Readonly<Record<string, string>> = { nyc: "New York", sf: "San Francisco", la: "Los Angeles", chicago: "Chicago", miami: "Miami" };
const INBOUND: Readonly<Record<string, string>> = {
  mention: "Mention", dm: "Direct message", reply: "Reply", comment: "Comment", event_inquiry: "Event question",
};
const SAID: Readonly<Record<string, string>> = {
  positive: "Sounds interested", objection: "Has an objection", decline: "Not interested", delay: "Asked to wait", away: "Out of office",
  stop: "Asked to stop", report: "Reported a message", bounce: "Bounced", minor: "Under 18",
};

const triageOf = (detail: ProductDetail) => detail.metaCua?.productId === detail.productId ? detail.metaCua.triageItems : [];

function theirWords(item: MetaTriageItem): string | null {
  const words = item.redactedSnippet.replace(/\s*·\s*(?:hash\s.*|\[PII redacted[^\]]*\])\s*$/iu, "").trim();
  return /^Inbound \w+ \(\w+\) on /u.test(words) ? null : words || null;
}

function triageOutcome(item: MetaTriageItem): Pick<InboxItem, "group" | "word" | "outcome"> {
  const quiet = (text: string) => ({ tone: "neutral", text }) as const;
  switch (item.status) {
    case "pending_approval": return { group: item.draftFingerprint ? "reply" : "done", word: null, outcome: null };
    case "approved": return { group: "done", word: null, outcome: item.approvedBy ? `Approved by ${item.approvedBy}` : "Approved" };
    case "dismissed": return { group: "done", word: quiet("Rejected"), outcome: item.dismissedBy ? `Rejected by ${item.dismissedBy}` : "Rejected" };
    case "blocked_suppressed": return { group: "done", word: quiet("Asked to stop"), outcome: "Blocked. They asked to stop." };
    case "blocked_minor": return { group: "done", word: quiet("Under 18"), outcome: "Blocked. They are under 18." };
    case "no_reply_needed": return { group: "done", word: null, outcome: "No reply needed" };
  }
}

function triageNeed({ eventKind, contactId, threadUrl, platform }: MetaTriageItem, accounts: readonly AccountSummary[]): string | null {
  if (eventKind === "dm" && !contactId) return "Verify the contact before a direct message.";
  if (eventKind !== "dm" && !threadUrl) return "A public reply needs the original thread link.";
  return accounts.length ? null : `No ${channelWord(platform)} account can send this.`;
}

function triageItem(item: MetaTriageItem, detail: ProductDetail): InboxItem {
  const accounts = detail.accounts.filter((account) => !account.suspended &&
    (account.channel.toLowerCase() === item.platform.toLowerCase() || (item.platform === "partiful" && account.channel.toLowerCase() === "events")));
  const words = theirWords(item);
  const waiting = item.status === "pending_approval" && item.draftFingerprint !== null;
  const need = waiting ? triageNeed(item, accounts) : null;
  const who = `${INBOUND[item.eventKind] ?? "Message"} from ${CITIES[item.city] ?? item.city}`;
  return entry({
    id: `triage:${item.id}`, at: item.observedAt, who, channel: item.platform,
    line: oneLine(words ?? SAID[item.classification] ?? item.draftReply ?? ""),
    meta: sentence(SAID[item.classification], !need && waiting && accounts.length === 1 && `from ${accounts[0]?.sender ?? ""} ${via(item.platform)}`),
    incoming: words,
    body: item.draftReply ?? "",
    notes: [...(need ? [need] : []), ...(waiting && !words && !item.threadUrl ? ["Their message was not saved."] : [])],
    links: item.threadUrl?.startsWith("https://") ? [{ label: "Open the thread", href: item.threadUrl }] : [],
    copies: waiting ? [
      ...(item.handoffWebUrl ? [{ label: "Copy join link", value: item.handoffWebUrl }] : []),
      ...(item.handoffSmsUrl ? [{ label: "Copy text link", value: item.handoffSmsUrl }] : []),
    ] : [],
    act: waiting ? { kind: "triage", triage: item, accounts: need ? [] : accounts } : { kind: "none" },
    details: facts({
      Campaign: item.campaignId, Site: item.doorDomain, Seen: when(item.observedAt, true), "Queued message": item.actionId,
      "Message ID": item.id, Author: item.authorHash, "Message fingerprint": item.inboundTextHash, Fingerprint: item.draftFingerprint,
    }),
    ...triageOutcome(item),
  });
}

const SOCIAL: Readonly<Record<ProspectSocialItem["kind"], { title: (name: string) => string; line: string }>> = {
  follow: { title: (name) => `Follow ${name}`, line: "Follow" },
  connect: { title: (name) => `Connect with ${name}`, line: "Connect" },
  like: { title: (name) => `Like ${name}'s post`, line: "Like a post" },
  comment: { title: (name) => `Comment on ${name}'s post`, line: "Comment" },
};

function socialState({ status, kind, reviewer, held, holdReason }: ProspectSocialItem): Pick<InboxItem, "group" | "word" | "hold" | "outcome"> {
  const none = { hold: null, outcome: null, word: null };
  if (status === "pending") {
    return { ...none, group: "check", word: { tone: "warn", text: "May have sent" }, hold: { tone: "warn", text: "Check the receipt. Do not repeat it." } };
  }
  const hold = held ? { tone: "warn", text: `${holdReason ?? "On hold"}.`.replace(/\.+$/u, ".") } as const : null;
  if (status === "proposed") return { ...none, group: kind === "comment" ? "approve" : "follow", hold, word: held ? CONFLICT.word : null };
  const word = status === "reviewed" ? held ? CONFLICT.word : null
    : { tone: status === "skipped" ? "neutral" : "ok", text: status === "skipped" ? "Skipped" : "Done" } as const;
  return { group: "done", word, hold, outcome: `${status === "skipped" ? "Skipped" : status === "reviewed" ? "Reviewed" : "Done"}${reviewer ? ` by ${reviewer}` : ""}` };
}

function socialItem(item: ProspectSocialItem, detail: ProductDetail, book: Book): InboxItem {
  const person = book(item.contactId);
  const name = person?.name ?? item.contactId;
  const from = detail.accounts.find((account) => account.id === item.accountId)?.sender ?? item.profile;
  const { title, line } = SOCIAL[item.kind];
  return entry({
    id: `social:${item.key}`, at: item.observedAt, who: name, channel: item.channel,
    line: item.body ? oneLine(item.body) : line, title: title(name),
    meta: sentence(person?.about, `from ${from} ${via(item.channel)}`),
    why: item.reason,
    body: item.body ?? "",
    links: item.post ? [{ label: "Open the post", href: item.post }] : [],
    act: item.status === "proposed" || item.status === "reviewed" ? { kind: "social", social: item } : { kind: "none" },
    details: facts({
      Campaign: item.campaign, Seen: when(item.observedAt, true), Receipt: item.receipt, "Account ID": item.accountId, "Suggestion ID": item.key,
      Fingerprint: item.digest,
    }),
    ...socialState(item),
  });
}

function followupWord({ due, status }: ProspectFollowup, today: string): Told | null {
  if (status === "done") return null;
  return due < today ? { tone: "danger", text: "Overdue" } : due === today ? { tone: "warn", text: "Due today" } : { tone: "neutral", text: `Due ${formatDay(due)}` };
}

const followupGroup = ({ due, status }: ProspectFollowup, today: string) => status === "done" ? "done" : due > today ? "later" : "reply";

export const dayOf = (at: number, later = 0) => new Date(at + later * 86_400_000).toISOString().slice(0, 10);

function threadItem(thread: ProspectThread, view: ProspectingView, detail: ProductDetail, book: Book, reply: GojiberryCuaAction | undefined): InboxItem {
  const person = book(thread.contactId);
  const today = dayOf(view.asOf);
  const followup = view.followups.find((row) => row.contactId === thread.contactId && thread.at <= (row.at ?? 0)) ?? null;
  const group = followup ? followupGroup(followup, today) : "reply";
  const channel = thread.channel ?? "email";
  const mailbox = detail.accounts.find((account) => account.id === thread.accountId)?.sender ?? thread.accountId;
  return entry({
    id: `thread:${thread.actionId}:${String(thread.at)}`, group, channel,
    at: followup && group === "later" ? Date.parse(followup.due) : thread.at,
    who: person?.name ?? "Unknown sender",
    line: followup?.next ?? SAID[thread.type] ?? "Replied",
    word: followup && followupWord(followup, today),
    title: `${person?.name ?? "Someone"} replied`,
    meta: mailbox && !reply?.replyText
      ? [person?.about, `Their message is in ${mailbox}${channelWord(channel) === "Email" ? "" : ` ${via(channel)}`}`].filter(Boolean).join(". ")
      : sentence(person?.about, mailbox ? `to ${mailbox} ${via(channel)}` : via(channel)),
    incoming: reply?.replyText ?? null,
    act: { kind: "person", contactId: person ? thread.contactId ?? null : null, followup, next: followup?.next ?? thread.next, finish: "Answered" },
    details: facts({ Received: when(thread.at, true), "Message ID": thread.actionId, "Account ID": thread.accountId }),
  });
}

function followupItem(followup: ProspectFollowup, view: ProspectingView, book: Book): InboxItem {
  const today = dayOf(view.asOf);
  const person = book(followup.contactId);
  return entry({
    id: `person:${followup.contactId}`, group: followupGroup(followup, today),
    at: Date.parse(followup.due), channel: "", who: person?.name ?? followup.contactId, line: followup.next,
    word: followupWord(followup, today),
    title: `Follow up with ${person?.name ?? followup.contactId}`, meta: person?.about ?? "", why: person?.why ?? null,
    act: { kind: "person", contactId: followup.contactId, followup, next: followup.next, finish: "Mark done" },
    details: facts({ "Contact ID": followup.contactId }),
  });
}

function clickItems(desk: InboxSource, busy: ReadonlySet<string>, book: Book): InboxItem[] {
  return (desk.snapshot?.pixelAlerts ?? []).flatMap((alert) => {
    if (!alert.highIntentAlert || alert.hasHumanReply) return [];
    const slot = desk.snapshot?.waves.flatMap((wave) => wave.slots).find((row) => row.actionId === alert.actionId);
    if (slot?.contactId && busy.has(slot.contactId)) return [];
    const person = book(slot?.contactId, slot?.email);
    const who = person?.name ?? alert.contactName ?? alert.companyDomain ?? "Someone";
    const contact = desk.prospects?.view.people.find((row) => row.contactId === slot?.contactId);
    return [entry({
      id: `clicks:${alert.actionId}`, group: "reply", at: alert.lastGenuineAt ?? 0, channel: "email", who,
      line: `Clicked ${String(alert.genuineClicks)} times, no reply`,
      title: `${who} clicked ${String(alert.genuineClicks)} times`,
      meta: person?.about ?? sentence(alert.contactTitle, alert.companyDomain),
      why: person?.why ?? null,
      act: contact ? { kind: "person", contactId: contact.contactId, followup: null, next: "Write to them while they are looking", finish: "Mark done" } : { kind: "none" },
      details: facts({ "Last click": when(alert.lastGenuineAt, true), "Message ID": alert.actionId }),
    })];
  });
}

const MAILBOX: Readonly<Record<string, string>> = {
  unknown: "Nobody has read this inbox yet.", stale: "This inbox was last read more than a day ago.", failed: "The last inbox check failed.",
};
const SEVERITY = ["clear", "stale", "unknown", "review", "failed"];
const many = (count: number, one: string, more: string) => `${String(count)} ${count === 1 ? one : more}`;

function mailItems(view: ProspectingView, detail: ProductDetail): InboxItem[] {
  const boxes = new Map<string, { status: string; pending: number; safety: number; read: number | null }>();
  const rows = [
    ...view.nativeMail.gmail.map((row) => ({ ...row, safety: 0 })),
    ...view.instantly.map(({ accountId, status, pending, safety, lastReadAt }) => ({ accountId, status, pending, safety, lastReadAt })),
  ];
  for (const row of rows) {
    if (row.status === "clear") continue;
    const box = boxes.get(row.accountId);
    boxes.set(row.accountId, {
      status: !box || SEVERITY.indexOf(row.status) > SEVERITY.indexOf(box.status) ? row.status : box.status,
      pending: (box?.pending ?? 0) + row.pending, safety: (box?.safety ?? 0) + row.safety,
      read: Math.max(box?.read ?? 0, row.lastReadAt ?? 0) || null,
    });
  }
  const check = (id: string, who: string, text: string, at: number, details: InboxItem["details"]) => entry({
    id: `mail:${id}`, group: "check", at, channel: "email", who, line: text, title: "Read this inbox before sending", meta: who,
    word: { tone: "warn", text: "Inbox not checked" }, hold: { tone: "warn", text }, details,
  });
  const items = Array.from(boxes, ([accountId, box]) => {
    const waiting = [box.safety && many(box.safety, "possible opt-out", "possible opt-outs"), box.pending && many(box.pending, "reply needs a person", "replies need a person")]
      .filter(Boolean).join(", ");
    return check(accountId, detail.accounts.find((account) => account.id === accountId)?.sender ?? accountId,
      waiting ? `${waiting}.` : MAILBOX[box.status] ?? "This inbox needs a person.", box.read ?? 0,
      facts({ "Last read": when(box.read, true), "Account ID": accountId }));
  });
  const loose = Math.max(view.nativeMail.uncredited, view.inbox.review);
  if (loose > 0) {
    items.push({ ...check("unmatched", "Unmatched replies", `${many(loose, "reply does", "replies do")} not match anyone you wrote to.`, 0, []),
      title: "Find who replied", word: null, meta: "" });
  }
  return items;
}

function receiptItems(view: ProspectingView, detail: ProductDetail, known: ReadonlySet<string>): InboxItem[] {
  return view.inbox.receipts.filter((row) => !known.has(`draft:${row.actionId}`)).map((row) => {
    const from = detail.accounts.find((account) => account.id === row.accountId)?.sender ?? row.accountId;
    return entry({
      id: `receipt:${row.actionId}`, group: "check", at: 0, channel: row.channel, who: from, line: "One message may have been sent",
      title: "Did this message go out?", meta: sentence(`from ${from} ${via(row.channel)}`),
      hold: { tone: "warn", text: "Check the receipt. Do not send it again." },
      details: facts({ "Message ID": row.actionId, "Account ID": row.accountId }),
    });
  });
}

function rank({ hold }: InboxItem): number {
  return hold ? hold.tone === "ok" ? 0 : 2 : 1;
}

export function inboxItems(desk: InboxSource): InboxItem[] {
  const book = addressBook(desk);
  const { detail } = desk;
  const { items, replies } = pipeline(desk, book);
  const known = new Set(items.map((item) => item.id));
  items.push(...triageOf(detail).filter((row) => !row.actionId || !known.has(`draft:${row.actionId}`)).map((row) => triageItem(row, detail)));
  const talking = new Set<string>();
  if (desk.prospects) {
    const { view, social } = desk.prospects;
    items.push(...mailItems(view, detail), ...receiptItems(view, detail, known));
    for (const thread of view.inbox.threads) {
      if (thread.contactId) talking.add(thread.contactId);
      items.push(threadItem(thread, view, detail, book, replies.get(thread.actionId)));
    }
    for (const followup of view.followups) {
      if (!talking.has(followup.contactId)) items.push(followupItem(followup, view, book));
      talking.add(followup.contactId);
    }
    items.push(...social.map((item) => socialItem(item, detail, book)));
  }
  items.push(...clickItems(desk, talking, book));
  const order = (group: InboxGroup) => group === "done" ? GROUPS.length : GROUPS.findIndex((row) => row.group === group);
  return items.sort((a, b) => order(a.group) - order(b.group) || (a.group === "approve" ? rank(a) - rank(b) : 0) ||
    (a.group === "reply" || a.group === "later" ? a.at - b.at : b.at - a.at) || a.id.localeCompare(b.id));
}

export function isWaiting(item: InboxItem): boolean {
  return item.group !== "done" && item.group !== "later";
}

export function nextProject({ bootstrap, detail }: Desk): PortfolioRow | null {
  const open = bootstrap.lockdown?.locked ? [] : bootstrap.portfolio.rows.filter((row) => row.product !== detail.productId && !row.paused && !row.locked);
  return open.find((row) => row.safety > 0) ?? open.find((row) => row.receipts > 0) ?? open.find((row) => row.waiting > 0) ?? null;
}

export function canApprove(desk: Desk, item: InboxItem): boolean {
  if (desk.busy || desk.hold || item.hold) return false;
  if (item.act.kind === "queue") return desk.client.approveGojiberryItem !== undefined;
  return item.act.kind === "triage" || (item.act.kind === "draft" && item.act.draft.phase === "Draft");
}

export function approveItem(desk: Desk, item: InboxItem, chosen: string): Promise<boolean> {
  const { client, detail, reviewer } = desk;
  const { act } = item;
  if (!canApprove(desk, item)) return Promise.resolve(false);
  return desk.decide(`approve:${item.id}`, async () => {
    if (act.kind === "draft") return client.approveDraft(detail.productId, act.draft.id, act.draft.fingerprint, reviewer);
    if (act.kind === "queue" && client.approveGojiberryItem) {
      return client.approveGojiberryItem(detail.productId, act.entry.kind, act.entry.id, act.entry.fingerprint, reviewer);
    }
    if (act.kind !== "triage" || !act.triage.draftFingerprint) throw new Error("This cannot be approved here.");
    const account = act.accounts.find((row) => row.id === chosen) ?? act.accounts[0];
    return client.approveMetaTriage(detail.productId, act.triage.id, {
      draftFingerprint: act.triage.draftFingerprint, reviewer, createAction: Boolean(account), ...(account ? { accountId: account.id } : {}),
    });
  }, `Approved: ${item.who}`);
}

export function canReject({ busy, hold, client, prospects }: Desk, { act }: InboxItem): boolean {
  if (busy) return false;
  if (act.kind === "queue") return hold === null && client.skipGojiberryItem !== undefined;
  if (act.kind === "social") return hold === null && client.updateProspectSocial !== undefined && prospects?.view.observer === false;
  return act.kind === "draft" || act.kind === "triage";
}

export function rejectItem(desk: Desk, item: InboxItem, reason = "Dismissed by operator in local console", forever = false): Promise<boolean> {
  const { client, detail, reviewer } = desk;
  const { act } = item;
  if (!canReject(desk, item)) return Promise.resolve(false);
  if (act.kind === "social") return skipSuggestion(desk, act.social, item.who);
  return desk.decide(`reject:${item.id}`, async () => {
    if (act.kind === "draft") return client.rejectDraft(detail.productId, act.draft.id, act.draft.fingerprint, reviewer, reason);
    if (act.kind === "queue" && client.skipGojiberryItem) {
      return client.skipGojiberryItem(detail.productId, act.entry.kind, act.entry.id, act.entry.fingerprint, reviewer, reason);
    }
    if (act.kind !== "triage" || !act.triage.draftFingerprint) throw new Error("This cannot be rejected here.");
    return client.dismissMetaTriage(detail.productId, act.triage.id, {
      draftFingerprint: act.triage.draftFingerprint, reviewer, reason, suppressAuthor: forever,
    });
  }, `${reason === NOT_SENT ? "Not sent" : forever ? "Contact stopped" : act.kind === "draft" && act.draft.phase === "Approved" ? "Withdrawn" : "Rejected"}: ${item.who}`);
}

export function markNotSent(desk: Desk, item: InboxItem): Promise<boolean> {
  return rejectItem(desk, item, NOT_SENT);
}

async function skipSuggestion(desk: Desk, { key, digest }: ProspectSocialItem, who: string): Promise<boolean> {
  const saved = await desk.suggest({ op: "skip", key, digest, reviewer: desk.reviewer });
  if (saved) desk.say({ tone: "ok", text: `Skipped: ${who}` });
  return saved;
}

export function canPropose({ client, detail, prospects }: Desk): boolean {
  return Boolean(client.updateProspectSocial && prospects && !prospects.view.observer && prospects.view.people.length && socialAccounts(detail).length);
}

export function canFollowUp({ client, prospects }: Desk): boolean {
  return Boolean(client.updateProspecting && prospects && !prospects.view.observer);
}

type Plan = Pick<ProspectFollowup, "contactId" | "owner" | "due" | "next">;
export async function planFollowup(desk: Desk, plan: Plan): Promise<boolean> {
  const saved = await desk.prospect({ op: "followup", ...plan, status: "open" });
  if (saved && desk.prospects && plan.due > dayOf(desk.prospects.view.asOf)) desk.say({ tone: "ok", text: `Back on ${formatDay(plan.due)}` });
  return saved;
}

export async function finishFollowup(desk: Desk, { act, who }: InboxItem): Promise<void> {
  if (act.kind !== "person" || !act.contactId || !desk.prospects) return;
  const { owner, due } = act.followup ?? { owner: desk.reviewer, due: dayOf(desk.prospects.view.asOf) };
  const step = { op: "followup", contactId: act.contactId, owner, due, next: act.next } as const;
  const saved = act.followup?.status === "open" ? await desk.prospect({ ...step, status: "done" })
    : await desk.prospect({ ...step, status: "open" }, { ...step, status: "done" });
  if (saved) desk.say({ tone: "ok", text: `${act.finish === "Answered" ? "Answered" : "Done"}: ${who}` });
}

export function freeContacts(view: ProspectingView) {
  return view.people.filter((person) => !view.followups.some((row) => row.contactId === person.contactId));
}

const NETWORKS = new Set(["linkedin", "facebook", "x", "instagram", "tiktok"]);
export function socialAccounts({ accounts, channels }: ProductDetail): AccountSummary[] {
  return accounts.filter((account) => !account.suspended && !account.takeover && account.dailyCap > 0 && account.warmupDay > 0 &&
    channels.includes(account.channel) && NETWORKS.has(account.channel));
}
