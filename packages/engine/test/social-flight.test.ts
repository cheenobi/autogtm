// spec/engine/index.md, "Story: Freeze and isolate products"
// spec/engine/index.md, "Story: Publish social posts"
import { creativeReport } from "../src/creative-report.ts";
import { channel as diagnostic } from "node:diagnostics_channel";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { IncomingMessage } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Schema as S } from "effect";
import { expect, onTestFinished, test } from "vitest";
import { registerAsset } from "../src/assets.ts";
import { startCommunityEmulator } from "../src/community.ts";
import { conversations } from "../src/conversations.ts";
import { deliver, finishUpload, syncSocial } from "../src/delivery.ts";
import { Workspace } from "../src/engine.ts";
import { startOrganic } from "../src/organic.ts";
import { continueReel } from "../src/social-continuation.ts";
import { pinsExample } from "../src/pins.ts";
import { linkedinExample } from "../src/professional.ts";
import { publishSocial, socialExamples, startSocialEmulator, xVideoExample } from "../src/social.ts";
import { threadsExample } from "../src/threads.ts";

const examples = {...socialExamples,threads:threadsExample,linkedin:linkedinExample,pinterest:pinsExample};
const product = "notes";
const reason = {reason:"Review this launch"};
const stop = {...reason,reviewer:"Second operator"};
const release = {id:"opening"};

async function setup(channel:keyof typeof examples,options:{instagram?:string;x?:string;device?:boolean;upload?:string}={}) {
  const folder = mkdtempSync(join(tmpdir(),"social-flight-"));
  const file = join(folder,"campaign.sqlite");
  const primary = new Workspace(file);
  const operator = new Workspace(file);
  const service = options.instagram || options.x || options.upload ?
    await startSocialEmulator(0,100000,undefined,options.instagram,options.x,options.upload)
    : await startOrganic(channel,100000);
  let closed = false;
  const disconnect = () => {primary.close();closed=true;};
  onTestFinished(async () => {
    await service.close();
    operator.close();
    if (!closed) primary.close();
    rmSync(folder,{recursive:true,force:true});
  });
  const run = (command:string,value:unknown) => primary.run(product,command,value);
  const change = (command:string,value:unknown) => operator.run(product,command,value);
  const account = {id:"studio",channel,sender:"Studio",providerId:examples[channel].accountId,
    dailyCap:6,warmupDay:4,suspended:false,linkFree:false,risk:0,...(options.device ? {device:true} : {})};
  primary.create({brief:{id:product,name:"Field Notes",description:"Sound walks",audience:"Venues",
    url:pinsExample.link,markets:["Queens"],goals:["Pilot"],channels:[channel]}});
  run("account",account);
  const image = channel === "pinterest";
  const video = ["x","youtube","tiktok","instagram"].includes(channel);
  const path = join(folder,image ? "still.png" : "cut.mp4");
  const fileInput = image || video ? {path} : {};
  let digest = "";
  if (image || video) {
    writeFileSync(path,Buffer.from(image ? pinsExample.imageBase64 : xVideoExample.videoBase64,"base64"));
    digest = registerAsset(primary,product,{id:"creative",path,description:"Reviewed rehearsal"}).digest;
    const review = {id:"creative",evidence:"Studio original"};
    if (video) {
      run("asset-review",{...review,stage:"VideoScript"});
      run("asset-review",{...review,stage:"VideoVoiceRender",safetyLintPass:true});
    }
    run("asset-review",{...review,stage:"VideoQa",safetyLintPass:true,qaApproved:true});
  }
  run("draft",{
    ...release,accountId:account.id,channel,kind:"post",provider:true,campaign:"launch",source:pinsExample.link,
    target:image ? pinsExample.boardId : channel === "youtube" ? "unlisted" : channel === "tiktok" ? "creator-inbox" : "public",
    body:"Workshop doors open on Saturday.",review:"Reviewed copy",rights:"Original studio material",
    ...(image || video ? {asset:"creative"} : {}),...(image || channel === "x" ? {original:true} : {}),
    ...(image ? {subject:pinsExample.title,altText:pinsExample.altText,link:pinsExample.link} : {}),
    ...(channel === "youtube" ? {subject:"Workshop opening",madeForKids:false,privacy:"unlisted",synthetic:true} : {}),
    ...(channel === "instagram" ? {videoUrl:"https://media.example.com/"+digest+".mp4"} : {}),
  });
  const tables = primary.tables(product);
  const input = {...release,fingerprint:tables.actions.get(release.id).fingerprint};
  run("approve",{...input,reviewer:"Rehearsal operator"});
  const args = {...input,...fileInput,intent:"rehearse"};
  const send = () => deliver(primary,product,args,{social:service});
  return {primary,operator,account,change,service,send,run,tables,args,disconnect,file};
}

function observe(origin:string, record:(path:string)=>void) {
  const event = diagnostic("http.server.response.finish");
  const host = new URL(origin).host;
  const listener = (message:unknown) => {
    if (!message || typeof message !== "object" || !("request" in message)) return;
    const req = message.request;
    if (!(req instanceof IncomingMessage) || req.headers.host !== host || !req.url) return;
    record(req.method+" "+req.url.split("?")[0]);
  };
  event.subscribe(listener);
  onTestFinished(() => { event.unsubscribe(listener); });
}

function interrupt(origin:string, trigger:string, act:()=>void, occurrence=1) {
  const observed:string[] = [];
  let fired = 0;
  let error:unknown;
  observe(origin,path => {
    observed.push(path);
    if (path === trigger && --occurrence === 0) {
      fired = observed.length;
      try { act(); } catch (cause) { error = cause; }
    }
  });
  return () => {
    if (error) throw new Error("Concurrent operator action failed", { cause: error });
    expect(fired).toBeGreaterThan(0);
    expect(observed.slice(fired).filter(row => !row.startsWith("GET "))).toEqual([]);
    return observed;
  };
}

