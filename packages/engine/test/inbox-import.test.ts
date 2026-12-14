// spec/engine/index.md, "Story: Attribute replies and honor opt-outs"
// spec/engine/index.md, "Count an owner export only on the confirmed conversation"
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Schema as S } from "effect";
import { expect, onTestFinished, test, vi } from "vitest";
import { draftMail } from "../src/correspondence.ts";
import { deliver } from "../src/delivery.ts";
import { Workspace } from "../src/engine.ts";
import { fingerprint } from "../src/ledger.ts";
import { amount, id } from "../src/records.ts";

const previewOf = S.decodeUnknownSync(S.Struct({ preview:id }));
const card = S.Struct({
  selection:S.Struct({ productId:id, actionId:id, campaign:id, channel:id, accountHash:id, fingerprint:id, receiptHash:S.NullOr(id) }),
  reservedAt:amount, safetyOnly:S.Boolean,
});
const targets = S.decodeUnknownSync(S.Struct({ items:S.Array(card) }));
const example = S.decodeUnknownSync(S.Struct({
  op:S.String, source:S.String, permitted:S.Boolean, simulated:S.Boolean, proof:id, from:S.String, to:S.String, threadId:id,
  events:S.Array(S.Struct({messageId:id, inReplyTo:id, automatic:S.Boolean, body:S.String})),
}))(JSON.parse(readFileSync(new URL("../../../examples/launch/inbox-import.json",import.meta.url),"utf8")));
const product = "notes";
const reviewer = "desk";
const email = "venue@hall.example";
const brief = { id:product, name:"Field Notes", url:"https://notes.example/", description:"Audio walks",
  audience:"Independent venues", markets:["Brooklyn"], goals:["Pilot walk"], channels:["x","email"] };

async function fixture(mode:"pending"|"confirmed"|"rehearse"|"file"|"linkedin" = "confirmed", shared?:string) {
  vi.stubEnv("AUTOGTM_OPERATOR_KEY_FILE",undefined);
  vi.stubEnv("MARKETING_BASE_URL",undefined);
  const folder = mkdtempSync(join(tmpdir(),"operator-inbox-"));
  const db = shared ?? join(folder,"inbox.db");
  const productId = shared ? "other" : product;
  const simulated = mode === "rehearse" || mode === "file";
  const workspace = new Workspace(db,simulated);
  onTestFinished(() => {
    workspace.close();
    rmSync(folder,{recursive:true,force:true});
    vi.unstubAllEnvs();
  });
  const linkedin = mode === "linkedin";
  workspace.create({ brief:{...brief,id:productId,channels:linkedin ? [...brief.channels,"linkedin"] : brief.channels} });
  const tables = workspace.tables(productId);
  const run = (command:string,input:unknown = {}) => workspace.run(productId,command,input);
  const intake = (input:unknown = {}) => run("inbox-import",input);
  const commit = (input:object) => ({ ...input, ...previewOf(intake(input)), reviewer });
  const file = mode === "file";
  const channel = file ? "email" : linkedin ? "linkedin" : "x";
  const from = file ? email : linkedin ? "https://ca.linkedin.com/in/fictional-venue/" : shared ? "@other_venue" : example.from;
  const to = file ? "walks@notes.example" : linkedin ? "field-notes" : shared ? "@other_notes" : example.to;
  const footer = "100 Example Plaza";
  run("account",{ id:"studio", channel, sender:to, dailyCap:4, warmupDay:4, risk:0, linkFree:true, suspended:false,
    ...(file ? {postalAddress:footer} : {}) });
  const contact = { id:"venue", name:"Venue Demo", company:"Example Hall", segment:"Venues", role:"buyer",
    profiles:linkedin ? {linkedin:from,email} : shared ? {x:from,email:"other@hall.example"} : {x:example.from,email}, sources:["https://hall.example/team"], timeZone:"America/New_York", basis:"consent",
    scope:{channel}, permission:"Requested a guide", minor:false, banned:false, fit:{audience:true,market:true,stage:true,size:false} };
  run("contact",contact);
  if (!simulated) {
    const permission = { id:contact.id, source:contact.sources[0], basis:contact.basis, permission:contact.permission,
      scope:contact.scope, adultConfirmed:true };
    run("contact-review",{...permission,...previewOf(run("contact-review",permission)),reviewer});
  }
  const route = { accountId:"studio", channel, campaign:"pilot", contactId:contact.id, source:"https://notes.example/pilot" };
  const key = "invitation";
  run("draft",{ ...route, kind:"message", id:key, subject:"Venue guide", body:file ?
    "The guide you requested.\n" + footer + "\nReply STOP to opt out." : "The venue guide you requested.",
    ...(mode === "rehearse" ? {scenario:"silent"} : {}) });
  const chosen = { id:key, fingerprint:tables.actions.get(key).fingerprint };
  run("approve",{ ...chosen, reviewer });
  if (file) await draftMail(workspace,productId,{ ...chosen, destination:"file", path:join(folder,"draft.eml") });
  else await deliver(workspace,productId,{ ...chosen, intent:simulated ? "rehearse" : "handoff" });
  if (file || linkedin || mode === "confirmed") run("reconcile",{ id:key, reviewer, outcome:"confirmed", evidence:example.events[0].inReplyTo });
  const { selection, reservedAt, safetyOnly } = targets(intake()).items[0];
  const receipt = tables.actions.get(key).receipt;
  const observedAt = workspace.now();
  const events = example.events.map((item,index) => ({ ...item, receivedAt:observedAt,
    inReplyTo: !index && receipt ? receipt : item.inReplyTo }));
  const batch = { ...example, simulated, selection, from, to, sentAt:reservedAt, observedAt, events };
  return { workspace, tables, db, run, intake, commit, batch, safetyOnly, route };
}

