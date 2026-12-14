import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Schema as S } from "effect";
import { expect, onTestFinished, test } from "vitest";
import { registerAsset } from "../src/assets.ts";
import { openRehearsal } from "../src/browser.ts";
import { deliver, syncSocial } from "../src/delivery.ts";
import { reserve, settle } from "../src/dispatch.ts";
import { Workspace } from "../src/engine.ts";
import { parse } from "../src/ledger.ts";
import { accountInput, brief, draft, limits, prospect } from "../src/records.ts";
import { runDue, schedule } from "../src/schedule.ts";
import { socialExamples, startSocialEmulator } from "../src/social.ts";
import { motionExamples } from "../src/vertical.ts";

const load = (name:string):unknown => JSON.parse(readFileSync(new URL("../../../examples/launch/" + name + ".json", import.meta.url),"utf8"));
const plan = parse(S.Struct({brief,limits}),load("product"));
const account = parse(accountInput,load("account"));
const lead = parse(prospect,load("prospect"));
const message = parse(draft,load("message"));
const id = plan.brief.id;
const bob = { ...lead, id:"bob", profiles:{email:"bob@others.example"} };
const channels = [...plan.brief.channels,"sales","vc","facebook","mastodon","craigslist","sms"];
const reviewer = "Rehearsal operator";
const approval = { evidence:"Provider confirmation", reviewer };
const post = { id:"new", campaign:"pilot", accountId:"social", kind:"post", target:"public", channel:"x",
  rights:"Studio owned", body:"The market opens on Sunday.", review:"Checked locally", source:message.source };

function folder() {
  const dir = mkdtempSync(join(tmpdir(),"gtm-e2e-"));
  onTestFinished(() => rmSync(dir,{recursive:true,force:true}));
  return dir;
}

function setup(file = ":memory:", simulated = true) {
  const w = new Workspace(file, simulated);
  onTestFinished(() => w.close());
  const add = (key:string) => w.create({ ...plan, brief:{...plan.brief, id:key, channels:[...new Set(channels)]} });
  add(id);
  const run = (command:string, value:unknown={}) => w.run(id, command, value);
  const tables = w.tables(id);
  run("account", account);
  run("contact", lead);
  function approve<T extends {id:string}>(input:T) {
    run("draft",input);
    const row = tables.actions.get(input.id);
    const release = {id:input.id, fingerprint:row.fingerprint};
    run("approve",{...release,reviewer});
    return { ...release, intent:"rehearse" };
  }
  return {w,add,run,tables,approve};
}

