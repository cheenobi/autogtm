// spec/engine/index.md, "Story: Attribute responses and honor opt-outs"
// spec/engine/index.md, "Story: Publish reviewed social content and reconcile delivery"
import { createHash } from "node:crypto";
import { channel as diagnostic } from "node:diagnostics_channel";
import { IncomingMessage } from "node:http";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Schema as S } from "effect";
import { expect, onTestFinished, test, vi } from "vitest";
import { registerAsset } from "../src/assets.ts";
import { deliver, finishUpload, syncSocial } from "../src/delivery.ts";
import { reserve } from "../src/dispatch.ts";
import { Workspace } from "../src/engine.ts";
import { pinsExample } from "../src/pins.ts";
import { linkedinExample } from "../src/professional.ts";
import { amount, id } from "../src/records.ts";
import { publishSocial, socialExamples, startSocialEmulator } from "../src/social.ts";
import { threadsExample } from "../src/threads.ts";

const examples = { ...socialExamples, threads:threadsExample, linkedin:linkedinExample, pinterest:pinsExample };
const productId = "studio";
const brief = { id:productId, name:"Open studio", description:"Weekend workshops", audience:"Makers",
  url:pinsExample.link, goals:["Pilot"], markets:["Queens"] };
const hash = (s:string) => createHash("sha256").update(s).digest("hex");
const preview = S.decodeUnknownSync(S.Struct({ preview:id }));
const pick = S.decodeUnknownSync(S.Struct({
  items:S.Array(S.Struct({ selection:S.Struct({ productId:id, channel:id, campaign:id, postId:id, fingerprint:id, receiptHash:id }),
    verifiedAt:amount })),
}));
const listed = S.decodeUnknownSync(S.Struct({ items:S.Array(S.Struct({ key:id, digest:id, position:amount })) }));
const reviewer = "operator-demo";

async function setup(channel:keyof typeof examples = "x") {
  for (const name of ["SOCIAL_BASE_URL","PINS_BASE_URL","PROFESSIONAL_BASE_URL","THREADS_BASE_URL"]) vi.stubEnv(name,undefined);
  const dir = mkdtempSync(join(tmpdir(),"comments-"));
  const file = join(dir,"studio.sqlite");
  const w = new Workspace(file);
  onTestFinished(() => {
    w.close();
    rmSync(dir,{recursive:true,force:true});
    vi.unstubAllEnvs();
  });
  w.create({ brief:{...brief,channels:[channel]} });
  const run = (command:string, value:unknown = {}) => w.run(productId,command,value);
  const triage = (value:unknown = {}) => run("social-triage",value);
  const media = channel === "pinterest" || channel === "instagram" || channel === "youtube" || channel === "tiktok";
  const pin = channel === "pinterest";
  const path = join(dir,pin ? "workshop.png" : "workshop.mp4");
  let digest = "";
  if (media) {
    writeFileSync(path,Buffer.from(pin ? pinsExample.imageBase64 : socialExamples.youtube.videoBase64,"base64"));
    digest = registerAsset(w,productId,{id:"creative",path,description:"Workshop schedule"}).digest;
    const review = {id:"creative",evidence:"Owner reviewed the schedule"};
    if (!pin) {
      run("asset-review",{...review,stage:"VideoScript"});
      run("asset-review",{...review,stage:"VideoVoiceRender",safetyLintPass:true});
    }
    run("asset-review",{...review,stage:"VideoQa",safetyLintPass:true,qaApproved:true});
  }
  run("account",{ id:"desk", channel, sender:"Studio", providerId:examples[channel].accountId, dailyCap:5,
    warmupDay:4, suspended:false, linkFree:false, risk:0 });
  const post = { id:"weekend", accountId:"desk", channel, kind:"post", provider:true, campaign:"classes",
    target:pin ? pinsExample.boardId : channel === "tiktok" ? "creator-inbox" : "public",
    body:"Our studio opens on Saturday.", review:"Schedule reviewed", rights:"Original copy", source:brief.url,
    ...(media ? {asset:"creative"} : {}),
    ...(pin ? {original:true,subject:pinsExample.title,altText:pinsExample.altText,link:pinsExample.link} : {}),
    ...(channel === "instagram" ? {videoUrl:"https://media.example.com/"+digest+".mp4"} : {}),
    ...(channel === "youtube" ? {subject:"Workshop schedule",privacy:"public",synthetic:false,madeForKids:false} : {}) };
  run("draft",post);
  const tables = w.tables(productId);
  const key = { id:post.id, fingerprint:tables.actions.get(post.id).fingerprint };
  run("approve",{...key,reviewer});
  expect(triage()).toMatchObject({op:"targets",total:0});
  const {action} = await deliver(w,productId,{...key,intent:"rehearse",...(media ? {path} : {})});
  if (channel === "youtube" || channel === "tiktok") {
    expect(action.state.phase).toBe("Uncertain");
    expect(triage()).toMatchObject({total:0});
    await finishUpload(w,productId,{id:post.id});
  }
  expect(tables.actions.get(post.id)).toMatchObject({state:{phase:"Confirmed"},confirmation:"provider"});
  run("advance",{milliseconds:1_000});
  const [target] = pick(triage()).items;
  const selection = target?.selection;
  const event = (key:string, person:string, text:string) => ({
    commentHash:hash(key), authorHash:hash(person), updatedAt:w.now(), text, unanswered:true,
  });
  const batch = (ref:string, ...events:ReturnType<typeof event>[]) => ({
    op:"import", source:"owner-export", permitted:true, selection, observedAt:w.now(), proof:hash(ref), events,
  });
  const prepare = (input:object) => {
    const audit = w.store.verify();
    const review = preview(triage(input));
    expect(w.store.verify()).toEqual(audit);
    return {...input,...review,reviewer};
  };
  const save = (input:object) => triage(prepare(input));
  const queue = (input:object = {}) => triage({op:"queue",selection,...input});
  return { w, file, run, tables, triage, selection, event, batch, prepare, save, queue, post };
}

