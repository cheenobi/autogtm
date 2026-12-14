// spec/engine/index.md, "Story: Coordinate parallel agents"
import { Schema as S } from "effect";
import { fingerprint } from "./ledger.ts";

export const httpText = S.String.check(S.isPattern(/^[!-~]{1,512}$/));
export const assistantSettings = S.Struct({
  resource: httpText, issuer: httpText, subject: httpText, clientId: httpText, keyId: httpText,
  publicKey: S.NonEmptyString.check(S.isMaxLength(2048)), port: S.optionalKey(S.Int),
});

export const reviewId = S.String.check(S.isUUID(4));
export const serverSettings = S.Struct({ ...assistantSettings.fields, reviewId: S.optionalKey(reviewId) });

export function reviewIdentity(via: "stdio" | typeof assistantSettings.Type) {
  if (via === "stdio") return fingerprint(["stdio"]);
  const { resource, issuer, subject, clientId, keyId, publicKey } = via;
  return fingerprint(["http", resource, issuer, subject, clientId, keyId, publicKey.replaceAll("\r\n", "\n").trim()]);
}

export function reviewScope(product: string, key: string) {
  return "autogtm:" + product + ":review:" + fingerprint(key);
}

export type ReviewPin = { reviewId: string; identity: string };