// spec/engine/index.md, "Story: Review one exact action before release"
// spec/engine/index.md, "Story: Qualify companies and manage introductions"
// spec/engine/index.md, "Story: Rehearse channel actions in the browser"
// spec/engine/index.md, "Story: Attribute responses and honor opt-outs"
test("persists a single confirmed browser delivery and counts unique human replies through erasure", {timeout:60_000}, async () => {
  const file = join(folder(),"cohort.sqlite");
  const {w,run,tables} = setup(file);
  const other = new Workspace(file);
  onTestFinished(() => other.close());
  const browser = await openRehearsal();
  onTestFinished(browser.close);
  expect(run("contacts",{segment:lead.segment,company:lead.company})).toMatchObject([{id:lead.id,score:60}]);
  expect(run("contacts",{industry:"Retail"})).toEqual([]);
  expect(() => run("contact",{...lead,id:"alias"})).toThrow("Existing identity");
  run("draft",{...message,scenario:"positive"});
  const {fingerprint} = tables.actions.get(message.id);
  const release = {id:message.id,fingerprint,intent:"rehearse"};
  expect(() => run("approve",{id:message.id,fingerprint:"wrong",reviewer})).toThrow("Refused");
  await expect(deliver(w,id,release,{browser})).rejects.toThrow("Unapproved");
  expect(await browser.inbox(id,account.id)).toEqual([]);
  run("approve",{id:message.id,fingerprint,reviewer});
  await expect(deliver(w,id,{...release,intent:"publish"},{browser})).rejects.toThrow("intent");
  const started = deliver(w,id,release,{browser});
  expect(() => other.run(id,"reconcile",{id:message.id,...approval,outcome:"cancelled"})).toThrow("Active execution");
  await expect(deliver(other,id,release,{browser})).rejects.toThrow("outstanding");
  const result = await started;
  expect(result.action.state).toEqual({phase:"Confirmed",attempts:1});
  expect(result.replies).toMatchObject([{type:"positive",human:true}]);
  const [reply] = await browser.inbox(id,account.id);
  expect(run("reply",reply)).toEqual(result.replies[0]);
  expect(() => run("reply",{...reply,from:"someone@else.example"})).toThrow("sender");
  run("reply",{...reply,id:"away",body:"Out of office",headers:{"auto-submitted":"auto-replied"}});
  run("reply",{...reply,id:"again",body:"Thanks for sharing."});
  expect(run("status")).toMatchObject({totals:{sent:1,replies:1,positive:1,responseBps:10000}});
  const sale = {id:"sale",event:"sale",actionId:message.id,evidence:"Order 1",valueCents:750};
  expect(run("attribute",sale)).toEqual(run("attribute",sale));
  expect(() => run("attribute",{...sale,valueCents:800})).toThrow("Conflicting");
  run("attribute",{...sale,id:"partial",event:"refund",originalId:"sale",valueCents:100});
  expect(() => run("attribute",{...sale,id:"excess",event:"refund",originalId:"sale"})).toThrow("exceeds");
  run("forget",{id:lead.id});
  expect(() => run("draft",message)).toThrow("already used");
  expect(tables.contacts.list()).toEqual([]);
  expect(tables.actions.get(message.id)).toMatchObject({erased:true,state:{phase:"Confirmed"}});
  expect(JSON.stringify(tables.actions.list())).not.toContain(lead.profiles.email);
  expect(other.run(id,"status")).toMatchObject({totals:{sent:1,replies:1,revenueCents:650}});
  expect(other.store.verify()).toEqual(w.store.verify());
  const restored = new Workspace(file);
  try {
    expect(restored.run(id,"status")).toMatchObject({totals:{sent:1,replies:1}});
    expect(() => new Workspace(file,false)).toThrow("Cannot mix");
  } finally { restored.close(); }
});

// spec/engine/index.md, "Story: Freeze operations and separate product accounts"
// spec/engine/index.md, "Story: Attribute responses and honor opt-outs"
// spec/engine/index.md, "Story: Qualify companies and manage introductions"
test("propagates opt-outs through existing alias chains, future imports and a prior approval", () => {
  const {w,run,add,tables,approve} = setup();
  add("bridge");
  add("last");
  add("later");
  const gmail = "first.last+news@googlemail.com";
  const phone = "+12025550135";
  w.run("bridge","contact",{...lead,profiles:{instagram:"https://www.instagram.com/example_mira/",email:gmail}});
  w.run("last","contact",{...lead,profiles:{email:"firstlast@gmail.com",sms:phone}});
  const release = approve(message);
  w.run("last","stop",{contactId:lead.id,reason:"Declined"});
  w.run("later","contact",{...lead,profiles:{whatsapp:phone,x:"@demo"}});
  for (const key of [id,"bridge","last","later"]) expect(w.run(key,"contacts")).toMatchObject([{suppressed:true}]);
  expect(() => w.store.transaction(() => reserve(tables,id,release.id,w.now(),release.fingerprint))).toThrow("suppressed");
  expect(tables.actions.get(release.id).state).toEqual({phase:"Approved",attempts:0});
  w.run("bridge","account",{...account,sender:gmail});
  expect(() => w.run("last","account",{...account,sender:"FirstLast@gmail.com",channel:"sales"})).toThrow("another account");
  run("account",{...account,id:"social",channel:"x",providerId:"123",sender:"@p"});
  expect(() => w.run("bridge","account",{...account,id:"x",channel:"x",providerId:"123",sender:"@other"})).toThrow("another account");
});

