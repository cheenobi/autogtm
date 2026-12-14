// spec/engine/index.md, "Story: Attribute replies and honor opt-outs"
// spec/engine/index.md, "Count an owner export only on the confirmed conversation"
import { Schema as S } from "effect";
import { humanReply, inboxContinuation, inboxContradiction, inboxDecision, inboxReady, inboxRepair } from "../gen/engine.ts";
import { identity } from "./authority.ts";
import { block, canonical, counted, day, inboundDisposition, isSuppressed, ownsSender, receive, targetFor } from "./contacts.ts";
import type { Workspace } from "./engine.ts";
import { fingerprint, requireThat } from "./ledger.ts";
import { amount, id, inboxCredit, inboxWithdrawal, label, text, type Action, type Tables } from "./records.ts";

const hash = S.String.check(S.isPattern(/^[a-f0-9]{64}$/u));
const opt = S.optionalKey;
const token = label.check(S.isPattern(/^[^\s\p{Cs}]+$/u));
const selection = S.Struct({
  productId:id, actionId:id, channel:id, campaign:id, accountHash:hash, fingerprint:hash, receiptHash:S.NullOr(hash),
});
const event = S.Struct({
  messageId:token, inReplyTo:opt(token), receivedAt:amount, automatic:S.Boolean, subject:opt(label),
  body:text.check(S.isMaxLength(5000), S.isPattern(/^[^\p{Cs}]+$/u)),
});
const batch = S.Struct({
  op:S.Literal("import"), source:S.Literal("owner-export"), permitted:S.Literal(true), simulated:S.Boolean, selection,
  from:label, to:label, threadId:opt(token), sentAt:opt(amount), observedAt:amount,
  events:S.Array(event).check(S.isBetweenLength(1, 25)), proof:hash, preview:opt(hash),
  reviewer:opt(id.check(S.isPattern(/^[a-z][a-z0-9-]{1,63}$/u))),
});
const decode = S.decodeUnknownOption(S.Union([
  S.Struct({ op:opt(S.Literal("targets")), offset:opt(amount), limit:opt(S.Int.check(S.isBetween({minimum:1,maximum:25}))) }),
  batch,
]), { onExcessProperty:"error" });

const entry = S.Struct({
  id, scope:hash, root:hash, thread:hash, binding:hash, digest:hash, proof:hash, reviewerHash:hash,
  receivedAt:amount, parent:opt(id), matched:S.Boolean, disputed:opt(S.Boolean), uncredited:opt(S.Boolean), content:opt(hash),
});
const claim = S.Union([hash, S.Struct({ commitment:hash, evidence:hash, reviewerHash:hash })]);
type Entry = typeof entry.Type;
function records(w:Workspace, product:string) {
  return {
    messages:w.store.collection(product,"inbox-message",entry),
    claims:w.store.collection("workspace","inbox-proof",claim),
  };
}
type Records = ReturnType<typeof records>;

function nativeMail(tables:Tables, row:Action) {
  const mail = tables.mail.find(row.packet.id);
  return !!mail && (mail.fingerprint !== row.fingerprint || !!mail.threadId || !!mail.draftId || !!mail.draftMessageId);
}

