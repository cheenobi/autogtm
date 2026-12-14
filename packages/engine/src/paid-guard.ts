// spec/engine/index.md, "Story: Measure acquisition and guard paid distribution"
// spec/engine/index.md, "Story: Review one exact action before release"
import { Schema as S } from "effect";
import { heldPlacement, nonSubmissionCurrent, paidEvidenceAvailable, paidPlacement, rehearsalRefusal } from "../gen/engine.ts";
import { fingerprint, parse, requireThat, type Ledger } from "./ledger.ts";
import type { Action, Tables } from "./records.ts";

const digest = S.String.check(S.isPattern(/^[a-f0-9]{64}$/u));
export const nonSubmission = S.Struct({
  fingerprint: digest, accountId: S.String, phase: S.Literals(["Reserved", "Uncertain"]), reservedAt: S.Int, checkedAt: S.Int,
  neverSubmitted: S.Boolean, neverBilled: S.Boolean, submissionProof: digest, billingProof: digest,
});
const reviewed = S.Struct({
  ...nonSubmission.fields, accountHash: digest, reviewerHash: digest, noteHash: digest, at: S.Int,
});

export function paidEvidenceStore(store: Ledger, scope: string) {
  const claims = store.collection("workspace", "ad-claim", digest);
  const key = (proof: string) => fingerprint(["evidence", parse(digest, proof)]);
  const claimed = (proof: string) => !!claims.find(key(proof));
  return {
    cancellations: store.collection(scope, "paid-cancellation", reviewed),
    claimed,
    claim(proofs: readonly string[], reviewDigest: string, at: number) {
      requireThat(paidEvidenceAvailable(proofs.length, new Set(proofs).size, proofs.some(claimed)),
        "Use distinct, unused paid evidence for each observation");
      for (const proof of proofs) claims.put(key(proof), reviewDigest, at, "paid evidence bound");
    },
  };
}

export function chargeable(simulated: boolean, packet: Action["packet"]) {
  return paidPlacement(simulated, packet.channel, packet.kind, packet.amountCents ?? 0);
}

export type CancellationReview = {
  reviewer: string | undefined; nonSubmission: typeof nonSubmission.Type | undefined;
  owned: boolean; evidence: string;
};

export function reviewCancellation(tables: Tables, row: Action, at: number, review?: CancellationReview, accountHash?: string) {
  const { packet } = row;
  const proof = review?.nonSubmission;
  const simulated = tables.mode.get("clock").simulated;
  requireThat(fingerprint(tables.actions.get(packet.id)) === fingerprint(row), "Refresh the action before cancellation");
  if (!heldPlacement(row.state, chargeable(simulated, packet))) {
    requireThat(!proof, "Non-submission review is only for an outstanding paid placement");
    return;
  }
  const clear = !row.receipt && !row.receiptHash && !row.pendingReceipt && !row.providerStage && !row.confirmation &&
    row.providerSubmittedAt === undefined && !row.metrics && !row.rehearsalEstimate &&
    !tables.performance.list().some(item => item.actionId === packet.id);
  requireThat(clear, "Submission or billing evidence conflicts with cancellation. Keep the placement on hold");
  if (rehearsalRefusal(simulated, !!review?.owned, !!proof)) return;
  requireThat(proof && review?.reviewer && row.reservedAt !== undefined,
    "Keep the paid reservation until a reviewer checks submission history and billing. Provide nonSubmission evidence");
  const exact = !!row.reviewedBy && !row.erased && proof.phase === row.state.phase && proof.reservedAt === row.reservedAt &&
    proof.accountId === packet.accountId && accountHash === packet.accountHash &&
    proof.fingerprint === row.fingerprint && row.fingerprint === fingerprint(packet);
  const latest = Math.max(row.reservedAt, row.verifiedAt ?? 0, row.flight?.until ?? 0);
  requireThat(nonSubmissionCurrent(exact, proof.neverSubmitted, proof.neverBilled, latest, proof.checkedAt, at),
    "Confirm the exact reservation was never submitted or billed after checking the latest attempt");
  const artifacts = [proof.submissionProof, proof.billingProof];
  const record = { ...proof, accountHash: packet.accountHash, reviewerHash: fingerprint(review.reviewer),
    noteHash: fingerprint(review.evidence), at };
  requireThat(!artifacts.some(hash => [row.fingerprint, packet.accountHash, packet.assetHash, record.noteHash].includes(hash)),
    "Supply independent provider history and billing artifacts");
  tables.paidEvidence.claim(artifacts, fingerprint([packet.productId, packet.id, record]), at);
  tables.paidEvidence.cancellations.put(packet.id, record, at, "reviewed paid non-submission");
}