// spec/engine/index.md, "Story: Lease a healthy account and resolve takeover"
// spec/engine/index.md, "Story: Freeze operations and separate product accounts"
// spec/engine/index.md, "Story: Coordinate parallel agents"
test("rechecks the holder, fresh telemetry, takeover and global stop independently at execution", () => {
  const {w,run,add,tables,approve} = setup();
  add("second");
  run("advance",{milliseconds:0});
  run("account",{...account,id:"social",channel:"x",sender:"studio",device:true});
  const review = approve(post);
  const request = {id:"social",worker:"device",seconds:300,online:true,battery:55,temperature:22,voip:false};
  const reading = {worker:request.worker,online:true,battery:55,temperature:22,observed:w.now()};
  const claim = (value?:unknown) => w.store.transaction(() => reserve(tables,id,post.id,w.now(),review.fingerprint,{reading:value}));
  for (const bad of [{battery:81},{voip:true},{seconds:301},{online:false},{temperature:42}]) {
    expect(() => run("lease",{...request,...bad})).toThrow("Unsafe");
  }
  const first = S.decodeUnknownSync(S.Struct({token:S.String}))(run("lease",request));
  expect(first.token).toBeTruthy();
  expect(() => run("lease",request)).toThrow("busy");
  expect(() => claim()).toThrow("requires a current lease");
  const challenge = {id:"social",evidence:"Account challenge"};
  run("challenge",challenge);
  expect(() => run("lease",request)).toThrow("Unsafe");
  run("resolve",challenge);
  const leased = S.decodeUnknownSync(S.Struct({token:S.String}))(run("lease",request));
  expect(first.token).not.toBe(leased.token);
  const current = {...reading,token:leased.token};
  for (const bad of [{token:"wrong"},{worker:"other"},{temperature:45},{observed:w.now()-30000}]) {
    expect(() => claim({...current,...bad})).toThrow("Device holder");
  }
  expect(tables.devices.get("social").used).toBe(0);
  run("lockdown",{reviewer,reason:"Pause all work"});
  w.run("second","resume",{reason:"New funding"});
  expect(() => w.claim("second",{agent:"worker"})).toThrow("eligible");
  expect(() => claim(current)).toThrow("paused");
  run("unlock",{reviewer,reason:"Cleared"});
  expect(w.claim("second",{agent:"worker"}).token).toBeTruthy();
  run("advance",{milliseconds:300000});
  expect(() => claim(current)).toThrow("lease");
  const final = S.decodeUnknownSync(S.Struct({token:S.String}))(run("lease",request));
  expect(claim({...current,token:final.token,observed:w.now()}).state.phase).toBe("Reserved");
  expect(tables.devices.get("social").used).toBe(1);
});

// spec/engine/index.md, "Story: Enrich a selected professional through Apollo"
test("holds one credit per match, verifies the exact search, purges stopped subjects and expires stale selections", async () => {
  const {w,run} = setup();
  const apollo = w.apollo(id);
  const [choice] = await apollo.search(load("apollo"));
  expect(choice.row.email).toBeUndefined();
  const selection = {id:choice.row.id, fingerprint:choice.fingerprint, reviewer, adultConfirmed:true};
  await expect(apollo.enrich(selection)).rejects.toThrow("billing");
  run("limits",{...plan.limits,armed:true,apolloDaily:1});
  await expect(apollo.enrich({...selection,fingerprint:"different"})).rejects.toThrow("fresh exact");
  await expect(apollo.enrich({...selection,adultConfirmed:false})).rejects.toThrow();
  const match = await apollo.enrich(selection);
  expect(match).toMatchObject({cached:false,person:{verified:true}});
  expect(await apollo.enrich(selection)).toMatchObject({cached:true});
  expect(apollo.usage()).toHaveLength(1);
  const data = apollo.contact(selection.id);
  expect(data.basis).toBe("research");
  run("contact",{...bob,...data});
  run("stop",{contactId:bob.id,reason:"Suppression requested"});
  expect(() => apollo.contact(selection.id)).toThrow();
  expect((await apollo.search(load("apollo"))).map(row => row.row.id)).not.toContain(selection.id);
  run("advance",{milliseconds:86400000});
  await expect(apollo.enrich(selection)).rejects.toThrow();
});

