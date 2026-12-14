import { pageReelStorage } from "./page-reel-store.ts";
import { paidReceiptStore } from "./ad-binding.ts";
import { paidEvidenceStore } from "./paid-guard.ts";
import { Schema as S } from "effect";
import { browserAdEstimate, socialReceiptTrusted } from "../gen/engine.ts";
import { actionDigest } from "./browser-surfaces.ts";
import { fingerprint, type Ledger } from "./ledger.ts";

export const id = S.String.check(S.isPattern(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$/));
export const text = S.NonEmptyString.check(S.isTrimmed(), S.isMaxLength(20000));
export const label = text.check(S.isMaxLength(320), S.isPattern(/^[^\p{Cc}]+$/u));
export const amount = S.Int.check(S.isGreaterThanOrEqualTo(0), S.isLessThanOrEqualTo(9000000000000));
const strings = S.mutable(S.Array(text));
const flag = S.Boolean;
const opt = S.optionalKey;
const list = S.mutable(S.Array(label));
export const motion = S.Literals(["product", "job", "recruit", "gpu", "fundraise"]);
export const role = S.Literals(["buyer", "investor", "media", "partner", "creator", "customer", "candidate", "employer", "recruiter", "writer"]);
export const play = S.Struct({
  id, title: label, trigger: label, instructions: text, deliverables: S.NonEmptyArray(id),
  metric: label, stop: label, source: label,
});
export const target = S.Struct({
  id, name: label, outcome: label, guidance: text,
  roles: S.NonEmptyArray(role), stages: S.Array(id).check(S.isBetweenLength(2, 32)),
  requirements: S.NonEmptyArray(S.Struct({ key: id.check(S.isMaxLength(64)), requirement: label })).check(S.isMaxLength(32)),
  plays: opt(S.NonEmptyArray(play).check(S.isMaxLength(20))),
});
export type Target = typeof target.Type;
const events = ["visit", "signup", "activation", "meeting", "sale", "refund", "retained", "referral", "citation", "application", "interview", "offer", "hire", "commitment", "funded"] as const;
export const experiment = S.Struct({
  id: id.check(S.isMaxLength(60)), campaign: id, audience: label, hypothesis: text,
  channels: S.mutable(S.NonEmptyArray(id)), successMetric: S.Literals([...events, "outcome"]),
});
export type Experiment = typeof experiment.Type;
export const brief = S.Struct({
  id, motion: opt(motion), name: label, url: label, description: text, audience: text, goals: strings, markets: list,
  channels: list, evidence: opt(strings), exclusions: opt(strings),
  target: opt(target), audiences: opt(S.mutable(S.NonEmptyArray(experiment).check(S.isMaxLength(100)))),
});

export const limits = S.Struct({
  agentBudget: opt(S.Struct({ billing: S.Literals(["metered", "subscription"]), dailyTokenCap: amount, dailyCostCapMicros: amount })),
  communityReads: opt(amount), apolloDaily: opt(amount), apolloMonthly: opt(amount), turns: amount, sends: amount, perTask: amount, daily: amount, monthly: amount, armed: flag,
});

export const clock = S.Struct({ simulated:S.Boolean, time:amount, principal:opt(id) });
export const product = S.Struct({ brief, limits, paused: flag, created: amount, version: id, revised:opt(amount), revision:opt(amount) });
export const defaults = { turns: 50, sends: 10, perTask: 0, daily: 0, monthly: 0, armed: false };