function target(tables:Tables, productId:string, row:Action, simulated:boolean) {
  const { packet, reservedAt, verifiedAt, receipt } = row;
  const { contactId, channel, campaign, accountHash } = packet;
  if (!contactId || (packet.kind !== "message" && packet.kind !== "reply") || packet.community || packet.provider ||
    packet.productId !== productId || row.erased || row.flight || row.providerSubmittedAt !== undefined || row.pendingReceipt ||
    !counted(row) || !row.reviewedBy || row.state.attempts !== 1 || reservedAt === undefined ||
    row.fingerprint !== fingerprint(packet) || nativeMail(tables,row)) return;
  const account = tables.accounts.find(packet.accountId);
  const contact = tables.contacts.find(contactId);
  if (!contact || !account || account.productId !== productId || account.channel !== channel || account.sender !== packet.sender ||
    accountHash !== identity(account) || !ownsSender(tables,account) || targetFor(contact,channel) !== packet.target) return;
  const manual = row.confirmation === "operator" || (simulated && row.confirmation === "emulator");
  if (row.confirmation && !manual) return;
  const ready = inboxReady(row.state.phase, manual, !!receipt && S.is(token)(receipt), verifiedAt !== undefined);
  const selection = { productId, actionId:packet.id, channel, campaign, accountHash, fingerprint:row.fingerprint,
    receiptHash:receipt ? fingerprint(receipt) : null };
  const root = packet.kind === "message" ? row : packet.parent && tables.actions.find(packet.parent);
  if (!root || root.packet.kind !== "message" || root.erased || root.packet.campaign !== campaign ||
    root.packet.contactId !== contactId || root.packet.accountHash !== accountHash || root.packet.target !== packet.target ||
    root.packet.productId !== productId || root.fingerprint !== fingerprint(root.packet) || nativeMail(tables,root) ||
    (root !== row && (root.state.phase !== "Confirmed" || !(root.confirmation === "operator" ||
      (simulated && root.confirmation === "emulator"))))) return;
  return { row, root, contact, card:{ selection, reservedAt, verifiedAt:verifiedAt ?? null, safetyOnly:!ready } };
}
type Target = NonNullable<ReturnType<typeof target>>;

