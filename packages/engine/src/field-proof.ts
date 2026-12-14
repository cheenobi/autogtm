// spec/engine/index.md, "Story: Measure acquisition and guard paid distribution"
// spec/engine/index.md, "Review field evidence without releasing funds"
import { Schema as S } from "effect";
import { fieldAuditReady, fieldAuditStatus, fieldConsent, fieldCreator, fieldDeadline, fieldDecision, fieldOffer, fieldOpen, fieldStatus, fieldWindow } from "../gen/engine.ts";
import { adultParticipantAge, bdDealWithinBounds, canApproveCreatorProof, canShipBdKitOrGoLive } from "../gen/engine__marketingPolicy.ts";
import { active } from "./authority.ts";
import { checkPermission, day, isSuppressed } from "./contacts.ts";
import type { Workspace } from "./engine.ts";
import { fingerprint, requireThat } from "./ledger.ts";
import { amount, id, label, type Contact, type Tables } from "./records.ts";
import { publicUrl } from "./research.ts";
import { sum } from "./retention-ledger.ts";
import { revisionHash } from "./revisions.ts";
import { campaignHealth, summarizeCost } from "./spending.ts";
import { experimentFor } from "./targets.ts";

const digest = S.String.check(S.isPattern(/^[a-f0-9]{64}$/u));
const assignment = id.check(S.isPattern(/^field-[a-z0-9-]{3,56}$/u));
const desk = S.String.check(S.isPattern(/^[a-z][a-z0-9-]{1,47}$/u));
const record = S.String.check(S.isPattern(/^record:[a-z][a-z0-9-]{1,63}$/u));
const worker = {
  evidenceUrl: label, verifiedAdultRange: S.Literal("18-120"), ftcDisclosed: S.Boolean,
  geoTimeValid: S.Boolean, verifiedSignups: amount, shiftDone: S.Boolean, releaseDigest: S.optionalKey(digest),
};
const request = S.Struct({
  assignment, campaign: id, contactId: id, simulated: S.Boolean, observedAt: amount,
  record, evidenceDigest: digest, reviewer: desk, preview: S.optionalKey(digest),
  proof: S.Union([
    S.Struct({ kind: S.Literal("street_fliering"), ...worker, needsRelease: S.Boolean }),
    S.Struct({ kind: S.Literal("creator_video"), ...worker, assetId: id, spoken: S.Boolean, visible: S.Boolean, nativeLabel: S.Boolean }),
    S.Struct({ kind: S.Literal("venue"), offeredCents: amount, maxVenueCents: amount, contractSigned: S.Boolean,
      contractDigest: digest, markerDigest: digest, callbackRecord: record, callbackReceiptDigest: digest }),
  ]),
});
const decode = S.decodeUnknownOption(request, { onExcessProperty: "error" });
type Input = typeof request.Type;
const receipt = S.Struct({
  assignment, campaign: id, kind: S.Literals(["street_fliering", "creator_video", "venue"]),
  simulated: S.Boolean, observedAt: amount, reviewedAt: amount,
  consent: digest, video: S.NullOr(digest), offer: amount, guard: digest, commitment: digest,
  preview: digest, testimony: S.Array(S.Struct({ key: digest, sequence: amount })), keys: S.Array(digest),
});
type Receipt = typeof receipt.Type;
const finding = S.Literals(["seen", "removed"]);
const auditRequest = S.Struct({
  op: S.Literal("audit"), assignment, original: digest, simulated: S.Boolean, observedAt: amount, finding,
  record, evidenceDigest: digest, reviewer: desk, preview: S.optionalKey(digest),
});
const decodeAudit = S.decodeUnknownOption(auditRequest, { onExcessProperty: "error" });
const followup = S.Struct({
  original: digest, commitment: digest, preview: digest, evidenceDigest: digest,
  observedAt: amount, reviewedAt: amount, finding, key: digest, sequence: amount,
});
const utc = (time: number) => Math.floor(time / day);
function consentKey(tables: Tables, key: string) {
  return fingerprint(["field-consent", tables.permissions.get(key).digest, tables.evidenceSequence("permission", key)]);
}
const mode = (simulated: boolean) => ({
  simulated, evidence: simulated ? "rehearsal" : "operator-review-only", independentlyVerified: false,
  paymentAuthorized: false, activationAuthorized: false, outreachAuthorized: false,
});