export const inventoryKey = id.check(S.isPattern(/^[a-z][a-z0-9-]{2,63}$/));
export const accountInput = S.Struct({
  id, channel: id, sender: label, dailyCap: amount, warmupDay: amount,
  providerId: opt(label), device: opt(flag), deviceId: opt(inventoryKey),
  mail: opt(S.Struct({ configured: flag, enabled: flag, allowlist: list, verifiedAt: amount })),
  postalAddress: opt(label), risk: amount, linkFree: flag, suspended: flag,
});
const account = S.Struct({ ...accountInput.fields, productId: id, takeover: flag, created: amount });
export const permissionScope = S.Struct({ channel:id, campaign:opt(id), expiresAt:opt(amount) });
export const prospect = S.Struct({
  id, name: label, company: label, segment: label, role, title: opt(label), industry: opt(label),
  profiles: S.Record(id, label), sources: strings, timeZone: label,
  basis: S.Literals(["research", "consent", "business", "intro"]),
  permission: opt(text), scope:opt(permissionScope), minor: flag, banned: flag, introduction: opt(text),
  fit: S.Struct({ audience: flag, market: flag, stage: flag, size: flag }),
  verifiedOn: opt(label), nextStep: opt(label), nextOn: opt(label),
});
const contact = S.Struct({
  audienceRepair: opt(S.Struct({ priorSegmentHash:id, preview:id, reviewerHash:id, at:amount })),
  csvOrigin: opt(S.Struct({ receipt:id, employerDomain:opt(label) })),
  employerReview: opt(S.Struct({ preview:id, reviewerHash:id, at:amount, capture:id, observedOn:label, evidence:id, sequence:amount })),
  fitReview: opt(S.Struct({ preview:id, reviewerHash:id, at:amount, briefHash:id, evidence:id, sequence:amount, observedOn:label })),
  ...prospect.fields, score: amount, stage: id, cents: amount, note: opt(text), updated: amount,
});
export type Contact = typeof contact.Type;

const scenario = S.Literals(["positive", "negative", "stop", "bounce", "silent", "timeout", "takeover", "reject"]);
// spec/engine/index.md, "Story: Measure acquisition"
export const tracking = S.Struct({
  token: S.String.check(S.isPattern(/^[a-zA-Z0-9_-]{43}$/)), origin: label, destination: opt(label),
});
const analyticsSource = S.Struct({
  id, campaign: id, audience: S.NullOr(id), origin: label, actionId: opt(id), destination: opt(label),
  contactHash: opt(id), recipientHash: opt(id), evidenceHash: id, expiresAt: amount, revoked: flag,
});
const analyticsCounts = S.Struct({
  raw: amount, accepted: amount, duplicate: amount, network: amount, host: amount, agent: amount, preload: amount,
});
const kind = S.Literals(["research", "generate", "message", "post", "reply", "comment", "edit", "archive", "submit", "ad", "record"]);
export const draft = S.Struct({
  id, accountId: id, channel: id, kind, body: text, subject: opt(label),
  target: opt(label), contactId: opt(id), opportunityId:opt(id), source: text, campaign: id,
  amountCents: opt(amount), rights: opt(text), review: opt(text), scenario: opt(scenario),
  altText:opt(text), link:opt(text), original:opt(S.Boolean),
  provider: opt(S.Boolean), privacy: opt(S.Literals(["public","private","unlisted"])), imageUrl: opt(label), videoUrl: opt(label), madeForKids: opt(flag), synthetic: opt(flag),
  dueAt: opt(amount), asset: opt(id), parent: opt(id), tracking: opt(tracking),
});
export const communityBinding = S.Struct({ key:id, digest:id, fingerprint:id, transport:label });
const replaces = S.Struct({ id, fingerprint: id, cancellationHash: id });
const actionHistory = S.decodeUnknownSync(S.Array(S.Struct({ at: amount, reason: label, hash: id })));
const packet = S.Struct({ ...draft.fields, fitHash:opt(id), replaces:opt(replaces), community:opt(communityBinding), briefHash:opt(id), opportunityHash:opt(id), productId: id, sender: label, target: label, accountHash:id, assetHash:opt(id) });
const dispatch = S.Struct({ phase: S.Literals(["Draft", "Approved", "Reserved", "Uncertain", "Confirmed", "Cancelled"]), attempts: amount });
const metrics = S.Struct({ spentCents: amount, impressions: amount, clicks: amount });
export const performance = S.Struct({ actionId:id, observed:amount, evidence:text, ...metrics.fields });
const digest = S.String.check(S.isPattern(/^[a-f0-9]{64}$/u));
export const adStatement = S.Struct({
  actionId: id.check(S.isPattern(/^distribution-[a-f0-9]{64}$/u)), fingerprint: digest, receipt: digest,
  channel: S.Literals(["meta-ads", "x-ads", "linkedin-ads", "google-ads", "tiktok-ads"]),
  format: S.Literals(["instagram-feed", "instagram-reels", "facebook-feed", "promoted-post",
    "single-image", "responsive-search", "non-spark-vertical"]),
  level: S.Literal("ad"), currency: S.Literal("USD"), runRef: digest, adRef: digest, proof: digest,
  from: amount, through: amount, observed: amount, lastDeliveryAt: opt(amount.check(S.isGreaterThan(0))),
  clickKind: S.Literals(["link-clicks", "clicks", "destination-clicks", "landing-page-clicks"]),
  mediaCents: amount, otherCents: amount, impressions: amount, clicks: amount.check(S.isLessThanOrEqualTo(900_000_000_000)),
});
const paidReading = {
  actionId: adStatement.fields.actionId, channel: S.Literals(["meta-ads", "x-ads", "linkedin-ads", "google-ads", "tiktok-ads", "newswire"]),
  receipt: digest, fingerprint: digest, quote: S.NullOr(digest), proof: digest, observed: amount,
};
const invoice = S.Struct({ ...paidReading, kind: S.Literal("invoice"), currency: S.Literal("USD"), invoiceRef: digest,
  through: amount, lastDeliveryAt: opt(amount.check(S.isGreaterThan(0))), totalCents: amount, final: flag });
