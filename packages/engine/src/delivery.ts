import { randomUUID } from "node:crypto";
import { checkAsset, media } from "./assets.ts";
import { active, reading } from "./authority.ts";
import { publication } from "./social-metrics.ts";
import { readPublish } from "./social-input.ts";
import { Schema as S } from "effect";
import { mayRecover, rehearse } from "../gen/engine.ts";
import { handoff, openRehearsal, type BrowserOutcome } from "./browser.ts";
import { measure } from "./report.ts";
import { reserve, settle } from "./dispatch.ts";
import type { Workspace } from "./engine.ts";
import { fingerprint, parse, requireThat } from "./ledger.ts";
import { id, label, type Action, type Tables } from "./records.ts";
import { verifyPublicMedia } from "./research.ts";
import { publishSocial, startSocialEmulator, type SocialOutcome } from "./social.ts";

type Browser = Awaited<ReturnType<typeof openRehearsal>>;
type Social = { origin:string };
export type Services = { browser?: Browser; social?: Social };

function submission(row: Action, accountId: string | undefined, path?: string) {
  const p = row.packet;
  requireThat(accountId && p.kind === "post" && p.provider, "No linked provider account");
  const base = { channel: p.channel, accountId };
  if (p.channel === "youtube" || p.channel === "tiktok") {
    requireThat(path && p.assetHash, "Provide the reviewed video file");
    const { bytes, digest, format } = media(path);
    requireThat(format === "video/mp4" && digest === p.assetHash, "Video differs from approved file");
    requireThat(bytes.length <= 16 * 1024 * 1024, "Provider uploads are limited to 16 MiB");
    const videoBase64 = bytes.toString("base64");
    return p.channel === "tiktok" ? { ...base, videoBase64 } : { ...base, videoBase64,
      title: p.subject, text:p.body, madeForKids:p.madeForKids, containsSyntheticMedia:p.synthetic, privacyStatus:p.privacy };
  }
  if (p.channel === "instagram") {
    if (p.videoUrl) {
      requireThat(path && p.assetHash,"Provide the reviewed Reel file");
      const { bytes, digest, format } = media(path);
      requireThat(format === "video/mp4" && digest === p.assetHash && bytes.length <= 16 * 1024 * 1024,
        "Reel differs from approved file or exceeds 16 MiB");
      return { ...base,text:p.body,videoUrl:p.videoUrl,videoBase64:bytes.toString("base64") };
    }
    requireThat(path && p.assetHash && p.imageUrl, "Provide the reviewed JPEG and its public URL");
    const { bytes, digest, format } = media(path);
    requireThat(format === "image/jpeg" && digest === p.assetHash && bytes.length <= 8 * 1024 * 1024, "JPEG differs from approved file or exceeds 8 MiB");
    return { ...base, text:p.body, imageUrl:p.imageUrl };
  }
  requireThat(!path && !p.assetHash, "Use a supported provider media route");
  return { ...base, text:p.body };
}

// spec/engine/index.md, "Story: Publish reviewed social content and reconcile delivery"
export async function syncSocial(workspace: Workspace, productId: string, value: unknown, local?: Social) {
  const { id:key } = parse(S.Struct({id}),value);
  const saved = workspace.tables(productId).simulation.find(key);
  if (saved?.state) {
    requireThat(workspace.simulated && !local,"Keep the original private rehearsal");
    const service = await startSocialEmulator(0,100000,saved.state);
    try { return await readSocial(workspace,productId,value,service); }
    finally { await service.close(); }
  }
  if (saved?.originHash) requireThat(local && fingerprint(local.origin) === saved.originHash,"Use the original rehearsal service");
  return readSocial(workspace,productId,value,local);
}

