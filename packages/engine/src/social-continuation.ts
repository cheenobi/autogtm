// spec/engine/index.md, "Story: Publish social posts"
// spec/engine/index.md, "A publication recovers only on an exact provider readback"
import { randomUUID } from "node:crypto";
import { Schema as S } from "effect";
import { reelContinuation } from "../gen/engine.ts";
import { requireCampaignEvidence } from "./agents.ts";
import { reading } from "./authority.ts";
import { confirmOwnerShare, submission } from "./delivery.ts";
import { settle } from "./dispatch.ts";
import { requireDistributionEvidence } from "./distribution-check.ts";
import type { Workspace } from "./engine.ts";
import { fingerprint, parse, requireThat } from "./ledger.ts";
import { opportunityBinding } from "./opportunities.ts";
import { socialService, validatePublication } from "./organic.ts";
import { id, label } from "./records.ts";
import { verifyPublicMedia } from "./research.ts";
import { checkSocial, requireProcessingReel, socialGuard, SocialFlight, SocialWriteStopped } from "./social-flight.ts";
import { connect, graph, numberId, rehearsal, rehearsalIdentity, SocialChallenge, SocialFailure, verifyAccount } from "./social-network.ts";
import { instagramContainer } from "./social-reels.ts";
import { publishInstagram, startSocialEmulator, type SocialOutcome, type SocialTransport } from "./social.ts";

const selection = S.Struct({
  id, fingerprint:id, containerId:numberId, assetHash:id, path:label, reviewer:label,
  intent:S.Literals(["rehearse","publish"]), reading:S.optionalKey(reading),
});