test.each([
  ["x","POST /2/media/upload/initialize","Uncertain"],
  ["x","POST /2/media/upload/100001/append","Uncertain"],
  ["x","GET /2/media/upload","Uncertain"],
  ["instagram","GET /v27.0/100001","Uncertain"],
  ["threads","GET /v1.0/100001","Uncertain"],
  ["youtube","POST /upload/youtube/v3/videos","Uncertain"],
  ["tiktok","POST /v2/post/publish/inbox/video/init/","Uncertain"],
  ["linkedin","GET /rest/posts","Cancelled"],
  ["pinterest","GET /v5/boards/501","Cancelled"],
  ["facebook","GET /v27.0/me","Cancelled"],
] as const)("a second workspace stops %s immediately after %s",async (channel,route,phase) => {
  const {operator,service,change,send,tables} = await setup(channel);
  const verify = interrupt(service.origin,route,() => {
    if (operator.tables(product).actions.get(release.id).state.phase !== "Reserved") throw new Error("Expected active delivery");
    change("lockdown",stop);
  });
  const {action} = await send();
  verify();
  expect(action.state).toMatchObject({phase,attempts:1});
  expect(action.receipt).toBeUndefined();
  expect(action.result).toContain("Social write stopped");
  if (channel === "x") expect(action.pendingReceipt).toMatch(/^upload:x:(partial|processing):/);
  if (channel === "threads" || channel === "instagram") expect(action.pendingReceipt).toBe("container:100001");
  expect(tables.control.get("lockdown").locked).toBe(true);
  change("unlock",stop);
  await expect(send()).rejects.toThrow();
  expect(tables.actions.get(release.id).state.attempts).toBe(1);
  verify();
});

test.each(["pause","resume","challenge","resolve","suspend","risk","expiry","revoke"])(
  "checks the last X account read before post creation after %s",async action => {
    const {primary,account,service,change,send,tables} = await setup("x");
    const verify = interrupt(service.origin,"GET /2/users/me",() => {
      if (action === "pause" || action === "resume") change("pause",reason);
      if (action === "resume") change("resume",reason);
      const event = {id:account.id,evidence:"Account review"};
      if (action === "challenge" || action === "resolve") change("challenge",event);
      if (action === "resolve") change("resolve",event);
      if (action === "suspend") change("account",{...account,suspended:true});
      if (action === "risk") change("account",{...account,risk:50});
      if (action === "expiry") change("advance",{milliseconds:600000});
      if (action === "revoke") change("asset-review",{id:"creative",stage:"VideoQa",qaApproved:false,evidence:"Correction needed"});
    },2);
    const result = await send();
    const observed = verify();
    expect(observed).toContain("POST /2/media/upload/100001/finalize");
    expect(observed).not.toContain("POST /2/tweets");
    expect(result.action).toMatchObject({state:{phase:"Uncertain",attempts:1}});
    expect(result.action.pendingReceipt).toMatch(/^upload:x:processing:/);
    expect(tables.video.find(release.id)).toBeUndefined();
    if (action === "pause") {
      await expect(syncSocial(primary,product,release,service)).rejects.toThrow("No post creation attempted");
      expect(verify().filter(row => row === "GET /2/media/upload")).toHaveLength(2);
    }
    expect(tables.actions.get(release.id).receipt).toBeUndefined();
  },
);

test("retains an issued post and permits receipt verification during lockdown without another write",async () => {
  const {primary,service,change,send,tables} = await setup("x");
  const verify = interrupt(service.origin,"POST /2/tweets",() => change("lockdown",stop));
  const {action} = await send();
  expect(action.state.phase).toBe("Confirmed");
  expect(tables.control.get("lockdown").locked).toBe(true);
  expect(await syncSocial(primary,product,release,service)).toMatchObject({views:67});
  expect(verify().filter(row => row === "POST /2/tweets")).toHaveLength(1);
});

test("stops an explicit local creator publish until the operator reopens the product",async () => {
  const {primary,change,args,tables} = await setup("youtube");
  const {action} = await deliver(primary,product,args);
  expect(action.pendingReceipt).toMatch(/^upload:/);
  change("pause",reason);
  await expect(finishUpload(primary,product,release)).rejects.toThrow("Social write stopped");
  expect(tables.actions.get(release.id).state.phase).toBe("Uncertain");
  change("resume",reason);
  await expect(finishUpload(primary,product,release)).resolves.toMatchObject({views:83});
  expect(tables.actions.get(release.id).state.attempts).toBe(1);
});

// spec/engine/index.md, "Story: Attribute replies and honor opt-outs"
test("a stop during a community refresh prevents the reply and keeps opt-out evidence visible",async () => {
  const {primary,change,run,send} = await setup("instagram");
  expect((await send()).action.state.phase).toBe("Confirmed");
  const server = await startCommunityEmulator();
  onTestFinished(server.close);
  const api = conversations(primary,product,server);
  const parent = {postId:release.id};
  await api.seed(parent);
  const [question] = (await api.pull(parent)).comments;
  const {action} = api.draft({...parent,key:question.key,digest:question.digest,id:"answer",text:"We open at noon on Saturday."});
  const selected = {id:action.packet.id,fingerprint:action.fingerprint};
  run("approve",{...selected,reviewer:"Moderator"});
  const verify = interrupt(server.origin,"GET /v27.0/100002/comments",() => change("lockdown",stop));
  const result = await api.release(selected);
  verify();
  expect(result.outcome.state).not.toBe("confirmed");
  expect(server.replies()).toHaveLength(0);
  expect(api.inbox(parent).comments).toEqual(expect.arrayContaining([expect.objectContaining({blocked:true})]));
});