// spec/engine/index.md, "Story: Freeze operations and separate product accounts"
// spec/engine/index.md, "Story: Review one exact action before release"
test("requires the enrolled live operator on reopen and rejects unaudited document injection", () => {
  const file = join(folder(),"operator.sqlite");
  const w = new Workspace(file,false);
  w.create(plan);
  w.close();
  const again = new Workspace(file,false);
  expect(() => again.run(id,"advance",{milliseconds:1})).toThrow("live clock");
  again.close();
  writeFileSync(file+".operator-key",Buffer.alloc(32));
  expect(() => new Workspace(file,false)).toThrow("Unauthorized");
  const db = new DatabaseSync(file);
  db.exec("INSERT INTO documents VALUES ('test','extra','orphan',1,'{}')");
  db.close();
  expect(() => new Workspace(file,false)).toThrow("Untracked");
});

// spec/engine/index.md, "Story: Qualify a job, recruiting mandate or compute deal"
// spec/engine/index.md, "Story: Qualify companies and manage introductions"
test("tracks an opportunity from supported evidence to a terminal outcome in each motion", () => {
  for (const [motion,details] of Object.entries(motionExamples)) {
    const w = new Workspace(":memory:");
    try {
      w.create({brief:{...plan.brief,motion}});
      const key = "target";
      const act = (stage:string, cents=0) => w.run(id,"stage",{id:key,stage,evidence:"Meeting notes",cents});
      expect(w.run(id,"opportunity",{id:key,details,evidence:"Brief"})).toMatchObject({review:{ready:true}});
      expect(() => act("offer")).toThrow();
      const stages = motion === "job" ? ["applied","interview","offer","accepted"] :
        motion === "recruit" ? ["introduced","interview","offer","accepted"] :
        motion === "fundraise" ? ["meeting","diligence","soft","committed"] : ["meeting","proposal","won"];
      for (const stage of stages) {
        const monetary = ["won","committed"].includes(stage);
        if (monetary) expect(() => act(stage)).toThrow();
        expect(act(stage,monetary ? 500 : 0)).toMatchObject({stage});
      }
      expect(() => act("lost")).toThrow();
    } finally { w.close(); }
  }
});

