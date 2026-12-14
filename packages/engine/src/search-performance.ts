// spec/engine/index.md, "Story: Research markets and search visibility"
import { Schema as S } from "effect";
import { consoleComparable, consoleCorrection, consolePriority, consoleReview, responseBps } from "../gen/engine.ts";
import { active } from "./authority.ts";
import type { Workspace } from "./engine.ts";
import { fingerprint, requireThat } from "./ledger.ts";
import { amount, id } from "./records.ts";
import { revisionHash } from "./revisions.ts";
import { knownZeros, ownedPrefix, page, searchPages } from "./search-pages.ts";

const opt = S.optionalKey;
const hash = S.String.check(S.isPattern(/^[a-f0-9]{64}$/u));
const date = S.String.check(S.isPattern(/^\d{4}-\d{2}-\d{2}$/u));
const pacific = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Los_Angeles" });
const filters = S.Struct({
  property: S.NonEmptyString.check(S.isMaxLength(2048)), report: S.Literals(["search", "generative-ai"]),
  aggregation: S.Literals(["page", "property"]), type: S.Literals(["web", "multimodal"]),
  country: S.String.check(S.isPattern(/^(?:all|[A-Z]{2})$/u)), device: S.Literals(["all", "desktop", "mobile", "tablet"]),
});
const metadata = S.Struct({
  filters, startsOn: date, through: date, exportedOn: date, verifiedOwner: S.Boolean,
  noOtherFilters: S.Literal(true), publicPagesOnly: S.Literal(true),
  proof: hash, final: S.Boolean, coverage: S.Literals(["complete", "partial"]),
});
const correction = S.Struct({ replaces: hash, reason: S.Literals(["source-revision", "zero-review", "coverage"]) });
const snapshot = S.Struct({
  metadata, digest: hash, receipt: hash, briefHash: hash, reviewerHash: hash, correction: opt(correction),
  at: amount, pages: S.Array(page).check(S.isBetweenLength(1, 1000)),
});
export const searchExport = S.Struct({
  op: S.Literal("import"), productId: id, csvFile: S.NonEmptyString.check(S.isMaxLength(4096)), metadata,
  knownZeros: opt(knownZeros), correction: opt(correction), preview: opt(hash), reviewer: opt(id.check(S.isPattern(/^[a-z][a-z0-9-]{1,63}$/u))),
});
const decode = S.decodeUnknownOption(S.Union([
  S.Struct({ op: S.tagDefaultOmit("report"), receipt: opt(hash) }),
  S.Struct({ op: S.Literal("compare"), previous: hash, current: hash }),
  searchExport,
]), { onExcessProperty: "error" });
type Capture = typeof snapshot.Type;
type Period = typeof metadata.Type;
type Page = typeof page.Type;
const reference = S.Struct({ period: hash, kind: S.Literals(["file", "proof"]) });

function calendar(value: string) {
  const at = Date.parse(value);
  requireThat(Number.isFinite(at) && new Date(at).toISOString().slice(0, 10) === value, "Use valid Pacific calendar dates");
  return at;
}

const material = (meta: Period, rows: readonly Page[]) => fingerprint([meta.final, meta.coverage, rows]);

function summary(meta: Period, pages: readonly Page[]) {
  const { filters, startsOn, through, exportedOn, coverage, final } = meta;
  const unknown = pages.filter(item => item.impressions === null || item.clicks === null).length;
  return { filters, startsOn, through, exportedOn, coverage, final, rows: pages.length, capped: pages.length === 1000, unknown };
}

function overview(row: Capture) {
  return { receipt: row.receipt, ...summary(row.metadata, row.pages), replaces: row.correction?.replaces ?? null };
}

function comparable(before: Capture, after: Capture) {
  const a = before.metadata, b = after.metadata;
  return consoleComparable(before.briefHash === after.briefHash && fingerprint(a.filters) === fingerprint(b.filters),
    a.final && b.final, calendar(a.startsOn), calendar(a.through), calendar(b.startsOn), calendar(b.through));
}