// spec/engine/index.md, "Story: Rehearse channel actions in the browser"
export async function finishUpload(workspace:Workspace,productId:string,value:unknown) {
  requireThat(workspace.simulated, "Creator rehearsal is unavailable in live mode");
  const { id:key } = parse(S.Struct({id}),value);
  const tables = workspace.tables(productId);
  const row = tables.actions.get(key);
  const channel = row.packet.channel;
  const saved = tables.simulation.get(key);
  requireThat(row.state.phase === "Uncertain" && row.pendingReceipt && saved.state &&
    (channel === "youtube" || channel === "tiktok"),"Select a pending local upload");
  const service = await startSocialEmulator(0,100000,saved.state);
  try {
    const response = await fetch(service.origin + "/_rehearsal/publish",{ method:"POST",redirect:"error",
      headers:{"content-type":"application/json",authorization:"Bearer rehearsal-"+channel},
      body:JSON.stringify({receipt:row.pendingReceipt}),signal:AbortSignal.timeout(10000) });
    await response.body?.cancel();
    requireThat(response.ok,"Local creator publication was refused");
    workspace.store.transaction(() => {
      const current = tables.actions.get(key);
      const at = workspace.now();
      requireThat(current.state.phase === "Uncertain" && current.pendingReceipt === row.pendingReceipt &&
        fingerprint(saved) === fingerprint(tables.simulation.get(key)), "Another worker reconciled this receipt");
      tables.simulation.put(key,{at,state:parse(S.Json,service.snapshot())},at,"creator rehearsal completed");
    });
    return await readSocial(workspace,productId,value,service);
  } finally { await service.close(); }
}

async function readSocial(workspace: Workspace, productId: string, value: unknown, local?: Social) {
  const input = parse(S.Struct({ id }), value);
  const tables = workspace.tables(productId);
  const row = tables.actions.get(input.id);
  const { packet } = row;
  const pending = row.state.phase === "Uncertain" && row.pendingReceipt;
  const receipt = pending || (row.state.phase === "Confirmed" ? row.receipt : undefined);
  requireThat(packet.provider && receipt, "No social receipt");
  const account = tables.accounts.get(packet.accountId);
  requireThat(!!local === workspace.simulated && mayRecover(account.productId === productId,
    !account.takeover && !account.suspended,true),"Select a healthy connected service");
  const { result, receipt:published } = await publication({ channel:packet.channel, accountId:account.providerId, receipt }, local, packet.privacy,
    packet.videoUrl ? { caption:packet.body, submittedAt:row.reservedAt ?? row.created } : undefined);
  workspace.store.transaction(() => {
    const current = tables.actions.get(input.id);
    const at = workspace.now();
    if (pending && current.state.phase === "Uncertain") {
      requireThat(current.pendingReceipt === receipt, "Pending post changed during lookup");
      settle(tables, {id:input.id, outcome:"confirmed", evidence:published, reviewer:"provider verification"}, at);
    } else requireThat(current.receipt === published, "Receipt changed during lookup");
  });
  if (Object.values(result).some(count => count !== null)) workspace.store.transaction(() => {
    const at = workspace.now();
    requireThat(tables.actions.get(input.id).receipt === published,"Publication changed");
    measure(tables, {actionId:input.id, observed:at, evidence:published, views:result.views,
      ...Object.fromEntries(Object.entries(result).filter(([,value]) => value !== null))}, at);
  });
  return result;
}

function finish(workspace: Workspace, tables: Tables, actionId: string, result: BrowserOutcome | SocialOutcome, token:string, local?:Social, state?:unknown) {
  return workspace.store.transaction(() => {
    const at = workspace.now();
    if (local) {
      requireThat(workspace.simulated, "Cannot store a rehearsal in live mode");
      tables.simulation.put(actionId,{at,...(state ? { state:parse(S.Json,state) } : { originHash:fingerprint(local.origin) })},at,"provider rehearsal");
    }
    const confirmed = result.state === "confirmed" && result.receipt;
    const pending = !!result.receipt && !confirmed;
    const outcome = confirmed ? "confirmed" : pending || result.state === "uncertain" ? "uncertain" :
      result.state === "takeover" ? "takeover" : "cancelled";
    const next = settle(tables, { id: actionId, outcome, evidence: result.receipt ?? result.text }, at, token);
    return tables.actions.put(actionId, { ...next, ...(pending && result.receipt ? {pendingReceipt:result.receipt} : {}), result: pending ? result.receipt + " " + result.text : result.text,
      ...("metrics" in result && result.metrics ? { metrics: result.metrics } : {}) }, at, "provider outcome");
  });
}

