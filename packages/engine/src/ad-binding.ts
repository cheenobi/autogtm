// spec/engine/index.md, "Story: Measure acquisition and guard paid distribution"
// spec/engine/index.md, "Story: Review one exact action before release"
import { Schema as S } from "effect";
import { adReceiptAllowed } from "../gen/engine.ts";
import { fingerprint, requireThat, type Ledger } from "./ledger.ts";
import type { Action } from "./records.ts";

const digest = S.String.check(S.isPattern(/^[a-f0-9]{64}$/u));
const legacy = S.decodeUnknownSync(S.Struct({
  productId: S.String, actionId: S.String, channel: S.String, fingerprint: digest,
  receipt: S.NullOr(S.String), receiptHash: S.NullOr(digest),
}));
const confirmed = `FROM documents WHERE collection='action' AND key GLOB 'distribution-*'
  AND (json_extract(data,'$.packet.kind')='ad' OR
      (json_extract(data,'$.packet.kind')='submit' AND json_extract(data,'$.packet.channel')='newswire'))
  AND json_extract(data,'$.state.phase')='Confirmed'`;

export const adReceiptKey = (channel: string, receiptDigest: string) => fingerprint(["receipt", channel, receiptDigest]);
const owner = (productId: string, actionId: string, packetDigest: string) => fingerprint([productId, actionId, packetDigest]);

function legacyOwners(store: Ledger) {
  const owners = new Map<string, string | null>();
  const query = store.db.prepare(`SELECT scope AS productId, key AS actionId,
    json_extract(data,'$.packet.channel') AS channel, json_extract(data,'$.fingerprint') AS fingerprint,
    json_extract(data,'$.receipt') AS receipt, json_extract(data,'$.receiptHash') AS receiptHash ` + confirmed);
  for (const result of query.iterate()) {
    const row = legacy(result);
    const identity = owner(row.productId, row.actionId, row.fingerprint);
    for (const hash of [row.receipt && fingerprint(row.receipt), row.receiptHash]) {
      if (!hash) continue;
      const key = adReceiptKey(row.channel, hash);
      owners.set(key, owners.has(key) && owners.get(key) !== identity ? null : identity);
    }
  }
  return owners;
}

export function paidReceiptStore(store: Ledger, productId: string) {
  const confirmations = store.collection("workspace", "ad-receipt", digest);
  const claims = store.collection("workspace", "ad-claim", digest);
  return {
    claims,
    bind(row: Action, receipt: string, at: number) {
      const { packet } = row;
      const hash = fingerprint(receipt);
      const key = adReceiptKey(packet.channel, hash);
      const occupied = !!confirmations.find(key) || !!store.db.prepare("SELECT 1 " + confirmed + `
        AND json_extract(data,'$.packet.channel')=?
        AND (json_extract(data,'$.receipt')=? OR json_extract(data,'$.receiptHash')=?) LIMIT 1`
      ).get(packet.channel, receipt, hash);
      requireThat(packet.productId === productId && row.fingerprint === fingerprint(packet) &&
        adReceiptAllowed(false, occupied, false, !!claims.find(key)), "Ad receipt already attributed or placement changed");
      confirmations.put(key, owner(productId, packet.id, row.fingerprint), at, "distribution receipt bound");
    },
    verifier() {
      let history: ReturnType<typeof legacyOwners> | undefined;
      return (target: { actionId: string; fingerprint: string; channel: string; receipt: string }) => {
        const key = adReceiptKey(target.channel, target.receipt);
        const held = confirmations.find(key) ?? (history ??= legacyOwners(store)).get(key);
        return adReceiptAllowed(true, held !== undefined, held === owner(productId, target.actionId, target.fingerprint), !!claims.find(key));
      };
    },
  };
}
