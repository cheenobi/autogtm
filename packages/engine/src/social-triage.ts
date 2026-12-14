// spec/engine/index.md, "Story: Attribute responses and honor opt-outs"
// spec/engine/index.md, "Story: Publish reviewed social content and reconcile delivery"
import { createHash } from "node:crypto";
import { Schema as S } from "effect";
import { humanReply, suppress, triagePost, triageResolution, triageRevision, triageStatus } from "../gen/engine.ts";
import { maxPlatformReportRisk } from "../gen/engine__marketingPolicy.ts";
import { active, identity } from "./authority.ts";
import { classifyPublicComment } from "./community-read.ts";
import { block, day, isSuppressed, linkAliases, ownsSender } from "./contacts.ts";
import type { Workspace } from "./engine.ts";
import { fingerprint, requireThat } from "./ledger.ts";
import { amount, id, text, type Tables } from "./records.ts";

const hash = S.String.check(S.isPattern(/^[a-f0-9]{64}$/u));
const opt = S.optionalKey;
const channel = S.Literals(["x", "facebook", "tiktok", "threads", "linkedin", "pinterest", "bluesky", "mastodon"]);
const selection = S.Struct({ productId:id, channel, postId:id, campaign:id, fingerprint:hash, receiptHash:hash });
const paging = { offset:opt(amount), limit:opt(S.Int.check(S.isBetween({ minimum:1, maximum:25 }))) };
const review = { selection, proof:hash, preview:opt(hash), reviewer:opt(id.check(S.isPattern(/^[a-z][a-z0-9-]{1,63}$/))) };
const event = S.Struct({
  commentHash:hash, authorHash:hash, updatedAt:amount, unanswered:S.Boolean,
  text:text.check(S.isMaxLength(5000), S.isPattern(/^[^\p{Cs}]+$/u)),
});
const batch = S.Struct({
  ...review, op:S.Literal("import"), source:S.Literal("owner-export"), permitted:S.Literal(true), observedAt:amount,
  events:S.Array(event).check(S.isBetweenLength(1, 25)),
});
const item = { ...review, key:hash, digest:hash };
const decision = { ...item, op:S.Literal("resolve"), occurredAt:amount };
const decode = S.decodeUnknownOption(S.Union([
  S.Struct({ op:opt(S.Literal("targets")), ...paging }),
  S.Struct({ op:S.Literal("queue"), selection, ...paging, includeClosed:opt(S.Boolean) }),
  batch,
  S.Struct({ ...item, op:S.Literal("link"), contactId:id, verified:S.Literal(true) }),
  S.Struct({ ...item, op:S.Literal("erase") }),
  S.Struct({ ...decision, outcome:S.Literal("dismissed") }),
  S.Struct({ ...decision, outcome:S.Literal("responded"), replyToHash:hash, replyHash:hash }),
]), { onExcessProperty:"error" });

const resolution = S.Struct({
  outcome:S.Literals(["responded", "dismissed"]), digest:hash, proof:hash,
  occurredAt:amount, reviewedAt:amount, reviewerHash:hash, replyHash:opt(hash),
});
const observation = S.Struct({
  key:hash, digest:hash, scope:hash, actor:hash, proof:hash, position:amount,
  updatedAt:amount, observedAt:amount, revision:amount, unanswered:S.Boolean,
  kind:S.Literals(["positive","objection","decline","stop","bounce","delay","away","minor","report","neutral"]),
  conflict:opt(hash), resolution:opt(resolution),
});
const binding = S.Struct({ actor:hash, contact:hash, proof:hash, reviewerHash:hash });
type Entry = typeof observation.Type;
const route = (actor:string) => ({ "$triage":actor });
const contactKey = (product:string, contact:string) => fingerprint([product,contact]);
const reference = (value:string) => createHash("sha256").update(value).digest("hex");
const commentKey = (owner:string, comment:string) => fingerprint(["comment",owner,comment]);

function records(w:Workspace, product:string) {
  return {
    entries:w.store.collection(product,"triage-comment",observation),
    links:w.store.collection(product,"triage-link",binding),
    erased:w.store.collection(product,"triage-erased",amount),
    claims:w.store.collection("workspace","triage-claim",hash),
  };
}
type Records = ReturnType<typeof records>;

