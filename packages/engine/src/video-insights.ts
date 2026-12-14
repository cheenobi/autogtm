// spec/engine/index.md, "Story: Produce and track marketing videos"
import { readFileSync } from "node:fs";
import { Schema as S } from "effect";
import { insightBatch, insightObservation, pageReelInsightImport } from "../gen/engine.ts";
import { checkAsset } from "./assets.ts";
import { active, identity } from "./authority.ts";
import { creativeReport } from "./creative-report.ts";
import type { Workspace } from "./engine.ts";
import { fingerprint, parse, requireThat } from "./ledger.ts";
import { requirePageReelReceipt } from "./page-reel-store.ts";
import { amount, id, label, type Action, type Tables } from "./records.ts";
import { measure } from "./report.ts";
import { numberId, videoId } from "./social-network.ts";
import { parseXReceipt } from "./social-x-proof.ts";

const opt = S.optionalKey;
const hash = S.String.check(S.isPattern(/^[0-9a-f]{64}$/));
const channel = S.Literals(["youtube", "tiktok", "instagram", "facebook", "x"]);
const field = S.Literals(["publication", "views", "impressions", "watchSeconds", "watchMinutes", "watchHours",
  "averageViewedPercent", "completions", "likes", "comments", "shares"]);
const guide = parse(S.Struct({
  scope: label, steps: S.Array(label), semantics: S.Array(label), sources: S.Record(channel, label),
  headings: S.Record(field, S.Array(label)),
}), JSON.parse(readFileSync(new URL("../../../resources/video-insights.json", import.meta.url), "utf8")));
const columns = S.Array(S.Struct({ heading: label, field })).check(S.isBetweenLength(2, 9));
const refs = { actionId: id, fingerprint: hash, digest: hash, receiptHash: hash };
const row = S.Struct({ ...refs, values: S.Array(S.NullOr(S.String.check(S.isMaxLength(40)))).check(S.isBetweenLength(2, 9)) });
const batch = S.Struct({
  campaign: id, channel, accountId: id, period: S.Literal("lifetime"), observed: amount, proof: hash,
  columns, completionBase: opt(S.Literal("views")), rows: S.Array(row).check(S.isBetweenLength(1, 25)),
  preview: opt(hash), reviewer: opt(id.check(S.isPattern(/^[a-z][a-z0-9-]{1,63}$/))),
});
const filters = S.Struct({ campaign: opt(id), channel: opt(channel), original: opt(id) });
const decode = S.decodeUnknownOption(S.Union([batch, filters]), { onExcessProperty: "error" });
const record = S.Struct({ ...refs, proof: hash, preview: hash, reviewerHash: hash, observed: amount, saved: amount,
  columns, readingHash: hash, channel });
type Batch = typeof batch.Type;
type Field = typeof field.Type;

function publicationId(tables: Tables, action: Action, account: string, receipt: string) {
  const { packet } = action;
  switch (packet.channel) {
    case "youtube": return (packet.privacy === "public" || packet.privacy === "unlisted") &&
      S.is(videoId)(receipt) && (!action.pendingReceipt || action.pendingReceipt === "upload:" + receipt) ? receipt : undefined;
    case "instagram": return packet.videoUrl && S.is(numberId)(receipt) ? receipt : undefined;
    case "tiktok": return S.is(numberId)(receipt) ? receipt : undefined;
    case "facebook": return requirePageReelReceipt(tables.pageReels, action, receipt);
    case "x":
      if (!packet.original || !packet.assetHash || !receipt.startsWith("xvideo:")) return;
      return parseXReceipt(receipt, account, { assetHash: packet.assetHash, text: packet.body,
        submittedAt: action.providerSubmittedAt ?? action.reservedAt ?? action.created }).postId;
  }
}