export async function continueReel(workspace:Workspace, productId:string, value:unknown, local?:SocialTransport) {
  const input = parse(selection,value);
  const {id:key,containerId,assetHash,reviewer} = input;
  const simulated = workspace.simulated;
  requireThat(simulated === (input.intent === "rehearse") && (simulated || !local),"Choose the workspace's Reel delivery intent");
  const tables = workspace.tables(productId);
  const original = tables.actions.get(key);
  const {packet} = original;
  const reel = "container:"+containerId;
  const choice = {id:key,fingerprint:input.fingerprint,reading:input.reading,reel};
  const owner = tables.accounts.get(packet.accountId).providerId;
  const stable = socialGuard(workspace,productId,packet.accountId);
  const submittedAt = original.providerSubmittedAt ?? original.reservedAt;
  requireThat(owner && submittedAt && packet.videoUrl && packet.asset && packet.assetHash === assetHash &&
    packet.provider && packet.kind === "post" && packet.channel === "instagram" && packet.target === "public" &&
    packet.rights && packet.review && !packet.contactId && !packet.community && !packet.amountCents && !packet.tracking &&
    !packet.imageUrl && containerId !== owner,"Select the exact approved Instagram Reel and its original container");

  function review() {
    const row = tables.actions.get(key);
    const clock = tables.mode.get("clock");
    const at = workspace.now();
    const exact = stable() && fingerprint(row) === fingerprint(original) && clock.simulated === simulated &&
      clock.principal === workspace.store.principal && row.pendingReceipt === reel && !row.flight && !row.receipt &&
      !!row.reservedAt && !!row.verifiedAt && row.verifiedAt <= at && (packet.dueAt ?? 0) <= at;
    requireThat(exact && row.state.phase === "Uncertain" && row.providerStage === "upload",
      "Only an unchanged processing Reel without a publication attempt can continue. Check social-metrics.");
    checkSocial(tables,productId,row,choice,true,at);
    requireProcessingReel(workspace,row);
    requireCampaignEvidence(tables,packet,at);
    requireDistributionEvidence(tables,packet,at);
    requireThat(opportunityBinding(tables,productId,packet,at) === packet.opportunityHash,"Opportunity changed after review");
    validatePublication("instagram",submission(row,owner,input.path),simulated);
    return row;
  }

  review();
  if (!simulated) {
    await confirmOwnerShare({productId,id:key,fingerprint:input.fingerprint,author:owner,containerId,assetHash,
      videoUrl:packet.videoUrl,caption:packet.body,visibility:"PUBLIC",shareToFeed:false,rights:packet.rights,review:packet.review,reviewer},
    "Only the Instagram owner may publish this exact Reel once. Confirm that it has never been submitted for publication.");
    review();
    await verifyPublicMedia(packet.videoUrl,assetHash,"video/mp4");
  }
  const saved = simulated ? tables.simulation.get(key) : undefined;
  requireThat(!saved?.state || !local,"Keep the original private rehearsal");
  const own = saved?.state ? await startSocialEmulator(0,100000,saved.state) : undefined;
  const origin = simulated ? socialService("instagram") : undefined;
  const service = own ?? local ?? (origin ? {origin} : undefined);
  const originHash = saved?.originHash;
  async function sameService() {
    if (simulated && !own) requireThat(service && originHash && fingerprint(await rehearsalIdentity(service)) === originHash,
      "Use the original rehearsal service");
  }
  try {
    await sameService();
    const token = randomUUID();
    const flight = new SocialFlight(workspace,productId,choice,token,{originHash,snapshot:own?.snapshot});
    const address = rehearsal(service);
    const client = connect("instagram",address,flight);
    await verifyAccount(client,{channel:"instagram",accountId:owner}).catch(error => {
      if (error instanceof SocialFailure && error.state === "takeover" && !(error instanceof SocialChallenge)) flight.challenge();
      throw error;
    });
    const status = await client.request(instagramContainer,graph+containerId+"?fields=status_code");
    await sameService();
    workspace.store.transaction(() => {
      const row = review();
      const exact = status.id === containerId && !status.rehearsal_media_id;
      requireThat(reelContinuation(row.state,row.providerStage ?? "",status.status_code,exact,!!row.reviewedBy),
        "The original Reel is not ready for publication. Read its status with social-metrics.");
      const at = workspace.now();
      requireProcessingReel(workspace,row,at);
      tables.actions.put(key,{...row,providerStage:"publishing",flight:{tokenHash:fingerprint(token),until:at+600000},
        result:"Instagram publication may have started. Do not repeat it."},at,"Reel owner approval "+fingerprint(reviewer));
    });

    let result:SocialOutcome;
    try {
      result = flight.outcome(await publishInstagram(client,owner,containerId,{receipt:reel},
        {caption:packet.body,submittedAt},address));
      await sameService();
    } catch (error) {
      if (error instanceof SocialWriteStopped && flight.blockedBeforeSend()) {
        workspace.store.transaction(() => {
          const row = tables.actions.get(key);
          requireThat(row.flight?.tokenHash === fingerprint(token) && row.state.phase === "Uncertain" && !row.erased &&
            row.providerStage === "publishing" && row.pendingReceipt === reel && row.fingerprint === original.fingerprint,
          "Check the original Reel. Processing proof could not be restored.");
          const at = workspace.now();
          tables.actions.put(key,original,at,"Stopped before creating a publication request");
          flight.restoreBeforeSend(original,at);
        });
        throw new Error("No publication request was started. Check the interrupted session and review the Reel again.",{cause:error});
      }
      result = flight.outcome({state:"uncertain",text:error instanceof SocialFailure ? error.message :
        "Unknown Instagram publication outcome. Do not resubmit."});
    }
    return workspace.store.transaction(() => {
      const row = tables.actions.get(key);
      requireThat(row.flight?.tokenHash === fingerprint(token) && row.state.phase === "Uncertain" &&
        row.fingerprint === input.fingerprint && !row.erased,"Reel claim changed. Inspect the original account.");
      const at = workspace.now();
      if (own) tables.simulation.put(key,{at,state:parse(S.Json,own.snapshot())},at,"Reel publication rehearsal");
      if (result.state === "confirmed" && result.receipt && row.providerStage === "candidate" &&
        row.pendingReceipt === reel+":media:"+result.receipt) {
        return settle(tables,{id:key,outcome:"confirmed",evidence:result.receipt,reviewer},at,token);
      }
      const held = {...row,result:result.text+" Check social-metrics before reconciliation. Never repeat publication."};
      delete held.flight;
      return tables.actions.put(key,held,at,"Reel publication needs verification");
    });
  } finally { await own?.close(); }
}