function eraseActor(tables:Tables, db:Records, actor:string, at:number) {
  if (!isSuppressed(tables,route(actor))) block(tables,route(actor),at,"erased");
  db.erased.put(actor,at,at,"comment author erased");
  if (db.links.find(actor)) db.links.erase(actor,at);
  for (const row of db.entries.list()) {
    if (row.actor !== actor) continue;
    db.erased.put(row.key,at,at,"comment erased");
    db.entries.erase(row.key,at);
  }
}

export function forgetSocialTriage(w:Workspace, product:string, contactId:string, at:number) {
  const db = records(w,product);
  const key = contactKey(product,contactId);
  for (const link of db.links.list()) if (link.contact === key) eraseActor(w.tables(product),db,link.actor,at);
}

function publications(tables:Tables, productId:string, now:number) {
  const actions = tables.actions.list();
  const archived = new Set(actions.filter(row => row.state.phase === "Confirmed" && row.packet.kind === "archive")
    .map(row => row.packet.target));
  const enabled = active(tables, productId);
  return actions.flatMap(row => {
    const { packet, receipt, verifiedAt } = row;
    const { channel:network, accountId, id:postId, campaign } = packet;
    if (packet.productId !== productId || !S.is(channel)(network) || packet.kind !== "post" || !packet.provider ||
        packet.community || packet.contactId || packet.amountCents || !row.reviewedBy || !verifiedAt || verifiedAt > now ||
        !receipt || row.fingerprint !== fingerprint(packet)) return [];
    const account = tables.accounts.find(accountId);
    if (!account?.providerId || account.channel !== network || account.id !== accountId ||
        account.sender !== packet.sender || identity(account) !== packet.accountHash) return [];
    const provider = tables.senders.find(fingerprint(network + ":provider:" + account.providerId));
    const owned = account.productId === productId && ownsSender(tables,account) &&
      provider?.productId === productId && provider.accountId === accountId;
    const partial = !!(row.flight || row.erased || row.mediaAttestation || row.pendingReceipt || row.providerStage) ||
      /^(?:local-page-reel|upload|inbox|container):/iu.test(receipt);
    if (!triagePost(row.state,owned,row.confirmation === "provider",partial)) return [];
    const selection = { productId, channel:network, postId, campaign, fingerprint:row.fingerprint, receiptHash:fingerprint(receipt) };
    const held = !enabled || !!account.takeover || account.suspended || !account.warmupDay ||
      account.risk > maxPlatformReportRisk || archived.has(postId);
    return [{ selection, scope:fingerprint(selection), verifiedAt, held, owner:fingerprint([network,account.providerId]),
      self:reference(account.providerId), publication:reference(receipt) }];
  }).sort((a,b) => a.selection.postId.localeCompare(b.selection.postId));
}
type Publication = ReturnType<typeof publications>[number];

function describe(tables:Tables, db:Records, target:Publication, row:Entry) {
  const { key, digest, proof, position, revision, kind, updatedAt, resolution } = row;
  const blocked = isSuppressed(tables,route(row.actor));
  const status = triageStatus(resolution?.outcome ?? "", !!row.conflict, blocked, target.held, humanReply(kind), row.unanswered);
  const suggestion = status === "conflict" ? "Compare the source records privately. Do not reply." :
    status !== "pending" ? null : kind === "objection" ? "Route the concern to a human moderator." :
      kind === "positive" ? "Review the request in context. Interest does not establish permission." :
        "Read the original thread and check for an existing response before deciding whether to dismiss.";
  return { key, digest, proof, position, revision, kind, updatedAt, status, suggestion,
    blocked, linked:!!db.links.find(row.actor), conflictProof:row.conflict ?? null, resolution:resolution ?? null,
    editedSinceDecision:!!resolution && resolution.digest !== digest };
}

function page<T>(rows:T[], {offset = 0, limit = 15}:{offset?:number;limit?:number}) {
  return { total:rows.length, offset, items:rows.slice(offset,offset+limit),
    nextOffset:offset + limit < rows.length ? offset + limit : null };
}