function measures(row?: Page) {
  if (!row) return null;
  const { clicks, impressions } = row;
  return { clicks, impressions, ctrBps: clicks !== null && impressions ? responseBps(clicks, impressions) : null };
}

function delta(previous?: number | null, current?: number | null) {
  return previous == null || current == null ? null : current - previous;
}

function compare(before: Capture, after: Capture) {
  requireThat(comparable(before, after), "Compare final, equal, non-overlapping periods with identical report, property and filters");
  const prior = new Map(before.pages.map(item => [item.url, item]));
  const latest = new Map(after.pages.map(item => [item.url, item]));
  const ai = after.metadata.filters.report === "generative-ai";
  const pages = [...new Set([...prior.keys(), ...latest.keys()])].map(url => {
    const previous = measures(prior.get(url)), current = measures(latest.get(url));
    const clicks = delta(previous?.clicks, current?.clicks), impressions = delta(previous?.impressions, current?.impressions);
    const ctrBps = delta(previous?.ctrBps, current?.ctrBps);
    const priority = consolePriority(clicks !== null || impressions !== null, clicks !== null && clicks < 0,
      impressions !== null && impressions < 0, ctrBps !== null && ctrBps < 0);
    const next = priority === "review-impressions" ? "Inspect canonical URL, indexing and public page availability."
      : priority === "review-clicks" || priority === "review-ctr" ? (ai
        ? "Check whether the page offers clear evidence and a useful reason to visit."
        : "Review the public title, description and landing page against search intent.")
      : null;
    return { url, previous, current, changes: { clicks, impressions, ctrBps }, priority, next };
  });
  const work = pages.filter(item => item.next !== null).sort((a, b) =>
    Math.min(a.changes.clicks ?? 0, 0) - Math.min(b.changes.clicks ?? 0, 0) ||
    Math.min(a.changes.impressions ?? 0, 0) - Math.min(b.changes.impressions ?? 0, 0) ||
    (a.changes.ctrBps ?? 0) - (b.changes.ctrBps ?? 0) || a.url.localeCompare(b.url));
  return { previous: overview(before), current: overview(after), pages,
    unavailable: pages.filter(item => item.priority === "unavailable").length,
    priorities: work.slice(0, 20).map(({ url, priority, changes, next }) => ({ url, priority, changes, next })) };
}