// spec/engine/index.md, "Story: Publish social posts"
test.each([
  ["x","GET /2/tweets/100002",67],
  ["instagram","GET /v27.0/100002",83],
] as const)("persists the %s acknowledgement before verification, survives a closed sender and finishes only after lease expiry",async (channel,route,views) => {
  const {disconnect,operator,send,service,change,args} = await setup(channel);
  const tables = operator.tables(product);
  const verify = interrupt(service.origin,route,disconnect);
  await expect(send()).rejects.toThrow();
  verify();
  const row = tables.actions.get(release.id);
  expect(row).toMatchObject({state:{phase:"Reserved",attempts:1},providerStage:"candidate"});
  expect(row.pendingReceipt).toMatch(channel === "x" ? /^upload:x:check:100002:/ : /^container:100001:media:100002$/);
  expect(row.receipt).toBeUndefined();
  expect(tables.simulation.get(release.id).originHash).toBeTruthy();
  await expect(syncSocial(operator,product,release,service)).rejects.toThrow("active execution");
  change("advance",{milliseconds:600001});
  const operatorInput = {...release,postId:"100003",fingerprint:args.fingerprint,reviewer:"Reviewer"};
  await expect(syncSocial(operator,product,operatorInput,service)).rejects.toThrow();
  expect(() => change("reconcile",{...release,outcome:"confirmed",evidence:"100002",reviewer:"Reviewer"})).toThrow("social-metrics");
  expect(tables.actions.get(release.id).state.phase).toBe("Reserved");
  expect(await syncSocial(operator,product,release,service)).toMatchObject({views});
  expect(tables.actions.get(release.id).state).toEqual({phase:"Confirmed",attempts:1});
  expect(tables.actions.get(release.id).confirmation).toBe("provider");
  expect(tables.actions.get(release.id).pendingReceipt).toBeUndefined();
  verify();
});

// spec/engine/index.md, "YouTube and TikTok publications are confirmed by exact provider status"
async function creatorPublish(origin:string, channel:"youtube"|"tiktok", receipt:string) {
  const response = await fetch(origin+"/_rehearsal/publish",{method:"POST",redirect:"error",
    headers:{"content-type":"application/json",authorization:"Bearer rehearsal-"+channel},body:JSON.stringify({receipt})});
  expect(response.status).toBe(200);
  const result:unknown = await response.json();
  return S.decodeUnknownSync(S.Struct({id:S.NonEmptyString}))(result).id;
}

// spec/engine/index.md, "Story: Publish social posts"
// spec/engine/index.md, "YouTube and TikTok publications are confirmed by exact provider status"
test.each([
  ["youtube",false],["youtube",true],["tiktok",false],["tiktok",true],
] as const)("reopens an interrupted %s upload after expiry with manual uncertainty %s and reads the same publication once",async (channel,manual) => {
  const {file,disconnect,service,send,args,run} = await setup(channel);
  run("advance",{milliseconds:1});
  const youtube = channel === "youtube";
  const requests:string[] = [];
  observe(service.origin,path => requests.push(path));
  const stopped = interrupt(service.origin,youtube ? "GET /youtube/v3/videos" : "PUT /video/",disconnect);
  await expect(send()).rejects.toThrow();
  stopped();
  const next = new Workspace(file);
  onTestFinished(() => next.close());
  const tables = next.tables(product);
  const row = tables.actions.get(release.id);
  const pending = youtube ? "upload:yyyyy100001" : "inbox:v_inbox_file~v2.100001";
  expect(row).toMatchObject({state:{phase:"Reserved",attempts:1},pendingReceipt:pending,
    providerStage:youtube ? "candidate" : "upload",fingerprint:args.fingerprint,
    packet:{accountId:"studio",assetHash:xVideoExample.assetHash,channel,target:youtube ? "unlisted" : "creator-inbox"}});
  expect(row.receipt).toBeUndefined();
  expect(row.providerSubmittedAt).toBeGreaterThan(0);
  expect(row.flight?.until).toBe(next.now()+600000);
  const source = tables.simulation.get(release.id);
  expect(source.originHash).toMatch(/^[a-f0-9]{64}$/);
  expect(source.state).toBeUndefined();
  const attempts = next.store.activity(product).filter(event => event.collection === "social-upload");
  expect(attempts).toHaveLength(1);
  const review = {...release,reviewer:"Creator",outcome:"uncertain",evidence:"Upload interrupted"};
  await expect(syncSocial(next,product,release,service)).rejects.toThrow("active execution");
  expect(() => next.run(product,"reconcile",review)).toThrow("Active execution");
  next.run(product,"advance",{milliseconds:600000});
  if (manual) {
    next.run(product,"reconcile",review);
    expect(tables.actions.get(release.id).flight).toBeUndefined();
  }
  const held = tables.actions.get(release.id);
  expect(held).toMatchObject({state:{phase:manual ? "Uncertain" : "Reserved",attempts:1},
    providerSubmittedAt:row.providerSubmittedAt,reservedAt:row.reservedAt,pendingReceipt:pending,providerStage:row.providerStage});
  expect(tables.simulation.get(release.id)).toEqual(source);
  for (const evidence of [pending.split(":")[1],"Reviewed publication"]) {
    expect(() => next.run(product,"reconcile",{...review,outcome:"confirmed",evidence})).toThrow();
  }
  await expect(syncSocial(next,product,release,service)).rejects.toThrow(youtube ? "not confirmed" : "single public");
  expect(tables.actions.get(release.id)).toEqual(held);
  expect(tables.samples.list()).toHaveLength(0);
  const postId = await creatorPublish(service.origin,channel,pending);
  expect(() => next.run(product,"reconcile",{...review,outcome:"confirmed",evidence:postId})).toThrow();
  await expect(syncSocial(next,product,{...release,postId:"100002",fingerprint:args.fingerprint,reviewer:"Creator"},service)).rejects.toThrow();
  const before = requests.length;
  await expect(syncSocial(next,product,release,service)).resolves.toMatchObject({views:83,likes:7});
  const verified = tables.actions.get(release.id);
  expect(verified).toMatchObject({state:{phase:"Confirmed",attempts:1},receipt:postId,confirmation:"provider"});
  expect(verified.pendingReceipt).toBeUndefined();
  expect(verified.providerStage).toBeUndefined();
  expect(tables.samples.list()).toMatchObject([{actionId:release.id,evidence:postId,views:83}]);
  expect(tables.creative.get("creative").stage).toBe("VideoMeasured");
  await expect(deliver(next,product,args,{social:service})).rejects.toThrow();
  expect(requests.slice(before).filter(path => path !== "GET /health")).toEqual(youtube ?
    ["GET /youtube/v3/channels","GET /youtube/v3/videos"] :
    ["GET /v2/user/info/","POST /v2/post/publish/status/fetch/","POST /v2/video/query/"]);
  expect(requests.filter(path => !path.startsWith("GET ") &&
    path !== "POST /v2/post/publish/status/fetch/" && path !== "POST /v2/video/query/")).toEqual(youtube ?
    ["POST /upload/youtube/v3/videos","PUT /upload/youtube/v3/videos","POST /_rehearsal/publish"] :
    ["POST /v2/post/publish/inbox/video/init/","PUT /video/","POST /_rehearsal/publish"]);
});

