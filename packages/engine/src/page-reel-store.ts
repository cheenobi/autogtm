// spec/engine/index.md, "Story: Publish reviewed social content and reconcile delivery"
import { Schema as S } from "effect";
import {
  pageReelAttributionAllowed, pageReelDispositionAllowed, pageReelDuplicate, pageReelPendingReceipt,
} from "../gen/engine.ts";
import { fingerprint, requireThat, type Ledger } from "./ledger.ts";
import type { Action, Tables } from "./records.ts";

const hash = S.String.check(S.isPattern(/^[a-f0-9]{64}$/));
const timestamp = S.Int.check(S.isBetween({minimum:1,maximum:9_000_000_000_000}));
const receipt = S.String.check(S.isPattern(/^page-reel:[1-9]\d{0,29}$/));
const attestation = S.Struct({
  receipt:S.String.check(S.isPattern(/^local-page-reel:[1-9]\d{0,29}$/)), reviewerHash:hash, at:timestamp,
});
const stage = S.Literals(["reserved","starting","started","uploading","uploaded","finishing","acknowledged"]);
const progress = S.Struct({
  fingerprint:hash, submittedAt:timestamp, size:S.Int.check(S.isBetween({minimum:24,maximum:16_777_216})), phase:stage,
  videoId:S.optionalKey(S.String.check(S.isPattern(/^[1-9]\d{0,29}$/))),
  pendingReceipt:S.NonEmptyString.check(S.isMaxLength(160)), hold:S.optionalKey(S.Literal(true)),
  createdAt:S.optionalKey(timestamp), verifiedReceipt:S.optionalKey(receipt), localAttestation:S.optionalKey(attestation),
});
export const pageReelPlays = S.Int.check(S.isBetween({minimum:0,maximum:Number.MAX_SAFE_INTEGER}));
const observation = S.Struct({receipt,fingerprint:hash,observed:timestamp,plays:pageReelPlays});
export type PageReelProgress = typeof progress.Type;

export function pageReelStorage(store:Ledger, scope:string) {
  return {
    attempts:store.collection(scope,"page-reel",progress),
    latest:store.collection(scope,"page-reel-plays",observation),
    samples:store.collection(scope,"page-reel-sample",observation),
  };
}

export function isPageReel(packet:Action["packet"]) {
  return packet.provider === true && packet.kind === "post" && packet.channel === "facebook" &&
    (packet.asset !== undefined || packet.assetHash !== undefined || packet.original !== undefined);
}

export function requirePageReelReceipt(storage:ReturnType<typeof pageReelStorage>, row:Action, evidence:string) {
  if (!isPageReel(row.packet)) return;
  const attempt = storage.attempts.get(row.packet.id);
  requireThat(!row.erased && row.reviewedBy && row.state.attempts === 1 && row.fingerprint === fingerprint(row.packet) &&
    attempt.fingerprint === row.fingerprint && row.packet.original && row.packet.assetHash && row.packet.target === "public" &&
    attempt.phase === "acknowledged" && !attempt.localAttestation && !attempt.hold && attempt.videoId && attempt.createdAt &&
    attempt.verifiedReceipt === evidence && evidence === "page-reel:"+attempt.videoId,
  "Use read-only Page Reel verification for this approved upload");
  return attempt.videoId;
}

export function requireDistinctPageReel(tables:Tables, row:Action, actions:readonly Action[]) {
  const {packet} = row;
  if (!isPageReel(packet)) return;
  const duplicate = actions.some(({packet:other}) => {
    if (other.id === packet.id || !isPageReel(other)) return false;
    return pageReelDuplicate(!!tables.pageReels.attempts.find(other.id)?.createdAt,
      other.accountId === packet.accountId, other.assetHash === packet.assetHash, other.body === packet.body);
  });
  requireThat(!duplicate,"This Page already published the same Reel and caption. Keep the original action.");
}

export function requireDistinctVideo(tables:Tables, row:Action, evidence:string) {
  const reel = isPageReel(row.packet);
  const tagged = /^(?:local-)?page-reel:/i.test(evidence);
  const videoId = /^(?:(?:local-)?page-reel:|[1-9]\d{0,29}_)?([1-9]\d{0,29})$/i.exec(evidence)?.[1];
  if (!videoId && !tagged) return;
  const pageId = tables.accounts.get(row.packet.accountId).providerId;
  const aliases = [videoId,"page-reel:"+videoId,"local-page-reel:"+videoId,pageId+"_"+videoId];
  const taken = !!videoId && tables.actions.list().some(other => {
    if (other.packet.id === row.packet.id || other.packet.channel !== "facebook") return false;
    if (!reel && !isPageReel(other.packet)) return false;
    if (isPageReel(other.packet) && tables.pageReels.attempts.find(other.packet.id)?.videoId === videoId) return true;
    return aliases.some(value => value && (other.receipt === value || other.receiptHash === fingerprint(value)));
  });
  requireThat(pageReelAttributionAllowed(reel,tagged,taken),"Facebook Reel identity already attributed or reserved");
}

type Disposition = {outcome:"confirmed"|"cancelled"|"uncertain"|"takeover"; evidence:string; reviewer?:string};

// spec/engine/index.md, "Story: Freeze operations and separate product accounts"
export function pageReelDisposition(tables:Tables, row:Action, answer:Disposition, at:number) {
  if (row.packet.channel !== "facebook") return;
  if (answer.outcome === "confirmed") requireDistinctVideo(tables,row,answer.evidence);
  if (!isPageReel(row.packet)) return;
  const attempt = tables.pageReels.attempts.find(row.packet.id);
  if (!attempt && !row.state.attempts && answer.outcome === "cancelled") return;
  requireThat(attempt && attempt.fingerprint === row.fingerprint && row.fingerprint === fingerprint(row.packet) &&
    (!row.pendingReceipt || row.pendingReceipt === attempt.pendingReceipt),"Page Reel checkpoint changed");
  requireThat(pageReelDispositionAllowed(answer.outcome,!!attempt.createdAt),
    "Published Reel evidence prevents cancellation. Review the original Page Reel.");
  if (answer.outcome !== "confirmed") return pageReelPendingReceipt(answer.outcome,attempt.pendingReceipt);
  const local = attempt.localAttestation;
  if (!local) {
    requirePageReelReceipt(tables.pageReels,row,answer.evidence);
    return;
  }
  requireThat(row.state.phase === "Uncertain" && row.state.attempts === 1 && row.reviewedBy &&
    row.pendingReceipt === attempt.pendingReceipt && attempt.phase === "finishing" && attempt.createdAt &&
    !attempt.verifiedReceipt && !attempt.hold && attempt.videoId && local.at === at &&
    answer.reviewer && local.reviewerHash === fingerprint(answer.reviewer) &&
    local.receipt === answer.evidence && local.receipt === "local-page-reel:"+attempt.videoId,
  "Use the exact local Page Reel attestation");
}