test("binds a manual message to its receipt and exact parent chain, reopens and forgets private evidence", async () => {
  const { workspace, tables, db, run, intake, commit, batch, safetyOnly } = await fixture();
  expect(safetyOnly).toBe(false);
  const before = workspace.store.verify();
  const preview = intake(batch);
  expect(preview).toMatchObject({ committed:false, outbound:false, providerVerified:false,
    summary:{ events:[{line:1,decision:"match",type:"positive"},{line:2,decision:"match",type:"neutral"}] } });
  expect(workspace.store.verify()).toEqual(before);
  expect(tables.replies.list()).toEqual([]);
  const approval = commit(batch);
  expect(intake(approval)).toMatchObject({ committed:true, replay:false });
  expect(tables.replies.list()).toMatchObject(batch.events.map(item => ({origin:"owner-export",simulated:false,
    actionId:"invitation",receivedAt:item.receivedAt,human:true})));
  const peer = new Workspace(db,false);
  try {
    const audit = peer.store.verify();
    expect(peer.run(product,"inbox-import",approval)).toMatchObject({committed:true,replay:true});
    expect(peer.store.verify()).toEqual(audit);
    expect(peer.run(product,"status")).toMatchObject({ totals:{ delivered:1, replies:1, humanReplies:2, positive:1,
      humanReplySources:{"owner-export":2,gmail:0,manual:0,simulated:0} } });
  } finally { peer.close(); }
  const repeated = { ...batch, proof:fingerprint("next export") };
  expect(intake(commit(repeated))).toMatchObject({ summary:{events:[{decision:"duplicate"},{decision:"duplicate"}]} });
  expect(tables.replies.list()).toHaveLength(2);
  const messages = workspace.store.collection(product,"inbox-message",S.Unknown);
  expect(messages.list()).toHaveLength(2);
  const visible = JSON.stringify([intake(),preview,tables.replies.list(),messages.list(),run("audit")]);
  for (const raw of [batch.threadId,batch.from,batch.to,...batch.events.flatMap(item => [item.messageId,item.inReplyTo,item.body])]) {
    expect(visible).not.toContain(raw);
  }
  const priorDigest = tables.replies.list()[0].digest;
  run("forget",{id:"venue"});
  expect(messages.list()).toEqual([]);
  expect(intake()).toMatchObject({total:0});
  expect(() => intake(approval)).toThrow(/exact manual/);
  expect(tables.replies.list()[0]).not.toHaveProperty("receivedAt");
  expect(tables.replies.list()[0].digest).not.toBe(priorDigest);
  expect(run("status")).toMatchObject({totals:{humanReplies:2,replies:1}});
});

