// spec/engine/index.md, "Story: Discover open roles on a public job board"
import { Schema as S } from "effect";
import { freshObservation, researchPermitted, roleReviewBoard, watchChange, watchMatch, watchScreen } from "../gen/engine.ts";
import { active } from "./authority.ts";
import { startBoardsEmulator } from "./boards-emulator.ts";
import { discoverJobs, type BoardSnapshot } from "./boards.ts";
import { day } from "./contacts.ts";
import type { Workspace } from "./engine.ts";
import { findingStatus, mention, roleDescription, roleExcerpt } from "./job-excerpts.ts";
import { publicJobLink, publicJobLinks, safeJobText } from "./job-privacy.ts";
import { fingerprint, parse, requireThat } from "./ledger.ts";
import { watchedId, watchedOpportunity } from "./opportunities.ts";
import { amount, id, label, text } from "./records.ts";
import { experimentFor } from "./targets.ts";
import { inspectOpportunity } from "./vertical.ts";

const opt = S.optionalKey;
const integer = (max: number) => S.Int.check(S.isBetween({ minimum: 1, maximum: max }));
const term = label.check(S.isBetweenLength(2, 96), S.isPattern(/^[\p{L}\p{N}][\p{L}\p{N} .,'’&()+#/-]*$/u));
const words = S.Array(term).check(S.isBetweenLength(1, 12));
const source = S.Struct({
  employer: term, provider: S.Literals(["greenhouse", "lever", "ashby"]),
  board: S.String.check(S.isPattern(/^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/)), region: opt(S.Literals(["global", "eu"])),
});
const selection = S.Struct({
  boards: S.Array(source).check(S.isBetweenLength(1, 5)), roles: words, skills: opt(words), locations: opt(words), exclude: opt(words),
  workplaces: opt(S.Array(S.Literals(["remote", "hybrid", "onsite"])).check(S.isBetweenLength(1, 3))),
  employment: opt(S.Array(S.Literals(["full-time", "part-time", "contract", "internship", "temporary", "freelance", "apprenticeship"]))
    .check(S.isBetweenLength(1, 7))),
});
const scan = { op: S.Literal("scan"), id, intent: opt(S.Literal("public-read")), limit: opt(integer(1000)) };
const command = S.Union([
  S.Struct({ ...scan, ...selection.fields }), S.Struct(scan), S.Struct({ op: S.Literal("report"), id }),
  S.Struct({ op: S.Literal("select"), id, key: id, digest: id, campaign: opt(id) }),
]);
const nullable = S.NullOr(text);
const posting = S.Struct({
  id: text, title: text, url: text, applyUrl: text, location: nullable, department: nullable, postedAt: nullable, updatedAt: nullable,
  workplace: nullable, employment: nullable, country: nullable, fact: text,
});
const entry = S.Struct({ key: id, job: posting, matched: S.Boolean, excluded: opt(S.Boolean),
  firstSeenAt: label, change: S.Literals(["new", "changed", "seen"]) });
const issue = S.Struct({ page: opt(amount), row: opt(amount), field: label, status: opt(amount) });
const reading = S.Struct({
  complete: S.Boolean, observedAt: label, receivedAt: amount, digest: id, count: amount,
  excerptVersion: opt(S.Literal(2)), withheld: opt(amount),
  pages: S.Array(S.Struct({ offset: amount, count: amount, sha256: id, url: text })),
  errors: S.Array(issue),
});
const boardState = S.Struct({ last: reading, baseline: opt(S.Struct({ reading, entries: S.Array(entry) })) });
const record = S.Struct({ id, revision: amount, selection, brief: id, sources: S.Array(boardState) });
const difference = S.Struct({ field: label, before: nullable, after: nullable });
const event = S.Struct({
  revision: amount, key: id, change: S.Literals(["new", "changed", "removed", "closed"]), source,
  title: text, url: text, observedAt: label, capture: id, priorMatch: S.Boolean, matched: S.Boolean, changes: S.Array(difference),
});
type Plan = typeof selection.Type;
type Watch = typeof record.Type;
type Source = typeof source.Type;
type Job = typeof posting.Type;
type State = typeof boardState.Type;
type Event = typeof event.Type;

const folded = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}+#]+/gu, " ").trim();
const contains = (s: string, term: string) => (" " + folded(s) + " ").includes(" " + folded(term) + " ");
const restricted = (value: string) => !safeJobText(value) || /(?:password|token|authorization|api[ _-]?key|secret)\s*[:=]/iu.test(value);

const boardIdentity = (board: Source) => fingerprint([board.provider, board.board.toLowerCase(), board.region ?? "global"]);

function plan(input: Plan) {
  const value = S.decodeUnknownSync(selection)(input);
  const keys = new Set<string>();
  for (const board of value.boards) {
    const key = boardIdentity(board);
    requireThat(!keys.has(key) && !restricted(board.employer) && (!board.region || board.region === "global" || board.provider === "lever"),
      "Select each provider, board and region once. Only Lever supports EU.");
    keys.add(key);
  }
  for (const fields of [value.roles, value.locations, value.skills, value.workplaces, value.employment, value.exclude]) {
    if (!fields) continue;
    requireThat(new Set(fields.map(folded)).size === fields.length &&
      fields.every(item => !restricted(item) && /\p{L}/u.test(item) && !/^(?:any|all|everyone|everything|jobs)$/u.test(folded(item))),
    "Use distinct role and job criteria without personal attributes");
  }
  return value;
}

// spec/engine/index.md, "Keep the same watched posting private across revisions"
function screening(board: Source, query: Plan, exclusions: string[]) {
  const terms = [...exclusions, ...(query.exclude ?? [])].map(folded).filter(Boolean);
  return (value: string, description: string) => {
    const raw = folded(board.employer + " " + value);
    const aliases = raw.replace(/\bon site\b/gu, "onsite").replace(/\b(full|part)time\b/gu, "$1 time").replace(/\bintern\b/gu, "internship");
    const excluded = terms.some(term => (" " + raw + " ").includes(" " + term + " ") ||
      (" " + aliases + " ").includes(" " + term + " "));
    return { excluded, excerpt: excluded ? "" : roleExcerpt(description, query.skills ?? []) };
  };
}

function clean(job: BoardSnapshot["jobs"][number], context?: NonNullable<BoardSnapshot["context"]>[number]): Job | undefined {
  const field = (s?: string | null) => s?.trim() && !restricted(s) ? s.trim() : null;
  const title = job.title;
  if (restricted(title)) return;
  const department = field(job.department);
  const location = field(job.location);
  const excerpt = field(context?.screening?.excerpt);
  const fact = [title, department, location, excerpt].filter(Boolean).join(" · ");
  return { id: job.id, title, url: job.url, applyUrl: job.applyUrl, postedAt: job.postedAt, updatedAt: job.updatedAt,
    department, location, workplace: field(context?.workplace), employment: field(context?.employment), country: field(context?.country), fact };
}

const normalized = (value: string | null) => (value ?? "").normalize("NFKC").toLowerCase().replace(/\s+/gu, " ").trim();

export function workplaceLabel(value: string | null) {
  const place = normalized(value).replace(/^on[ -]site$/u, "onsite");
  return place === "remote" || place === "hybrid" || place === "onsite" ? place : undefined;
}

function signals(job: Job, query: Plan, observedAt: string, excluded: boolean) {
  const match = (terms: readonly string[] | undefined, s: string) => terms?.filter(term => contains(s, term)) ?? [];
  const location = [job.location, job.country].filter(Boolean).join(" ");
  const place = workplaceLabel(job.workplace ?? job.location);
  const contract = normalized(job.employment).replace(/^(full|part) ?time$/u, "$1-time").replace(/^intern$/u, "internship");
  const roles = match(query.roles, job.title);
  const workplaces = query.workplaces?.filter(term => term === place) ?? [];
  const locations = match(query.locations, location);
  const employment = query.employment?.filter(term => term === contract) ?? [];
  const description = roleDescription(job);
  const skills = query.skills?.filter(skill => findingStatus(mention(description, line => contains(line, skill))) === "matched") ?? [];
  const current = [job.postedAt, job.updatedAt].every(date => !date || Date.parse(date) <= Date.parse(observedAt));
  const matched = watchMatch(current, !!roles.length, !query.workplaces || !!workplaces.length, !query.locations || !!locations.length,
    !query.employment || !!employment.length, skills.length === (query.skills?.length ?? 0), excluded);
  return { matched, roles, workplaces, locations, employment, skills };
}

function compare(snapshot: BoardSnapshot, prior: State | undefined, board: Source, query: Plan, revision: number, receivedAt: number) {
  const observedAt = snapshot.fetchedAt;
  const capture = fingerprint([snapshot.mode, board, snapshot.pages.map(page => page.sha256)]);
  const errors: (typeof issue.Type)[] = snapshot.errors.map(({ page, row, field, status }) => ({
    page, field, ...(row ? { row } : {}), ...(status ? { status } : {}),
  }));
  const metadata = new Map(snapshot.context?.map(item => [item.id, item]));
  const jobs: Job[] = [];
  const withheld = new Set<string>();
  const postingId = (job: Pick<Job, "id" | "url">) => board.provider === "ashby" && job.id === job.url
    ? URL.parse(job.url)?.pathname.split("/").filter(Boolean).at(-1) ?? job.id : job.id;
  if (snapshot.complete) for (const item of snapshot.jobs) {
    if (!publicJobLinks(board.provider, item)) {
      withheld.add(postingId(item));
      continue;
    }
    const job = clean(item, metadata.get(item.id));
    if (!job) {
      errors.push({ ...(snapshot.pages.length === 1 ? { page: 1 } : {}), field: "unsafe posting" });
      break;
    }
    jobs.push(job);
  }
  const complete = snapshot.complete && !errors.length;
  const last = { observedAt, receivedAt, digest: capture, complete, count: snapshot.jobs.length, pages: snapshot.pages, errors,
    excerptVersion: 2 as const, withheld: withheld.size };
  const events: Event[] = [];
  if (watchChange(complete, !!prior, false, false, false) === "held") return { state: { ...prior, last }, events };
  const previous = new Map(prior?.baseline?.entries.filter(row =>
    !withheld.has(postingId(row.job)) && publicJobLinks(board.provider, row.job)).map(entry => [entry.job.id, entry]));
  const entries = jobs.map(job => {
    const old = previous.get(job.id);
    previous.delete(job.id);
    const key = fingerprint([board.provider, board.board.toLowerCase(), board.region ?? "global", job.id]);
    const previousFacts = old && new Map(Object.entries(old.job));
    const changes = old ? Object.entries(job).flatMap(([field, after]) => {
      const before = previousFacts?.get(field) ?? null;
      return after === before ? [] : [{ field, before, after }];
    }) : [];
    const checked = metadata.get(job.id)?.screening;
    requireThat(checked, "Missing job exclusion check");
    const { excluded } = checked;
    const matched = signals(job, query, observedAt, excluded).matched;
    const change = watchChange(complete, !!old, true, false, !changes.length && matched === old?.matched);
    if ((matched || old?.matched) && (change === "new" || change === "changed")) {
      events.push({ revision, key, change, source: board, title: job.title, url: job.url, observedAt, capture,
        priorMatch: !!old?.matched, matched, changes });
    }
    return parse(entry, { key, job, firstSeenAt: old?.firstSeenAt ?? observedAt, matched, excluded, change });
  });
  for (const old of previous.values()) {
    const change = watchChange(complete, true, false, snapshot.closed.includes(old.job.id), false);
    requireThat(change === "closed" || (change === "removed" && snapshot.removed.includes(old.job.id)), "Unverified removal");
    if (old.matched) events.push({ revision, key: old.key, change, source: board, title: old.job.title, url: old.job.url,
      observedAt, capture, priorMatch: true, matched: false, changes: [] });
  }
  return { state: { last, baseline: { reading: last, entries } }, events };
}

export function watchAuthority(w: Workspace, productId: string, now: number) {
  const version = fingerprint(w.tables(productId).products.get(productId).brief);
  const peers = new Map<string, State["last"][]>();
  for (const watch of w.store.collection(productId, "job-watch", record).list()) {
    if (watch.brief !== version) continue;
    for (const [index, board] of watch.selection.boards.entries()) {
      const key = boardIdentity(board);
      const scans = peers.get(key) ?? [];
      scans.push(watch.sources[index].last);
      peers.set(key, scans);
    }
  }
  const today = new Date(now).toISOString().slice(0, 10);
  const current = (row: State["last"]) => freshObservation(row.receivedAt, now, day) && row.observedAt.slice(0, 10) === today;
  const capture = (row: State["last"]) => fingerprint(row.pages.map(page => page.sha256));
  return (board: Source, last: State["last"]) => {
    const identity = boardIdentity(board);
    const scans = peers.get(identity) ?? [];
    const newest = Math.max(...scans.map(row => row.receivedAt));
    const observed = Math.max(...scans.map(row => Date.parse(row.observedAt)));
    const digest = capture(last);
    const candidates = scans.filter(row => row.receivedAt === newest || Date.parse(row.observedAt) === observed);
    const latest = candidates.length > 0 && candidates.every(row => row.complete && current(row) && capture(row) === digest);
    return { identity, status: roleReviewBoard(last.complete && last.excerptVersion === 2, current(last), latest) };
  };
}

function report(watch: Watch, motion: string, exclusions: string[], history: Event[], authority: ReturnType<typeof watchAuthority>, simulated: boolean) {
  const { id, revision, selection } = watch;
  const required = !!(selection.exclude?.length || exclusions.length);
  const boards = selection.boards.map((board, i) => {
    const { last, baseline } = watch.sources[i];
    const { status } = authority(board, last);
    const matches = baseline?.entries.filter(item => item.matched) ?? [];
    const screened = matches.filter(row => watchScreen(required, row.excluded !== undefined, row.excluded === true) &&
      publicJobLinks(board.provider, row.job) && signals(row.job, selection, last.observedAt, false).matched);
    const openings = status === "current" ? screened.map(({ key, job, firstSeenAt, change }) => {
      const digest = fingerprint([id, revision, key, job, last.digest]);
      return { key, digest, change, firstSeenAt, observedAt: last.observedAt, ...job,
        signals: signals(job, selection, last.observedAt, false),
        select: { op: "select" as const, id, key, digest } };
    }) : [];
    return { ...board, status, last, lastCompleteAt: baseline?.reading.observedAt ?? null, lastMatched: matches.length, openings,
      ...(last.excerptVersion !== 2 || matches.length !== screened.length ? { refresh: "Rescan to check terms, links and skill evidence." } : {}) };
  });
  const employers = [...new Set(boards.map(row => row.employer))].map(employer => ({
    employer, sources: boards.filter(row => row.employer === employer),
  }));
  const safeHistory = history.filter(row => publicJobLink(row.source.provider, row.url) && row.changes.every(change =>
    !["url", "applyUrl"].includes(change.field) ||
    [change.before, change.after].every(value => !value || publicJobLink(row.source.provider, value))));
  const changes = safeHistory.filter(event => event.revision === revision);
  const openings = boards.flatMap(row => row.openings);
  const count = (change: string) => changes.filter(event => event.change === change).length;
  return {
    id, revision, simulated, motion, selection, employers, changes, eventCount: safeHistory.length, recent: safeHistory.slice(-100),
    summary: { boards: boards.length, current: boards.filter(row => row.status === "current").length,
      openings: openings.length, held: boards.reduce((sum, row) => sum + row.lastMatched - row.openings.length, 0),
      seen: openings.filter(item => item.change === "seen").length, new: count("new"), changed: count("changed"),
      closed: count("closed"), removed: count("removed") },
    review: "Employer labels come from your selection. Verify each current posting and its application link manually. A missing listing gives no hiring outcome.",
  };
}

function propose(w: Workspace, productId: string, view: ReturnType<typeof report>, key: string, digest: string, campaign?: string) {
  for (const employer of view.employers) {
    for (const board of employer.sources) {
      const job = board.openings.find(row => row.key === key);
      if (!job || job.digest !== digest) continue;
      const { id, title, url, applyUrl, department, location, postedAt, updatedAt } = job;
      const observedOn = job.observedAt.slice(0, 10);
      const details = { motion: view.motion, observedOn, role: {
        id, provider: board.provider, board: board.board.toLowerCase(), region: board.region ?? "global",
        title, url, applyUrl, department, location, postedAt, updatedAt, observedOn, open: true,
        evidence: { source: url, fact: job.fact, observedOn },
      } };
      const opportunityId = watchedId(productId, details.role);
      const tables = w.tables(productId);
      const exists = watchedOpportunity(tables, view.motion, details.role, campaign);
      requireThat(!tables.opportunities.find(opportunityId) || exists?.id === opportunityId, "Review the existing opportunity identity");
      const scope = campaign ? { campaign } : {};
      const evidence = "Observed " + board.provider + " posting on " + job.observedAt + ". Board capture " + board.last.digest;
      return { op: "select" as const, ...scope, simulated: view.simulated, key, digest, employer: employer.employer, applyUrl,
        opportunity: exists ? null : { id: opportunityId, ...scope, details, evidence }, existingId: exists?.id ?? null,
        review: inspectOpportunity(details, observedOn),
        nextStep: exists ? "Review the existing opportunity before changing its evidence." :
          "Verify the source and missing evidence before recording this opportunity. Only a person may submit an application or make an introduction." };
    }
  }
  throw new Error("Select a current exact opening after a complete scan");
}

export async function jobWatch(w: Workspace, productId: string, value: unknown) {
  const decoded = S.decodeUnknownOption(command, { onExcessProperty: "error" })(value);
  requireThat(decoded._tag === "Some", "Specify a bounded watch scan, report or exact selection");
  const input = decoded.value;
  const tables = w.tables(productId);
  const { uninterrupted } = tables.researchCheckpoint();
  const { brief } = tables.products.get(productId);
  const { motion, exclusions = [] } = brief;
  requireThat(motion === "job" || motion === "recruit", "Use a job or recruiting product");
  const watches = w.store.collection(productId, "job-watch", record);
  const history = w.store.collection(productId, "job-events-" + input.id, event);
  const prior = watches.find(input.id);
  const version = fingerprint(brief);
  requireThat(!prior || prior.brief === version, "Use a new watch ID for the revised product");
  if (input.op !== "scan") {
    requireThat(prior, "Scan this watch first");
    const view = report(prior, motion, exclusions, history.list(), watchAuthority(w, productId, w.now()), w.simulated);
    if (input.op === "report") return { op: "report" as const, ...view };
    requireThat(active(tables, productId), "Job watch paused");
    // spec/engine/index.md, "Story: Plan a launch from product evidence"
    requireThat(!input.campaign || brief.audiences, "Use a configured audience campaign for this product");
    const campaign = input.campaign ?? (brief.audiences?.length === 1 ? brief.audiences[0].campaign : undefined);
    const audience = experimentFor(brief, campaign);
    return propose(w, productId, view, input.key, input.digest, audience?.campaign);
  }
  const criteria = "boards" in input ? plan(input) : prior?.selection;
  requireThat(criteria && (!prior || fingerprint(criteria) === fingerprint(prior.selection)), "Specify boards and roles for a new watch ID");
  requireThat(exclusions.every(safeJobText), "Use exclusions without personal attributes");
  // spec/engine/index.md, "Story: Freeze operations and separate product accounts"
  const verify = () => {
    requireThat(researchPermitted(!w.simulated, input.intent === "public-read", active(tables, productId), uninterrupted()),
      "Job watch paused or missing public-read intent");
    requireThat(fingerprint(tables.products.get(productId).brief) === version &&
      watches.find(input.id)?.revision === prior?.revision, "Watch changed during scan. Review the latest report.");
  };
  verify();
  const origin = w.simulated ? process.env.BOARDS_BASE_URL : undefined;
  const service = w.simulated && !origin ? await startBoardsEmulator() : undefined;
  const transport = service ?? (origin ? { origin } : undefined);
  const sources: State[] = [];
  const events: Event[] = [];
  const revision = (prior?.revision ?? 0) + 1;
  try {
    for (const [i, board] of criteria.boards.entries()) {
      verify();
      const base = prior?.sources[i];
      const { board: slug, region, provider } = board;
      const request = { provider, board: slug, ...(region ? { region } : {}) };
      const previous = base?.baseline ? { ...request, mode: w.simulated ? "emulated" : "live",
        jobs: base.baseline.entries.map(row => ({ id: row.job.id })) } : undefined;
      const snapshot = await discoverJobs({ ...request, limit: input.limit ?? 1000, ...(previous ? { previous } : {}) },
        transport, verify, screening(board, criteria, exclusions));
      const update = compare(snapshot, base, board, criteria, revision, w.now());
      sources.push(update.state);
      events.push(...update.events);
    }
  } finally { await service?.close(); }
  return w.store.transaction(() => {
    verify();
    const at = w.now();
    const watch = watches.put(input.id, { id: input.id, revision, selection: criteria, brief: version, sources }, at, "job watch observed");
    for (const item of events) history.put(fingerprint([revision, item.key]), item, at, "posting " + item.change);
    return { op: "scan" as const, ...report(watch, motion, exclusions, history.list(), watchAuthority(w, productId, at), w.simulated) };
  });
}