const stop = S.Struct({ ...paidReading, kind: S.Literal("stop"), providerStopped: S.Literal(true), stoppedAt: amount });
export const paidObservation = S.Union([invoice, stop]);
const paidReview = S.Struct({ record: paidObservation, reviewerHash: digest, at: amount });
const stopReceipt = S.Struct({ ...stop.fields, impressions: amount, clicks: amount, totalCents: amount });
export const confirmation = S.Literals(["provider", "operator", "emulator", "sent"]);
const action = S.Struct({
  confirmation: opt(confirmation), invoice: opt(invoice), stop: opt(stopReceipt),
  lastDeliveryAt: opt(amount), overages: opt(S.Array(S.Struct({ at: amount, cents: amount }))),
  packet, fingerprint: id, state: dispatch, created: amount, reviewedBy: opt(label), reservedAt: opt(amount), providerSubmittedAt: opt(amount),
  flight: opt(S.Struct({ tokenHash: id, until: amount })), erased: opt(flag), receiptHash: opt(id),
  pendingReceipt: opt(text), receipt: opt(text), result: opt(text), metrics: opt(metrics), rehearsalEstimate: opt(metrics), verifiedAt: opt(amount),
  providerStage: opt(S.Literals(["upload","publishing","candidate"])),
  mediaAttestation: opt(S.Struct({reviewer:label,assetHash:id,at:amount})),
});
export type Action = typeof action.Type;
export const replyInput = S.Struct({
  id, actionId: id, from: label, body: text, subject: opt(label), headers: opt(S.Record(S.String, S.String)),
});
// spec/engine/index.md, "Story: Attribute replies and honor opt-outs"
export const inboxCredit = "owner reply credited";
export const inboxWithdrawal = "owner reply disputed";
const reply = S.Struct({ id, actionId: id,
  origin:opt(S.Literals(["manual","gmail","owner-export"])), simulated:opt(flag), receivedAt:opt(amount), minorOptOut:opt(flag),
  review:opt(flag), matched:opt(flag), type: S.Literals(["positive", "objection", "decline", "stop", "bounce", "delay", "away", "minor", "report", "neutral"]), human: flag, at: amount, digest: id, nextStep: label });
// spec/engine/index.md, "Story: Research markets"
export const researchUrl = text.check(S.isMaxLength(2048), S.isPattern(/^[^\p{Cc}]+$/u));
const checkpoint = S.decodeUnknownSync(S.Struct({ seq: S.Int }));
const observation = S.Struct({
  url: researchUrl, requestedUrl: opt(researchUrl), finalUrl: opt(S.NullOr(researchUrl)),
  redirectedFrom: opt(S.Array(researchUrl).check(S.isBetweenLength(1, 3))), supersededBy: opt(id), captureId: opt(id),
  title: S.String, summary: S.String, facts: strings, profiles: S.Record(S.String, S.String),
  recommendations: strings, origin: opt(S.Literals(["page", "document"])), error: opt(text), at: amount, usable: flag,
});

