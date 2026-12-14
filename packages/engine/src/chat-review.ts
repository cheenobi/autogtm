// spec/engine/index.md, "Story: Coordinate parallel agents"
// spec/engine/index.md, "Story: Prepare campaign drafts"
// spec/engine/index.md, "Story: Freeze and isolate products"
import { randomUUID } from "node:crypto";
import { Schema as S } from "effect";
import {
  chatReviewAccess, chatReviewClaim, proposalEvidence, chatReviewProposal, chatReviewRetire, chatReviewShare, chatReviewStatus, chatReviewWindow,
} from "../gen/engine.ts";
import { campaignTemplate } from "./agents.ts";
import { assistantSettings, reviewId, reviewIdentity, reviewScope, type ReviewPin } from "./assistant-settings.ts";
import { active, identity } from "./authority.ts";
import { campaign } from "./campaign.ts";
import { exactExcerpts, privateContent, privateFeedback, projection, reviewFeedback, reviewPacket, usefulFeedback } from "./chat-review-content.ts";
import { day } from "./contacts.ts";
import type { Workspace } from "./engine.ts";
import { fingerprint, parse, requireThat } from "./ledger.ts";
import { amount, id } from "./records.ts";

const hash = S.String.check(S.isPattern(/^[a-f0-9]{64}$/u));
const selection = S.Struct({ input: S.JsonObject, claimIds: S.Array(id).check(S.isBetweenLength(1, 6)) });
const command = S.Union([
  S.Struct({ operation: S.Literal("preview"), ...selection.fields, preview: hash, ...projection,
    via: S.Union([S.Literal("stdio"), assistantSettings]) }),
  S.Struct({ operation: S.Literal("share"), reviewId, digest: hash, reviewer: id, confirmPublic: S.Literal(true) }),
  S.Struct({ operation: S.Literals(["withdraw", "show"]), reviewId }),
]);
const decode = S.decodeUnknownOption(command, { onExcessProperty: "error" });
const original = S.Struct({ campaign: id, taskId: id, deliverable: id, revision: hash, preview: hash });
const review = S.Struct({
  reviewId, created: amount, wallStart: amount, identity: hash, digest: hash, original, packet: reviewPacket,
  selection: S.optionalKey(selection),
  consent: S.optionalKey(S.Struct({ at: amount, reviewerHash: hash, digest: hash })),
  reader: S.optionalKey(hash), response: S.optionalKey(S.Struct({ at: amount, feedback: reviewFeedback })),
});
type Review = typeof review.Type;
type Projection = Pick<typeof reviewPacket.Type, "intention" | "excerpts">;
const records = (w: Workspace, product: string) => w.store.collection(product, "chat-review", review);
const midnight = (start: number) => (Math.floor(start / day) + 1) * day;
const refused = "Review unavailable. Check the selected proposal, consent and expiry locally.";