// spec/engine/index.md, "YouTube and TikTok publications are confirmed by exact provider status"
test.each(["uploaded-published","processed-published","processed-pending","wrong-owner","wrong-video",
  "wrong-visibility","wrong-request","wrong-bytes","stale","read-auth"])(
  "uses the independent YouTube read for an immediate %s response",async scenario => {
    const {primary,operator,send,service,tables} = await setup("youtube",{upload:scenario});
    const read = interrupt(service.origin,"GET /youtube/v3/videos",() => {
      const checkpoint = operator.tables(product).actions.get(release.id);
      expect(checkpoint).toMatchObject({state:{phase:"Reserved",attempts:1},providerStage:"candidate",pendingReceipt:"upload:yyyyy100001"});
      expect(checkpoint.receipt).toBeUndefined();
    });
    const {action} = await send();
    const requests = read();
    expect(requests.filter(path => path === "GET /youtube/v3/videos")).toHaveLength(1);
    expect(requests.filter(path => path === "GET /youtube/v3/channels")).toHaveLength(2);
    expect(requests.filter(path => path === "PUT /upload/youtube/v3/videos")).toHaveLength(1);
    if (scenario === "uploaded-published" || scenario === "processed-published") {
      expect(action).toMatchObject({state:{phase:"Confirmed",attempts:1},receipt:"yyyyy100001"});
      expect(action.pendingReceipt).toBeUndefined();
      await expect(syncSocial(primary,product,release,service)).resolves.toMatchObject({views:83});
    } else {
      expect(action).toMatchObject({state:{phase:"Uncertain",attempts:1},pendingReceipt:"upload:yyyyy100001"});
      expect(action.receipt).toBeUndefined();
      expect(tables.accounts.get("studio").takeover).toBe(scenario === "read-auth");
      await expect(syncSocial(primary,product,release,service)).rejects.toThrow();
      expect(tables.creative.get("creative").stage).toBe("VideoQa");
      expect(tables.samples.list()).toHaveLength(0);
    }
    read();
  },
);

// spec/engine/index.md, "YouTube and TikTok publications are confirmed by exact provider status"
test("retains only the TikTok inbox ID when initialization omits the upload address",async () => {
  const {primary,service,send,tables} = await setup("tiktok",{upload:"missing-address"});
  const requests:string[] = [];
  observe(service.origin,path => requests.push(path));
  const {action} = await send();
  expect(action).toMatchObject({state:{phase:"Uncertain",attempts:1},pendingReceipt:"inbox:v_inbox_file~v2.100001",providerStage:"upload"});
  await expect(syncSocial(primary,product,release,service)).rejects.toThrow("single public");
  expect(requests.filter(path => !path.startsWith("GET "))).toEqual([
    "POST /v2/post/publish/inbox/video/init/","POST /v2/post/publish/status/fetch/",
  ]);
  expect(tables.actions.get(release.id).receipt).toBeUndefined();
  expect(tables.samples.list()).toHaveLength(0);
});

// spec/engine/index.md, "YouTube and TikTok publications are confirmed by exact provider status"
test.each(["wrong-request","wrong-bytes","stale","missing-time","future-time","ambiguous"])("refuses a %s TikTok post after inbox completion",async scenario => {
  const {primary,service,send,tables} = await setup("tiktok",{upload:scenario});
  const {action} = await send();
  if (!action.pendingReceipt) throw new Error("Missing TikTok inbox ID");
  await creatorPublish(service.origin,"tiktok",action.pendingReceipt);
  await expect(syncSocial(primary,product,release,service)).rejects.toThrow();
  expect(tables.actions.get(release.id)).toEqual(action);
  expect(tables.samples.list()).toHaveLength(0);
});

// spec/engine/index.md, "YouTube and TikTok publications are confirmed by exact provider status"
test.each(["youtube","tiktok"] as const)("records a late %s acknowledgement without reclaiming an expired uncertain action",async channel => {
  const {primary,send,change,tables,service} = await setup(channel);
  const youtube = channel === "youtube";
  const stopped = interrupt(service.origin,youtube ? "PUT /upload/youtube/v3/videos" : "POST /v2/post/publish/inbox/video/init/",() => {
    change("advance",{milliseconds:600001});
    change("reconcile",{...release,outcome:"uncertain",evidence:"Review the upload",reviewer:"Creator"});
  });
  const {action} = await send();
  stopped();
  expect(action).toMatchObject({state:{phase:"Uncertain",attempts:1},result:"Review the upload",
    pendingReceipt:youtube ? "upload:yyyyy100001" : "inbox:v_inbox_file~v2.100001"});
  expect(action.flight).toBeUndefined();
  if (!action.pendingReceipt) throw new Error("Missing late acknowledgement");
  if (youtube) {
    await creatorPublish(service.origin,channel,action.pendingReceipt);
    await expect(syncSocial(primary,product,release,service)).resolves.toMatchObject({views:83});
  } else {
    await expect(syncSocial(primary,product,release,service)).rejects.toThrow("single public");
    expect(tables.actions.get(release.id)).toEqual(action);
    expect(tables.samples.list()).toHaveLength(0);
  }
});