const work = S.Struct({
  id, version: id, inputs: opt(id), token: id, agent: label, expires: amount, assigned: amount,
  status: S.Literals(["leased", "ready", "blocked"]), report: opt(S.Json),
});
const block = S.Struct({ at: amount, reason: label });
const usage = S.Struct({ turns: amount });
export const resultInput = S.Struct({
  id, actionId: id, event: S.Literals(events),
  valueCents: opt(amount), evidence: text, originalId: opt(id),
});
const result = S.Struct({ ...resultInput.fields, at: amount, subject: opt(S.String.check(S.isPattern(/^[a-f0-9]{64}$/u))) });

const asset = S.Struct({ id, digest: id, format: label, description: text, created: amount });
export const videoMetrics = S.Struct({
  actionId:id, views:S.NullOr(amount), completions:opt(amount), watchSeconds:opt(amount),
  impressions:opt(amount), averageViewedBps:opt(amount),
  likes:opt(amount), comments:opt(amount), shares:opt(amount), evidence:text, observed:amount,
});
const opportunity = S.Struct({id, motion:id, campaign:opt(id), contactId:opt(id), revision:opt(amount), provenance:opt(S.Json), milestone:opt(S.Json), ready:flag, details:S.Json, stage:id, updated:amount, cents:amount, evidence:text});
export type Opportunity = typeof opportunity.Type;

// spec/engine/index.md, "Story: Measure acquisition"
// spec/engine/index.md, "Story: Rehearse a channel in the browser"
function placementActions(store: Ledger, scope: string) {
  const rows = store.collection(scope, "action", action);
  const promotion = "independently verified social receipt";
  const promoted = store.db.prepare(
    "SELECT 1 FROM events WHERE scope=? AND collection='action' AND key=? AND (reason=? OR reason GLOB ?) LIMIT 1"
  );
  function read(row: Action): Action {
    const { packet, receipt } = row;
    // spec/engine/index.md, "Label each action's evidence"
    if (packet.kind === "post" && row.confirmation === "provider") {
      const upgraded = !row.erased && !!promoted.get(scope, packet.id, promotion, "* " + promotion);
      if (!socialReceiptTrusted(row.state.phase, !!receipt, !!row.erased, upgraded)) {
        const unrecorded = { ...row };
        delete unrecorded.confirmation;
        return unrecorded;
      }
    }
    if (!row.metrics || row.rehearsalEstimate || packet.kind !== "ad" || row.erased ||
      !S.is(adStatement.fields.actionId)(packet.id) || receipt !== "sim-" + packet.channel + "-" + actionDigest(packet).slice(0, 24)) return row;
    const entry = store.db.prepare(
      "SELECT reason,at FROM events WHERE scope=? AND collection='action' AND key=? ORDER BY seq DESC LIMIT 1"
    ).get(scope, packet.id);
    const audited = entry?.reason === "simulation provider outcome" && entry.at === row.verifiedAt;
    if (!browserAdEstimate(store.principal === "simulation", packet.productId === scope && packet.source.startsWith('{"distribution":1,'),
      row.state.phase === "Confirmed", row.metrics.spentCents === packet.amountCents, audited)) return row;
    const estimate = { ...row, rehearsalEstimate: row.metrics };
    delete estimate.metrics;
    return estimate;
  }
  return {
    ...rows,
    get: (key: string) => read(rows.get(key)),
    find: (key: string) => {
      const row = rows.find(key);
      return row && read(row);
    },
    list: () => rows.list().map(read),
  };
}