test("keeps a follow-up in one conversation and prevents reuse against another delivery", async () => {
  const { workspace, run, tables, route, intake, batch, commit } = await fixture();
  intake(commit({ ...batch, events:[batch.events[0]] }));
  expect(() => run("draft",{ ...route, campaign:"elsewhere", id:"drift", kind:"reply",
    parent:"invitation", body:"The hall opens at noon." })).toThrow(/original campaign/u);
  expect(tables.actions.find("drift")).toBeUndefined();
  run("draft",{ ...route, id:"answer", kind:"reply", parent:"invitation", body:"The hall opens at noon." });
  const chosen = { id:"answer", fingerprint:tables.actions.get("answer").fingerprint };
  run("approve",{ ...chosen, reviewer });
  await deliver(workspace,product,{ ...chosen, intent:"handoff" });
  run("reconcile",{ id:"answer", reviewer, outcome:"confirmed", evidence:"sent-4" });
  const follow = targets(intake()).items.find(item => item.selection.actionId === "answer");
  if (!follow) throw new Error("Missing the confirmed reply");
  const observedAt = workspace.now();
  const event = { ...batch.events[0], receivedAt:observedAt, inReplyTo:"sent-4" };
  const duplicate = { ...batch, proof:fingerprint("reused"), selection:follow.selection, sentAt:follow.reservedAt,
    observedAt, events:[event] };
  expect(intake(commit(duplicate))).toMatchObject({ summary:{ withdrawn:0,events:[{decision:"review",conflict:true}] } });
  expect(tables.replies.list()).toHaveLength(1);
  const fresh = { ...duplicate, proof:fingerprint("follow"), events:[{ ...event, messageId:"later", body:"Which entrance?" }] };
  expect(intake(commit(fresh))).toMatchObject({summary:{events:[{decision:"match",type:"neutral"}]}});
  expect(tables.replies.list().map(item => item.actionId)).toEqual(["invitation","invitation"]);
  expect(run("status")).toMatchObject({totals:{delivered:1,replies:1,humanReplies:2}});
  const wrong = { ...fresh, proof:fingerprint("other thread"), threadId:"elsewhere", events:[{...event,messageId:"foreign"}] };
  expect(intake(commit(wrong))).toMatchObject({ summary:{ events:[{decision:"review",reason:"thread-missing-or-changed"}] } });
  expect(run("status")).toMatchObject({totals:{replies:1,humanReplies:2,ambiguousReplies:1}});
  expect(() => intake({...duplicate,proof:batch.proof})).toThrow(/proof/);
  const child = {...event, messageId:"door", inReplyTo:"later", body:"Which door?"};
  expect(intake(commit({...fresh,proof:fingerprint("door"),events:[child]}))).toMatchObject({
    summary:{events:[{decision:"match"}]} });
  const changed = {...batch, proof:fingerprint("changed question"), observedAt,
    events:[{...batch.events[0],receivedAt:observedAt,messageId:"later",body:"Which day?"}]};
  expect(intake(commit(changed))).toMatchObject({summary:{withdrawn:2,events:[{decision:"review",conflict:true}]}});
  expect(run("status")).toMatchObject({totals:{humanReplies:1,positive:1}});
  const stop = {...duplicate, proof:fingerprint("contradictory stop"), events:[{...event,body:"STOP"}]};
  expect(intake(commit(stop))).toMatchObject({summary:{withdrawn:1,events:[{decision:"suppress",conflict:true}]}});
  expect(run("status")).toMatchObject({totals:{replies:0,humanReplies:0,positive:0,stopped:1,measuredResponseBps:null}});
  intake(commit({...batch,proof:fingerprint("disputed again"),events:[batch.events[0]]}));
  expect(tables.replies.list().every(item => item.review && !item.human)).toBe(true);
});

