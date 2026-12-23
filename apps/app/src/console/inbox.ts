// spec/app/index.md, "Story: Approve messages and answer replies"
import { inboxList, replyWaits } from "../../gen/app.ts";
import type { InboxTab } from "./route.ts";
import type { Comment, Draft, Message, PipelineView } from "./view.ts";

type Waiting = Pick<PipelineView, "messages" | "followups" | "inbox">;
interface Base { readonly id: string; readonly project: string; readonly title: string; readonly line: string; readonly channel: string; readonly at: number }
export interface ReplyItem extends Base { readonly kind: "reply"; readonly message: Message }
export interface CommentItem extends Base { readonly kind: "comment"; readonly comment: Comment }
export interface DraftItem extends Base { readonly kind: "draft"; readonly draft: Draft }
export interface ReceiptItem extends Base { readonly kind: "receipt" }
export type InboxItem = ReplyItem | CommentItem | DraftItem | ReceiptItem;

// spec/app/index.md, "A next step takes a reply off the list"
export function waitingReplies({ messages, followups, inbox }: Waiting): Message[] {
  const steps = new Map(followups.map(row => [row.contactId, row.at ?? 0]));
  const newest = new Map<string, Message>();
  for (const { actionId, accountId = null, contactId = null, channel = null, type, at, next } of inbox.threads) {
    newest.set(actionId, { id: actionId, actionId, accountId, contactId, channel, type, at, next, text: "", answered: false });
  }
  for (const message of messages) {
    if (message.answered) continue;
    const known = newest.get(message.actionId ?? message.id);
    if (!known || message.at >= known.at) newest.set(message.actionId ?? message.id, message);
  }
  return [...newest.values()].filter(row => replyWaits(row.answered, row.at, steps.get(row.contactId ?? "") ?? 0))
    .sort((a, b) => b.at - a.at);
}

const openComment = new Set(["pending_approval"]);
const firstLine = (text: string) => text.split("\n").find(line => line.trim())?.trim() ?? "";
const place = ({ draft }: DraftItem) => draft.reason.startsWith("Check whether") ? 0 : draft.state === "held" ? 2 : 1;

export function inboxItems(tab: InboxTab, view: PipelineView, comments: readonly Comment[]): InboxItem[] {
  const project = view.productId;
  const people = new Map(view.people.map(row => [row.contactId, row]));
  const who = (contactId: string | null, other: string) => contactId ? people.get(contactId)?.name ?? contactId : other;
  if (tab === "reply") {
    return [
      ...waitingReplies(view).map((message): InboxItem => ({
        kind: "reply", id: message.id, project, message, title: who(message.contactId, "Unknown sender"), channel: message.channel ?? "email",
        line: firstLine(message.text) || message.next, at: message.at,
      })),
      ...comments.filter(row => openComment.has(row.status)).map((comment): InboxItem => ({
        kind: "comment", id: comment.id, project, comment, title: who(comment.contactId, "Public comment"), channel: comment.platform,
        line: firstLine(comment.redactedSnippet), at: comment.observedAt,
      })),
    ];
  }
  const drafts = view.drafts.filter(row => inboxList(row.state) === tab).map((draft): DraftItem => ({
    kind: "draft", id: draft.actionId, project, draft, title: who(draft.contactId, draft.campaign || "Post"), channel: draft.channel,
    line: draft.state === "held" ? draft.reason : draft.subject ?? firstLine(draft.body), at: draft.createdAt,
  })).sort((a, b) => place(a) - place(b));
  const listed = new Set(view.drafts.map(row => row.actionId));
  const receipts = tab === "click" ? view.inbox.receipts.filter(row => !listed.has(row.actionId)) : [];
  return [
    ...receipts.map((row): InboxItem => ({
      kind: "receipt", id: row.actionId, project, title: row.accountId, channel: row.channel, at: view.asOf,
      line: "Check whether this went out, then report what happened.",
    })),
    ...drafts,
  ];
}