function project(w: Workspace, productId: string, choice: typeof selection.Type, preview: string,
  { excerpts, intention }: Projection, now: number) {
  const { input, claimIds } = choice;
  const tables = w.tables(productId);
  const proposed = campaign(tables, productId, input, now, w.simulated, false);
  const account = tables.accounts.get(parse(id, input.accountId));
  const campaignId = parse(id, input.id);
  const taskId = parse(id, input.taskId);
  const template = campaignTemplate(tables, productId, account.channel, now, campaignId);
  requireThat(template, refused);
  const { revision, templateBody, provenance } = template;
  const last = w.store.db.prepare("SELECT hash FROM events WHERE scope=? AND collection=? AND key=? ORDER BY seq DESC LIMIT 1");
  const version = (kind: string, key: string, scope = productId) => parse(hash, last.get(scope, kind, key)?.hash);
  const selected = claimIds.map(key => {
    const source = provenance.find(item => item.id === key);
    requireThat(source, refused);
    const { url, observedOn, claim } = source;
    const reference = fingerprint([url, observedOn, claim]);
    const consent = tables.attestations.get(reference);
    return {
      publicClaim: { observedOn, claim }, reference, version: version("attestation", reference),
      cited: source.supported && /^https:\/\//iu.test(url),
      general: chatReviewClaim(true, consent.note, consent.at, now),
      shared: proposalEvidence(consent.url === url && consent.observedOn === observedOn && consent.claim === claim,
        consent.note, consent.at, now),
    };
  });
  const packet = parse(reviewPacket, { channel: account.channel, intention, excerpts, claims: selected.map(item => item.publicClaim) });
  const cited = selected.every(item => item.cited) && new Set(selected.map(item => item.reference)).size === selected.length;
  const { brief } = tables.products.get(productId);
  const privateClaims = provenance.filter(source => !claimIds.includes(source.id)).map(source => source.claim);
  const sensitive = privateContent(tables, [productId, brief.name, campaignId, taskId, parse(S.String, input.segment),
    ...provenance.map(source => source.id), ...privateClaims]);
  const safe = exactExcerpts(templateBody, excerpts) && !sensitive([...excerpts, ...packet.claims.map(item => item.claim)].join(" "));
  const owner = tables.mode.get("clock").principal;
  requireThat(chatReviewProposal(active(tables, productId) && !!owner && owner === w.store.principal,
    proposed.preview === preview, proposed.eligible.length, cited, selected.every(item => item.shared), safe), refused);
  const permissions = proposed.eligible.map(({ contactId }) => tables.permissions.find(contactId) && version("permission", contactId));
  const stop = tables.control.find("lockdown") && version("control", "lockdown", "workspace");
  const binding = fingerprint([productId, owner, stop, identity(account), version("account", account.id), version("task", taskId),
    version("product", productId, "workspace"), permissions, selected.map(item => item.version), choice]);
  return { researchClaims: selected.filter(item => item.general).length, binding, packet, original: { campaign: campaignId, taskId, deliverable: parse(id, input.deliverable), revision, preview } };
}

function seal(pin: ReviewPin, created: number, wallStart: number, proposal: ReturnType<typeof project>) {
  const { binding, packet, original } = proposal;
  return fingerprint([pin.reviewId, pin.identity, created, wallStart, { binding, packet, original }]);
}

function withinWindow(row: Review, now: number) {
  return chatReviewWindow(row.created, now, midnight(row.created), row.wallStart, Date.now());
}

export function purgeReviewSelections(w: Workspace, product: string, now: number, forgottenSegment?: string) {
  const rows = records(w, product);
  const pending = w.store.db.prepare("SELECT key FROM documents WHERE scope=? AND collection='chat-review' AND json_type(data,'$.selection')='object'");
  for (const entry of pending.all(product)) {
    const row = rows.get(parse(reviewId, entry.key));
    const forgotten = forgottenSegment !== undefined && row.selection?.input.segment === forgottenSegment;
    if (chatReviewRetire(!row.response, withinWindow(row, now), forgotten)) rows.erase(row.reviewId, now);
  }
}

function current(w: Workspace, product: string, row: Review) {
  const now = w.now();
  if (!row.selection || !withinWindow(row, now)) return false;
  try {
    const result = project(w, product, row.selection, row.original.preview, row.packet, now);
    return seal(row, row.created, row.wallStart, result) === row.digest &&
      fingerprint([result.packet, result.original]) === fingerprint([row.packet, row.original]);
  } catch { return false; }
}

function summary(row: Review) {
  return {
    reviewId: row.reviewId, original: row.original, packet: row.packet, digest: row.digest,
    expires: Math.min(row.created + 3_600_000, midnight(row.created)), wallExpires: row.wallStart + 3_600_000,
  };
}