test("rejects foreign, unpermitted, stale and conflicting evidence without exposing the input", async () => {
  const { workspace, run, intake, commit, batch, tables } = await fixture();
  workspace.create({brief:{...brief,id:"other"}});
  const approval = commit(batch);
  const before = workspace.store.verify();
  const swapped = (change:object) => ({ ...batch, selection:{ ...batch.selection, ...change } });
  expect(() => workspace.run("other","inbox-import",batch)).toThrow(/exact manual/);
  expect(() => run("reply",{id:"claim",actionId:"invitation",from:batch.from,body:"Yes",origin:"gmail"})).toThrow();
  for (const input of [swapped({campaign:"elsewhere"}),swapped({accountHash:fingerprint("foreign")}),
    swapped({fingerprint:fingerprint("other")}),swapped({receiptHash:null}),swapped({channel:"email"}),
    {...batch,simulated:true},{...batch,from:"@unrelated"},{...batch,to:"@other"},{...batch,permitted:false},
    {...batch,events:Array.from({length:26},() => batch.events[0])},{...batch,events:[batch.events[0],batch.events[0]]},
    {...batch,reviewer},{...batch,observedAt:workspace.now()+1000000},
    {...approval,proof:fingerprint("changed proof")},{...approval,events:[batch.events[0]]}]) {
    expect(() => intake(input)).toThrow();
  }
  expect(() => intake({...batch,extra:batch.events[0].body})).toThrow("Use one permitted private owner export");
  expect(workspace.store.verify()).toEqual(before);
  run("pause",{reason:"Inspect replies"});
  expect(() => intake(approval)).toThrow(/Refresh the preview/);
  expect(tables.replies.list()).toEqual([]);
  const fresh = commit(batch);
  intake(fresh);
  expect(() => intake({...fresh,reviewer:"second"})).toThrow(/proof/);
  expect(() => intake({...fresh,events:[batch.events[0]]})).toThrow(/proof/);
  const changed = { ...batch, proof:fingerprint("edited"), events:[{...batch.events[0],body:"STOP"}] };
  const held = commit(changed);
  expect(run("status")).toMatchObject({totals:{replies:1,stopped:0}});
  expect(intake(held)).toMatchObject({summary:{withdrawn:2, events:[{decision:"suppress",conflict:true}]}});
  expect(run("status")).toMatchObject({totals:{humanReplies:0,replies:0,stopped:1,ambiguousReplies:2,measuredResponseBps:null}});
  expect(tables.replies.list().every(item => item.review && !item.human)).toBe(true);
  expect(intake({ ...batch, proof:fingerprint("another"), threadId:"changed", events:[{...batch.events[0], messageId:"new"}] }))
    .toMatchObject({ summary:{ events:[{ decision:"review", reason:"thread-missing-or-changed" }] } });
});

test.each(["reserved","uncertain"])("keeps a %s opt-out during pause without credit, reconciliation or alias leakage", async phase => {
  const { workspace, tables, run, intake, commit, batch } = await fixture("pending");
  workspace.create({brief:{...brief,id:"other"}});
  workspace.run("other","contact",{id:"person",name:"Other Demo",company:"Hall",segment:"Museum",role:"buyer",
    profiles:{email},sources:["https://hall.example/site"],timeZone:"UTC",basis:"research",minor:false,banned:false,
    fit:{audience:false,market:false,stage:false,size:false}});
  if (phase === "uncertain") run("reconcile",{id:"invitation",outcome:"uncertain",reviewer,evidence:"Check sent history"});
  run("pause",{reason:"Only safety processing"});
  const input = { ...batch, from:batch.from.toUpperCase(), events:[batch.events[0],{
    ...batch.events[1],inReplyTo:"unknown",automatic:true,body:"STOP"}] };
  const approval = commit(input);
  expect(tables.suppressed.list()).toEqual([]);
  expect(intake(approval)).toMatchObject({ safetyOnly:true, summary:{events:[{decision:"review"},{decision:"suppress",type:"stop"}]} });
  expect(run("status")).toMatchObject({totals:{sent:0,replies:0,stopped:1}});
  expect(tables.replies.list()).toMatchObject([{review:true,human:false,matched:false,type:"stop"}]);
  expect(workspace.run("other","status")).toMatchObject({totals:{replies:0,stopped:1}});
  expect(tables.actions.get("invitation").state.phase.toLowerCase()).toBe(phase);
  expect(tables.actions.get("invitation").receipt).toBeUndefined();
});