function plan(tables:Tables, db:Records, selected:Target, input:typeof batch.Type, now:number) {
  const { row, root, contact, card } = selected;
  const { channel, sender, target:recipient } = row.packet;
  const { from, to, threadId, sentAt, observedAt, events, proof } = input;
  const owner = canonical(channel,sender);
  const author = canonical(channel,from);
  requireThat(to === sender && author !== owner && author === canonical(channel,recipient),
    "Check the original sender, recipient and direction. Use stop for an independently verified opt-out");
  requireThat(observedAt <= now && events.every(item => item.receivedAt <= observedAt),
    "Use the actual observation time and event times in UTC milliseconds");
  requireThat(new Set(events.map(item => item.messageId)).size === events.length,
    "Use one record per message in each review. Record any opt-out immediately");
  const key = (value:string) => "owner-" + fingerprint([owner,value]);
  const thread = fingerprint([owner,threadId]);
  const binding = fingerprint([row.fingerprint,from,to,thread,sentAt]);
  const prior = db.messages.list();
  const transcript = prior.filter(item => item.root === root.fingerprint && (item.matched || (item.disputed && !item.uncredited)));
  const absent = fingerprint([owner,undefined]);
  const unthreaded = fingerprint([row.fingerprint,from,to,absent,sentAt]);
  const threadBound = !!threadId && transcript.every(item => item.thread === thread &&
    (item.scope !== row.fingerprint || item.binding === binding));
  const known = new Map<string,Entry>();
  const children = new Map<string,string[]>();
  function remember(item:Entry) {
    known.set(item.id,item);
    if (!item.parent) return;
    const links = children.get(item.parent) ?? [];
    links.push(item.id);
    children.set(item.parent,links);
  }
  for (const item of prior) remember(item);
  const held = new Set<string>();
  const writes:(()=>void)[] = [];
  const reviewerHash = fingerprint(input.reviewer ?? "");
  const summary = [];
  let withdrawn = 0;
  let blocked = isSuppressed(tables,contact.profiles);
  let latest = transcript.reduce((time,item) => Math.max(time,item.receivedAt),0);

  function withdraw(parent:string) {
    const pending = [parent];
    for (const id of pending) {
      if (held.has(id)) continue;
      const previous = known.get(id);
      if (!previous || previous.disputed) continue;
      if (previous.matched) withdrawn++;
      held.add(id);
      writes.push(() => {
        const reply = tables.replies.get(id);
        db.messages.put(id,{ ...previous, matched:false, disputed:true, uncredited:!previous.matched },now,"owner evidence disputed");
        tables.replies.put(id,{ ...reply, review:true, matched:false, human:false,
          nextStep:"Conflicting export. Verify the private thread." },now,reply.human ? inboxWithdrawal : "owner hold disputed");
      });
      for (const child of children.get(id) ?? []) pending.push(child);
    }
  }

  const ordered = events.map((item,index) => ({item,line:index+1})).sort((a,b) => a.item.receivedAt - b.item.receivedAt);
  while (ordered.length) {
    const next = ordered.findIndex(({item}) => item.receivedAt === ordered[0].item.receivedAt &&
      !ordered.some(other => other.item.receivedAt === item.receivedAt && other.item.messageId === item.inReplyTo));
    const [{ item, line }] = ordered.splice(Math.max(0,next),1);
    const { messageId, inReplyTo, receivedAt, body, subject, automatic } = item;
    const id = key(messageId);
    const existing = known.get(id);
    const digest = fingerprint([binding,item]);
    const message = { id, actionId:root.packet.id, from, body, ...(subject ? {subject} : {}) };
    const incoming = automatic ? { ...message, headers:{ "Auto-Submitted":"auto-replied" } } : message;
    const natural = inboundDisposition(channel,message);
    const { type, stopped } = automatic && !natural.stopped ? inboundDisposition(channel,incoming) : natural;
    const direct = !!inReplyTo && inReplyTo === row.receipt;
    const parent = !direct && inReplyTo ? known.get(key(inReplyTo)) : undefined;
    const linked = direct || !!(parent?.matched && !held.has(parent.id) && parent.binding === binding &&
      parent.receivedAt <= receivedAt);
    const timely = sentAt !== undefined && card.verifiedAt !== null && sentAt >= card.reservedAt &&
      sentAt <= card.verifiedAt && receivedAt >= sentAt && receivedAt >= latest;
    const saved = tables.replies.find(id);
    const content = fingerprint([root.fingerprint,id,automatic,subject,body]);
    const sameDelivery = existing?.scope === row.fingerprint;
    const sameRoot = existing?.root === root.fingerprint;
    const addedThread = !!existing && threadBound && existing.thread === absent && existing.binding === unthreaded &&
      existing.digest === fingerprint([unthreaded,item]);
    const unchanged = existing?.digest === digest || addedThread;
    const heldReply = existing && saved && !existing.matched && saved.origin === "owner-export" &&
      saved.actionId === root.packet.id && saved.simulated === input.simulated && saved.review && !saved.human &&
      saved.matched === false && saved.digest === existing.digest && saved.type === type && saved.receivedAt === receivedAt;
    const unsafe = messageId === row.receipt || type === "bounce" || (automatic && stopped);
    const evaluate = (conflict:boolean) => inboxDecision(!card.safetyOnly, from === recipient, threadBound && linked, timely,
      conflict || unsafe, stopped);
    const repaired = inboxRepair(!!heldReply && sameDelivery && sameRoot, unchanged, evaluate(false) === "match",
      humanReply(type) && !automatic, blocked || stopped, !!existing?.disputed || held.has(id));
    const conflict = !repaired && (!!existing || !!saved || messageId === row.receipt);
    const decision = evaluate(conflict);
    if (!repaired && unchanged) {
      summary.push({ line, decision:"duplicate", type });
      continue;
    }
    if (existing) {
      const changed = existing.content ? existing.content !== content : saved?.digest !== fingerprint(incoming);
      if (!repaired && inboxContradiction(sameDelivery,sameRoot,changed,stopped)) withdraw(id);
    }
    if (stopped) blocked = true;
    if (decision === "suppress") writes.push(() => block(tables,contact.profiles,now,type));
    if (!conflict && (decision !== "review" || !card.safetyOnly)) {
      const accepted = decision === "match";
      const record:Entry = { id, scope:row.fingerprint, root:root.fingerprint, thread, binding, digest, proof, content,
        reviewerHash, receivedAt, matched:accepted, ...(parent && accepted ? { parent:parent.id } : {}) };
      remember(record);
      if (accepted) latest = receivedAt;
      writes.push(() => {
        db.messages.put(id,record,now,"reviewed owner message");
        if (repaired && saved) tables.replies.put(id,{ ...saved, at:now, digest:fingerprint(incoming), review:false,
          matched:true, human:true, nextStep:"Review the recovered owner reply before following up" },now,inboxCredit);
        else if (accepted) receive(tables,incoming,now,"owner-export",receivedAt);
        else tables.replies.put(id,{ id, actionId:root.packet.id, origin:"owner-export", simulated:input.simulated,
          receivedAt, at:now, digest, type, matched:false, human:false, review:true,
          nextStep:stopped ? "Keep the sender suppressed." : "Verify the private thread. No response credit." },
        now,"owner message held");
      });
    }
    const reason = repaired ? "recovered-reply" : conflict ? "message-id-conflict" : card.safetyOnly ? "delivery-unresolved" :
      from !== recipient ? "alias-only" : !threadBound ? "thread-missing-or-changed" :
      !linked ? "missing-parent" : !timely ? "chronology" : type === "bounce" ? "unverified-bounce" :
      automatic && stopped ? "automated-safety-signal" : "bound-reply";
    summary.push({ line, decision, reason, type, suppressed:stopped, conflict });
  }
  return { summary:{ events:summary, withdrawn }, commit:() => { for (const write of writes) write(); } };
}

