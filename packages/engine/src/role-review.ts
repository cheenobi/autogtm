// spec/engine/index.md, "Story: Discover open roles on a public job board"
import { Schema as S } from "effect";
import { freshObservation, roleReviewAllowed, roleReviewBoard, roleReviewChoice, roleReviewFinding, roleReviewResult } from "../gen/engine.ts";
import { active } from "./authority.ts";
import { day } from "./contacts.ts";
import type { Workspace } from "./engine.ts";
import { jobWatch } from "./job-watch.ts";
import { fingerprint, requireThat } from "./ledger.ts";
import { amount, id, label } from "./records.ts";
import { publicUrl } from "./research.ts";
import { revisionHash } from "./revisions.ts";

const term = label.check(S.isBetweenLength(2, 96), S.isPattern(/^[\p{L}\p{N}][\p{L}\p{N} .,'’&()+#/-]*$/u));
const terms = S.Array(term).check(S.isBetweenLength(1, 12));
const request = S.Struct({
  watches: S.Array(id).check(S.isBetweenLength(1, 5)), roles: terms, skills: S.optionalKey(terms), locations: S.optionalKey(terms),
  workplaces: S.optionalKey(S.Array(S.Literals(["remote", "hybrid", "onsite"])).check(S.isBetweenLength(1, 3))),
  choose: S.optionalKey(S.String.check(S.isPattern(/^[a-f0-9]{64}$/u))),
});
const decode = S.decodeUnknownOption(request, { onExcessProperty: "error" });
const saved = S.decodeUnknownSync(S.Struct({ revision: amount }));
type Request = typeof request.Type;
type Report = Extract<Awaited<ReturnType<typeof jobWatch>>, { op: "report" }>;
type Board = Report["employers"][number]["sources"][number];
type Opening = Board["openings"][number];

const fold = (s: string) => s.normalize("NFKC").toLowerCase().replace(/\s+/gu, " ").trim();
const personal = /@|%40|https?:|www\.|record:|\(at\)|(?:\p{N}[\s().+-]*){8}|[\p{Cc}\p{Cf}<>]|\b(?:password|passcode|api[ _-]?key|bearer|token|secret|social security|passport|birth(?:day)?|dob)\b/iu;
const traits = /\b(?:aged?|years? old|(?:under|over) \d+|gender|sex(?:ual orientation)?|male|female|wom[ae]n|m[ae]n|non ?binary|transgender|gay|lesbian|bisexual|lgbt\w*|pregnan\w*|disabilit\w*|disabled|veterans?|marital status|family status)\b/iu;
const background = /\b(?:ethnic\w*|race|racial|african american|hispanic|latino|latina|asian|(?:white|black) (?:only|applicants?|candidates?)|religio\w*|christian|muslim|jewish|hindu|nationality|national origin|citizenship|ancestry|caste)\b/iu;
function safe(s: string) {
  const words = fold(s).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return !personal.test(s.normalize("NFKC")) && !traits.test(words) && !background.test(words) && !/^(?:white|black)$/u.test(words);
}
const distinct = (items: readonly string[]) => new Set(items.map(fold)).size === items.length;
const workplace = (value: string) => /^(?:remote|hybrid|on[ -]?site)$/u.test(fold(value));
const phrase = (s: string) => new RegExp("(?<![\\p{L}\\p{M}\\p{N}_+#])" + s.replace(/[.+()]/gu, "\\$&") + "(?![\\p{L}\\p{M}\\p{N}_+#])", "iu");

function preferences(value: unknown) {
  const parsed = decode(value);
  requireThat(parsed._tag === "Some", "Provide saved watches, roles and optional skills, locations, workplaces or one choice");
  const input = parsed.value;
  const groups = [input.roles, input.skills ?? [], input.locations ?? [], input.workplaces ?? []];
  requireThat(distinct(input.watches) && groups.every(group => distinct(group) && group.every(item =>
    safe(item) && /\p{L}/u.test(item) && !/^(?:any|all|everyone|everything|jobs|unknown)$/u.test(fold(item)))),
  "Use distinct job preferences without personal information or protected traits");
  return input;
}

function finding(preference: string, requested: readonly string[], field: string, excerpt?: string, contrary = false) {
  const uncertain = field === "description" && /\b(?:no|never|not|without|excluding|don['’]t|doesn['’]t)\b/iu.test(excerpt ?? "");
  return { preference, requested, field, status: roleReviewFinding(!!excerpt, contrary, uncertain), excerpt: excerpt ?? null };
}

function explain(job: Opening, input: Request) {
  const heading = [job.title, job.department, job.location].filter(Boolean).join(" · ") + " · ";
  const description = job.fact.startsWith(heading) ? job.fact.slice(heading.length) : "";
  const title = input.roles.find(role => phrase(role).test(job.title));
  const checks = [finding("role", input.roles, "title", title ? job.title : undefined)];
  const sentences = description.split(/(?<=[.!?])\s+/u);
  for (const skill of input.skills ?? []) {
    const pattern = phrase(skill);
    const line = sentences.find(s => pattern.test(s));
    checks.push(finding("skill", [skill], "description", line));
  }
  if (input.locations) {
    const location = [job.location, job.country].find(value => value && !value.split(/,\s*/u).every(workplace) &&
      input.locations?.some(term => fold(value) === fold(term)));
    checks.push(finding("location", input.locations, location && location === job.country ? "country" : "location", location ?? undefined));
  }
  if (input.workplaces) {
    const value = job.workplace ?? job.location;
    const place = fold(value ?? "").replace(/^on[ -]site$/u, "onsite");
    const known = workplace(place);
    checks.push(finding("workplace", input.workplaces, job.workplace ? "workplace" : "location",
      known ? value ?? undefined : undefined, known && !input.workplaces.some(term => term === place)));
  }
  const described = description.length >= 4;
  if (!described) checks.push(finding("description", [], "description"));
  return { title, description, described, checks, gaps: checks.filter(item => item.status !== "matched").length };
}

function sources(reports: Report[], now: number) {
  const rows = reports.flatMap(({ id: watch, revision, employers }) => employers.flatMap(group => group.sources.map(board => ({
    watch, revision, board, identity: [board.provider, board.board.toLowerCase(), board.region ?? "global"].join(":"),
    capture: fingerprint(board.last.pages.map(page => page.sha256)),
  }))));
  const today = new Date(now).toISOString().slice(0, 10);
  return rows.map(row => {
    const { watch, revision, board, identity, capture } = row;
    const { provider, region, last } = board;
    const peers = rows.filter(other => other.identity === identity);
    const newest = Math.max(...peers.map(other => other.board.last.receivedAt));
    const observed = Math.max(...peers.map(other => Date.parse(other.board.last.observedAt)));
    const latest = peers.filter(other => other.board.last.receivedAt === newest || Date.parse(other.board.last.observedAt) === observed)
      .every(other => other.board.status === "current" && other.capture === capture);
    const current = board.status === "current" && freshObservation(last.receivedAt, now, day) && last.observedAt.slice(0, 10) === today;
    const status = roleReviewBoard(last.complete, current, latest);
    return { identity, board, source: { watch, revision, provider, board: board.board, region: region ?? "global", observedAt: last.observedAt, status } };
  });
}

function publicPosting(raw: string) {
  const url = publicUrl(raw);
  return !!url && (!url.search || /^\?gh_jid=\d+$/u.test(url.search)) &&
    safe(decodeURIComponent(url.pathname).replace(/\/[a-f0-9-]{8,}\/?$/iu, ""));
}

function review(reports: Report[], input: Request, now: number) {
  const rows = sources(reports, now);
  const owners = new Map<string, string>();
  const record = (key: string, identity: string) => owners.set(key, (owners.get(key) ?? identity) === identity ? identity : "ambiguous");
  for (const { board, source, identity } of rows) for (const { url } of board.openings) {
    record(source.watch + ":" + url, identity);
    if (source.status === "current") record(url, identity);
  }
  const openings = rows.flatMap(({ board, source, identity }) => board.openings.flatMap(job => {
    const { title, description, described, checks, gaps } = explain(job, input);
    const unique = owners.get(job.url) === identity && owners.get(source.watch + ":" + job.url) === identity;
    const publicRole = publicPosting(job.url) &&
      [board.employer, job.fact, job.title, job.location, job.country, job.workplace].every(item => !item || safe(item));
    const result = roleReviewResult(source.status === "current", unique, publicRole, !!title, gaps);
    if (result === "omit") return [];
    owners.delete(job.url);
    return [{ ...source, employerLabel: board.employer, title: job.title, posting: job.url, digest: job.digest,
      location: job.location, country: job.country, workplace: job.workplace, checks, described, result,
      ...(input.choose === job.digest ? { descriptionExcerpt: description } : {}) }];
  }));
  const choices = openings.filter(item => item.digest === input.choose);
  const choice = choices.at(0);
  const selected = roleReviewChoice(choices.length, !!choice?.described);
  requireThat(!input.choose || selected, "Choose one current digest with a public description from this review");
  return {
    boards: rows.map(row => row.source),
    suggestions: openings.filter(item => item.result === "suggestion"),
    needsReview: openings.filter(item => item.result === "review"),
    application: selected && choice ? { watch: choice.watch, posting: choice.posting } : null,
    guidance: "Check the employer label and full posting. A mention proves neither a requirement nor eligibility. Set choose to one digest, then supply your evidence in application.",
  };
}

// spec/engine/index.md, "Story: Freeze operations and separate product accounts"
export async function roleReview(w: Workspace, productId: string, value: unknown) {
  const input = preferences(value);
  const tables = w.tables(productId);
  const product = tables.products.get(productId);
  const version = revisionHash(product.brief, product.revision);
  requireThat(roleReviewAllowed(product.brief.motion ?? "", active(tables, productId), (product.brief.exclusions ?? []).every(safe)),
    "Use an active job-seeker brief without personal filters");
  const reports = await Promise.all(input.watches.map(async id => {
    const report = await jobWatch(w, productId, { op: "report", id });
    requireThat(report.op === "report", "Review a saved watch");
    const { roles, skills = [], locations = [], exclude = [] } = report.selection;
    requireThat([...roles, ...skills, ...locations, ...exclude].every(safe), "Use a watch without personal filters");
    return report;
  }));
  const finish = () => {
    const latest = tables.products.get(productId);
    const watches = w.store.collection(productId, "job-watch", S.Json);
    requireThat(active(tables, productId) && revisionHash(latest.brief, latest.revision) === version &&
      reports.every(report => saved(watches.get(report.id)).revision === report.revision), "Brief or watch changed. Refresh the review.");
    return { productId, simulated: w.simulated, ...review(reports, input, w.now()) };
  };
  return w.store.db.isTransaction ? finish() : w.store.transaction(finish);
}