test("keeps unbound events and unverified bounces out of measured replies and delivery counts", async () => {
  const { run, intake, batch, commit } = await fixture("file");
  const [first,last] = batch.events;
  const input = { ...batch, events:[{...first,inReplyTo:"wrong"},{...last,inReplyTo:first.messageId},
    {...first,messageId:"notice",body:"Undeliverable"}, {...first,messageId:"early",receivedAt:batch.sentAt-1},
    {...first,messageId:"auto",automatic:true}] };
  expect(intake(commit(input))).toMatchObject({summary:{events:[{reason:"chronology"},{reason:"missing-parent"},
    {reason:"missing-parent"},{reason:"unverified-bounce"},{type:"away",decision:"match"}]}});
  expect(run("status")).toMatchObject({totals:{delivered:1,bounced:0,stopped:1,replies:0,ambiguousReplies:4}});
});

test("rehearses a private export with an actual local browser receipt and no live flags", {timeout:60000}, async () => {
  const { run, intake, commit, batch, tables } = await fixture("rehearse");
  expect(tables.actions.get("invitation")).toMatchObject({confirmation:"emulator",state:{phase:"Confirmed"}});
  expect(intake(commit(batch))).toMatchObject({ simulated:true, committed:true, providerVerified:false, safetyOnly:false });
  expect(run("status")).toMatchObject({totals:{humanReplySources:{simulated:2,"owner-export":0,gmail:0}}});
});

test("recovers a missing parent and tied descendants once from a complete private export", async () => {
  const { workspace, tables, run, intake, commit, batch } = await fixture();
  const [first,second] = batch.events;
  const last = { ...second, messageId:"third", inReplyTo:second.messageId, body:"Which day?" };
  const partial = { ...batch, events:[last,second] };
  expect(intake(commit(partial))).toMatchObject({summary:{events:[
    {line:2,reason:"missing-parent"},{line:1,reason:"missing-parent"}]}});
  expect(run("status")).toMatchObject({totals:{humanReplies:0,ambiguousReplies:2}});
  const held = tables.replies.list().map(reply => reply.id);
  const full = { ...batch, proof:fingerprint("parent supplied"), events:[last,second,first] };
  const before = workspace.store.verify();
  const approval = commit(full);
  expect(workspace.store.verify()).toEqual(before);
  expect(intake(approval)).toMatchObject({committed:true,providerVerified:false,outbound:false,
    summary:{withdrawn:0,events:[{line:3,decision:"match"},{line:2,reason:"recovered-reply"},{line:1,reason:"recovered-reply"}]}});
  expect(tables.replies.list()).toHaveLength(3);
  for (const id of held) expect(tables.replies.get(id)).toMatchObject({origin:"owner-export",simulated:false,
    matched:true,human:true,review:false,receivedAt:second.receivedAt});
  expect(run("status")).toMatchObject({totals:{replies:1,humanReplies:3,humanReplySources:{"owner-export":3},
    ambiguousReplies:0,measuredResponseBps:10000}});
  expect(intake(approval)).toMatchObject({replay:true});
  const conflict = {...batch, proof:fingerprint("parent changed"),events:[{...first,body:"Which day?"}]};
  expect(intake(commit(conflict))).toMatchObject({summary:{withdrawn:3}});
  expect(run("status")).toMatchObject({totals:{humanReplies:0,ambiguousReplies:3}});
});

test("supplying only the missing thread restores human replies and leaves notices held", async () => {
  const { run, intake, batch, commit, tables } = await fixture();
  const { threadId, ...withoutThread } = batch;
  const events = [...batch.events,{...batch.events[0],automatic:true,messageId:"away"}];
  const partial = {...withoutThread,events};
  intake(commit(partial));
  expect(run("status")).toMatchObject({totals:{humanReplies:0,ambiguousReplies:3}});
  const full = {...partial,threadId,proof:fingerprint("thread supplied")};
  expect(intake(commit(full))).toMatchObject({summary:{withdrawn:0,events:[
    {reason:"recovered-reply"},{reason:"recovered-reply"},{decision:"duplicate"}]}});
  expect(tables.replies.list()).toHaveLength(3);
  expect(run("status")).toMatchObject({totals:{humanReplies:2,ambiguousReplies:1,measuredResponseBps:null}});
});

