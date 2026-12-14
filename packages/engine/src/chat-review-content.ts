// spec/engine/index.md, "Story: Coordinate parallel agents"
// spec/engine/index.md, "Story: Prepare a paced campaign from sourced agent work"
import { Schema as S } from "effect";
import { chatReviewFeedback } from "../gen/engine.ts";
import { id, type Tables } from "./records.ts";

const credential = /(?:sk[-_]|gh[pousr]_|github_pat_|AKIA[A-Z0-9]{16}|xox[baprs]-|bearer|api[ _-]?key|password|passcode|passphrase|credential|secret|token|private key|authorization|session id|BEGIN RSA)/iu;
const unsafe = /\.(?! |$)|(?:\p{N}[ ().–—-]*){7}|[\p{L}\p{N}-]{32}|%[0-9a-f]{2}|\b(?:https?|www|mailto|record|ignore (?:all |previous |prior )*instructions)\b/iu;
const slots = /\{\{(?:name|company|segment|product)\}\}/gu;
function publicText(value: string) {
  return value === value.normalize("NFKC") && /^[\p{L}\p{M}\p{N} ,.'’!?%()–—-]+$/u.test(value) &&
    /\p{L}/u.test(value) && !credential.test(value) && !unsafe.test(value);
}
const line = S.NonEmptyString.check(S.isTrimmed(), S.isBetweenLength(4, 400));
const prose = line.check(S.makeFilter(publicText));
const excerpt = line.check(S.makeFilter(value => publicText(value.replace(slots, " "))));
const intention = S.Literals(["explore-fit", "invite-demo", "propose-pilot", "request-feedback", "request-introduction"]);
export const projection = {
  intention, excerpts: S.Array(excerpt).check(S.isBetweenLength(1, 6)),
};
export const reviewPacket = S.Struct({
  channel: id, ...projection,
  claims: S.Array(S.Struct({ observedOn: S.String.check(S.isPattern(/^\d{4}-\d{2}-\d{2}$/u)), claim: prose }))
    .check(S.isBetweenLength(1, 6)),
});
export const reviewFeedback = S.Struct({
  objections: S.Array(prose).check(S.isMaxLength(6)),
  unsupportedClaims: S.Array(S.Struct({ quote: excerpt, reason: prose })).check(S.isMaxLength(6)),
  suggestedRevisions: S.Array(S.Struct({ quote: excerpt, replacement: excerpt })).check(S.isBetweenLength(1, 6)),
  verificationChecklist: S.Array(prose).check(S.isBetweenLength(1, 6)),
});
type Packet = typeof reviewPacket.Type;
type Feedback = typeof reviewFeedback.Type;

export function exactExcerpts(body: string, excerpts: readonly string[]) {
  let offset = 0;
  const edge = (index: number) => !body[index] || /\s/u.test(body[index]);
  for (const text of excerpts) {
    let start = body.indexOf(text, offset);
    while (start >= 0 && (!edge(start - 1) || !edge(start + text.length))) start = body.indexOf(text, start + 1);
    if (start < 0) return false;
    offset = start + text.length;
  }
  return new Set(excerpts).size === excerpts.length;
}

const fold = (value: string) => value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export function privateContent(tables: Tables, identifiers: readonly string[]) {
  const terms = new Set(identifiers.map(fold));
  for (const contact of tables.contacts.list()) {
    for (const value of [contact.id, contact.name, ...contact.name.split(/\s+/u), contact.company, ...Object.values(contact.profiles)]) {
      terms.add(fold(value));
    }
  }
  for (const account of tables.accounts.list()) {
    for (const value of [account.id, account.sender, account.postalAddress, account.providerId]) if (value) terms.add(fold(value));
  }
  terms.delete("");
  return (value: string) => {
    const words = " " + fold(value.replace(slots, " ")) + " ";
    for (const term of terms) if (words.includes(" " + term + " ")) return true;
    return false;
  };
}

export function usefulFeedback(packet: Packet, feedback: Feedback) {
  const { unsupportedClaims, suggestedRevisions, verificationChecklist } = feedback;
  const quoted = unsupportedClaims.every(({ quote }) =>
    packet.claims.some(({ claim }) => claim === quote) || packet.excerpts.includes(quote)) &&
    suggestedRevisions.every(({ quote, replacement }) => packet.excerpts.includes(quote) && quote !== replacement) &&
    new Set(suggestedRevisions.map(item => item.quote)).size === suggestedRevisions.length;
  return chatReviewFeedback(quoted, suggestedRevisions.length, verificationChecklist.length);
}

export function privateFeedback(tables: Tables, feedback: Feedback) {
  const sensitive = privateContent(tables, []);
  const clean = (line: string) => sensitive(line) ? "Withheld for privacy." : line;
  return {
    objections: feedback.objections.map(clean),
    unsupportedClaims: feedback.unsupportedClaims.map(({ quote, reason }) => ({ quote, reason: clean(reason) })),
    suggestedRevisions: feedback.suggestedRevisions.map(({ quote, replacement }) => ({ quote, replacement: clean(replacement) })),
    verificationChecklist: feedback.verificationChecklist.map(clean),
  };
}
