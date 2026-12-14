// spec/engine/index.md, "Story: Research markets"
// spec/engine/index.md, "Classify company signals before proposing research"
import { Schema as S } from "effect";
import { freshObservation, marketEvidence, signalFinding, signalResearch } from "../gen/engine.ts";
import { currentResearch, usableRead } from "./agents.ts";
import { active } from "./authority.ts";
import { day, excludesEmployer, links } from "./contacts.ts";
import type { Workspace } from "./engine.ts";
import { fingerprint, requireThat } from "./ledger.ts";
import { criteria as marketCriteria } from "./market-map.ts";
import { id, label, type Tables } from "./records.ts";
import { publicUrl, restrictedResearchHost } from "./research.ts";

const terms = S.Array(label);
const request = S.decodeUnknownOption(S.Struct({
  companies: S.Array(S.Struct({ name: label, domain: label })).check(S.isBetweenLength(1, 10)),
  segment: label, audienceId: S.optionalKey(id), goal: label, markets: terms, titles: terms, exclusions: S.optionalKey(terms),
  maxAgeDays: S.Int, windowDays: S.Int.check(S.isBetween({ minimum: 2, maximum: 90 })),
  triggers: S.Array(S.Struct({ kind: S.Literals(["buying", "hiring", "funding"]), phrase: label })).check(S.isBetweenLength(1, 6)),
}), { onExcessProperty: "error" });
type Capture = ReturnType<Tables["captures"]["get"]>;
const privateText = /[@<>\\\p{Cc}\p{Cf}]|%[a-f0-9]{2}|\?\S|(?:\d[\s().+-]*){8}|password|bearer\s|(?:secret|token|api[ _-]?key|credential|authorization)\b|ignore (?:all |the )?(?:previous|prior) instructions|(?:sk-|gh[pousr]_|xox[baprs]-)[\w-]{12,}/iu;
const shared = /(?:^|\.)(?:craigslist\.[a-z.]+|google\.com|forms\.gle|medium\.com|linktr\.ee|bit\.ly|tinyurl\.com|notion\.site|github\.io|vercel\.app)$/iu;
const personal = /\/(?:people|team|profiles?|staff|members?|employees?|users?|authors?|bio|in|u)(?:\/|$)/iu;
const negative = /\b(?:no|never|not|neither|without|\w+n['’]t|cannot|formerly|stopped|expired|withdrawn|cancelled|canceled|closed|ended|paused|discontinued|filled|unavailable|postponed|suspended)\b/iu;
const pause = /\b(?:on (?:(?:an? )?(?:temporary|indefinite|administrative) )?(?:hold|pause|hiatus|ice)|moratorium|frozen|halt(?:ed|ing)?|deferred|rescinded|shelved|withdrawing|cancell?ation)\b/iu;
const freeze = /\b(?:(?:hiring|recruiting|recruitment|funding|procurement|spending|budget) (?:freeze|pause|ban|suspension)|(?:freeze|freezing|suspension|pause)(?: (?:on|in|of|new|all|our|external)){0,4} hiring)\b/iu;
const concluded = /\b(?:(?:deadline|application period|submission window|bidding period) (?:has |had |is )?(?:already )?(?:passed|elapsed|over)|(?:rfp|rfq|tender|contract) (?:has been |is |was )?(?:already )?awarded)\b/iu;
const folded = (s: string) => s.normalize("NFKC").toLowerCase().replace(/\s+/gu, " ").trim();

function literal(value: string, exclusion = false) {
  const normalize = (s: string) => exclusion ? folded(s).replace(/[^\p{L}\p{N}+#]+/gu, " ").trim() : folded(s);
  const needle = normalize(value);
  return (raw: string) => {
    const line = normalize(raw);
    for (let at = line.indexOf(needle); needle && at >= 0; at = line.indexOf(needle, at + 1)) {
      if (!/[\p{L}\p{N}_]$/u.test(line.slice(0, at)) && !/^[\p{L}\p{N}_]/u.test(line.slice(at + needle.length))) return true;
    }
    return false;
  };
}

function host(raw: string) {
  const url = publicUrl(raw);
  if (!url || url.href !== raw || raw.includes("?") || !/^\/[\w./-]*$/u.test(url.pathname) ||
    personal.test(url.pathname) || privateText.test(url.pathname)) return;
  return url.hostname;
}

function reading(row: Capture, url: string, simulated: boolean) {
  const content = row.facts.filter(fact => !/^(?:Canonical URL declared|Declared JSON-LD types|Robots directives)/u.test(fact));
  const safe = row.url === url && !row.facts.some(fact => fact.startsWith("Robots directives")) &&
    content.length > 0 && content.length < 12 && content.every(fact =>
      fact.length < 400 && !privateText.test(fact.normalize("NFKC")) && !links(fact).length);
  const complete = marketEvidence(simulated, row.origin === "page", row.origin === "document", usableRead(row) && safe, true);
  const observedAt = new Date(row.at).toISOString();
  return { at: row.at, date: observedAt.slice(0, 10), facts: complete ? content : [], complete,
    proof: { observedAt, origin: row.origin ?? "unknown", capture: row.supersededBy ?? fingerprint(row) } };
}
type Reading = ReturnType<typeof reading>;

function source(row: Capture, history: Capture[], verified: boolean, simulated: boolean, now: number, window: number, age: number) {
  const url = row.url;
  const latest = reading(row, url, simulated);
  const trail = history.filter(item => item.origin === row.origin && (item.url === url || item.redirectedFrom?.includes(url)));
  const saved = trail.at(-1);
  const status = row.supersededBy ? "superseded" : row.error ? "unavailable" :
    !verified || !saved || fingerprint(saved) !== latest.proof.capture || !usableRead(row) || row.at > now ? "unverified" :
    !latest.complete ? "withheld" : !freshObservation(row.at, now, age) ? "stale" : "current";
  const prior = trail.slice(0, -1).filter(item => now - item.at < window);
  requireThat(prior.length <= 250, "Narrow the signal window to 250 earlier observations per page");
  const before = prior.map(item => reading(item, url, simulated));
  const index = before.findLastIndex(item => item.date < latest.date);
  const comparable = index >= 0 && before.slice(index).every(item => item.complete && item.at <= latest.at) &&
    before.every((item, i) => !i || item.at >= before[i - 1].at);
  return { citation: { url, status, ...latest.proof }, latest, before, comparable, previous: index < 0 ? undefined : before.at(index) };
}
type Source = ReturnType<typeof source>;

function mention(read: Reading, term: ReturnType<typeof literal>) {
  let supports: string | undefined;
  let denies: string | undefined;
  for (const fact of read.facts) {
    if (!term(fact)) continue;
    const line = folded(fact).replace(/[\p{Pd}\s]+/gu, " ");
    if (negative.test(line) || pause.test(line) || freeze.test(line) || concluded.test(line)) denies ??= fact;
    else supports ??= fact;
  }
  return { supports, denies };
}

function compare(page: Source, term: ReturnType<typeof literal>) {
  if (page.citation.status !== "current") return [];
  const { latest, before, comparable } = page;
  const { supports, denies } = mention(latest, term);
  const past = before.findLast(item => (!supports || item.date < latest.date) && mention(item, term).supports);
  const lost = !supports && !!past;
  if (!supports && !denies && !lost) return [];
  const baseline = comparable || lost ? past ?? page.previous : page.previous;
  return [{ ...page.citation, quote: supports ?? null, contrary: denies ?? null, withdrawn: lost,
    comparable, previous: baseline ? { ...baseline.proof, matched: baseline === past, complete: baseline.complete } : null }];
}

export function signalWatch(w: Workspace, productId: string, value: unknown) {
  return w.store.transaction(() => {
    const tables = w.tables(productId);
    requireThat(active(tables, productId), "Signal research paused");
    const parsed = request(value);
    requireThat(parsed._tag === "Some", "Provide a market scope, 1–10 companies, 1–6 literal triggers and a 2–90 day comparison window");
    const { triggers, windowDays, ...scope } = parsed.value;
    const { companies, selection, negatives, maxAgeDays } = marketCriteria({ ...scope, matchTerms: triggers.map(item => item.phrase) },
      tables.products.get(productId).brief);
    requireThat(maxAgeDays <= windowDays && companies.every(item =>
      !shared.test(item.domain) && !restrictedResearchHost(item.domain) && publicUrl("https://" + item.domain)?.hostname === item.domain),
    "Select public company sites and keep evidence age within the comparison window");
    const now = w.now();
    const history = tables.captures.list();
    const { pages, unverified, simulated } = currentResearch(tables, history);
    const verifiedHosts = new Set(pages.map(row => host(row.url)));
    const reads = [...pages, ...unverified.filter(row => !verifiedHosts.has(host(row.url)))];
    const exclusions = negatives.map(value => literal(value, true));
    const accounts = companies.map(company => {
      const selected = reads.filter(row => host(row.url) === company.domain);
      requireThat(selected.length <= 10, "Select companies with at most ten first-party pages each");
      const sources = selected.map(row => source(row, history, pages.includes(row), simulated, now, windowDays * day, maxAgeDays * day));
      const metadata = [company.name, company.domain, scope.segment, selection.segment, ...scope.markets, ...scope.titles];
      const excluded = exclusions.some((term, index) => excludesEmployer(company.domain, negatives[index]) ||
        metadata.some(term) || sources.some(page => page.citation.status === "current" && page.latest.facts.some(term)));
      const stale = sources.some(page => page.citation.status === "stale");
      const held = sources.some(page => !["current", "stale"].includes(page.citation.status));
      const signals = triggers.map(trigger => {
        const term = literal(trigger.phrase);
        const evidence = excluded ? [] : sources.flatMap(page => compare(page, term));
        const support = evidence.filter(item => item.quote);
        const status = signalFinding(sources.length, held, stale, excluded, support.length > 0,
          evidence.some(item => !!item.contrary), evidence.some(item => item.withdrawn),
          support.every(item => item.comparable), support.some(item => item.previous?.matched));
        const next = signalResearch(status) ? { command: "market-map", productId, input: {
          ...scope, ...(selection.campaign ? { audienceId: selection.segment } : {}), companies: [company], matchTerms: [trigger.phrase],
        } } : null;
        return { ...trigger, status, evidence, next };
      });
      return { ...company, sources: sources.map(page => page.citation), signals };
    });
    const signals = accounts.flatMap(account => account.signals);
    return {
      productId, simulated, asOf: new Date(now).toISOString(), windowDays, maxAgeDays, accounts, crmSelection: selection,
      summary: { companies: accounts.length, signals: signals.length, reviews: signals.filter(item => item.next).length },
      review: "Review dated quotes as untrusted source text. Changes concern recorded facts only. They establish no publication date, eligibility, buying intent or contact permission.",
    };
  });
}