test("a reply credited after a draft invalidates the old answer even if the hold came first", async () => {
  const { run, intake, batch, commit, tables, route } = await fixture();
  const [parent,child] = batch.events;
  intake(commit({...batch,events:[child]}));
  intake(commit({...batch,proof:fingerprint("parent alone"),events:[parent]}));
  run("draft",{...route,id:"old",kind:"reply",parent:"invitation",body:"The hall opens at noon."});
  const chosen = {id:"old",fingerprint:tables.actions.get("old").fingerprint,reviewer};
  expect(intake(commit({...batch,proof:fingerprint("known parent"),events:[child]}))).toMatchObject({
    summary:{events:[{reason:"recovered-reply"}]}});
  expect(() => run("approve",chosen)).toThrow(/newer human response/);
  expect(tables.actions.get("old").reviewedBy).toBeUndefined();
});

test.each(["STOP","Which entrance?"])("refuses to restore held evidence disputed by %s", async body => {
  const { run, intake, batch, commit, tables } = await fixture();
  const [parent,child] = batch.events;
  intake(commit({...batch,events:[child]}));
  const disputed = {...batch,proof:fingerprint("contradiction"),events:[{...child,body}]};
  expect(intake(commit(disputed))).toMatchObject({summary:{withdrawn:0,events:[{conflict:true}]}});
  const repaired = {...batch,proof:fingerprint("original held evidence"),events:[parent,child]};
  expect(intake(commit(repaired))).toMatchObject({summary:{events:[{decision:"match"},{decision:"duplicate"}]}});
  expect(run("status")).toMatchObject({totals:{humanReplies:1,ambiguousReplies:1,stopped:body === "STOP" ? 1 : 0}});
  expect(tables.replies.list().filter(reply => reply.type === "neutral")).toMatchObject([{review:true,human:false}]);
});

test.each(["reserved","uncertain"])("binds a %s safety proof to just one later confirmed review", async phase => {
  const { workspace, db, tables, run, intake, batch, commit } = await fixture("pending");
  if (phase === "uncertain") run("reconcile",{id:"invitation",outcome:"uncertain",reviewer,evidence:"Check sent history"});
  const safety = commit(batch);
  expect(intake(safety)).toMatchObject({committed:true,safetyOnly:true,providerVerified:false,outbound:false});
  expect(intake(safety)).toMatchObject({replay:true});
  expect(tables.replies.list()).toEqual([]);
  expect(run("status")).toMatchObject({totals:{sent:0,replies:0,humanReplies:0}});
  const peer = await fixture("confirmed",db);
  expect(() => peer.intake(peer.batch)).toThrow(/proof/);
  expect(() => intake({...batch,events:[batch.events[0]]})).toThrow(/proof/);
  run("reconcile",{id:"invitation",reviewer,outcome:"confirmed",evidence:batch.events[0].inReplyTo});
  const selection = targets(intake()).items[0].selection;
  const confirmed = {...batch,selection};
  const before = workspace.store.verify();
  expect(() => intake(safety)).toThrow(/exact manual/);
  expect(() => intake({...safety,selection})).toThrow(/Refresh the preview/);
  for (const change of [{threadId:"new-thread"},{from:batch.from.toUpperCase()},{sentAt:batch.sentAt-1},
    {observedAt:batch.observedAt-1},{events:[batch.events[0]]},{events:[...batch.events].reverse()},
    {events:[batch.events[0],{...batch.events[1],body:"New content"}]}]) {
    expect(() => intake({...confirmed,...change})).toThrow(/proof/);
  }
  const reviewed = commit(confirmed);
  expect(() => intake({...reviewed,reviewer:"second"})).toThrow(/proof/);
  expect(workspace.store.verify()).toEqual(before);
  expect(intake(reviewed)).toMatchObject({committed:true,safetyOnly:false,providerVerified:false,outbound:false,
    summary:{events:[{decision:"match"},{decision:"match"}]}});
  const after = workspace.store.verify();
  expect(intake(reviewed)).toMatchObject({replay:true});
  expect(() => intake(confirmed)).toThrow(/proof/);
  expect(() => peer.intake(peer.batch)).toThrow(/proof/);
  expect(workspace.store.verify()).toEqual(after);
  expect(run("status")).toMatchObject({totals:{humanReplies:2,replies:1,humanReplySources:{"owner-export":2}}});
});

