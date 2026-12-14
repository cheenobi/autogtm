// spec/engine/index.md, "Story: Find open roles"
// spec/engine/index.md, "A hiring step needs current watch evidence and never authorizes outreach"
import { Schema as S } from "effect";
import { freshObservation, hiringWatchReady, recruitingTerms, roleReviewBoard, watchSameOpening } from "../gen/engine.ts";
import { day } from "./contacts.ts";
import { publicJobLinks } from "./job-privacy.ts";
import { fingerprint } from "./ledger.ts";
import { amount, id, label, text, type Tables } from "./records.ts";
import { beforeApplicationDeadline, type opportunityDetails } from "./vertical.ts";

const opt = S.optionalKey;
const term = label.check(S.isBetweenLength(2, 96), S.isPattern(/^[\p{L}\p{N}][\p{L}\p{N} .,'’&()+#/-]*$/u));
const words = S.Array(term).check(S.isBetweenLength(1, 12));
const source = S.Struct({
  employer: term, provider: S.Literals(["greenhouse", "lever", "ashby"]),
  board: S.String.check(S.isPattern(/^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/)), region: opt(S.Literals(["global", "eu"])),
});
export const selection = S.Struct({
  boards: S.Array(source).check(S.isBetweenLength(1, 5)), roles: words, skills: opt(words), locations: opt(words), exclude: opt(words),
  workplaces: opt(S.Array(S.Literals(["remote", "hybrid", "onsite"])).check(S.isBetweenLength(1, 3))),
  employment: opt(S.Array(S.Literals(["full-time", "part-time", "contract", "internship", "temporary", "freelance", "apprenticeship"]))
    .check(S.isBetweenLength(1, 7))),
});
const nullable = S.NullOr(text);
const posting = S.Struct({
  id: text, title: text, url: text, applyUrl: text, location: nullable, department: nullable, postedAt: nullable, updatedAt: nullable,
  workplace: nullable, employment: nullable, country: nullable, fact: text, applicationDeadline: opt(nullable),
});
export const entry = S.Struct({ key: id, job: posting, matched: S.Boolean, excluded: opt(S.Boolean),
  firstSeenAt: label, termsHash: opt(id), change: S.Literals(["new", "changed", "seen"]) });
export const issue = S.Struct({ page: opt(amount), row: opt(amount), field: label, status: opt(amount) });
const reading = S.Struct({
  complete: S.Boolean, observedAt: label, receivedAt: amount, digest: id, count: amount,
  excerptVersion: opt(S.Literal(2)), withheld: opt(amount),
  pages: S.Array(S.Struct({ offset: amount, count: amount, sha256: id, url: text })),
  errors: S.Array(issue),
});
const boardState = S.Struct({ last: reading, baseline: opt(S.Struct({ reading, entries: S.Array(entry) })) });
export const record = S.Struct({ id, revision: amount, selection, brief: id, sources: S.Array(boardState) });
const difference = S.Struct({ field: label, before: nullable, after: nullable });
export const event = S.Struct({
  revision: amount, key: id, change: S.Literals(["new", "changed", "removed", "closed"]), source,
  title: text, url: text, observedAt: label, capture: id, priorMatch: S.Boolean, matched: S.Boolean, changes: S.Array(difference),
});
export type Watch = typeof record.Type;
export type Source = typeof source.Type;
export type Job = typeof posting.Type;
export type State = typeof boardState.Type;

export const boardIdentity = (board: Pick<Source, "provider" | "board" | "region">) => fingerprint([board.provider, board.board.toLowerCase(), board.region ?? "global"]);

export function watchedRole(board: Source, job: Job & { observedAt: string }) {
  const { id, title, url, applyUrl, department, location, postedAt, updatedAt, applicationDeadline } = job;
  const observedOn = job.observedAt.slice(0, 10);
  return {
    id, provider: board.provider, board: board.board.toLowerCase(), region: board.region ?? "global",
    title, url, applyUrl, department, location, postedAt, updatedAt, observedOn, open: true,
    ...(applicationDeadline ? { applicationDeadline } : {}),
    evidence: { source: url, fact: job.fact, observedOn },
  };
}

export function openingDigest(watch: string, revision: number, key: string, job: Job, capture: string) {
  return fingerprint([watch, revision, key, job, capture]);
}

type Reading = { board: Source; state: State; id: string; revision: number };

export function watchReadings(tables: Tables, product: string, now: number) {
  const version = fingerprint(tables.products.get(product).brief);
  const peers = new Map<string, Reading[]>();
  const watches = tables.jobWatches(record);
  for (const watch of watches) {
    if (watch.brief !== version) continue;
    for (const [index, board] of watch.selection.boards.entries()) {
      const key = boardIdentity(board);
      const scans = peers.get(key) ?? [];
      scans.push({ board, state: watch.sources[index], id: watch.id, revision: watch.revision });
      peers.set(key, scans);
    }
  }
  const latest = new Map<string, Reading[]>();
  for (const [key, scans] of peers) {
    const newest = Math.max(...scans.map(row => row.state.last.receivedAt));
    const observed = Math.max(...scans.map(row => Date.parse(row.state.last.observedAt)));
    latest.set(key, scans.filter(({ state: { last } }) => last.receivedAt === newest || Date.parse(last.observedAt) === observed));
  }
  const today = new Date(now).toISOString().slice(0, 10);
  const current = (row: State["last"]) => freshObservation(row.receivedAt, now, day) && row.observedAt.slice(0, 10) === today;
  const capture = (row: State["last"]) => fingerprint(row.pages.map(page => page.sha256));
  function authority(board: Source, last: State["last"]) {
    const identity = boardIdentity(board);
    const digest = capture(last);
    const candidates = latest.get(identity) ?? [];
    const agreed = candidates.length > 0 && candidates.every(({ state: { last: row } }) =>
      row.complete && current(row) && capture(row) === digest);
    return { identity, now, status: roleReviewBoard(last.complete && last.excerptVersion === 2, current(last), agreed) };
  }
  let priorLinks: Set<string> | undefined;
  function formerLink(role: Opening) {
    if (!priorLinks) {
      priorLinks = new Set<string>();
      for (const watch of watches) for (const row of tables.jobEvents(watch.id, event)) {
        priorLinks.add(row.url);
        for (const change of row.changes) if (change.field === "url" || change.field === "applyUrl") {
          if (change.before) priorLinks.add(change.before);
          if (change.after) priorLinks.add(change.after);
        }
      }
    }
    return (!!role.url && priorLinks.has(role.url)) || (!!role.applyUrl && priorLinks.has(role.applyUrl));
  }
  return { peers, latest, authority, formerLink };
}

// spec/engine/index.md, "An excluded posting stays excluded and keeps its opening across revisions"
export type Opening = NonNullable<Extract<ReturnType<typeof opportunityDetails>, { motion: "job" }>["role"]>;

export function postingId(role: Opening) {
  return role.provider === "ashby" && role.id && role.id === role.url
    ? URL.parse(role.id)?.pathname.split("/").filter(Boolean).at(-1) : role.id;
}

export function site(role: Opening) {
  if (role.board) return role.board.toLowerCase() + ":" + (role.region ?? "global");
  const url = role.url && URL.parse(role.url);
  if (!url) return;
  const host = url.hostname;
  const name = url.pathname.split("/").filter(Boolean)[0]?.toLowerCase();
  if (name && ((role.provider === "lever" && ["jobs.lever.co", "jobs.eu.lever.co"].includes(host)) ||
    (role.provider === "ashby" && host === "jobs.ashbyhq.com") ||
    (role.provider === "greenhouse" && host.endsWith(".greenhouse.io")))) {
    return name + (host === "jobs.eu.lever.co" ? ":eu" : ":global");
  }
}

export function sameOpening(role: Opening, prior: Opening) {
  const board = site(prior);
  const code = postingId(role);
  const linked = [role.url, role.applyUrl].some(url => !!url && (url === prior.url || url === prior.applyUrl));
  const sameId = !!code && role.provider === prior.provider && postingId(prior) === code;
  return watchSameOpening(linked, sameId, site(role) === board, !board);
}

type Readings = ReturnType<typeof watchReadings>;
const binding = S.decodeUnknownOption(S.Struct({ watch: S.Struct({
  board: id, posting: id, destination: id, deadline: S.NullOr(label), termsHash: opt(id),
}) }));

export function watchBinding(provenance: unknown) {
  const found = binding(provenance);
  return found._tag === "Some" ? found.value.watch : undefined;
}

export function boundPosting(role: Opening, binding: ReturnType<typeof watchBinding>) {
  const code = postingId(role);
  return !!binding && !!code && !!role.board && !!role.provider &&
    boardIdentity({ board: role.board, region: role.region, provider: role.provider }) === binding.board &&
    fingerprint(code) === binding.posting;
}

export function earlierDeadline(first?: string | null, second?: string | null) {
  return first && (!second || Date.parse(first) < Date.parse(second)) ? first : second ?? null;
}

function safeEntry(board: Source, last: State["last"], row: typeof entry.Type) {
  const { job } = row;
  return row.excluded === false && job.applicationDeadline !== undefined && publicJobLinks(board.provider, job) &&
    [job.postedAt, job.updatedAt].every(date => !date || Date.parse(date) <= Date.parse(last.observedAt));
}

export function exactOpening(readings: Readings, digest: string) {
  for (const group of readings.peers.values()) for (const { board, id, revision, state } of group) {
    if (readings.authority(board, state.last).status !== "current") continue;
    for (const item of state.baseline?.entries ?? []) {
      if (item.matched && item.termsHash && openingDigest(id, revision, item.key, item.job, state.last.digest) === digest &&
        safeEntry(board, state.last, item)) {
        return watchedRole(board, { ...item.job, observedAt: state.last.observedAt });
      }
    }
  }
}

export function watchGate(readings: Readings, role: Opening, prior: ReturnType<typeof watchBinding>, at: number, motion: "job" | "recruit") {
  const candidates = new Map<string, { board: string; posting: string }>();
  function identify(board: string, posting: string) {
    candidates.set(board + posting, { board, posting });
  }
  if (prior) identify(prior.board, prior.posting);
  const code = postingId(role);
  if (role.board && role.provider && code) identify(boardIdentity({ board: role.board, provider: role.provider, region: role.region }),
    fingerprint(code));
  for (const [key, group] of readings.peers) for (const { board, state } of group) {
    for (const { job } of state.baseline?.entries ?? []) {
      const listing = { provider: board.provider, board: board.board, region: board.region, id: job.id, url: job.url, applyUrl: job.applyUrl };
      if (sameOpening(listing, role)) identify(key, fingerprint(postingId(listing)));
    }
  }
  const [identity] = candidates.values();
  if (!identity) return { ready: hiringWatchReady(!!role.board || readings.formerLink(role), false, false, false, false) };
  const latest = readings.latest.get(identity.board) ?? [];
  const authoritative = candidates.size === 1 && latest.length > 0 && (!code || fingerprint(code) === identity.posting) &&
    latest.every(({ board, state }) => (!role.provider || role.provider === board.provider) &&
      (!site(role) || site(role) === site(board)) && readings.authority(board, state.last).status === "current");
  const listed = latest.flatMap(({ board, state }) => (state.baseline?.entries ?? []).filter(item =>
    fingerprint(postingId({ provider: board.provider, id: item.job.id, url: item.job.url })) === identity.posting &&
    safeEntry(board, state.last, item)));
  const job = listed.at(0)?.job;
  const route = (entry: Job) => fingerprint([entry.title, entry.url, entry.applyUrl]);
  const destination = job ? route(job) : "";
  const present = !!job && listed.length === latest.length &&
    listed.every(item => route(item.job) === destination && item.job.applicationDeadline === job.applicationDeadline);
  const termsHash = motion === "recruit" ? listed.at(0)?.termsHash : undefined;
  const terms = motion !== "recruit" || recruitingTerms(!!termsHash && listed.every(item => item.termsHash === termsHash),
    !!prior, prior?.termsHash === termsHash, listed.some(({ job: current }) =>
      (role.department === undefined || role.department === current.department) &&
      (role.location === undefined || role.location === current.location) &&
      (!role.evidence || (role.evidence.source === current.url && role.evidence.fact === current.fact))));
  const exact = !!job && role.title === job.title && role.url === job.url && role.applyUrl === job.applyUrl;
  const alias = !!job && !role.board && !role.applyUrl && role.title === job.title &&
    (role.url === job.url || role.url === job.applyUrl) && (!prior || prior.destination === destination);
  const deadline = earlierDeadline(role.applicationDeadline, prior?.deadline);
  const observed = job?.applicationDeadline;
  const effective = earlierDeadline(deadline, observed);
  const covered = beforeApplicationDeadline(effective, at) && (effective === deadline || (!role.board && !prior));
  const ready = hiringWatchReady(true, authoritative, present && terms, exact || alias, covered);
  const watch = ready ? { ...identity, destination, deadline: effective, ...(termsHash ? { termsHash } : {}) } : prior;
  return { ready, watch };
}