test("expiry of an upload-only reservation never supplies a post receipt",async () => {
  const {disconnect,operator,send,service,change} = await setup("instagram");
  const verify = interrupt(service.origin,"GET /v27.0/100001",disconnect);
  await expect(send()).rejects.toThrow();
  change("advance",{milliseconds:600001});
  await expect(syncSocial(operator,product,release,service)).rejects.toThrow("No publication attempted");
  const row = operator.tables(product).actions.get(release.id);
  expect(row).toMatchObject({state:{phase:"Reserved"},providerStage:"upload",pendingReceipt:"container:100001"});
  expect(row.receipt).toBeUndefined();
  verify();
});

// spec/engine/index.md, "Story: Lease a healthy account"
test.each(["status-auth","read-auth"])("keeps the account challenged separately from the %s pending receipt",async scenario => {
  const {primary,send,tables,account,change,service} = await setup("instagram",{instagram:scenario});
  const {action} = await send();
  expect(action.state.phase).toBe("Uncertain");
  expect(action.pendingReceipt).toMatch(/^container:100001/);
  expect(tables.accounts.get(account.id).takeover).toBe(true);
  await expect(syncSocial(primary,product,release,service)).rejects.toThrow("healthy connected service");
  if (scenario === "status-auth") {
    change("reconcile",{...release,reviewer:"Studio",outcome:"cancelled",evidence:"Checked container and no publication"});
    expect(tables.accounts.get(account.id).takeover).toBe(true);
  }
  change("resolve",{id:account.id,evidence:"Access restored by account owner"});
  if (scenario === "read-auth") {
    expect(action.providerStage).toBe("candidate");
    await expect(syncSocial(primary,product,release,service)).resolves.toMatchObject({views:83});
  }
  expect(tables.accounts.get(account.id).takeover).toBe(false);
});

test("distinguishes a failed Instagram status read from a published Reel missing a reliable acknowledgement",async () => {
  for (const scenario of ["status-offline","ambiguous"]) {
    const {primary,send,service,args,tables} = await setup("instagram",{instagram:scenario});
    const {action} = await send();
    expect(action.pendingReceipt).toBe("container:100001");
    const input = {...release,postId:"100002",reviewer:"Owner",fingerprint:args.fingerprint};
    if (scenario === "status-offline") {
      expect(action.providerStage).toBe("upload");
      expect(action.result).toContain("No publication attempted");
      await expect(syncSocial(primary,product,release,service)).rejects.toThrow("No publication attempted");
      await expect(syncSocial(primary,product,input,service)).rejects.toThrow();
      expect(tables.actions.get(release.id).receipt).toBeUndefined();
    } else {
      expect(action.providerStage).toBe("publishing");
      expect(action.result).toContain("may have succeeded");
      await expect(syncSocial(primary,product,release,service)).rejects.toThrow("published media ID");
      await expect(syncSocial(primary,product,{...input,postId:"100003"},service)).rejects.toThrow();
      await expect(syncSocial(primary,product,input,service)).resolves.toMatchObject({views:83});
      expect(tables.actions.get(release.id)).toMatchObject({receipt:"100002",state:{phase:"Confirmed",attempts:1}});
    }
  }
});

// spec/engine/index.md, "Triage covers only a confirmed, receipted post from a complete export"
test("a lost X create acknowledgement can only bind the reviewed post with the original video key",async () => {
  const {primary,send,service,run,args,tables} = await setup("x",{x:"lost-post"});
  const {action} = await send();
  expect(action.pendingReceipt).toMatch(/^upload:x:uncertain:/);
  expect(action.providerStage).toBe("publishing");
  const owner = {...release,postId:"100002",reviewer:"Studio owner",fingerprint:args.fingerprint};
  expect(() => run("reconcile",{...release,outcome:"confirmed",reviewer:owner.reviewer,evidence:owner.postId})).toThrow("social-metrics");
  await publishSocial({...xVideoExample,text:action.packet.body},service);
  const verify = interrupt(service.origin,"GET /2/tweets/100004",() => {});
  await expect(syncSocial(primary,product,{...owner,fingerprint:"changed"},service)).rejects.toThrow();
  await expect(syncSocial(primary,product,{...owner,postId:"100004",assetHash:xVideoExample.assetHash},service)).rejects.toThrow();
  await expect(syncSocial(primary,product,owner,service)).resolves.toMatchObject({views:67});
  expect(tables.actions.get(release.id).receipt).toMatch(/^xvideo:100002:13_100001:/);
  expect(tables.actions.get(release.id).mediaAttestation).toBeUndefined();
  const confirmed = tables.actions.get(release.id);
  expect(confirmed.confirmation).toBe("provider");
  await expect(syncSocial(primary,product,release,service)).resolves.toMatchObject({views:67});
  expect(tables.actions.get(release.id)).toEqual(confirmed);
  expect(run("social-triage",{})).toMatchObject({total:1,items:[{selection:{postId:release.id}}]});
  verify();
});