// spec/engine/marketingPolicy.md, "Story: Enforce brand isolation, video QA gates, BD kit verification, bandit reallocation bounds, and k-anonymous demand reporting"
function videoGuard(tables: Tables, productId: string, hash: string) {
  const owner = tables.assetOwners.find(hash);
  if (owner?.productId !== productId) return;
  const asset = tables.media.find(owner.assetId);
  const review = tables.creative.find(owner.assetId);
  if (asset?.digest !== hash || !asset.format.startsWith("video/") || review?.digest !== hash ||
      review.productId !== productId || !review.safetyLintPass || !review.qaApproved ||
      !["VideoQa", "VideoPublished", "VideoMeasured"].includes(review.stage)) return;
  const at = review.qaApprovedAt ?? review.updated;
  return { at, digest: fingerprint([owner, review.lintEvidence, review.qaEvidence, at]) };
}

// spec/engine/index.md, "Story: Freeze operations and separate product accounts"
// spec/engine/index.md, "Story: Qualify companies and manage introductions"
function safeguards(tables: Tables, productId: string, at: number, reviews: Receipt[]) {
  const product = tables.products.get(productId);
  const { brief, limits } = product;
  const operating = active(tables, productId);
  const version = revisionHash(brief, product.revision);
  const health = new Map<string, boolean>();
  const actions = tables.actions.list();
  const costs = summarizeCost(actions, at);
  const pending = actions.filter(row => row.state.phase === "Draft" || row.state.phase === "Approved");
  const offers = new Map(reviews.filter(row => fieldOpen(fieldDeadline(utc(row.observedAt)), utc(at)))
    .map(row => [row.assignment, row.offer]));
  const promised = sum([...offers.values(), ...pending.map(row => row.packet.amountCents ?? 0)]);
  return (row: Pick<Receipt, "assignment" | "kind" | "campaign" | "video" | "offer">, contact?: Contact) => {
    const creator = row.kind === "creator_video";
    const channel = creator ? "creators" : "partners";
    const permission = contact && tables.permissions.find(contact.id);
    const video = row.video ? videoGuard(tables, productId, row.video) : undefined;
    const fail = (reason: string) => ({ reason, guard: "", authorizedAt: 0 });
    if (!operating) return fail("Workspace lockdown or product pause");
    if (!contact || !permission || permission.contactId !== contact.id ||
        contact.role !== (creator ? "creator" : "partner") || !brief.channels.includes(channel))
      return fail("Review the participant, role and channel first");
    if (creator && !video) return fail("Require an owned video with passing lint and QA");
    const other = promised - (offers.get(row.assignment) ?? 0);
    if (!fieldOffer(row.offer, limits.perTask, limits.armed, limits.daily - costs.daily - other, limits.monthly - costs.monthly - other))
      return fail("Venue offer exceeds current armed budget including reservations and pending work");
    if (!health.has(row.campaign)) health.set(row.campaign, campaignHealth(tables, row.campaign, actions).allowed);
    const healthy = health.get(row.campaign) === true;
    if (!healthy) return fail("Review campaign health before recording field evidence");
    const scoped = contact.scope?.channel === channel && contact.scope.campaign === row.campaign && contact.basis === "consent";
    const restricted = contact.banned || isSuppressed(tables, contact.profiles);
    let audience: ReturnType<typeof experimentFor>;
    try {
      audience = experimentFor(brief, row.campaign, channel);
      checkPermission(tables, productId, contact, channel, row.campaign, at);
    } catch {
      return fail("Verify audience and current participant permission");
    }
    if (!fieldConsent(operating, healthy, scoped, !contact.minor, restricted, !audience || audience.id === contact.segment))
      return fail("Participant stopped or missing exact adult consent and audience");
    const guard = fingerprint([version, consentKey(tables, contact.id), contact.scope, contact.profiles, contact.segment, video?.digest ?? null]);
    return { guard, reason: "", authorizedAt: Math.max(product.revised ?? product.created, permission.at, video?.at ?? 0) };
  };
}

const socialLinks: readonly [string, RegExp][] = [
  ["tiktok", /^https:\/\/(?:www\.)?tiktok\.com\/@[a-zA-Z0-9_][a-zA-Z0-9_.]{0,23}\/video\/([1-9][0-9]{5,23})\/?$/u],
  ["youtube", /^https:\/\/(?:youtu\.be\/|(?:www\.|m\.)?youtube\.com\/(?:watch\?v=|(?:shorts|embed)\/))([a-zA-Z0-9_-]{11})$/u],
  ["instagram", /^https:\/\/(?:www\.)?instagram\.com\/(?:p|reel)\/([a-zA-Z0-9_-]{5,40})\/?$/u],
  ["threads", /^https:\/\/(?:www\.)?threads\.(?:com|net)\/@[a-zA-Z0-9_.]{1,30}\/post\/([a-zA-Z0-9_-]{5,40})\/?$/u],
  ["x", /^https:\/\/(?:www\.)?(?:x|twitter)\.com\/[a-zA-Z0-9_]{1,15}\/status\/([1-9][0-9]{5,23})\/?$/u],
  ["facebook", /^https:\/\/(?:www\.)?facebook\.com\/(?:reel|[a-zA-Z0-9.]+\/videos)\/([1-9][0-9]{5,23})\/?$/u],
];