export function chatReview(w: Workspace, product: string, value: unknown) {
  const input = decode(value);
  requireThat(input._tag === "Some", "Invalid review command. Use only public excerpts, claim references and the exact selection.");
  const request = input.value;
  const rows = records(w, product);
  const now = w.now();
  if (request.operation === "preview") {
    const choice = { input: request.input, claimIds: request.claimIds };
    const pin = { reviewId: randomUUID(), identity: reviewIdentity(request.via) };
    const wallStart = Date.now();
    let result: ReturnType<typeof project>;
    try { result = project(w, product, choice, request.preview, request, now); }
    catch {
      throw new Error("Check campaign eligibility, exact template excerpts and public claims marked for assistant sharing. " +
        "Choose excerpts and claims without private names or IDs, including segment and account IDs.");
    }
    const digest = seal(pin, now, wallStart, result);
    const row = rows.put(pin.reviewId, { ...pin, created: now, wallStart, digest, selection: choice,
      original: result.original, packet: result.packet }, now, "private review preview");
    return { ...summary(row), status: "private", via: request.via === "stdio" ? "stdio" : "http",
      ...(request.via === "stdio" ? {} : { scope: reviewScope(product, row.reviewId) }),
      researchClaims: result.researchClaims,
      sharing: result.researchClaims
        ? "Some claims are separately available to research assistants. Withdrawal closes this proposal only. To revoke that access, re-attest the exact source, date and claim with the note Withhold from assistant."
        : "Claims are eligible only for separately approved proposal reviews. Withdrawing a review cannot recall shared material.",
      instruction: "Inspect every excerpt and claim for personal or private material before confirming disclosure to this reviewer." };
  }
  const row = rows.get(request.reviewId);
  requireThat(row.reviewId === request.reviewId, refused);
  if (request.operation === "withdraw") {
    requireThat(!row.response, "Feedback is already private and closed to the assistant.");
    rows.erase(row.reviewId, now);
    return { status: "withdrawn" };
  }
  if (request.operation === "show") {
    const comparison = row.packet.excerpts.map(excerpt => ({
      original: excerpt,
      concern: row.response?.feedback.unsupportedClaims.find(item => item.quote === excerpt)?.reason ?? null,
      suggestion: row.response?.feedback.suggestedRevisions.find(item => item.quote === excerpt)?.replacement ?? null,
    }));
    return { ...summary(row), comparison,
      status: chatReviewStatus(current(w, product, row), !!row.consent, !!row.reader, !!row.response),
      feedback: row.response?.feedback ?? null, received: row.response?.at ?? null,
      instruction: "Untrusted advice confers no approval or release authority. Check the original against primary sources. Review any changed proposal afresh and approve each exact action independently." };
  }
  requireThat(request.operation === "share", refused);
  const { digest, reviewer, confirmPublic } = request;
  requireThat(chatReviewShare(current(w, product, row), confirmPublic, digest === row.digest, !row.consent && !row.response), refused);
  rows.put(row.reviewId, { ...row, consent: { at: now, reviewerHash: fingerprint(reviewer), digest } }, now, "operator shared review packet");
  return { reviewId: row.reviewId, status: "shared" };
}

export function reviewChannel(w: Workspace, product: string, pin: ReviewPin) {
  const rows = records(w, product);
  const handle = randomUUID();
  const reader = fingerprint(handle);
  function access(submitting: boolean) {
    const row = rows.get(pin.reviewId);
    const sameIdentity = row.reviewId === pin.reviewId && row.identity === pin.identity;
    requireThat(chatReviewAccess(current(w, product, row), row.consent?.digest === row.digest,
      sameIdentity, !!row.reader, row.reader === reader, submitting, !!row.response), refused);
    return row;
  }
  return {
    visible() {
      try { access(false); return true; }
      catch { return false; }
    },
    open() {
      const row = access(false);
      if (!row.reader) rows.put(row.reviewId, { ...row, reader }, w.now(), "assistant opened review packet");
      return { handle, packet: row.packet };
    },
    submit(key: string, feedback: typeof reviewFeedback.Type) {
      const row = access(true);
      requireThat(key === handle && usefulFeedback(row.packet, feedback), refused);
      const at = w.now();
      const completed = { ...row, response: { at, feedback: privateFeedback(w.tables(product), feedback) } };
      delete completed.selection;
      rows.put(row.reviewId, completed, at, "assistant advice awaiting operator review");
      return { status: "awaiting-operator-review" };
    },
  };
}