test.each(["x","facebook","threads","linkedin","mastodon","bluesky","tiktok","pinterest"] as const)(
  "links private operator evidence to one actual emulated %s post without a provider reply", async channel => {
    const {w,run,triage,tables,selection,event,batch,prepare,queue} = await setup(channel);
    const row = event("example-comment","example-author","Yes, let's meet at the fictional studio.");
    const input = batch("operator-export",row,row);
    expect(selection).toMatchObject({productId,channel,postId:"weekend",campaign:"classes"});
    const commit = prepare(input);
    expect(triage(commit)).toMatchObject({committed:true,outbound:false,summary:{changes:1,duplicate:1}});
    const head = w.store.verify();
    expect(triage(commit)).toMatchObject({committed:true,replay:true});
    expect(queue()).toMatchObject({simulated:true,total:1,items:[{position:1,kind:"positive",status:"pending",revision:1}]});
    const stored = w.store.db.prepare("SELECT key,data FROM documents WHERE collection LIKE 'triage-%'").all();
    const visible = JSON.stringify([stored,triage(),queue(),run("audit")]);
    for (const value of [row.text,row.authorHash,row.commentHash,"example-author","example-comment"]) expect(visible).not.toContain(value);
    expect(tables.actions.list()).toHaveLength(1);
    expect(tables.contacts.list()).toEqual([]);
    expect(tables.replies.list()).toEqual([]);
    expect(tables.results.list()).toEqual([]);
    expect(w.store.verify()).toEqual(head);
  }, 30000);

test.each(["youtube","instagram"] as const)("keeps %s exclusively on native comment verification", async channel => {
  const {triage} = await setup(channel);
  expect(triage()).toMatchObject({total:0});
  expect(() => triage({op:"queue",selection:{productId,channel,postId:"weekend",campaign:"classes",
    fingerprint:hash("post"),receiptHash:hash("receipt")}})).toThrow("owner export");
},30000);