test("preserves a pending stop and refuses to advance evidence that names a different receipt", async () => {
  const { run, intake, batch, commit, tables } = await fixture("pending");
  const stop = {...batch,events:[{...batch.events[0],body:"STOP"}]};
  const foreign = {...batch,proof:fingerprint("foreign receipt"),events:[{...batch.events[0],inReplyTo:"sent-elsewhere"}]};
  intake(commit(stop));
  intake(commit(foreign));
  run("reconcile",{id:"invitation",reviewer,outcome:"confirmed",evidence:batch.events[0].inReplyTo});
  const selection = targets(intake()).items[0].selection;
  expect(() => intake({...foreign,selection})).toThrow(/proof/);
  expect(intake(commit({...stop,selection}))).toMatchObject({summary:{withdrawn:0,events:[{decision:"duplicate"}]}});
  expect(tables.replies.list()).toMatchObject([{review:true,human:false,matched:false,type:"stop"}]);
  expect(run("status")).toMatchObject({totals:{humanReplies:0,replies:0,stopped:1,ambiguousReplies:1}});
});

// spec/engine/index.md, "Suppression follows the recipient across products and channels"
test.each(["manual","owner-export"])("a %s LinkedIn refusal blocks pending outreach and linked aliases", async origin => {
  const { workspace, run, route, tables, intake, batch, commit } = await fixture("linkedin");
  workspace.create({brief:{...brief,id:"related"}});
  workspace.run("related","contact",{id:"other",name:"Other Demo",company:"Hall",segment:"Museum",role:"buyer",
    profiles:{email},sources:["https://hall.example/site"],timeZone:"UTC",basis:"research",minor:false,banned:false,
    fit:{audience:false,market:false,stage:false,size:false}});
  run("draft",{...route,id:"pending",kind:"message",body:"Here is the guide you requested."});
  const pending = {id:"pending",fingerprint:tables.actions.get("pending").fingerprint};
  run("approve",{...pending,reviewer});
  const body = "I declined your invitation.";
  if (origin === "manual") {
    expect(run("reply",{id:"declined",actionId:"invitation",from:batch.from,body})).toMatchObject({type:"decline",origin});
  } else {
    const request = {...batch,events:[{...batch.events[0],body}]};
    const approval = commit(request);
    expect(tables.suppressed.list()).toEqual([]);
    expect(intake(approval)).toMatchObject({providerVerified:false,outbound:false,
      summary:{events:[{type:"decline",decision:"match",suppressed:true}]}});
  }
  expect(workspace.run("related","contacts")).toMatchObject([{suppressed:true}]);
  expect(run("contacts")).toMatchObject([{suppressed:true}]);
  expect(run("campaign-health",{campaign:route.campaign})).toMatchObject({stoppedCount:0});
  expect(() => run("draft",{...route,id:"answer",kind:"reply",parent:"invitation",body:"Another question."}))
    .toThrow(/suppressed|matched human/i);
  await expect(deliver(workspace,product,{...pending,intent:"handoff"})).rejects.toThrow(/suppressed/i);
  expect(tables.actions.get("pending").state).toEqual({phase:"Approved",attempts:0});
  expect(JSON.stringify([run("audit"),tables.replies.list()])).not.toContain(body);
});

// spec/engine/index.md, "Suppression follows the recipient across products and channels"
test("owner minor signals remain suppressed without giving held or disputed replies credit", async () => {
  const { workspace, run, tables, intake, batch, commit } = await fixture();
  const body = "I am 15. I reported you for spam. STOP.";
  const event = {...batch.events[0],body};
  const health = () => run("campaign-health",{campaign:"pilot"});
  const held = {...batch,events:[{...event,messageId:"orphan",inReplyTo:"missing"}]};
  expect(intake(commit(held))).toMatchObject({summary:{events:[{decision:"suppress",type:"minor"}]}});
  expect(health()).toMatchObject({stoppedCount:0});
  expect(run("status")).toMatchObject({totals:{humanReplies:0,stopped:1,ambiguousReplies:1}});
  const matched = {...batch,events:[event],proof:fingerprint("matched-minor")};
  const accepted = intake(commit(matched));
  expect(accepted).toMatchObject({providerVerified:false,summary:{events:[{decision:"match",type:"minor",suppressed:true}]}});
  expect(health()).toMatchObject({stoppedCount:1});
  expect(tables.replies.list()).toMatchObject([{human:false,matched:false},{human:false,type:"minor",minorOptOut:true}]);
  const disputed = {...batch,proof:fingerprint("edited-minor"),events:[{...event,body:"STOP"}]};
  expect(intake(commit(disputed))).toMatchObject({summary:{withdrawn:1,events:[{decision:"suppress",conflict:true}]}});
  expect(health()).toMatchObject({stoppedCount:0});
  expect(run("status")).toMatchObject({totals:{humanReplies:0,replies:0,stopped:1,ambiguousReplies:2}});
  expect(tables.suppressed.list().every(item => item.reason === "minor")).toBe(true);
  const messages = workspace.store.collection(product,"inbox-message",S.Unknown);
  expect(JSON.stringify([accepted,run("audit"),messages.list(),tables.replies.list(),tables.suppressed.list()])).not.toContain(body);
});