function targets(tables: Tables, productId: string, at: number) {
  return tables.actions.list().flatMap(action => {
    const { packet, verifiedAt, receipt } = action;
    const { asset, assetHash, channel: network, accountId } = packet;
    if (packet.productId !== productId || !asset || !assetHash || !packet.provider || packet.kind !== "post" ||
      !S.is(channel)(network) || action.state.phase !== "Confirmed" || action.state.attempts !== 1 || action.erased ||
      !verifiedAt || verifiedAt > at || !receipt || !action.reviewedBy || action.fingerprint !== fingerprint(packet)) return [];
    const account = tables.accounts.find(accountId);
    if (!account?.providerId || account.id !== accountId || account.productId !== productId || account.channel !== network ||
      packet.accountHash !== identity(account)) return [];
    const owner = tables.senders.find(fingerprint(network + ":provider:" + account.providerId));
    if (owner?.productId !== productId || owner.accountId !== accountId ||
      !tables.media.find(asset)?.format.startsWith("video/")) return [];
    const creative = tables.creative.find(asset);
    if (!creative || !["VideoPublished", "VideoMeasured"].includes(creative.stage) || creative.id !== asset) return [];
    try {
      checkAsset(tables, packet);
      const publication = publicationId(tables, action, account.providerId, receipt);
      if (!publication) return [];
      const previous = tables.video.find(packet.id);
      const binding = { actionId: packet.id, fingerprint: action.fingerprint, digest: assetHash, receiptHash: fingerprint(receipt) };
      const target = { ...binding, campaign: packet.campaign, accountId, channel: network, asset, verifiedAt,
        lastObserved: previous?.observed ?? null, mediaAttested: !!action.mediaAttestation };
      return [{ target, binding, publication, previous, version: fingerprint([account, creative, action, previous]) }];
    } catch {
      return [];
    }
  });
}

type Target = ReturnType<typeof targets>[number];

function mapping(input: Batch) {
  const fields = new Map<Field, number>();
  const headings = new Set<string>();
  let watch = 0;
  for (const [index, { heading, field: key }] of input.columns.entries()) {
    requireThat(guide.headings[key].includes(heading) && !fields.has(key) && !headings.has(heading),
      "Unsupported or repeated heading. Map only explicit lifetime measures");
    if (key === "views" && (input.channel === "facebook" || input.channel === "x")) {
      requireThat(heading === "Video views", "Post views and Reel plays cannot identify independent video views");
    }
    if (key.startsWith("watch")) watch++;
    fields.set(key, index);
    headings.add(heading);
  }
  requireThat(fields.has("publication") && watch <= 1 && fields.has("completions") === !!input.completionBase,
    "Map one publication ID, at most one total watch unit and identify the base of any completed-view count");
  return fields;
}

function quantity(raw: string, scale: number, places: number) {
  const [, fraction = ""] = raw.split(".");
  requireThat(/^(?:0|[1-9]\d{0,12})(?:\.\d+)?$/.test(raw) && fraction.length <= places,
    "Expected ungrouped nonnegative decimal text in the mapped unit");
  const divisor = 10n ** BigInt(fraction.length);
  const scaled = (BigInt(raw.replace(".", "")) * BigInt(scale) + divisor / 2n) / divisor;
  const value = Number(scaled);
  requireThat(S.is(amount)(value), "Measurement exceeds ledger precision");
  return value;
}