// spec/engine/index.md, "Triage covers only a confirmed, receipted post from a complete export"
test("a separately uploaded X original requires a digest attestation and remains trackable under its observed key",async () => {
  const {primary,change,service,send,args,tables} = await setup("x");
  const held = interrupt(service.origin,"GET /2/media/upload",() => change("pause",reason));
  const {action} = await send();
  held();
  expect(action.providerStage).toBe("upload");
  change("resume",reason);
  const owner = await publishSocial({...xVideoExample,text:action.packet.body},service);
  expect(owner.receipt).toMatch(/^xvideo:100003:13_100002:/);
  const input = {...release,fingerprint:args.fingerprint,reviewer:"Verified in studio",postId:"100003"};
  await expect(syncSocial(primary,product,input,service)).rejects.toThrow();
  await expect(syncSocial(primary,product,{...input,assetHash:"e".repeat(64)},service)).rejects.toThrow();
  const result = await syncSocial(primary,product,{...input,assetHash:xVideoExample.assetHash},service);
  expect(result).toMatchObject({views:67,verification:"human-attested"});
  expect(tables.actions.get(release.id)).toMatchObject({receipt:owner.receipt,
    mediaAttestation:{reviewer:input.reviewer,assetHash:xVideoExample.assetHash},state:{phase:"Confirmed",attempts:1}});
  await expect(syncSocial(primary,product,release,service)).resolves.toMatchObject({views:67,verification:"human-attested"});
  expect(creativeReport(tables,primary.now(),{})).toMatchObject({
    creatives:[{publications:[{actionId:release.id,verification:"human-attested"}]}],
  });
  expect(primary.run(product,"status",{})).toMatchObject({actions:[{execution:{proof:"Human attestation"}}]});
  expect(primary.run(product,"social-triage",{})).toMatchObject({total:0});
});

// spec/engine/index.md, "Story: Lease a healthy account"
test.each(["youtube","tiktok"] as const)("device-bound %s creator completion rechecks the holder and fresh telemetry after resume",async channel => {
  const {primary,run,args,change,account,tables} = await setup(channel,{device:true});
  const lease = {id:account.id,worker:"desk",seconds:300,battery:55,temperature:22,online:true,voip:false};
  const {token} = S.decodeUnknownSync(S.Struct({token:S.String}))(run("lease",lease));
  const reading = {worker:lease.worker,token,battery:55,temperature:22,online:true,observed:primary.now()};
  const {action} = await deliver(primary,product,{...args,reading});
  expect(action.state.phase).toBe("Uncertain");
  change("pause",reason);
  await expect(finishUpload(primary,product,{...release,reading})).rejects.toThrow();
  change("advance",{milliseconds:35000});
  change("resume",reason);
  await expect(finishUpload(primary,product,release)).rejects.toThrow();
  await expect(finishUpload(primary,product,{...release,reading})).rejects.toThrow();
  const current = {...reading,observed:primary.now()};
  await expect(finishUpload(primary,product,{...release,reading:{...current,token:"wrong"}})).rejects.toThrow();
  await expect(finishUpload(primary,product,{...release,reading:current})).resolves.toMatchObject({views:83});
  expect(tables.actions.get(release.id).state).toEqual({phase:"Confirmed",attempts:1});
  expect(tables.devices.get(account.id).used).toBe(1);
});

// spec/engine/index.md, "A publication recovers only on an exact provider readback"
async function processingReel(scenario = "ready-later", device = false) {
  const context = await setup("instagram",{instagram:scenario,device});
  const {primary,run,account,args,service} = context;
  const day = 86_400_000;
  run("advance",{milliseconds:(day + day/2 - primary.now()%day)%day});
  const lease = {id:account.id,worker:"desk",seconds:300,battery:55,temperature:22,online:true,voip:false};
  const reading = device ? {worker:lease.worker,battery:55,temperature:22,online:true,observed:primary.now(),
    token:S.decodeUnknownSync(S.Struct({token:S.String}))(run("lease",lease)).token} : undefined;
  const writes:string[] = [];
  observe(service.origin,route => { if (route.startsWith("POST ")) writes.push(route); });
  const {action} = await deliver(primary,product,{...args,...(reading ? {reading} : {})},{social:service});
  const input = {...args,containerId:"100001",assetHash:xVideoExample.assetHash,reviewer:"Studio owner"};
  return {...context,input,action,writes,reading};
}

// spec/engine/index.md, "A publication recovers only on an exact provider readback"
test.each(["identity-limited","identity-changed"])("holds an Instagram continuation after %s and separates throttling from takeover",async scenario => {
  const {primary,service,tables,action,input,writes,account} = await processingReel(scenario);
  await expect(continueReel(primary,product,input,service)).rejects.toThrow(scenario === "identity-limited" ? /rate limit/ : /differs/);
  expect(tables.accounts.get(account.id).takeover).toBe(scenario === "identity-changed");
  expect(tables.actions.get(release.id)).toEqual(action);
  expect(writes).toEqual(["POST /v27.0/"+account.providerId+"/media"]);
});

// spec/engine/index.md, "A publication recovers only on an exact provider readback"
test("a rate limit on Reel publication consumes the only attempt and preserves the provider refusal",async () => {
  const {primary,service,tables,input,writes,account} = await processingReel("publish-limited");
  const held = await continueReel(primary,product,input,service);
  expect(held.state.phase).toBe("Uncertain");
  expect(held.result).toContain("rate limit");
  expect(held.providerStage).toBe("publishing");
  await expect(continueReel(primary,product,input,service)).rejects.toThrow();
  expect(tables.accounts.get(account.id).takeover).toBe(false);
  expect(writes).toEqual(["POST /v27.0/"+account.providerId+"/media","POST /v27.0/"+account.providerId+"/media_publish"]);
});