export function inboxImport(w:Workspace, productId:string, value:unknown) {
  requireThat(w.store.db.isTransaction, "Use inbox-import from the workspace");
  const parsed = decode(value);
  requireThat(parsed._tag === "Some", "Use one permitted private owner export with one original sender and recipient");
  const input = parsed.value;
  const now = w.now();
  const tables = w.tables(productId);
  const db = records(w,productId);
  const base = { source:"owner-export", simulated:w.simulated, providerVerified:false, outbound:false };
  if (input.op !== "import") {
    const { offset = 0, limit = 25 } = input;
    const cards = tables.actions.list().flatMap(row => {
      const selected = target(tables,productId,row,w.simulated);
      return selected ? [selected.card] : [];
    });
    return { ...base, total:cards.length, items:cards.slice(offset,offset+limit) };
  }
  const { preview:expected, reviewer, ...request } = input;
  const { selection, proof } = request;
  const row = tables.actions.find(selection.actionId);
  const selected = row && target(tables,productId,row,w.simulated);
  requireThat(selected && w.simulated === input.simulated && fingerprint(selected.card.selection) === fingerprint(selection),
    "Choose one exact manual delivery in this workspace. Use mail-poll for connected Gmail");
  requireThat(!!expected === !!reviewer && ![selection.fingerprint,selection.receiptHash,selection.accountHash].includes(proof),
    "Review independent export evidence and provide the exact preview and reviewer together");
  const key = fingerprint(["owner-export",proof]);
  const prior = db.claims.find(key);
  const commitment = fingerprint([productId,input]);
  const scope = { ...base, ...selected.card };
  const evidence = fingerprint([productId,{ ...request, selection:{ ...selection, receiptHash:null } }]);
  if (prior) {
    const pending = typeof prior === "string" ? undefined : prior;
    if (expected && (pending?.commitment ?? prior) === commitment) return { ...scope, committed:true, replay:true };
    requireThat(inboxContinuation(!!pending, !selected.card.safetyOnly && !!selection.receiptHash,
      pending?.evidence === evidence, !reviewer || pending?.reviewerHash === fingerprint(reviewer),
      request.events.some(item => item.inReplyTo === selected.row.receipt)), "This proof already belongs to another review");
  }
  const preview = fingerprint([productId,request,w.store.verify().head,Math.floor(now / day)]);
  requireThat(!expected || expected === preview, "Export, selection or ledger changed. Refresh the preview");
  const { summary, commit } = plan(tables,db,selected,input,now);
  if (!expected) return { ...scope, summary, preview, committed:false };
  commit();
  const pending = selected.card.safetyOnly && selection.receiptHash === null &&
    ["Reserved","Uncertain"].includes(selected.row.state.phase);
  db.claims.put(key,pending ? { commitment, evidence, reviewerHash:fingerprint(reviewer) } : commitment,now,"private inbox review");
  w.purge(now);
  return { ...scope, summary, committed:true, replay:false };
}

export function forgetInbox(w:Workspace, productId:string, related:readonly Action[], at:number) {
  const { messages } = records(w,productId);
  const tables = w.tables(productId);
  const scopes = new Set(related.map(row => row.fingerprint));
  for (const item of messages.list()) {
    if (!scopes.has(item.scope)) continue;
    const reply = { ...tables.replies.get(item.id), digest:fingerprint(["withheld",item.id]), nextStep:"Withheld" };
    delete reply.receivedAt;
    tables.replies.put(item.id,reply,at,"erased inbox evidence");
    messages.erase(item.id,at);
  }
}