function values(cells: typeof row.Type.values, fields: Map<Field, number>, target: Target) {
  const cell = (key: Field) => {
    const index = fields.get(key);
    return index === undefined ? null : cells[index];
  };
  requireThat(cells.length === fields.size && cell("publication") === target.publication,
    "Match the published ID and column count exactly");
  const count = (key: Field, scale = 1, places = 0) => {
    const raw = cell(key);
    return raw === null ? undefined : quantity(raw, scale, places);
  };
  const views = count("views") ?? null;
  const watchSeconds = count("watchSeconds", 1, 9) ?? count("watchMinutes", 60, 9) ?? count("watchHours", 3600, 9);
  if (views === 0 && watchSeconds === 0) {
    const units: Field[] = ["watchSeconds", "watchMinutes", "watchHours"];
    requireThat(!units.some(key => {
      const raw = cell(key);
      return raw !== null && /[1-9]/.test(raw);
    }), "Positive watch time requires views");
  }
  const averageViewedBps = count("averageViewedPercent", 100, 2);
  const completions = count("completions"), impressions = count("impressions");
  const likes = count("likes"), comments = count("comments"), shares = count("shares");
  return { views, ...(watchSeconds === undefined ? {} : { watchSeconds }), ...(averageViewedBps === undefined ? {} : { averageViewedBps }),
    ...(completions === undefined ? {} : { completions }), ...(impressions === undefined ? {} : { impressions }),
    ...(likes === undefined ? {} : { likes }), ...(comments === undefined ? {} : { comments }), ...(shares === undefined ? {} : { shares }) };
}

type Reading = ReturnType<typeof values>;
function observation(input: Batch, candidate: Target, counts: Reading, at: number) {
  const { previous, target } = candidate;
  const { views, completions, watchSeconds, averageViewedBps } = counts;
  const count = [views, counts.likes, counts.comments, counts.shares, counts.impressions].some(value => typeof value === "number");
  const playback = completions !== undefined || watchSeconds !== undefined || averageViewedBps !== undefined;
  requireThat(insightObservation(target.verifiedAt, previous?.observed ?? 0, input.observed, at,
    views !== null, views ?? 0, completions ?? 0, watchSeconds ?? 0, averageViewedBps !== undefined, playback, count),
  "Check observation time, explicit views, watch time and completion counts");
  const corrections = (["views", "completions", "watchSeconds", "likes", "shares", "comments", "impressions"] as const)
    .filter(key => {
      const current = counts[key], prior = previous?.[key];
      return typeof current === "number" && typeof prior === "number" && current < prior;
    });
  return { ...candidate.binding, observed: input.observed, counts, corrections };
}

function inventory(tables: Tables, at: number, filter: typeof filters.Type, available: Target[],
  imported: (row: Target) => typeof record.Type | undefined) {
  const { campaign, channel, original } = filter;
  requireThat(!original || (campaign && channel), "Select a campaign and channel to compare an original asset");
  const rows = available.filter(({ target }) => (!campaign || campaign === target.campaign) && (!channel || channel === target.channel));
  const eligible = new Set<string>();
  const publications = rows.map(row => {
    const item = imported(row);
    if (item) eligible.add(row.target.actionId);
    return { ...row.target, latestExport: item ? { observed: item.observed, proof: item.proof, preview: item.preview } : null };
  });
  const digest = original && rows.find(row => row.target.asset === original)?.target.digest;
  requireThat(!original || digest, "Choose an eligible original asset in this campaign and channel");
  const comparisons = !digest ? [] : creativeReport(tables, at, { campaign, channel }).comparisons.flatMap(result => {
    if (result.metric !== "completionBps" || result.cohorts.some(group => group.actionIds.some(action => !eligible.has(action)))) return [];
    const baseline = result.cohorts.find(group => group.digest === digest)?.valueBps;
    if (baseline === undefined || baseline === null) return [];
    return [{ ...result, original: digest, originalBps: baseline, variants: result.cohorts.flatMap(group =>
      group.digest === digest || group.valueBps === null ? [] : [{ digest: group.digest, completionBps: group.valueBps,
        differenceInDisplayedBps: group.valueBps - baseline }]) }];
  });
  return { publications, comparisons, guide };
}