// spec/engine/index.md, "Story: Produce and track marketing videos"
// spec/engine/index.md, "Story: Publish reviewed social content and reconcile delivery"
test("reconciles a pending upload only after the provider confirms publication and stores measurement history", async () => {
  const {w,tables,run,approve} = setup();
  const provider = socialExamples.youtube;
  const path = join(folder(),"movie.mp4");
  writeFileSync(path,Buffer.from(provider.videoBase64,"base64"));
  const service = await startSocialEmulator();
  onTestFinished(service.close);
  run("account",{...account,id:"social",channel:"youtube",sender:"studio",providerId:provider.accountId});
  registerAsset(w,id,{id:"cut",path,description:"Test video"});
  for (const step of [{stage:"VideoScript"},{stage:"VideoVoiceRender",safetyLintPass:true},{stage:"VideoQa",qaApproved:true}]) {
    run("asset-review",{id:"cut",evidence:"Reviewed",...step});
  }
  const later = w.now()+100000;
  const release = approve({...post,asset:"cut",channel:"youtube",subject:"Trailer",madeForKids:false,privacy:"public",synthetic:false,
    dueAt:later,provider:true});
  const upload = () => deliver(w,id,{...release,path},{social:service});
  await expect(upload()).rejects.toThrow("schedule");
  run("advance",{milliseconds:110000});
  writeFileSync(path,Buffer.concat([Buffer.from(provider.videoBase64,"base64"),Buffer.from([1])]));
  await expect(upload()).rejects.toThrow("differs");
  writeFileSync(path,Buffer.from(provider.videoBase64,"base64"));
  const {action} = await upload();
  expect(action.state.phase).toBe("Uncertain");
  expect(tables.accounts.get("social").takeover).toBe(false);
  expect(action.pendingReceipt).toMatch(/^upload:/);
  await expect(syncSocial(w,id,{id:post.id},service)).rejects.toThrow("not confirmed");
  run("challenge",{id:"social",evidence:"Security prompt"});
  expect(tables.accounts.get("social").takeover).toBe(true);
  await expect(syncSocial(w,id,{id:post.id},service)).rejects.toThrow("healthy");
  expect(() => run("reconcile",{id:post.id,reviewer,outcome:"confirmed",evidence:action.pendingReceipt})).toThrow("pending upload");
  run("resolve",{id:"social",evidence:"Reviewed in Studio"});
  await expect(syncSocial(w,id,{id:post.id},service)).rejects.toThrow();
  const published = await fetch(service.origin+"/_rehearsal/publish",{method:"POST",
    headers:{"content-type":"application/json",authorization:"Bearer rehearsal-youtube"},body:JSON.stringify({receipt:action.pendingReceipt})});
  expect(published.ok).toBe(true);
  expect(await syncSocial(w,id,{id:post.id},service)).toMatchObject({views:83,likes:7});
  expect(tables.creative.get("cut").stage).toBe("VideoMeasured");
  await expect(upload()).rejects.toThrow();
  const sample = {actionId:post.id,evidence:"Studio",observed:w.now(),views:120,completions:58};
  expect(() => run("measure",sample)).toThrow("stale");
  run("advance",{milliseconds:100});
  expect(() => run("measure",{...sample,observed:w.now(),completions:121})).toThrow();
  run("measure",{...sample,observed:w.now()});
  expect(run("history",{id:post.id})).toHaveLength(2);
  expect(run("status")).toMatchObject({videos:[{views:120,completionBps:4833}]});
});

// spec/engine/index.md, "Story: Publish reviewed social content and reconcile delivery"
test("rejects unsupported private visibility, keeps partial engagement and never aliases successive rehearsal receipts", async () => {
  const {w,run,approve,tables} = setup();
  run("account",{...account,id:"social",channel:"mastodon",sender:"studio",providerId:socialExamples.mastodon.accountId});
  const data = {...post,channel:"mastodon",provider:true};
  expect(() => run("draft",{...data,privacy:"private"})).toThrow("Visibility");
  for (const name of ["one","two"]) {
    const result = await deliver(w,id,approve({...data,id:name}));
    expect(result.action.state.phase).toBe("Confirmed");
    expect(tables.video.get(name)).toMatchObject({views:null,likes:7,comments:0,shares:2});
  }
  expect(tables.actions.get("one").receipt).not.toBe(tables.actions.get("two").receipt);
  expect(run("status")).toMatchObject({videos:[]});
});

// spec/engine/index.md, "Story: Rehearse channel actions in the browser"
// spec/engine/index.md, "Story: Review one exact action before release"
test("recovers a lost receipt with a lookup and refuses a second send", {timeout:60000}, async () => {
  const {w,run,approve,tables} = setup();
  const browser = await openRehearsal();
  onTestFinished(browser.close);
  const release = approve({...message,scenario:"timeout"});
  const {action} = await deliver(w,id,release,{browser});
  expect(action.state.phase).toBe("Uncertain");
  await expect(deliver(w,id,release,{browser})).rejects.toThrow();
  const lookup = await browser.lookup(action.packet);
  expect(lookup.state).toBe("confirmed");
  run("reconcile",{id:message.id,outcome:"confirmed",reviewer,evidence:lookup.receipt});
  expect(tables.actions.get(message.id).state).toEqual({phase:"Confirmed",attempts:1});
  expect(() => w.store.transaction(() => settle(tables,{id:message.id,reviewer,outcome:"cancelled",evidence:"Late"},w.now()))).toThrow();
});

