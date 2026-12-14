// spec/engine/index.md, "Story: Prepare a paced campaign from sourced agent work"
// spec/engine/index.md, "Story: Coordinate parallel agents"
import { randomUUID } from "node:crypto";
import { Schema as S } from "effect";
import { assistantMayPrepare } from "../gen/engine.ts";
import { active } from "./authority.ts";
import { campaign } from "./campaign.ts";
import type { Workspace } from "./engine.ts";
import { parse, requireThat } from "./ledger.ts";
import { amount, id, label } from "./records.ts";

const offer = S.Struct({
  offerId:id, preview:id, channel:id, at:amount, expires:amount, count:amount,
  input:S.optionalKey(S.JsonObject), reviewer:label, state:S.Literals(["available","prepared","withdrawn"]),
  actions:S.Array(id),
});
const proposal = S.Struct({ preview:id, reviewer:label, input:S.JsonObject });
const reference = S.Struct({ offerId:id });

export function assistantCampaigns(w:Workspace, productId:string) {
  const rows = w.store.collection(productId,"assistant-offer",offer);
  const tables = w.tables(productId);
  function visible(row:typeof offer.Type) {
    return row.expires > w.now() && row.state !== "withdrawn" && active(tables,productId);
  }
  function summary(row:typeof offer.Type) {
    const states = row.actions.map(key => tables.actions.get(key).state.phase);
    return { offerId:row.offerId, expires:row.expires, channel:row.channel, count:row.count, status:row.state,
      drafts:states.filter(state => state === "Draft").length, confirmed:states.filter(state => state === "Confirmed").length };
  }
  function clear(row:typeof offer.Type) {
    const result = { ...row };
    delete result.input;
    return result;
  }
  return {
    list:() => rows.list().filter(visible).map(summary),
    offer(value:unknown) {
      const { preview, reviewer, input } = parse(proposal,value);
      const at = w.now();
      const proposed = campaign(tables,productId,input,at,w.simulated,false);
      const selected = proposed.eligible;
      requireThat(active(tables,productId) && proposed.preview === preview && selected.length && selected.length <= 25,
        "Offer a reviewed, current campaign of 1–25 drafts");
      requireThat(!rows.list().some(row => row.preview === preview && visible(row)), "This selection was already offered");
      const offerId = randomUUID();
      const expires = Math.min(at + 3_600_000, (Math.floor(at / 86_400_000) + 1) * 86_400_000);
      return summary(rows.put(offerId,{offerId,preview,reviewer,input,at,expires,count:selected.length,
        channel:selected[0].packet.channel,state:"available",actions:[]},at,"draft selection shared"));
    },
    withdraw(value:unknown) {
      const {offerId} = parse(reference,value);
      const row = rows.get(offerId);
      return summary(rows.put(offerId,{...clear(row),state:"withdrawn"},w.now(),"draft selection withdrawn"));
    },
    prepare(value:unknown) {
      const {offerId} = parse(reference,value);
      const row = rows.get(offerId);
      const at = w.now();
      requireThat(visible(row),"Unavailable campaign");
      if (row.state === "prepared") return summary(row);
      requireThat(row.input && assistantMayPrepare(row.state === "available",!!row.reviewer,at,row.expires,row.count),
        "No active selection");
      const { drafts } = campaign(tables,productId,{ ...row.input,preview:row.preview },at,w.simulated,true);
      requireThat(drafts.length === row.count,"Campaign audience changed");
      const actions = drafts.map(draft => draft.packet.id);
      return summary(rows.put(offerId,{...clear(row),state:"prepared",actions},at,"assistant prepared local drafts"));
    },
  };
}

export const outreachTools = [
  { name:"gtm_campaigns", description:"List operator-selected campaigns with channel and aggregate counts. No personal data.",
    inputSchema:{ type:"object", properties:{}, required:[], additionalProperties:false },
    annotations:{ readOnlyHint:true, openWorldHint:false, destructiveHint:false } },
  { name:"gtm_prepare_drafts", description:"Prepare the exact local drafts for one active reviewed campaign. No sending, approval or extension.",
    inputSchema:{ type:"object", properties:{ offerId:{type:"string"} }, required:["offerId"], additionalProperties:false },
    annotations:{ readOnlyHint:false, openWorldHint:false, destructiveHint:false, idempotentHint:true } },
];