test("rejects competing evidence and stale reviews, closes once and keeps revisions distinct", async () => {
  const {w,file,run,triage,selection,event,batch,prepare,save,queue} = await setup();
  const first = event("id-one","member-one","How much does it cost?");
  const second = event("id-two","member-two","What time does it start?");
  const input = batch("original",first,second);
  const pending = prepare(input);
  expect(() => triage({...pending,events:[second]})).toThrow("fresh preview");
  expect(() => triage({...input,events:Array.from({length:26},()=>first)})).toThrow("owner export");
  expect(() => triage({...input,events:[{...first,email:"test@studio.example"}]})).toThrow("owner export");
  expect(() => triage({...input,permitted:false})).toThrow("owner export");
  expect(() => triage({...input,observedAt:w.now()+1})).toThrow("timestamp");
  for (const fields of [{campaign:"other"},{postId:"other"},{productId:"other"},{channel:"threads"},
    {receiptHash:hash("other")},{fingerprint:hash("other")}]) {
    expect(() => triage({...input,selection:{...selection,...fields}})).toThrow("exact owned");
  }
  triage(pending);
  expect(() => triage({...input,events:[second]})).toThrow("already used");
  expect(queue({limit:1})).toMatchObject({total:2,nextOffset:1});
  expect(queue({offset:1,limit:1})).toMatchObject({total:2,nextOffset:null});
  const key = (position:number) => {
    const row = listed(queue({includeClosed:true})).items.find(row => row.position === position);
    if (!row) throw new Error("Missing comment");
    return {key:row.key,digest:row.digest};
  };
  const before = key(1);
  const other = key(2);
  const mark = {op:"resolve",selection, ...before, occurredAt:w.now(), proof:hash("reply-export"),
    outcome:"responded",replyHash:hash("distinct-reply"),replyToHash:first.commentHash};
  const stale = prepare(mark);
  const peer = new Workspace(file);
  try {
    peer.run(productId,"advance",{milliseconds:10});
    const changed = batch("updated",event("id-one","member-one","Is the first class free?"));
    const review = prepare(changed);
    peer.run(productId,"social-triage",review);
    expect(() => triage(stale)).toThrow("fresh preview");
    expect(() => triage(mark)).toThrow("exact current comment");
    expect(queue()).toMatchObject({totals:{comments:2,edits:1}});
    const response = {...mark,...key(1),occurredAt:w.now()};
    expect(() => triage({...response,replyToHash:second.commentHash})).toThrow("unused public response");
    expect(() => triage({...response,replyHash:second.commentHash})).toThrow("unused public response");
    save(response);
    expect(() => triage({...response,...other,replyToHash:second.commentHash,proof:hash("another")})).toThrow("unused public response");
    expect(() => triage(batch("self",event("distinct-reply","an-author","Thanks")))).toThrow("operator response");
    save({op:"resolve",selection,...other,occurredAt:w.now(),proof:hash("dismissal"),outcome:"dismissed"});
    run("advance",{milliseconds:10});
    save(batch("new-edit",event("id-one","member-one","Yes, tell me more.")));
    expect(queue()).toMatchObject({total:0,totals:{comments:2,responded:1,dismissed:1,edits:2}});
    const report = peer.run(productId,"social-triage",{op:"queue",selection,includeClosed:true});
    expect(report).toMatchObject({items:[
      {status:"dismissed",resolution:{proof:hash("dismissal")}},
      {status:"responded",editedSinceDecision:true,resolution:{proof:mark.proof,replyHash:mark.replyHash}},
    ]});
  } finally { peer.close(); }
});

