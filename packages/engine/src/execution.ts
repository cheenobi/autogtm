// spec/engine/index.md, "Story: Review one exact action before release"
// spec/engine/index.md, "Story: Rehearse channel actions in the browser"
import { evidenceLabel } from "../gen/engine.ts";
import type { Action, Tables } from "./records.ts";

export function execution(row: Action, simulated: boolean, saved?: ReturnType<Tables["mail"]["find"]>) {
  const { packet, state } = row;
  const local = simulated ? "Local " : "";
  const social = packet.provider || packet.community;
  const videoDecision = !!row.mediaAttestation || (packet.channel === "facebook" && !!row.receipt?.startsWith("local-page-reel:"));
  const service = packet.community ? "comment" : packet.channel === "tiktok" ? "creator inbox" :
    packet.channel === "linkedin" ? "member share" : "social post";
  const mail = row.confirmation === "sent" || saved && row.providerSubmittedAt !== undefined;
  const draft = saved?.draftId ? (simulated ? "Emulated Gmail draft" : "Gmail draft") : saved ? "Local MIME file" :
    packet.tracking ? "Mail draft review" : undefined;
  const method = row.erased ? "Withheld" : packet.kind === "research" ? "Research" :
    mail ? local + "Gmail" : draft ? draft :
      social ? (simulated ? "Emulated " : "Provider ") + service :
        simulated ? "Local browser" : packet.channel === "email" && !row.reservedAt ? "Email review" :
          packet.amountCents ? "Paid handoff" : "Manual handoff";
  const proof = evidenceLabel(simulated, state.phase, !!row.erased, videoDecision, row.confirmation ?? "");
  return { method, proof };
}