// spec/engine/index.md, "Story: Rehearse channel actions in the browser"
// spec/engine/index.md, "Story: Review one exact action before release"
// spec/engine/index.md, "Story: Publish reviewed social content and reconcile delivery"
export async function deliver(workspace: Workspace, productId: string, input: unknown, services: Services = {}) {
  const args = parse(S.Struct({ id, fingerprint:id, intent:S.Literals(["rehearse","handoff","publish"]), path:S.optionalKey(label), reading:S.optionalKey(reading) }), input);
  const tables = workspace.tables(productId);
  const action = tables.actions.get(args.id);
  const { packet } = action;
  requireThat(!packet.tracking, "Use mail-draft to render the approved tracked email");
  requireThat(!packet.community, "Community replies have a dedicated release path");
  const provider = !!packet.provider;
  requireThat(workspace.simulated === (args.intent === "rehearse") &&
    (workspace.simulated || ((args.intent === "publish") === provider)), "Delivery intent does not match workspace or provider");
  if (workspace.simulated) requireThat(rehearse(true, true, packet.channel === "craigslist", packet.kind !== "research"), "Cannot rehearse this action");
  else requireThat(!services.browser && !services.social, "Live workspace cannot import a rehearsal");
  const request = provider ? submission(action, tables.accounts.get(packet.accountId).providerId, args.path) : undefined;
  if (request) readPublish(request, workspace.simulated ? "local" : undefined);
  if (!workspace.simulated && provider && packet.channel === "instagram") {
    const url = packet.videoUrl ?? packet.imageUrl;
    requireThat(action.state.phase === "Approved" && active(tables,productId) && action.fingerprint === args.fingerprint
      && url && packet.assetHash, "Confirm the exact Instagram post before fetching media");
    checkAsset(tables,packet);
    await verifyPublicMedia(url,packet.assetHash,packet.videoUrl ? "video/mp4" : "image/jpeg");
  }
  const base = process.env.MARKETING_BASE_URL;
  const ownBrowser = workspace.simulated && !provider && !services.browser ? await openRehearsal(base ? {origin:base, namespace:productId} : {}) : undefined;
  const origin = process.env.SOCIAL_BASE_URL;
  const managed = workspace.simulated && provider && origin ? {origin} : undefined;
  const ownSocial = workspace.simulated && provider && !services.social && !managed ? await startSocialEmulator(0, 100000 + workspace.store.firstEvent(productId,"action",args.id) * 16) : undefined;
  const browser = services.browser ?? ownBrowser;
  const local = services.social ?? managed ?? ownSocial;
  try {
    requireThat(provider ? !!local === workspace.simulated : args.intent === "handoff" || browser, "Missing isolated service");
    const token = randomUUID();
    const claimed = workspace.store.transaction(() => reserve(tables, productId, args.id, workspace.now(), args.fingerprint,
      { reading:args.reading, ...(args.intent !== "handoff" ? {token} : {}) }));
    if (args.intent === "handoff") return { action: claimed, handoff: handoff(packet), replies: [] };
    let outcome: BrowserOutcome | SocialOutcome;
    try {
      if (provider) {
        outcome = await publishSocial(request, local);
      } else {
        requireThat(browser && workspace.simulated, "Missing rehearsal browser");
        outcome = await browser.run(packet);
      }
    } catch {
      outcome = { state:"uncertain", text:"Interrupted before receipt. Inspect provider history." };
    }
    const done = finish(workspace,tables,args.id,outcome,token,provider ? local : undefined,ownSocial?.snapshot());
    const replies: unknown[] = [];
    if (done.state.phase === "Confirmed" && packet.contactId && browser && !provider) {
      const inbox = await browser.inbox(productId, packet.accountId);
      for (const row of inbox.filter(row => row.actionId === args.id)) replies.push(workspace.run(productId, "reply", row));
    }
    const stats = ownSocial && done.state.phase === "Confirmed"
      ? await readSocial(workspace, productId, { id: args.id }, ownSocial).catch(() => null) : undefined;
    return { action: done, replies, stats, ...("artifact" in outcome && outcome.artifact ? { artifact: outcome.artifact } : {}) };
  } finally {
    await ownBrowser?.close();
    await ownSocial?.close();
  }
}