test("a disagreement holds the thread and a prior refusal still fences an alias during a pause", async () => {
  const {w,run,triage,selection,event,batch,save,queue,tables} = await setup();
  const person = { id:"visitor", name:"Visitor", company:"Demo studio", role:"customer", segment:"Workshop",
    profiles:{x:"@demo_visitor",email:"visitor@studio.example"},sources:["https://studio.example/pilot"],timeZone:"UTC",
    basis:"research",minor:false,banned:false,fit:{audience:true,market:true,size:false,stage:false} };
  run("contact",person);
  const initial = event("comment","visitor","Yes, tell me more.");
  const extra = event("other","unlinked","Saturday?");
  save(batch("source-one",initial,extra));
  const stored = listed(queue()).items;
  const main = stored.find(row => row.position === 1);
  const other = stored.find(row => row.position === 2);
  if (!main || !other) throw new Error("Two review items expected");
  save({op:"link",selection,key:main.key,digest:main.digest,contactId:person.id,verified:true,proof:hash("verified-owner")});
  expect(tables.contacts.get(person.id).basis).toBe("research");
  run("advance",{milliseconds:100});
  save(batch("source-two",event("comment","visitor","What time?"),{...extra,text:"Different text at the same time"}));
  expect(queue()).toMatchObject({totals:{conflicts:1,edits:1}});
  expect(() => triage({op:"resolve",outcome:"responded",selection,key:other.key,digest:other.digest,
    replyToHash:extra.commentHash,replyHash:hash("reply"),occurredAt:w.now(),proof:hash("reply-proof")})).toThrow("dismissal");
  run("pause",{reason:"Protect the audience"});
  expect(() => triage(batch("normal",initial))).toThrow("Operations on hold");
  const refused = {...initial,text:"Please stop tagging me."};
  expect(save(batch("older-stop",refused))).toMatchObject({summary:{stale:1,refusals:1}});
  expect(run("contacts")).toMatchObject([{suppressed:true}]);
  expect(queue({includeClosed:true})).toMatchObject({totals:{comments:2,suppressed:1}});
  run("forget",{id:person.id});
  expect(run("contacts")).toEqual([]);
  run("resume",{reason:"Operator reviewed the hold"});
  const reimport = batch("after-erasure",initial,event("fresh-id","visitor","Maybe."));
  expect(save(reimport)).toMatchObject({summary:{withheld:2,changes:0}});
  expect(queue({includeClosed:true})).toMatchObject({total:1,items:[{status:"conflict"}]});
  save({op:"erase",selection,key:other.key,digest:other.digest,proof:hash("erase-request")});
  expect(save(batch("repeat-unlinked",extra))).toMatchObject({summary:{withheld:1,changes:0}});
  expect(queue({includeClosed:true})).toMatchObject({total:0});
  expect(tables.actions.list()).toHaveLength(1);
});

test("keeps manually reconciled provider text out of the export selector", async () => {
  const {w,run,tables,triage} = await setup();
  run("draft",{id:"manual",channel:"x",kind:"post",provider:true,accountId:"desk",target:"public",
    campaign:"classes",source:brief.url,body:"A second workshop.",review:"Operator checked",rights:"Original copy"});
  const action = tables.actions.get("manual");
  run("approve",{id:"manual",fingerprint:action.fingerprint,reviewer});
  w.store.transaction(() => reserve(tables,productId,"manual",w.now(),action.fingerprint));
  run("reconcile",{id:"manual",outcome:"confirmed",reviewer,evidence:"95030283"});
  expect(tables.actions.get("manual")).toMatchObject({state:{phase:"Confirmed"},confirmation:"operator"});
  expect(triage()).toMatchObject({total:1,items:[{selection:{postId:"weekend"}}]});
});

// spec/engine/index.md, "Identify the execution route and evidence for each action"
// spec/engine/index.md, "Triage owner exports without dispatching a response"
test("a successful X lookup of different copy by the same account never certifies operator evidence", async () => {
  const {w,file,run,tables,triage,post} = await setup();
  const service = await startSocialEmulator();
  onTestFinished(service.close);
  const other = await publishSocial(socialExamples.x,service);
  expect(other).toMatchObject({state:"confirmed",receipt:"100001"});
  expect(tables.accounts.get(post.accountId).providerId).toBe(socialExamples.x.accountId);
  const draft = {...post,id:"manual",body:"A second workshop."};
  expect(draft.body).not.toBe(socialExamples.x.text);
  run("draft",draft);
  const selected = {id:draft.id};
  const key = {...selected,fingerprint:tables.actions.get(draft.id).fingerprint};
  run("approve",{...key,reviewer});
  const event = diagnostic("http.server.request.start");
  const host = new URL(service.origin).host;
  const interrupt = (message:unknown) => {
    if (!message || typeof message !== "object" || !("request" in message)) return;
    const request = message.request;
    if (request instanceof IncomingMessage && request.headers.host === host &&
      request.method === "POST" && request.url === "/2/tweets") request.socket.destroy();
  };
  event.subscribe(interrupt);
  try {
    const {action} = await deliver(w,productId,{...key,intent:"rehearse"},{social:service});
    expect(action.state).toEqual({phase:"Uncertain",attempts:1});
    expect(action.receipt).toBeUndefined();
  } finally { event.unsubscribe(interrupt); }
  run("reconcile",{...selected,outcome:"confirmed",reviewer,evidence:other.receipt});
  const manual = tables.actions.get(draft.id);
  expect(manual).toMatchObject({state:{phase:"Confirmed"},confirmation:"operator",receipt:other.receipt});
  const history = tables.actionHistory(draft.id);
  const next = new Workspace(file);
  try {
    for (const workspace of [next,w]) {
      run("advance",{milliseconds:1_000});
      await expect(syncSocial(workspace,productId,selected,service)).resolves.toMatchObject({likes:7,comments:0});
      expect(tables.video.get(draft.id)).toMatchObject({likes:7,evidence:other.receipt});
      expect(tables.actions.get(draft.id)).toEqual(manual);
      expect(tables.actionHistory(draft.id)).toEqual(history);
      const status = S.decodeUnknownSync(S.Struct({ actions: S.Array(S.Struct({
        id: S.String, execution: S.Struct({ proof: S.String }),
      })) }))(run("status"));
      expect(status.actions.find(row => row.id === draft.id)?.execution.proof).toBe("Operator evidence");
      expect(triage()).toMatchObject({total:1,items:[{selection:{postId:"weekend"}}]});
    }
  } finally { next.close(); }
});