function queue(tables:Tables, db:Records, target:Publication, input:{includeClosed?:boolean;limit?:number;offset?:number}) {
  const rows = db.entries.list().filter(entry => entry.scope === target.scope)
    .sort((a,b) => a.updatedAt - b.updatedAt || a.key.localeCompare(b.key)).map(row => describe(tables,db,target,row));
  const open = rows.filter(row => row.status === "pending" || row.status === "conflict");
  const totals = {
    comments:rows.length, unresolved:open.length, suppressed:rows.filter(row => row.blocked).length,
    conflicts:rows.filter(row => row.conflictProof).length, edits:rows.reduce((sum,row) => sum + row.revision - 1,0),
    responded:rows.filter(row => row.resolution?.outcome === "responded").length,
    dismissed:rows.filter(row => row.resolution?.outcome === "dismissed").length,
  };
  return { totals, ...page(input.includeClosed ? rows : open,input) };
}

function changes(tables:Tables, db:Records, target:Publication, input:typeof batch.Type, now:number) {
  const { observedAt, events, proof } = input;
  requireThat(observedAt <= now && observedAt >= target.verifiedAt, "Check the export timestamp against publication");
  const updates = new Map<string,Entry>();
  const refusals = new Set<string>(), erased = new Set<string>();
  let stale = 0, duplicate = 0, conflicts = 0;
  for (const [index,item] of events.entries()) {
    const { authorHash, commentHash, text, updatedAt, unanswered } = item;
    requireThat(updatedAt >= target.verifiedAt && updatedAt <= observedAt, "Check each comment time against the post and export");
    requireThat(new Set([authorHash,commentHash,proof,target.self,input.selection.receiptHash,target.publication]).size === 6,
      "Use distinct comment, public author, owner, publication and export references");
    const key = commentKey(target.owner,commentHash);
    requireThat(!db.claims.find(key), "An operator response cannot be imported as a new comment");
    const actor = fingerprint(["author",target.owner,authorHash]);
    const kind = classifyPublicComment(target.selection.channel,text);
    const stop = suppress(kind);
    requireThat(!target.held || stop, "Operations on hold. Review refusals in a separate export");
    if (stop) refusals.add(actor);
    if (db.erased.find(actor) !== undefined || db.erased.find(key) !== undefined) {
      erased.add(key);
      continue;
    }
    const digest = fingerprint([target.scope,key,actor,updatedAt,unanswered,text]);
    const prior = updates.get(key) ?? db.entries.find(key);
    const change = triageRevision(!!prior, !!prior && (prior.scope !== target.scope || prior.actor !== actor || !!prior.conflict),
      prior?.digest === digest,prior?.updatedAt ?? 0,updatedAt,prior?.observedAt ?? 0,observedAt);
    if (change === "duplicate") duplicate++;
    else if (change === "stale") stale++;
    else if (change === "conflict") {
      requireThat(prior, "Check competing observations");
      if (!prior.conflict) updates.set(key,{...prior,conflict:proof});
      conflicts++;
    } else {
      requireThat(change === "new" || change === "edit", "Unsupported comment change");
      updates.set(key,{ key, digest, scope:target.scope, actor, kind, updatedAt, observedAt, proof, position:index + 1,
        unanswered:unanswered && (prior?.unanswered ?? true), revision:(prior?.revision ?? 0) + 1,
        ...(prior?.resolution ? { resolution:prior.resolution } : {}) });
    }
  }
  const summary = { observedAt, received:events.length, changes:updates.size, duplicate, stale,
    conflicts, withheld:erased.size, refusals:refusals.size };
  function commit() {
    for (const actor of refusals) {
      if (!isSuppressed(tables,route(actor))) block(tables,route(actor),now,"public refusal");
    }
    for (const key of erased) if (db.erased.find(key) === undefined) db.erased.put(key,now,now,"comment withheld");
    for (const row of updates.values()) db.entries.put(row.key,row,now,"reviewed comment export");
  }
  return { summary, commit };
}