// spec/engine/index.md, "Story: Publish reviewed social content and reconcile delivery"
// spec/engine/index.md, "Story: Review one exact action before release"
test("a due list publishes one approved revision and leaves other work for review", async () => {
  const {w,run,approve,tables} = setup();
  run("advance",{milliseconds:0});
  run("account",{...account,id:"social",channel:"x",sender:"studio",providerId:socialExamples.x.accountId});
  const data = {...post,provider:true,dueAt:w.now()+5000};
  run("draft",{...data,id:"other"});
  const release = approve(data);
  const items = [release];
  expect(schedule(w,id).posts.map(p => p.status).sort()).toEqual(["review","scheduled"]);
  await expect(runDue(w,id,{items:[release,release]})).rejects.toThrow("only once");
  await expect(runDue(w,id,{items:[{...release,fingerprint:"different"}]})).rejects.toThrow("reviewed version");
  expect(await runDue(w,id,{items})).toMatchObject({results:[{status:"scheduled"}]});
  run("advance",{milliseconds:5000});
  expect(schedule(w,id).posts.find(row => row.id === post.id)?.status).toBe("due");
  run("pause",{reason:"check"});
  expect(await runDue(w,id,{items})).toMatchObject({results:[{status:"blocked"}]});
  expect(tables.actions.get(post.id).state.attempts).toBe(0);
  run("resume",{reason:"complete"});
  expect(await runDue(w,id,{items})).toMatchObject({results:[{status:"Confirmed"}]});
  expect(await runDue(w,id,{items})).toMatchObject({results:[{status:"skipped"}]});
  expect(tables.actions.get(post.id).state.attempts).toBe(1);
  expect(schedule(w,id).posts.map(row => row.id)).toEqual(["other"]);
  expect(tables.actions.get("other").state.phase).toBe("Draft");
});

// spec/engine/index.md, "Story: Qualify companies and manage introductions"
// spec/engine/index.md, "Story: Attribute responses and honor opt-outs"
test("permission is a separate review with immutable prior routes and an opt-out fence", () => {
  const {run,tables} = setup();
  const person = {...bob,basis:"research",permission:"Unverified"};
  run("contact",person);
  const review = {id:bob.id,basis:"consent",adultConfirmed:true,permission:"Opted into venue pilots",
    source:"https://venue.example/interview",profiles:{x:"@example_bob"}};
  const reviewNow = () => run("contact-review",review);
  const {preview} = S.decodeUnknownSync(S.Struct({preview:S.String}))(reviewNow());
  expect(tables.contacts.get(bob.id).basis).toBe("research");
  expect(() => run("contact-review",{...review,preview,reviewer,permission:"Changed"})).toThrow("Stale");
  expect(() => run("contact-review",{...review,profiles:{email:"other@example.com"}})).toThrow("Preserve");
  expect(() => run("contact-review",{...review,profiles:{instagram:lead.profiles.instagram}})).toThrow("another contact");
  expect(run("contact-review",{...review,preview,reviewer})).toMatchObject({committed:true,contact:{basis:"consent",
    profiles:{email:bob.profiles.email,x:"@example_bob"}}});
  run("stop",{contactId:bob.id,reason:"phone request"});
  expect(reviewNow).toThrow("Suppressed");
  run("forget",{id:bob.id});
  expect(tables.permissions.find(bob.id)).toBeUndefined();
});