// spec/engine/index.md, "A publication recovers only on an exact provider readback"
test("a finished Reel needs a separate exact owner decision and concurrent continuations publish only once",async () => {
  const {primary,operator,service,tables,action,input,writes,account,change} = await processingReel();
  expect(action).toMatchObject({state:{phase:"Uncertain",attempts:1},pendingReceipt:"container:100001",providerStage:"upload"});
  expect(action.result).toContain("continue-reel");
  await expect(syncSocial(primary,product,release,service)).rejects.toThrow("finished processing");
  expect(writes).toEqual(["POST /v27.0/"+account.providerId+"/media"]);
  expect(tables.actions.get(release.id)).toEqual(action);
  const race = await Promise.allSettled([primary,operator].map(w => continueReel(w,product,input,service)));
  expect(race.filter(result => result.status === "fulfilled")).toHaveLength(1);
  const post = tables.actions.get(release.id);
  expect(post).toMatchObject({state:{phase:"Confirmed",attempts:1},receipt:"100002",confirmation:"provider",
    reservedAt:action.reservedAt,reviewedBy:action.reviewedBy,fingerprint:action.fingerprint});
  expect(post.pendingReceipt).toBeUndefined();
  expect(post.flight).toBeUndefined();
  await expect(continueReel(primary,product,input,service)).rejects.toThrow();
  change("lockdown",stop);
  await expect(syncSocial(operator,product,release,service)).resolves.toMatchObject({views:83});
  expect(tables.samples.list()).toHaveLength(1);
  expect(writes).toEqual(["POST /v27.0/"+account.providerId+"/media","POST /v27.0/"+account.providerId+"/media_publish"]);
});

// spec/engine/index.md, "A publication recovers only on an exact provider readback"
test("a crash at the continued Reel acknowledgement leaves an irreversible publish intent for independent recovery",async () => {
  const {primary,operator,service,disconnect,change,input,writes,account} = await processingReel();
  const tables = operator.tables(product);
  const verify = interrupt(service.origin,"POST /v27.0/"+account.providerId+"/media_publish",disconnect);
  await expect(continueReel(primary,product,input,service)).rejects.toThrow();
  verify();
  const row = tables.actions.get(release.id);
  expect(row).toMatchObject({state:{phase:"Uncertain",attempts:1},providerStage:"publishing",pendingReceipt:"container:100001"});
  expect(row.flight).toBeDefined();
  expect(row.receipt).toBeUndefined();
  const proof = {...release,fingerprint:input.fingerprint,postId:"100002",reviewer:input.reviewer};
  await expect(syncSocial(operator,product,proof,service)).rejects.toThrow();
  expect(tables.actions.get(release.id)).toEqual(row);
  change("advance",{milliseconds:600001});
  await expect(continueReel(operator,product,input,service)).rejects.toThrow();
  await expect(syncSocial(operator,product,release,service)).rejects.toThrow("published media ID");
  await expect(syncSocial(operator,product,{...proof,postId:"100003"},service)).rejects.toThrow();
  await expect(syncSocial(operator,product,proof,service)).resolves.toMatchObject({views:83});
  expect(tables.actions.get(release.id)).toMatchObject({state:{phase:"Confirmed",attempts:1},receipt:"100002",confirmation:"provider"});
  expect(writes).toHaveLength(2);
  verify();
});

// spec/engine/index.md, "A publication recovers only on an exact provider readback"
test.each(["pending","expired","status-offline","published","ambiguous","partial"])(
  "cannot continue a %s Reel without both processing evidence and a new FINISHED check",async scenario => {
    const {primary,service,action,input,tables,writes} = await processingReel(scenario);
    const sent = [...writes];
    await expect(continueReel(primary,product,input,service)).rejects.toThrow();
    expect(tables.actions.get(release.id)).toEqual(action);
    expect(writes).toEqual(sent);
  },
);

// spec/engine/index.md, "A publication recovers only on an exact provider readback"
test("rejects mismatched Reel approval, media, reservation day and rehearsal instance before any publish",async () => {
  const {primary,service,tables,input,writes,action,change} = await processingReel();
  const other = await startSocialEmulator();
  onTestFinished(other.close);
  await expect(continueReel(primary,product,input,other)).rejects.toThrow("original rehearsal");
  for (const wrong of [{intent:"publish"},{containerId:"100002"},{assetHash:"a".repeat(64)},{fingerprint:"changed"},{reviewer:""}]) {
    await expect(continueReel(primary,product,{...input,...wrong},service)).rejects.toThrow();
  }
  const {path} = S.decodeUnknownSync(S.Struct({path:S.String}))(input);
  const bytes = Buffer.from(xVideoExample.videoBase64,"base64");
  writeFileSync(path,Buffer.concat([bytes,Buffer.from("edited")]));
  await expect(continueReel(primary,product,input,service)).rejects.toThrow("approved file");
  writeFileSync(path,bytes);
  change("advance",{milliseconds:43_201_000});
  await expect(continueReel(primary,product,input,service)).rejects.toThrow("reservation day");
  expect(tables.actions.get(release.id)).toEqual(action);
  expect(writes).toHaveLength(1);
});

// spec/engine/index.md, "Story: Freeze and isolate products"
test.each(["lockdown","resume","challenge","risk","revoke"])("interrupts Reel continuation at the final status read on %s",async event => {
  const {primary,account,service,action,input,change,tables} = await processingReel();
  const verify = interrupt(service.origin,"GET /v27.0/100001",() => {
    if (event === "lockdown") change("lockdown",stop);
    if (event === "resume") { change("pause",reason); change("resume",reason); }
    if (event === "challenge") change("challenge",{id:account.id,evidence:"Owner reviewing account"});
    if (event === "risk") change("account",{...account,risk:50});
    if (event === "revoke") change("asset-review",{id:"creative",stage:"VideoQa",qaApproved:false,evidence:"Rights changed"});
  });
  await expect(continueReel(primary,product,input,service)).rejects.toThrow();
  verify();
  expect(tables.actions.get(release.id)).toEqual(action);
});