// spec/engine/index.md, "Identify the execution route and evidence for each action"
// spec/engine/index.md, "Triage owner exports without dispatching a response"
test("older metrics promotions remain unrecorded through later observations, reopen and erasure", async () => {
  const {w,file,run,tables,triage,selection} = await setup();
  const key = {id:"weekend"};
  const promoted = tables.actions.get(key.id);
  const legacy = {...promoted};
  delete legacy.confirmation;
  w.store.transaction(() => tables.actions.put(key.id,legacy,w.now(),"historical receipt without a source"));
  await expect(syncSocial(w,productId,key)).resolves.toMatchObject({likes:7});
  expect(run("action",key)).toEqual(legacy);
  expect(triage()).toMatchObject({total:0});
  const metrics = {spentCents:0,impressions:90,clicks:3};
  w.store.transaction(() => {
    tables.actions.put(key.id,promoted,w.now(),"independently verified social receipt");
    tables.actions.put(key.id,{...promoted,metrics},w.now(),"performance observed");
  });
  const next = new Workspace(file);
  try {
    const other = next.tables(productId);
    const head = next.store.verify();
    expect(other.actions.get(key.id)).toEqual({...legacy,metrics});
    expect(other.actions.find(key.id)).toEqual({...legacy,metrics});
    expect(other.actions.list()).toEqual([{...legacy,metrics}]);
    expect(next.run(productId,"status",{})).toMatchObject({actions:[{execution:{proof:"Source unrecorded"}}]});
    expect(next.run(productId,"social-triage",{})).toMatchObject({total:0});
    expect(() => triage({op:"queue",selection})).toThrow("exact owned");
    expect(next.store.verify()).toEqual(head);
    run("advance",{milliseconds:1_000});
    await expect(syncSocial(next,productId,key)).resolves.toMatchObject({likes:7});
    run("performance",{...metrics,actionId:key.id,observed:w.now(),evidence:"Later observation",impressions:94});
    expect(tables.actions.get(key.id).confirmation).toBeUndefined();
    expect(triage()).toMatchObject({total:0});
    const erased = {...promoted,erased:true};
    delete erased.receipt;
    w.store.transaction(() => tables.actions.put(key.id,erased,w.now(),"historical erasure"));
    expect(run("status")).toMatchObject({actions:[{execution:{proof:"Withheld"}}]});
    expect(other.actions.get(key.id).confirmation).toBeUndefined();
    await expect(syncSocial(next,productId,key)).rejects.toThrow("No recoverable social receipt");
    expect(triage()).toMatchObject({total:0});
  } finally { next.close(); }
});

// spec/engine/index.md, "Recover a publication with independent evidence"
test("a legacy unresolved X text ID cannot settle a post from counts and author alone", async () => {
  const {w,tables,run,triage} = await setup();
  const key = {id:"weekend"};
  const current = tables.actions.get(key.id);
  const held = {...current,state:{phase:"Uncertain" as const,attempts:1},pendingReceipt:current.receipt};
  delete held.receipt;
  delete held.confirmation;
  delete held.verifiedAt;
  w.store.transaction(() => tables.actions.put(key.id,held,w.now(),"legacy unresolved post"));
  const head = w.store.verify();
  await expect(syncSocial(w,productId,key)).rejects.toThrow("metrics alone");
  expect(run("action",key)).toEqual(held);
  expect(triage()).toMatchObject({total:0});
  expect(w.store.verify()).toEqual(head);
});