// spec/engine/index.md, "Import a reviewed list of professional contacts"
function professionalContacts(store: Ledger, scope: string) {
  const rows = store.collection(scope, "contact", contact);
  function read(row: Contact): Contact {
    if (row.csvOrigin || !/^csv-[a-f0-9]{64}$/u.test(row.id)) return row;
    const prior = store.db.prepare(`
      WITH created AS (
        SELECT scope,key,seq FROM events WHERE scope=? AND collection='contact' AND key=?
          AND (reason='sourced' OR reason GLOB '* sourced') ORDER BY seq DESC LIMIT 1
      ), batch AS (
        SELECT e.scope,e.key,e.seq FROM events e JOIN created c ON c.scope=e.scope
          WHERE e.collection='roster' AND e.seq>c.seq ORDER BY e.seq LIMIT 1
      )
      SELECT d.key FROM batch b JOIN events r ON r.seq=b.seq+1 AND r.scope=b.scope AND r.collection='prospect-import'
        JOIN documents d ON d.scope=r.scope AND d.collection=r.collection AND d.key=r.key
        WHERE json_extract(d.data,'$.roster')=b.key
          AND EXISTS (SELECT 1 FROM json_each(d.data,'$.records') m JOIN created c
            ON json_extract(m.value,'$.contactId')=c.key WHERE json_extract(m.value,'$.sourceDigest')=?)
          AND json_extract(d.data,'$.added') >= (SELECT count(*) FROM events e JOIN created c ON e.scope=c.scope
            WHERE e.collection='contact' AND e.seq>=c.seq AND e.seq<b.seq)
    `).get(scope,row.id,fingerprint([row.sources[0]]));
    return prior ? { ...row, csvOrigin:{receipt:S.decodeUnknownSync(id)(prior.key)} } : row;
  }
  return {
    ...rows,
    get:(key:string) => read(rows.get(key)),
    find:(key:string) => {
      const row = rows.find(key);
      return row && read(row);
    },
    list:() => rows.list().map(read),
  };
}

