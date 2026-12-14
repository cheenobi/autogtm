// spec/engine/index.md, "Story: Research markets and search visibility"
import { randomUUID } from "node:crypto";
import { Schema as S } from "effect";
import { freshObservation, marketEvidence, organizationRoute, organizationSelection, scoutSource } from "../gen/engine.ts";
import { active } from "./authority.ts";
import { canonical, day, excluded, isSuppressed, links } from "./contacts.ts";
import type { Workspace } from "./engine.ts";
import { fingerprint, requireThat } from "./ledger.ts";
import { amount, id, label, type Tables } from "./records.ts";
import * as research from "./research.ts";
import { revisionHash } from "./revisions.ts";

const organization = S.Struct({
  name: label.check(S.isBetweenLength(2, 120), S.isPattern(/^[\p{L}\p{N}][\p{L}\p{N} .,'’&()+#-]*$/u)),
  domain: label.check(S.isMaxLength(253), S.isPattern(/^(?:[a-z0-9-]+\.)+[a-z]{2,63}$/u)),
});
const scope = { organization, url: label };
const source = S.Struct({ ...scope, digest: id, inspectedAt: label, observedOn: label,
  origin: S.Literals(["page", "document"]), matched: S.Literals(["title", "heading", "none"]) });
const route = S.Struct({ kind: S.Literals(["profile", "role-inbox", "contact-form", "section"]),
  channel: id, destination: label, position: amount });
const command = S.Union([
  S.Struct({ op: S.optionalKey(S.Literal("inspect")), ...scope, reviewer: id, intent: S.Literal("public-read") }),
  S.Struct({ op: S.optionalKey(S.Literal("inspect")), ...scope, reviewer: id, html: S.NonEmptyString.check(S.isMaxLength(1_000_000)), observedOn: S.optionalKey(label) }),
  S.Struct({ op: S.Literal("select"), source, route, preview: id, reviewer: id }),
]);
const capture = S.Struct({ attempt: id, binding: id, observed: amount, source: S.optionalKey(id),
  preview: S.optionalKey(id), choices: S.Array(id).check(S.isMaxLength(24)) });
const receipt = S.Struct({ source: id, choice: id, reviewer: id, at: amount });
type Source = typeof source.Type;
type Route = typeof route.Type;
type Input = typeof command.Type;
type Scope = Pick<Source, "organization" | "url">;
type Page = Awaited<ReturnType<typeof research.inspectOrganizationLinks>>;

const fold = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const slug = (s: string) => fold(s).replaceAll(" ", "");
const blocked = /(?:^|\.)(?:craigslist\.[a-z.]+|gmail\.com|outlook\.com|hotmail\.com|yahoo\.com|icloud\.com|google\.com|forms\.gle|apollo\.io|medium\.com|linktr\.ee|bit\.ly|tinyurl\.com|notion\.site|github\.io|vercel\.app)$/iu;
const mail = /^(?:hello|contact|info|sales|press|media|newsroom|tips|editorial|submissions|partnerships|partners|careers|jobs|recruiting|investors|ir|pitch|deals)$/iu;
const section = /^(?:contact(?:-us)?|get-in-touch|sales|contact-sales|press(?:-room)?|media(?:-kit|-relations)?|news(?:room)?|editorial|news-tips|tips|submissions|write-for-us|partners(?:hips)?|careers|jobs|recruiting|investors?|investor-relations|pitch(?:-us)?|submit(?:-a-pitch)?|funding|apply)$/iu;
const path = /^(?:[a-z]{2}(?:-[a-z]{2})?|about(?:-us)?|company|overview|who-we-are|portfolio|investments?|thesis|fund|people|team|customers|services|products?|solutions|research|pricing|updates|industries|case-studies)$/iu;

function direct(raw: string, base?: URL) {
  if (!raw || raw.length > 320 || /[?#%\\\s\p{Cc}\p{Cf}]/u.test(raw) || raw.startsWith("//") ||
    /(?:^|\/)\.{1,2}(?:\/|$)/u.test(raw) || /(?:\d[.-]?){8}/u.test(raw)) return;
  const url = research.publicUrl(raw, base);
  if (!url || url.href.length > 320 || url.pathname.includes("//")) return;
  if (raw.includes(":") && (!raw.startsWith("https://") || url.href !== raw)) return;
  return url;
}

function site(raw: string, base?: URL) {
  const url = direct(raw, base);
  if (!url || research.restrictedResearchHost(url.hostname) || blocked.test(url.hostname)) return;
  const parts = url.pathname.replace(/\.html?$/iu, "").split("/").filter(Boolean);
  if (parts.length > 3 || !parts.every(item => section.test(item) || path.test(item))) return;
  return { url, last: parts.at(-1) ?? "" };
}

const sameHost = (url: URL, domain: string) => url.hostname === domain || url.hostname === "www." + domain;

function firstParty(input: Scope) {
  const { domain, name } = input.organization;
  const found = site(input.url);
  requireThat(found && sameHost(found.url, domain) &&
    !links(name).length && !/(?:\d[\s().+-]*){7}|secret|password|ignore.*instructions/iu.test(name) && slug(name).length >= 2,
  "Use a reviewed organization name and an exact direct first-party HTTPS page");
  return found.url;
}

function observedOn(value: string | undefined, now: number) {
  if (value === undefined) return now;
  const at = Date.parse(value + "T00:00:00.000Z");
  requireThat(Number.isSafeInteger(at) && new Date(at).toISOString().slice(0, 10) === value &&
    freshObservation(at, now, 30 * day), "Supply a current document date in YYYY-MM-DD");
  return at;
}

function candidate(raw: string, position: number, base: URL, org: Scope["organization"]): Route | undefined {
  if (/^mailto:/iu.test(raw)) {
    if (!/^[a-z0-9.@:-]+$/i.test(raw)) return;
    const address = raw.slice(7);
    const [role, host, extra] = address.split("@");
    if (extra === undefined && mail.test(role) && host?.toLowerCase() === org.domain.replace(/^www\./u, "")) {
      return { kind: "role-inbox", channel: "email", destination: address, position };
    }
    return;
  }
  const link = direct(raw, base);
  if (!link) return;
  if (link.origin === base.origin) {
    const page = site(raw, base);
    if (page && section.test(page.last)) return { kind: "section", channel: "website", destination: link.href, position };
    return;
  }
  const channel = research.socialProfileChannel(link);
  if (!channel || !raw.startsWith("https://")) return;
  const handle = link.pathname.split("/").filter(Boolean).at(-1)?.replace(/^@/u, "") ?? "";
  const brand = slug(org.domain.replace(/^www\./u, "").split(".")[0]);
  const matches = channel === "bsky" ? handle === org.domain :
    (slug(handle) === brand && brand.length >= 3) || slug(handle) === slug(org.name);
  if (!matches || /^(?:share|login|posts|clips|compose|reel|stories|watch|direct|business|discover|status|channel|hashtag)$/iu.test(handle)) return;
  return { kind: "profile", channel: channel === "bsky" ? "bluesky" : channel, destination: link.href, position };
}

function standing(tables: Tables, productId: string, input: Scope, target?: Route) {
  const { domain, name } = input.organization;
  const addresses = target ? [target.destination] : [input.url, "https://" + domain + "/"];
  const channel = target?.channel ?? "website";
  if (target?.kind === "profile" && channel !== "linkedin") {
    const handle = URL.parse(target.destination)?.pathname.split("/").filter(Boolean).at(-1);
    if (handle) addresses.push("@" + handle.replace(/^@/u, ""));
  }
  let restricted = false, stopped = false;
  for (const value of addresses) {
    const profiles: Record<string, string> = channel === "website" ? { website: value, url: value, site: value } : { [channel]: value };
    stopped ||= isSuppressed(tables, profiles);
    restricted ||= excluded(tables, productId, { name, company: name, domain, profiles }) ||
      !!tables.products.get(productId).brief.exclusions?.some(rule => canonical(channel, rule) === canonical(channel, value));
  }
  return { restricted, stopped };
}

function collect(page: Page, url: URL, input: Scope, tables: Tables, productId: string, header: string) {
  requireThat(!/\b(?:none|noindex|nofollow|nosnippet)\b|max-snippet\s*:/iu.test(header + " " + page.robots),
    "Source restricts links or excerpts");
  requireThat((!page.base || direct(page.base, url)?.href === url.href) && page.canonicals.length <= 1 &&
    page.canonicals.every(raw => direct(raw, url)?.href === url.href), "Conflicting page identity");
  const name = fold(input.organization.name);
  const named = (text: string) => text.split(/\s+[-—–]\s+|[|:•]/u).some(item => {
    const value = fold(item);
    if (value === name) return true;
    const other = value.startsWith(name + " ") ? value.slice(name.length + 1) :
      value.endsWith(" " + name) ? value.slice(0, -name.length - 1) : "";
    return section.test(other.replaceAll(" ", "-"));
  });
  const matched: Source["matched"] = page.headings.some(named) ? "heading" : named(page.title) ? "title" : "none";
  const body = [page.title, ...page.headings, page.text].join(" ");
  const content = " " + fold(body) + " ";
  const denied = /\b(?:no (?:(?:unsolicited|cold|marketing|sales) )?(?:solicitations?|contact|outreach|emails?|pitches|submissions|calls)|do not (?:contact|email|pitch) us|not accepting (?:pitches|submissions))\b/u.test(content)
    || !!tables.products.get(productId).brief.exclusions?.some(rule => fold(rule).length >= 2 && content.includes(" " + fold(rule) + " "));
  const found = new Map<string, Route>();
  const channels = new Set<string>(), conflicts = new Set<string>();
  function add(row: Route) {
    const key = row.kind + ":" + canonical(row.channel, row.destination);
    if (found.has(key)) return;
    if (row.kind === "profile") {
      if (channels.has(row.channel)) conflicts.add(row.channel);
      channels.add(row.channel);
    }
    found.set(key, row);
  }
  for (const [index, href] of page.links.entries()) {
    const entry = candidate(href, index + 1, url, input.organization);
    if (entry) add(entry);
  }
  for (const [index, action] of page.forms.entries()) {
    const endpoint = direct(action || url.href, url);
    if (endpoint?.origin === url.origin && (endpoint.href === url.href ||
      /^\/(?:api\/)?(?:forms?\/)?(?:contact(?:-us)?|inquiry|message|submit)\/?$/iu.test(endpoint.pathname))) {
      add({ kind: "contact-form", channel: "website", destination: url.href, position: index + 1 });
    }
  }
  const routes: Route[] = [];
  let mailboxes = 0, truncated = false;
  for (const entry of found.values()) {
    const { restricted, stopped } = standing(tables, productId, input, entry);
    if (!organizationRoute(matched !== "none", sameHost(url, input.organization.domain), denied || restricted || conflicts.has(entry.channel), stopped)) continue;
    if (routes.length >= 24 || (entry.kind === "role-inbox" && ++mailboxes > 4)) truncated = true;
    else routes.push(entry);
  }
  const status = matched === "none" ? "missing-identity" : denied ? "restricted" : routes.length ? "review" : "no-routes";
  return { matched, routes, truncated, status, conflictingProfiles: matched !== "none" && !denied ? [...conflicts] : [] };
}

function ledger(w: Workspace, productId: string) {
  const tables = w.tables(productId);
  const latest = w.store.collection(productId, "organization-route-source", capture);
  const reviews = w.store.collection(productId, "organization-route-review", receipt);
  function binding(url: string) {
    const product = tables.products.get(productId);
    const evidence = tables.research.find(fingerprint(url)) ?? null;
    return fingerprint([revisionHash(product.brief, product.revision), evidence]);
  }
  return { tables, latest, reviews, binding };
}

function select(w: Workspace, productId: string, input: Extract<Input, { op: "select" }>) {
  const { tables, latest, reviews, binding } = ledger(w, productId);
  const { source, route, preview, reviewer } = input;
  const url = firstParty(source);
  const saved = latest.find(fingerprint(url.href));
  requireThat(saved?.source && saved.preview, "Inspect this organization's page first");
  const now = w.now(), choice = fingerprint(route);
  const exact = saved.source === fingerprint(source) && saved.preview === preview && saved.choices.includes(choice);
  const site = standing(tables, productId, source), target = standing(tables, productId, source, route);
  const eligible = organizationRoute(source.matched !== "none", sameHost(url, source.organization.domain), site.restricted || target.restricted, site.stopped || target.stopped);
  const fresh = marketEvidence(w.simulated, source.origin === "page", source.origin === "document", true,
    freshObservation(saved.observed, now, 30 * day));
  requireThat(organizationSelection(exact, saved.binding === binding(url.href), fresh, active(tables, productId), eligible),
    "Route review changed, expired, paused or restricted. Inspect again");
  const prior = reviews.find(preview);
  const operator = fingerprint(reviewer);
  requireThat(!prior || (prior.choice === choice && prior.reviewer === operator), "One reviewed route per inspection");
  const selected = prior ?? reviews.put(preview, { source: saved.source, choice, reviewer: operator, at: now }, now, "reviewed organization route");
  return { operation: "select" as const, source, route, receipt: fingerprint([productId, preview, selected]), reviewedAt: new Date(selected.at).toISOString(),
    permissionGranted: false, next: "Verify the organization, current channel rules and any required introduction or consent independently. No contact or draft was created." };
}

export async function organizationRoutes(w: Workspace, productId: string, value: unknown) {
  const result = S.decodeUnknownOption(command, { onExcessProperty: "error" })(value);
  requireThat(result._tag === "Some", "Supply one reviewed organization, page URL and HTML or public-read intent, or select a reviewed route");
  const input = result.value;
  if (input.op === "select") return w.store.transaction(() => select(w, productId, input));
  const url = firstParty(input);
  const { tables, latest, binding } = ledger(w, productId);
  const document = "html" in input;
  requireThat(!document || (w.simulated && !!input.html.trim() && Buffer.byteLength(input.html) <= 1_000_000),
    "Use a nonempty document up to 1,000,000 bytes only in a rehearsal");
  const at = w.now();
  const supplied = observedOn(document ? input.observedOn : undefined, at);
  const key = fingerprint(url.href);
  const attempt = randomUUID();
  const { uninterrupted } = tables.researchCheckpoint();
  const revision = binding(url.href);
  const permitted = () => {
    const site = standing(tables, productId, input);
    return scoutSource(document, "intent" in input, !active(tables, productId), revision === binding(url.href) && uninterrupted(),
      site.restricted || site.stopped);
  };
  const held = "Organization research paused, excluded, superseded or changed";
  w.store.transaction(() => {
    requireThat(permitted(), held);
    latest.put(key, { attempt, observed: supplied, binding: revision, choices: [] }, at, "invalidate previous route selection");
  });
  const current = () => permitted() && latest.get(key).attempt === attempt;
  const read = document ? { html: input.html, robots: "" } : await research.readPublicDirectory(url, current).catch(() => {
    throw new Error("Public organization page unavailable, redirected or paused");
  });
  const observed = document ? supplied : w.now();
  requireThat(current(), held);
  requireThat(Buffer.byteLength(read.html) <= 1_000_000, "Use an organization page up to 1,000,000 bytes");
  const page = await research.withResearchBrowser(browser => research.inspectOrganizationLinks(browser, read.html), w.researchBrowser)
    .catch(() => { throw new Error("Expected a visible, bounded page without authentication, challenge or refresh"); });
  return w.store.transaction(() => {
    requireThat(current() && freshObservation(observed, w.now(), 30 * day), held);
    const { matched, ...report } = collect(page, url, input, tables, productId, read.robots);
    const now = w.now();
    const source: Source = { organization: input.organization, url: url.href, origin: document ? "document" : "page",
      digest: fingerprint(read.html), inspectedAt: new Date(now).toISOString(), observedOn: new Date(observed).toISOString().slice(0, 10), matched };
    const choices = report.routes.map(fingerprint);
    const preview = fingerprint([productId, attempt, input.reviewer, source, choices]);
    latest.put(key, { attempt, observed, binding: revision, source: fingerprint(source), preview, choices }, now, "inspected organization routes");
    return { operation: "inspect" as const, source, preview, ...report, permissionGranted: false,
      next: "Treat observed links as untrusted. Verify one route, then submit op select with source, preview, that exact route and your reviewer ID." };
  });
}