// spec/engine/index.md, "Story: Lease a healthy account"
test("continuing a device Reel needs the same lease and fresh telemetry without taking another slot",async () => {
  const {primary,service,input,reading,writes,tables,account,change} = await processingReel("ready-later",true);
  change("advance",{milliseconds:35000});
  await expect(continueReel(primary,product,input,service)).rejects.toThrow();
  await expect(continueReel(primary,product,{...input,reading},service)).rejects.toThrow();
  const fresh = {...reading,observed:primary.now()};
  await expect(continueReel(primary,product,{...input,reading:{...fresh,token:"wrong"}},service)).rejects.toThrow();
  expect(writes).toHaveLength(1);
  await expect(continueReel(primary,product,{...input,reading:fresh},service)).resolves.toMatchObject({receipt:"100002"});
  expect(tables.devices.get(account.id).used).toBe(1);
  expect(writes).toHaveLength(2);
});

// spec/engine/index.md, "Story: Lease a healthy account"
test("a current reading cannot revive a device after its original Reel lease expires",async () => {
  const {primary,service,input,reading,writes,account,change} = await processingReel("ready-later",true);
  change("advance",{milliseconds:300001});
  const fresh = {...reading,observed:primary.now()};
  await expect(continueReel(primary,product,{...input,reading:fresh},service)).rejects.toThrow();
  expect(() => change("lease",{id:account.id,worker:"desk",seconds:300,battery:55,temperature:22,online:true,voip:false})).toThrow("busy device");
  expect(writes).toHaveLength(1);
});

// spec/engine/index.md, "YouTube and TikTok publications are confirmed by exact provider status"
test.each(["changed-time","later-ambiguous","pending"])("checks the original TikTok association after reopening a %s upload",async scenario => {
  const {primary,file,disconnect,service,send,tables} = await setup("tiktok",{upload:scenario});
  const {action} = await send();
  if (!action.pendingReceipt) throw new Error("Missing inbox checkpoint");
  const publication = await creatorPublish(service.origin,"tiktok",action.pendingReceipt);
  await expect(syncSocial(primary,product,release,service)).resolves.toMatchObject({views:83});
  const first = tables.creatorReleases.get(release.id);
  expect(first).toMatchObject({inbox:action.pendingReceipt,publication,packetHash:action.fingerprint});
  expect(first.created).toBeGreaterThan(0);
  const measurements = tables.samples.list();
  disconnect();
  const next = new Workspace(file);
  onTestFinished(() => next.close());
  next.run(product,"advance",{milliseconds:5000});
  const saved = next.tables(product);
  const calls:string[] = [];
  observe(service.origin,path => calls.push(path));
  const refresh = syncSocial(next,product,release,service);
  if (scenario === "pending") {
    await expect(refresh).resolves.toMatchObject({views:83});
    expect(saved.samples.list()).toHaveLength(measurements.length+1);
  } else {
    await expect(refresh).rejects.toThrow(scenario === "changed-time" ? "creation time changed" : "single public");
    expect(saved.samples.list()).toEqual(measurements);
  }
  expect(saved.creatorReleases.get(release.id)).toEqual(first);
  expect(saved.actions.get(release.id).receipt).toBe(publication);
  expect(calls.filter(path => path.startsWith("POST "))).toEqual(scenario === "later-ambiguous" ?
    ["POST /v2/post/publish/status/fetch/"] : ["POST /v2/post/publish/status/fetch/","POST /v2/video/query/"]);
});

// spec/engine/index.md, "A publication recovers only on an exact provider readback"
test("distinguishes an owner-attested Reel from a provider-linked media ID after a lost acknowledgement",async () => {
  const {primary,send,service,args,tables} = await setup("instagram",{instagram:"unlinked"});
  const {action} = await send();
  expect(action.providerStage).toBe("publishing");
  const approval = {...release,postId:"100002",reviewer:"Studio owner",fingerprint:args.fingerprint};
  const calls:string[] = [];
  observe(service.origin,path => calls.push(path));
  await expect(syncSocial(primary,product,approval,service)).rejects.toThrow("No verified Reel link");
  await expect(syncSocial(primary,product,{...approval,assetHash:"0".repeat(64)},service)).rejects.toThrow();
  expect(tables.actions.get(release.id)).toEqual(action);
  expect(tables.samples.list()).toHaveLength(0);
  const assetHash = xVideoExample.assetHash;
  await expect(syncSocial(primary,product,{...approval,assetHash},service)).resolves.toMatchObject({views:83});
  expect(tables.actions.get(release.id)).toMatchObject({receipt:"100002",state:{phase:"Confirmed",attempts:1},
    confirmation:"operator",mediaAttestation:{assetHash,reviewer:approval.reviewer}});
  expect(calls.filter(path => !path.startsWith("GET "))).toEqual([]);
});

// spec/engine/index.md, "Story: Lease a healthy account"
test("an optional lease invalidated before the initial status read finishes cannot disappear from Reel evidence",async () => {
  const {primary,run,change,args,account,service,tables} = await setup("instagram",{instagram:"ready-later"});
  const lease = {id:account.id,worker:"desk",seconds:300,battery:55,temperature:22,online:true,voip:false};
  const {token} = S.decodeUnknownSync(S.Struct({token:S.String}))(run("lease",lease));
  const reading = {worker:lease.worker,token,battery:55,temperature:22,online:true,observed:primary.now()};
  const verify = interrupt(service.origin,"GET /v27.0/100001",() => {
    change("challenge",{id:account.id,evidence:"Check owner access"});
    change("resolve",{id:account.id,evidence:"Owner reviewed the login"});
  });
  const {action} = await deliver(primary,product,{...args,reading},{social:service});
  expect(action).toMatchObject({state:{phase:"Uncertain"},pendingReceipt:"container:100001"});
  expect(tables.devices.get(account.id).expires).toBe(0);
  const selection = {...args,containerId:"100001",assetHash:xVideoExample.assetHash,reviewer:"Studio owner"};
  await expect(continueReel(primary,product,selection,service)).rejects.toThrow();
  await expect(continueReel(primary,product,{...selection,reading},service)).rejects.toThrow();
  expect(tables.actions.get(release.id)).toEqual(action);
  verify();
});