export function searchPerformance(w: Workspace, productId: string, value: unknown = {}) {
  const decoded = decode(value);
  requireThat(S.is(id)(productId) && decoded._tag === "Some", "Use an owned Search Console Pages export without queries or personal fields");
  const input = decoded.value;
  const run = () => {
    const tables = w.tables(productId);
    const { brief, revision } = tables.products.get(productId);
    const briefHash = revisionHash(brief, revision);
    const archive = w.store.collection(productId, "search-performance", snapshot);
    const period = ({ filters, startsOn, through }: Period) => fingerprint([productId, filters, startsOn, through]);
    const history = archive.list();
    const heads = new Map(history.map(row => [period(row.metadata), row]));
    const select = (receipt: string) => {
      const row = archive.get(receipt);
      requireThat(row.briefHash === briefHash && heads.get(period(row.metadata))?.receipt === receipt,
        "Use the latest reviewed period for the current product brief");
      return row;
    };
    const context = { simulated: w.simulated, timeZone: "America/Los_Angeles",
      note: "Page evidence only. Missing rows and unchecked zeros are unknown. Keep Search and Generative AI separate. No property totals, query, rank or cause can be inferred." };
    if (input.op === "compare") return { op: "compare" as const, ...context, ...compare(select(input.previous), select(input.current)) };
    if (input.op === "report") {
      const current = [...heads.values()].filter(row => row.briefHash === briefHash)
        .sort((a, b) => b.metadata.through.localeCompare(a.metadata.through));
      const selected = input.receipt ? select(input.receipt) : undefined;
      const snapshots = current.map(row => ({ ...overview(row), previous: current.find(prior => comparable(prior, row))?.receipt ?? null }));
      return { op: "report" as const, ...context, snapshots, archived: history.length - current.length,
        selected: selected ? { ...overview(selected), pages: selected.pages.map(row => ({ url: row.url, ...measures(row) })) } : null };
    }
    const { metadata: meta, correction, reviewer, preview: expected } = input;
    const { filters, startsOn, through, exportedOn, proof, verifiedOwner } = meta;
    const at = w.now();
    const pageAggregation = filters.aggregation === "page";
    requireThat(input.productId === productId && verifiedOwner && pageAggregation,
      "Only the verified product owner may import page aggregation");
    requireThat(filters.report === "generative-ai" || filters.type === "web", "Use ordinary Web Search or a Generative AI report type");
    requireThat(!!reviewer === !!expected, "Provide reviewer and exact preview together");
    const closed = calendar(startsOn) <= calendar(through) && calendar(through) < calendar(exportedOn) && exportedOn <= pacific.format(at);
    requireThat(closed, "Use closed Pacific dates and an export date no later than today");
    const prefix = ownedPrefix(brief.url, filters.property, w.simulated);
    const { digest, pages } = searchPages(input.csvFile, prefix, filters.report === "generative-ai", input.knownZeros);
    requireThat(pages.length < 1000 || meta.coverage === "partial", "Treat a capped 1,000-row table as partial");
    const key = period(meta);
    const prior = heads.get(key);
    requireThat(!prior || prior.briefHash === briefHash, "Prior period belongs to an earlier product revision");
    const references = w.store.collection("workspace", "search-reference", reference);
    const file = references.find(digest);
    const fresh = proof !== digest && !references.find(proof) &&
      (!file || file.kind === "file" && file.period === key && prior?.digest === digest);
    requireThat(fresh, "Export or owner evidence already bound. Use fresh evidence");
    const data = material(meta, pages);
    const changed = !history.some(row => period(row.metadata) === key && material(row.metadata, row.pages) === data);
    requireThat(changed, "Duplicate or replayed page observations");
    const latest = !!prior && correction?.replaces === prior.receipt && exportedOn >= prior.metadata.exportedOn;
    requireThat(consoleCorrection(!!prior, !!correction, latest, changed, fresh),
      "A correction must name the latest receipt for this exact period and use fresh evidence");
    if (prior) {
      const reason = fingerprint(prior.pages) === fingerprint(pages) ? "coverage" : digest === prior.digest ? "zero-review" : "source-revision";
      requireThat(correction?.reason === reason, "Select the matching correction reason");
    }
    const preview = fingerprint({ productId, simulated: w.simulated, briefHash, meta, digest, data, correction });
    const canCommit = consoleReview(active(tables, productId), verifiedOwner, pageAggregation, pages.length, closed);
    if (!reviewer) return { op: "preview" as const, ...context, ...summary(meta, pages), preview, canCommit, correction: correction ?? null,
      digest, pages: pages.map(row => ({ url: row.url, ...measures(row) })) };
    requireThat(canCommit && expected === preview, "Review an exact, current preview on an active product");
    const reviewerHash = fingerprint(reviewer);
    const receipt = fingerprint([preview, reviewerHash]);
    const record = { receipt, briefHash, metadata: meta, digest, pages, at, reviewerHash, ...(correction ? { correction } : {}) };
    if (!file) references.put(digest, { period: key, kind: "file" }, at, "Search Console export bound");
    references.put(proof, { period: key, kind: "proof" }, at, "Search Console owner evidence bound");
    archive.put(receipt, record, at, "reviewed owned Search Console pages");
    return { op: "import" as const, ...context, ...overview(record) };
  };
  if (input.op !== "import" && w.store.db.isTransaction) return run();
  return w.store.transaction(run);
}