export function videoInsights(w: Workspace, productId: string, value: unknown = {}) {
  const parsed = decode(value);
  requireThat(parsed._tag === "Some", "Expected a campaign filter or 1–25 mapped aggregate rows with UTC milliseconds and digest references");
  const input = parsed.value;
  return w.store.transaction(() => {
    const at = w.now(), tables = w.tables(productId);
    const scope = { productId, simulated: w.simulated };
    const product = tables.products.get(productId);
    const operating = active(tables, productId);
    const available = targets(tables, productId, at);
    const records = w.store.collection(productId, "video-insight", record);
    if (!("rows" in input)) {
      const report = inventory(tables, at, input, available, ({ previous, binding }) => {
        if (!previous) return;
        const prior = records.find(previous.evidence);
        if (prior && prior.actionId === binding.actionId && prior.fingerprint === binding.fingerprint &&
          prior.receiptHash === binding.receiptHash && prior.digest === binding.digest && prior.readingHash === fingerprint(previous)) return prior;
      });
      return { ...scope, op: "report" as const, active: operating, asOf: at, ...report };
    }
    const { preview: expected, reviewer, ...selection } = input;
    const { campaign, accountId, channel, proof, rows, observed } = input;
    requireThat(!!expected === !!reviewer, "Supply preview and reviewer together");
    const claims = w.store.collection("workspace", "video-insight-claim", hash);
    const source = fingerprint(["export", proof]);
    requireThat(!claims.find(source), "Export already imported");
    const fields = mapping(input);
    const candidates = new Map(available.map(row => [row.target.actionId, row]));
    const unique = new Set<string>();
    const pending = rows.map(item => {
      const { values: cells, ...binding } = item;
      const candidate = candidates.get(item.actionId);
      // spec/engine/index.md, "Require provider confirmation for Page Reel insight imports"
      if (channel === "facebook") {
        const attempt = tables.pageReels.attempts.find(item.actionId);
        requireThat(pageReelInsightImport(candidate?.target.channel === "facebook", !!attempt?.localAttestation),
          attempt?.localAttestation ? "Page Reel insights require a provider-confirmed publication. Local attestation cannot authorize an import." :
            "Select the exact confirmed Page Reel, asset and campaign");
      }
      requireThat(candidate && candidate.target.campaign === campaign && candidate.target.accountId === accountId &&
        candidate.target.channel === channel && fingerprint(candidate.binding) === fingerprint(binding) &&
        ![binding.receiptHash, binding.fingerprint, binding.digest].includes(proof), "Select the exact confirmed publication, asset and campaign");
      const key = fingerprint(["publication", channel, candidate.publication]);
      const owner = fingerprint([scope, binding]);
      requireThat(!unique.has(key) && (claims.find(key) ?? owner) === owner, "Duplicate or reassigned publication");
      unique.add(key);
      const counts = values(cells, fields, candidate);
      const reading = observation(input, candidate, counts, at);
      const evidence = fingerprint([proof, owner, observed, counts]);
      return { reading, key, owner, evidence, version: candidate.version };
    });
    const selected = pending.map(row => row.reading);
    const preview = fingerprint({ scope, selection, product, pending, operating, utcDay: Math.floor(at / 86400000) });
    const allowed = (named: boolean, exact: boolean) => insightBatch(rows.length, unique.size, operating, named, exact);
    const approved = allowed(!!reviewer, expected === preview);
    if (!reviewer) return { ...scope, op: "preview" as const, preview, campaign, channel, accountId, proof, selected,
      canCommit: allowed(true, true), source: guide.sources[channel], semantics: guide.semantics };
    requireThat(approved, "Review a fresh exact preview on an active product");
    for (const { reading, evidence, key, owner } of pending) {
      const { actionId, digest, fingerprint: actionHash, receiptHash, counts } = reading;
      const sample = measure(tables, { actionId, observed, evidence, ...counts }, at);
      records.put(evidence, { actionId, digest, fingerprint: actionHash, receiptHash, observed,
        channel, proof, columns: input.columns, preview, saved: at,
        reviewerHash: fingerprint(reviewer), readingHash: fingerprint(sample) }, at, "reviewed creator export");
      if (!claims.find(key)) claims.put(key, owner, at, "publication bound to video");
    }
    claims.put(source, preview, at, "creator export imported once");
    return { ...scope, op: "import" as const, preview, campaign, channel, proof, added: pending.length, selected };
  });
}
