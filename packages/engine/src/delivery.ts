import { randomUUID } from "node:crypto";
import { checkAsset, media } from "./assets.ts";
import { active, reading } from "./authority.ts";
import { publication } from "./social-metrics.ts";
import { readPublish } from "./social-input.ts";
import { Schema as S } from "effect";
import { rehearse } from "../gen/engine.ts";
import { handoff, openRehearsal, type BrowserOutcome } from "./browser.ts";
import { measure } from "./report.ts";
import { reserve, settle } from "./dispatch.ts";
import type { Workspace } from "./engine.ts";
import { parse, requireThat } from "./ledger.ts";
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
  const input = parse(S.Struct({ id }), value);
  const tables = workspace.tables(productId);
  const row = tables.actions.get(input.id);
  const { packet } = row;
  const pending = row.state.phase === "Uncertain" && row.pendingReceipt;
  const receipt = pending || (row.state.phase === "Confirmed" ? row.receipt : undefined);
  requireThat(active(tables, productId) && packet.provider && receipt, "No social receipt or paused");
  const account = tables.accounts.get(packet.accountId);
  requireThat(!!local === workspace.simulated && !account.takeover && !account.suspended, "Select a healthy connected service");
  const { result, receipt:published } = await publication({ channel:packet.channel, accountId:account.providerId, receipt }, local, packet.privacy);
  workspace.store.transaction(() => {
    const current = tables.actions.get(input.id);
    const at = workspace.now();
    if (pending && current.state.phase === "Uncertain") {
      requireThat(current.pendingReceipt === receipt, "Pending post changed during lookup");
      settle(tables, {id:input.id, outcome:"confirmed", evidence:published, reviewer:"provider verification"}, at);
    } else requireThat(current.receipt === published, "Receipt changed during lookup");
    measure(tables, {actionId:input.id, observed:at, evidence:published, views:result.views,
      ...Object.fromEntries(Object.entries(result).filter(([,value]) => value !== null))}, at);
  });
  return result;
}

function finish(workspace: Workspace, tables: Tables, actionId: string, result: BrowserOutcome | SocialOutcome, token:string) {
  return workspace.store.transaction(() => {
    const at = workspace.now();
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
  requireThat(!packet.community, "Community replies have a dedicated release path");
  const provider = !!packet.provider;
  requireThat(workspace.simulated === (args.intent === "rehearse") &&
    (workspace.simulated || ((args.intent === "publish") === provider)), "Delivery intent does not match workspace or provider");
  if (workspace.simulated) requireThat(rehearse(true, true, packet.channel === "craigslist", packet.kind !== "research"), "Cannot rehearse this action");
  else requireThat(!services.browser && !services.social, "Live workspace cannot import a rehearsal");
  const request = provider ? submission(action, tables.accounts.get(packet.accountId).providerId, args.path) : undefined;
  if (request) readPublish(request, workspace.simulated ? "local" : undefined);
  if (!workspace.simulated && provider && packet.channel === "instagram") {
    requireThat(action.state.phase === "Approved" && active(tables,productId) && action.fingerprint === args.fingerprint
      && packet.imageUrl && packet.assetHash, "Confirm the exact Instagram post before fetching media");
    checkAsset(tables,packet);
    await verifyPublicMedia(packet.imageUrl,packet.assetHash,"image/jpeg");
  }
  const base = process.env.MARKETING_BASE_URL;
  const ownBrowser = workspace.simulated && !provider && !services.browser ? await openRehearsal(base ? {origin:base, namespace:productId} : {}) : undefined;
  const origin = process.env.SOCIAL_BASE_URL;
  const managed = workspace.simulated && provider && origin ? {origin} : undefined;
  const ownSocial = workspace.simulated && provider && !services.social && !managed ? await startSocialEmulator(0, 100000 + tables.actions.list().length * 4) : undefined;
  const browser = services.browser ?? ownBrowser;
  const local = services.social ?? managed ?? ownSocial;
  try {
    const token = randomUUID();
    const claimed = workspace.store.transaction(() => reserve(tables, productId, args.id, workspace.now(), args.fingerprint,
      { reading:args.reading, ...(args.intent !== "handoff" ? {token} : {}) }));
    if (args.intent === "handoff") return { action: claimed, handoff: handoff(packet), replies: [] };
    let outcome: BrowserOutcome | SocialOutcome;
    try {
      if (provider) {
        requireThat(!!local === workspace.simulated, "Missing isolated social service");
        outcome = await publishSocial(request, local);
      } else {
        requireThat(browser && workspace.simulated, "Missing rehearsal browser");
        outcome = await browser.run(packet);
      }
    } catch {
      outcome = { state:"uncertain", text:"Interrupted before receipt. Inspect provider history." };
    }
    const done = finish(workspace, tables, args.id, outcome, token);
    const replies: unknown[] = [];
    if (done.state.phase === "Confirmed" && packet.contactId && browser && !provider) {
      const inbox = await browser.inbox(productId, packet.accountId);
      for (const row of inbox.filter(row => row.actionId === args.id)) replies.push(workspace.run(productId, "reply", row));
    }
    const stats = ownSocial && done.state.phase === "Confirmed"
      ? await syncSocial(workspace, productId, { id: args.id }, ownSocial).catch(() => null) : undefined;
    return { action: done, replies, stats, ...("artifact" in outcome && outcome.artifact ? { artifact: outcome.artifact } : {}) };
  } finally {
    await ownBrowser?.close();
    await ownSocial?.close();
  }
}