// spec/engine/index.md, "Put safety and receipts first in a read-only operator queue"
test.each(["draft","approved"])("a disputed latest question never transfers its %s answer to an older message", async phase => {
  const { workspace, tables, run, intake, commit, batch, route } = await fixture();
  intake(commit(batch));
  const prepare = (id:string) => {
    run("draft",{ ...route, id, kind:"reply", parent:"invitation", body:"The main hall is available." });
    return { id, fingerprint:tables.actions.get(id).fingerprint };
  };
  const old = prepare("answer");
  if (phase === "approved") run("approve",{...old,reviewer});
  const change = {...batch,proof:fingerprint("question changed"),events:[{...batch.events[1],body:"Which day?"}]};
  expect(intake(commit(change))).toMatchObject({summary:{withdrawn:1,events:[{decision:"review",conflict:true}]}});
  expect(run("status")).toMatchObject({totals:{humanReplies:1,ambiguousReplies:1,stopped:0}});
  const before = workspace.store.verify();
  if (phase === "draft") expect(() => run("approve",{...old,reviewer})).toThrow(/newer human response/u);
  else await expect(deliver(workspace,product,{...old,intent:"handoff"})).rejects.toThrow(/newer human response/u);
  expect(workspace.store.verify()).toEqual(before);
  run("reconcile",{id:old.id,reviewer,outcome:"cancelled",evidence:"No submission was attempted."});
  const next = prepare("reviewed-again");
  expect(run("approve",{...next,reviewer})).toMatchObject({state:{phase:"Approved"}});
});

// spec/engine/index.md, "Count each reached recipient once"
test("a separately recorded follow-up contributes its own human reply without increasing reach", async () => {
  const { workspace, tables, run, intake, commit, batch, route } = await fixture();
  intake(commit({...batch,events:[{...batch.events[0],body:"When do you open?"}]}));
  run("draft",{ ...route,id:"hours",kind:"reply",parent:"invitation",body:"We open at noon." });
  const next = {id:"hours",fingerprint:tables.actions.get("hours").fingerprint};
  run("approve",{...next,reviewer});
  await deliver(workspace,product,{...next,intent:"handoff"});
  run("reconcile",{id:next.id,reviewer,outcome:"confirmed",evidence:"sent-4"});
  const response = {id:"heard",actionId:next.id,from:batch.from,body:"Yes, let's meet."};
  expect(run("reply",response)).toMatchObject({actionId:next.id,origin:"manual",human:true});
  run("reply",response);
  const totals = {delivered:1,replies:1,humanReplies:2,positive:1,humanReplySources:{manual:1,"owner-export":1}};
  expect(run("status")).toMatchObject({totals});
  run("forget",{id:"venue"});
  expect(run("status")).toMatchObject({totals});
});

// spec/engine/index.md, "Suppression follows the recipient across products and channels"
test("a quoted invitation refusal stays distinct from a courteous first-person decline", async () => {
  const { intake, commit, run, batch } = await fixture("linkedin");
  const [first,second] = batch.events;
  const quoted = {...batch,events:[{...first,body:"My colleague forwarded a note: “I decline your invitation.”"}]};
  expect(intake(commit(quoted))).toMatchObject({summary:{events:[{type:"neutral",suppressed:false}]}});
  expect(run("contacts")).toMatchObject([{suppressed:false}]);
  const direct = {...batch,proof:fingerprint("direct refusal"),events:[{...second,body:"I declined your invitation, thanks."}]};
  expect(intake(commit(direct))).toMatchObject({summary:{events:[{type:"decline",suppressed:true}]}});
  expect(run("contacts")).toMatchObject([{suppressed:true}]);
});