function evidenceLink(raw: string, creator: boolean) {
  if (creator) for (const [platform, pattern] of socialLinks) {
    const matched = pattern.exec(raw);
    if (matched) return platform + ":" + matched[1];
  }
  const url = publicUrl(raw);
  if (!url || /[?#@%]/u.test(raw) || url.pathname === "/" ||
    /(^|\.)(?:(?:tiktok|youtube|instagram|x|twitter|facebook)\.com|threads\.(?:com|net)|youtu\.be)$/u.test(url.hostname)) return;
  return url.href.replace(/\/+$/u, "");
}

// spec/engine/marketingPolicy.md, "Story: Hire and pay only verified adult participants within campaign limits"
// spec/engine/marketingPolicy.md, "Story: Enforce anti-fraud payout caps, BD deal bounds, and bandit eligibility"
function screen(input: Input, banned: boolean, video: string | null) {
  const p = input.proof;
  const keys = [input.evidenceDigest, fingerprint(["assignment", input.assignment])];
  if (p.kind === "venue") {
    requireThat(p.contractSigned && p.offeredCents <= p.maxVenueCents && p.callbackRecord !== input.record,
      "Check the signed agreement, offer ceiling and separate callback record");
    keys.push(p.contractDigest, p.markerDigest, p.callbackReceiptDigest);
  } else {
    const permalink = evidenceLink(p.evidenceUrl, p.kind === "creator_video");
    requireThat(permalink, "Use a direct public HTTPS evidence permalink without credentials or tracking");
    const release = p.kind === "creator_video" || p.needsRelease;
    const completed = p.shiftDone || p.verifiedSignups > 0;
    requireThat([18, 120].every(age => adultParticipantAge(age) && canApproveCreatorProof(
      true, p.ftcDisclosed, p.geoTimeValid, completed, age, banned, release, !!p.releaseDigest)),
      "Review the adult range, disclosure, time and location, completed work and required releases");
    if (p.kind === "creator_video") {
      requireThat(fieldCreator(!!video, !!p.releaseDigest, p.spoken, p.visible, p.nativeLabel),
        "Check the approved creator video, likeness release and all disclosure formats");
    }
    keys.push(fingerprint(["permalink", permalink]));
    if (p.releaseDigest) keys.push(p.releaseDigest);
    if (video) keys.push(video);
  }
  requireThat(new Set(keys).size === keys.length, "Require distinct evidence, media and receipt digests");
  return keys;
}

function statements(input: Input, commitment: string) {
  const observedOn = new Date(input.observedAt).toISOString().slice(0, 10);
  const prefix = input.simulated ? "Rehearsal only. " : "";
  const statement = (url: string, claim: string) => ({ url, observedOn, claim: prefix + claim + " " + commitment });
  const checks = [statement(input.record, "Reviewed original " + input.proof.kind + " evidence and all checks in field packet")];
  if (input.proof.kind === "venue")
    checks.push(statement(input.proof.callbackRecord, "Verified successful six-digit DTMF receipt for the venue business phone in field packet"));
  return checks;
}

function summary(row: Pick<Receipt, "assignment" | "campaign" | "kind" | "offer" | "observedAt">, at: number) {
  const closes = fieldDeadline(utc(row.observedAt));
  return {
    assignment: row.assignment, campaign: row.campaign, kind: row.kind, observedAt: row.observedAt,
    ...(row.kind === "venue" ? { offeredCents: row.offer, auditDue: utc(at) >= closes } : {}),
    closesAt: new Date(closes * day).toISOString(),
  };
}

export function fieldProof(w: Workspace, productId: string, value: unknown = {}) {
  const run = () => {
    const tables = w.tables(productId);
    const at = w.now();
    const reviews = w.store.collection(productId, "field-proof", receipt);
    const saved = reviews.list();
    const inspect = safeguards(tables, productId, at, saved);
    const participants = () => new Map((saved.length ? tables.permissions.list() : []).map(permission =>
      [consentKey(tables, permission.contactId), tables.contacts.find(permission.contactId)]));
    const claims = w.store.collection("workspace", "field-claim", digest);
    const audits = w.store.collection(productId, "venue-audit", followup);
    const view = (row: Receipt, contact?: Contact, originalOnly = false) => {
      const check = inspect(row, contact);
      const supported = row.testimony.every(entry => tables.evidenceSequence("attestation", entry.key) === entry.sequence);
      const unique = row.keys.every(key => claims.find(key) === row.commitment);
      const unchanged = row.simulated === w.simulated && row.guard === check.guard && supported && unique;
      const phase = fieldStatus(unchanged, row.kind === "venue", utc(row.observedAt), utc(at));
      const audit = !originalOnly && row.kind === "venue" ? audits.find(row.assignment) : undefined;
      const valid = !!audit && audit.original === row.commitment && claims.find(audit.evidenceDigest) === audit.commitment &&
        tables.evidenceSequence("attestation", audit.key) === audit.sequence;
      const status = fieldAuditStatus(phase, !!audit, valid);
      const audited = status === "audited" && audit;
      return { ...summary(row, at), reviewedAt: row.reviewedAt, status, commitment: row.commitment,
        ...(audited ? { auditDue: false, followup: { finding: audited.finding, observedAt: audited.observedAt, reviewedAt: audited.reviewedAt } } : {}),
        ...(status === "held" ? { reason: check.reason || "Evidence, permission or active brief changed" } : {}) };
    };
    if (value && typeof value === "object" && !Array.isArray(value) && Object.keys(value).length === 0) {
      const contacts = participants();
      return { ...mode(w.simulated), op: "report" as const, reviews: saved.map(row => view(row, contacts.get(row.consent))) };
    }
    // spec/engine/index.md, "Close a due venue audit with separate evidence"
    const requested = decodeAudit(value);
    if (requested._tag === "Some") {
      const { preview: expected, ...input } = requested.value;
      const { assignment, original, observedAt, evidenceDigest, reviewer, record, finding } = input;
      requireThat(input.simulated === w.simulated, "Venue audit belongs to a different workspace mode");
      const prior = reviews.get(assignment);
      const contact = participants().get(prior.consent);
      const deadline = fieldDeadline(utc(prior.observedAt)) * day;
      const allowed = view(prior, contact, true).status === "audit-due";
      requireThat(fieldAuditReady(prior.kind === "venue", original === prior.commitment, allowed, observedAt, deadline, at),
        "Use one current venue receipt and evidence observed after the review window closes");
      const commitment = fingerprint(["venue-audit-v1", productId, input]);
      const existing = audits.find(assignment);
      if (existing) {
        requireThat(existing.commitment === commitment, "Conflicting venue follow-up");
        const review = view(prior, contact);
        if (existing.preview === expected) {
          requireThat(review.status === "audited", "Venue follow-up is no longer current");
          return { ...mode(w.simulated), op: "audit" as const, replay: true, review };
        }
        requireThat(tables.evidenceSequence("attestation", existing.key) !== existing.sequence,
          "Conflicting venue follow-up");
      }
      const fresh = fieldWindow(observedAt, deadline, at, utc(observedAt), utc(at));
      const unique = existing ? claims.find(evidenceDigest) === commitment : !claims.find(evidenceDigest);
      requireThat(fresh && unique, "Require fresh, unclaimed follow-up evidence");
      requireThat(tables.products.get(productId).brief.evidence?.includes(record), "Declare the audit record in the current brief");
      const observedOn = new Date(observedAt).toISOString().slice(0, 10);
      const claim = (w.simulated ? "Rehearsal only. " : "") + "Reviewed venue marker " + finding + " in follow-up " + commitment;
      const key = fingerprint([record, observedOn, claim]);
      const witness = tables.attestations.find(key);
      const sequence = tables.evidenceSequence("attestation", key);
      if (witness) requireThat(S.is(desk)(witness.reviewer) && witness.reviewer !== reviewer &&
        witness.at >= observedAt && witness.at <= at, "Use a separate attester after the follow-up observation");
      const preview = witness ? fingerprint([commitment, sequence, w.store.verify().head]) : null;
      if (!expected) return { ...mode(w.simulated), op: "audit-preview" as const, assignment, original, finding, observedAt,
        commitment, pending: witness ? [] : [{ url: record, observedOn, claim }], preview };
      requireThat(fieldDecision(expected === preview, witness?.reviewer !== reviewer, fresh, allowed, !!witness, unique),
        "Review the exact current venue follow-up with separate evidence");
      if (!existing) claims.put(evidenceDigest, commitment, at, "venue follow-up evidence claimed");
      audits.put(assignment, { original, commitment, preview: expected, observedAt, reviewedAt: at, evidenceDigest,
        finding, key, sequence }, at, "operator reviewed the venue follow-up");
      return { ...mode(w.simulated), op: "audit" as const, replay: false, review: view(prior, contact) };
    }
    const parsed = decode(value);
    requireThat(parsed._tag === "Some", "Use the exact field-proof schema with opaque references. Never include PINs or personal details");
    const { preview: expected, ...input } = parsed.value;
    requireThat(input.simulated === w.simulated, "Field evidence belongs to a different workspace mode");
    const { assignment, campaign, observedAt, proof } = input;
    const contact = tables.contacts.get(input.contactId);
    const video = proof.kind === "creator_video" ? tables.media.get(proof.assetId).digest : null;
    const context = { assignment, campaign, observedAt, kind: proof.kind, video, offer: proof.kind === "venue" ? proof.offeredCents : 0 };
    const { guard, authorizedAt, reason } = inspect(context, contact);
    requireThat(!reason, reason);
    const fresh = fieldWindow(observedAt, authorizedAt, at, utc(observedAt), utc(at));
    requireThat(fresh, "Observe after permission, brief approval and video QA, by now, within the 14 UTC day review window");
    const keys = screen(input, contact.banned, video);
    const commitment = fingerprint(["field-proof-v1", productId, input, guard]);
    const prior = reviews.find(assignment);
    if (prior) {
      requireThat(prior.commitment === commitment, "Conflicting field assignment or review");
      const review = view(prior, contact);
      if (expected === prior.preview) {
        requireThat(review.status === "reviewed", "Field review is no longer current");
        return { ...mode(w.simulated), op: "review" as const, replay: true, review };
      }
      requireThat(review.status === "held" && prior.testimony.some(entry =>
        tables.evidenceSequence("attestation", entry.key) !== entry.sequence), "Conflicting field assignment or review");
    }
    const unclaimed = keys.every(key => prior ? claims.find(key) === commitment : !claims.find(key));
    requireThat(unclaimed, "Field assignment or evidence already claimed in this workspace");
    const sources = tables.products.get(productId).brief.evidence;
    const pending: ReturnType<typeof statements> = [];
    const attested: { url: string; observedOn: string; at: number; reviewer: string }[] = [];
    const testimony: { key: string; sequence: number }[] = [];
    const desks = new Set([input.reviewer]);
    for (const statement of statements(input, commitment)) {
      requireThat(sources?.includes(statement.url), "Declare each opaque evidence record in the approved brief first");
      const key = fingerprint([statement.url, statement.observedOn, statement.claim]);
      const entry = tables.attestations.find(key);
      if (!entry) {
        pending.push(statement);
        continue;
      }
      requireThat(S.is(desk)(entry.reviewer) && !desks.has(entry.reviewer), "Use distinct operator aliases for testimony and final review");
      requireThat(entry.at >= observedAt && entry.at <= at, "Evidence attestation predates observation or lies in the future");
      desks.add(entry.reviewer);
      attested.push({ url: statement.url, observedOn: statement.observedOn, at: entry.at, reviewer: entry.reviewer });
      testimony.push({ key, sequence: tables.evidenceSequence("attestation", key) });
    }
    const supported = !pending.length && (proof.kind !== "venue" || (
      bdDealWithinBounds(proof.offeredCents, proof.maxVenueCents, testimony.length === 2, proof.contractSigned) &&
      canShipBdKitOrGoLive(proof.offeredCents, proof.maxVenueCents, testimony.length === 2, proof.contractSigned, !!guard)));
    const preview = supported ? fingerprint([commitment, testimony, w.store.verify().head]) : null;
    if (!expected) return { ...mode(w.simulated), ...summary(context, at), op: "preview" as const, commitment, pending, attested, preview };
    requireThat(fieldDecision(expected === preview, desks.size === testimony.length + 1, fresh, !!guard, supported, unclaimed),
      "Supply exact independent attestations and review a fresh field preview");
    if (!prior) for (const key of keys) claims.put(key, commitment, at, "field evidence claimed");
    const row = reviews.put(assignment, {
      ...context, guard, commitment, keys, testimony, preview: expected, simulated: w.simulated,
      consent: consentKey(tables, contact.id), reviewedAt: at,
    }, at, "operator reviewed field evidence without authorizing external effects");
    return { ...mode(w.simulated), op: "review" as const, replay: false, review: view(row, contact) };
  };
  return w.store.db.isTransaction ? run() : w.store.transaction(run);
}