export function collections(store: Ledger, scope: string) {
  return {
    mode: store.collection("workspace", "mode", clock),
    products: store.collection("workspace", "product", product),
    revisions: store.collection(scope,"brief-revision",S.Struct({ brief, version:id, revision:amount, reviewer:label, reason:text, at:amount })),
    captures: store.collection(scope,"capture",observation),
    pageReels: pageReelStorage(store,scope),
    creatorReleases: store.collection(scope,"creator-release",S.Struct({inbox:text,publication:label,created:amount,packetHash:id})),
    simulation: store.collection(scope,"social-rehearsal",S.Struct({state:opt(S.Json),originHash:opt(id),at:amount})),
    control: store.collection("workspace", "control", S.Struct({ locked: flag, reviewer: label, at: amount, reasonDigest: id })),
    aliases: store.collection("workspace", "alias", S.Struct({ keys: list })),
    senders: store.collection("workspace", "sender", S.Struct({ productId:id, accountId:id })),
    handsets: store.collection("workspace", "handset", S.Struct({ productId:id, since:amount, initialDay:amount })),
    devices: store.collection(scope, "device", S.Struct({ worker:id, tokenHash:opt(id), expires:amount, day:amount, used:amount, lastAt:opt(amount) })),
    assetOwners: store.collection("workspace", "asset-owner", S.Struct({ productId: id, assetId: id })),
    creative: store.collection(scope, "creative", S.Struct({ id, productId: id, digest: id,
      stage: S.Literals(["VideoTrend","VideoScript","VideoVoiceRender","VideoQa","VideoPublished","VideoMeasured","VideoKilled"]),
      safetyLintPass: flag, qaApproved: flag, qaApprovedAt: opt(amount), lintEvidence: opt(text), qaEvidence: opt(text), evidence: opt(text), updated: amount })),
    suppressed: store.collection("workspace", "suppression", block),
    accounts: store.collection(scope, "account", account),
    publishers: () => store.collection("workspace", "product", product).list().flatMap(({ brief }) =>
      store.collection(brief.id, "account", account).list()),
    contacts: professionalContacts(store, scope),
    actions: placementActions(store, scope),
    actionHistory: (key: string) => actionHistory(store.db.prepare(
      "SELECT at,reason,hash FROM events WHERE scope=? AND collection='action' AND key=? ORDER BY seq"
    ).all(scope, key)),
    mail: store.collection(scope, "mail", S.Struct({ actionId:id, fingerprint:id, messageId:text, digest:id, created:amount,
      threadId:opt(label), draftId:opt(label), draftMessageId:opt(label) })),
    replies: store.collection(scope, "reply", reply),
    messageOrder(kind: "reply" | "action" | "withdrawal", key: string) {
      if (kind !== "action" && key.startsWith("owner-")) {
        const marker = kind === "reply" ? inboxCredit : inboxWithdrawal;
        const entry = store.db.prepare("SELECT seq FROM events WHERE scope=? AND collection='reply' AND key=? " +
          "AND (reason=? OR reason LIKE ?) ORDER BY seq LIMIT 1").get(scope,key,marker,"% " + marker);
        if (entry) return checkpoint(entry).seq;
      }
      return kind === "withdrawal" ? 0 : store.firstEvent(scope,kind,key);
    },
    contactTouches: (matches: (item:typeof action.Type) => boolean) =>
      store.collection("workspace","product",product).list().flatMap(({brief}) => {
        const attempts = store.collection(brief.id,"action",action).list().filter(matches);
        if (attempts.length === 0) return [];
        const answers = new Set(store.collection(brief.id,"reply",reply).list().filter(row => row.human).map(row => row.actionId));
        return attempts.map(item => ({ reservedAt:item.reservedAt ?? 0, answered:answers.has(item.packet.id) }));
      }),
    optouts: store.collection(scope, "optout", S.Struct({ actionId:id, at:amount })),
    performance: store.collection(scope, "performance", performance),
    adReports: store.collection(scope, "ad-report", adStatement),
    adReceipts: paidReceiptStore(store, scope),
    paidEvidence: paidEvidenceStore(store, scope),
    paidReviews: store.collection(scope, "paid-review", paidReview),
    permissions: store.collection(scope, "permission", S.Struct({ contactId:id, reviewer:label, digest:id, at:amount })),
    attestations: store.collection(scope, "attestation", S.Struct({ url: text, observedOn: label, claim: text, reviewer: label, note: text, at: amount })),
    // spec/engine/index.md, "Story: Research markets"
    research: store.collection(scope, "research", observation),
    evidenceSequence(collection: "attestation" | "capture" | "permission", key: string) {
      const latest = store.db.prepare("SELECT coalesce(max(seq), 0) AS seq FROM events WHERE scope=? AND collection=? AND key=?");
      return checkpoint(latest.get(scope, collection, key)).seq;
    },
    researchCheckpoint() {
      const { seq } = checkpoint(store.db.prepare("SELECT coalesce(max(seq), 0) AS seq FROM events").get());
      const changed = store.db.prepare("SELECT 1 FROM events WHERE scope=? AND collection='research' AND key=? AND seq>? LIMIT 1");
      const revision = store.db.prepare("SELECT 1 FROM events WHERE seq>? AND scope='workspace' AND " +
        "((collection='product' AND key=?) OR (collection='control' AND key='lockdown')) LIMIT 1");
      return {
        unchanged: (key: string) => !changed.get(scope, key, seq),
        uninterrupted: () => !revision.get(seq, scope),
      };
    },
    tasks: store.collection(scope, "task", work),
    usage: store.collection(scope, "usage", usage),
    media: store.collection(scope, "media", asset),
    samples: store.collection(scope, "sample", videoMetrics),
    video: store.collection(scope, "video", videoMetrics),
    jobEvents: <T>(watch: string, schema: S.Decoder<T>) => store.collection(scope, "job-events-" + watch, schema).list(),
    jobWatches: <T>(schema: S.Decoder<T>) => store.collection(scope, "job-watch", schema).list(),
    qualifications: store.collection(scope, "qualification", opportunity),
    opportunities: store.collection(scope, "opportunity", opportunity),
    outcomeKeys: store.collection("workspace", "outcome-key", S.Struct({ claim: id })),
    results: store.collection(scope, "result", result),
    analyticsSources: store.collection(scope, "analytics-source", analyticsSource),
    analyticsCounts: store.collection(scope, "analytics-counts", analyticsCounts),
    analyticsSeen: store.collection(scope, "analytics-seen", S.Literal(true)),
  };
}
export type Tables = ReturnType<typeof collections>;