export function socialTriage(w:Workspace, productId:string, value:unknown = {}) {
  const parsed = decode(value);
  requireThat(parsed._tag === "Some", "Provide one private owner export or one exact comment review without personal fields");
  const input = parsed.value;
  function run() {
    const now = w.now();
    const tables = w.tables(productId);
    const db = records(w,productId);
    const available = publications(tables,productId,now);
    const base = { simulated:w.simulated, source:"operator export", outbound:false };
    if (!("selection" in input)) return { ...base, op:"targets", ...page(available.map(
      ({selection, verifiedAt, held}) => ({selection,verifiedAt,held})),input) };
    const selection = input.selection;
    const binding = fingerprint(selection);
    const selected = available.find(row => row.scope === binding);
    requireThat(selected, "Select the exact owned provider-confirmed publication. Use native inboxes for Instagram or YouTube");
    const scope = { ...base, selection, held:selected.held };
    if (input.op === "queue") return { ...scope, op:input.op, ...queue(tables,db,selected,input) };
    const { preview:expected, reviewer, ...request } = input;
    const { proof, op } = request;
    requireThat(!!expected === !!reviewer && proof !== selection.fingerprint && proof !== selection.receiptHash,
      "Review fresh independent evidence, then provide the exact preview and reviewer together");
    const key = fingerprint(["triage-proof",proof]);
    const prior = db.claims.find(key);
    const commitment = fingerprint([productId,input]);
    if (prior) {
      requireThat(expected && prior === commitment, "Evidence already used for another review");
      return { ...scope, op, replay:true, committed:true };
    }
    const preview = fingerprint([productId,request,w.store.verify().head,Math.floor(now / day)]);
    requireThat(!expected || expected === preview, "The ledger or selection changed. Review a fresh preview");
    const reviewerHash = fingerprint(reviewer ?? "");
    function review(summary:object, commit:()=>void) {
      if (!expected) return { ...scope, op, proof, summary, preview, committed:false };
      commit();
      db.claims.put(key,commitment,now,"private comment review");
      w.purge(now);
      return { ...scope, op, proof, summary, committed:true, replay:false };
    }
    if (input.op === "import") {
      const plan = changes(tables,db,selected,input,now);
      return review(plan.summary,plan.commit);
    }
    const row = db.entries.find(input.key);
    requireThat(row && row.scope === selected.scope && row.digest === input.digest, "Review this exact current comment and publication");
    const { status, blocked } = describe(tables,db,selected,row);
    const subject = { key:row.key, digest:row.digest, status };
    if (input.op === "erase") {
      const affected = db.entries.list().filter(item => item.actor === row.actor).length;
      return review({ ...subject, affected }, () => eraseActor(tables,db,row.actor,now));
    }
    if (input.op === "link") {
      const person = tables.contacts.get(input.contactId);
      const stopped = blocked || isSuppressed(tables,person.profiles);
      requireThat((!selected.held || stopped) && !row.conflict && !db.links.find(row.actor) && person.profiles[selection.channel],
        "Check the existing public profile, prior links and author evidence");
      const contact = contactKey(productId,person.id);
      return review({ ...subject, contact, stopped }, () => {
        db.links.put(row.actor,{ actor:row.actor, contact, proof, reviewerHash },now,"reviewed suppression link");
        linkAliases(tables,{...person.profiles,...route(row.actor)},now);
      });
    }
    const { outcome, occurredAt } = input;
    requireThat(triageResolution(status, selected.held, !!row.resolution, row.observedAt, occurredAt, now, outcome === "dismissed"),
    "Review a current open comment. Only dismissal may close conflicting evidence");
    const replyHash = input.outcome === "responded" ? input.replyHash : undefined;
    const answer = replyHash && commentKey(selected.owner,replyHash);
    if (input.outcome === "responded") {
      requireThat(answer && commentKey(selected.owner,input.replyToHash) === row.key && answer !== row.key &&
        input.replyHash !== proof && input.replyHash !== selection.receiptHash && input.replyHash !== selected.publication &&
        input.replyHash !== selected.self && !db.entries.find(answer) &&
        db.erased.find(answer) === undefined && !db.claims.find(answer), "Check for one distinct, unused public response on this comment");
    }
    const decision = { outcome, digest:row.digest, proof, occurredAt, reviewedAt:now, reviewerHash, ...(replyHash ? {replyHash} : {}) };
    return review({ ...subject, outcome, occurredAt }, () => {
      if (answer) db.claims.put(answer,commitment,now,"public response attributed");
      db.entries.put(row.key,{...row,resolution:decision},now,"operator reported " + outcome);
    });
  }
  return w.store.db.isTransaction ? run() : w.store.transaction(run);
}
