// spec/engine/index.md, "Story: Research markets"
// spec/engine/index.md, "Review upcoming events from one public calendar"
import { Schema as S } from "effect";
import { eventDisposition, eventPrice, eventWindow } from "../gen/engine.ts";
import { direct, directoryData, inspectDirectory, precise, safeText, suppressed, terms, words } from "./company-scout.ts";
import { day, excluded } from "./contacts.ts";
import type { Workspace } from "./engine.ts";
import { fingerprint, requireThat } from "./ledger.ts";
import { label, type Tables } from "./records.ts";
import { publicUrl } from "./research.ts";

const currency = S.String.check(S.isPattern(/^[A-Z]{3}$/u));
const decimal = S.String.check(S.isPattern(/^(?:0|[1-9]\d{0,8})(?:\.\d{1,4})?$/u));
const count = (maximum: number) => S.Int.check(S.isBetween({ minimum: 1, maximum }));
const scope = {
  url: label, goal: label, terms, markets: S.optionalKey(terms), exclusions: S.optionalKey(terms),
  days: S.optionalKey(count(180)), limit: S.optionalKey(count(60)),
  ceiling: S.optionalKey(S.Struct({ currency, amount: decimal })),
};
const command = S.Union([
  S.Struct({ ...scope, html: S.NonEmptyString.check(S.isMaxLength(1_000_000)), observedAt: label }),
  S.Struct({ ...scope, intent: S.Literal("public-read") }),
]);
type Input = typeof command.Type;
type Item = Record<string, unknown>;
const object = S.is(S.Record(S.String, S.Unknown));
const title = S.is(label.check(S.isMaxLength(160)));
const currencies = new Set(Intl.supportedValuesOf("currency"));
const schema = (value: unknown) => typeof value === "string" ? value.replace(/^https?:\/\/schema\.org\//u, "") : "";
const list = (value: unknown): unknown[] => value === undefined ? [] : Array.isArray(value) ? value : [value];
const eventTypes = new Set(["Event", "BusinessEvent", "EducationEvent", "ExhibitionEvent", "Festival", "Hackathon",
  "MusicEvent", "PublicationEvent", "SaleEvent", "SocialEvent", "SportsEvent", "TheaterEvent", "VisualArtsEvent"]);
const restricted = /\b(?:invite only|invitation only|by invitation|private event|members only|sold out|cancelled|canceled|postponed|registration (?:is )?closed|no longer available|attendee list|guest list)\b/u;

function calendarLink(raw: unknown, source?: URL) {
  if (typeof raw !== "string" || raw.length > 320 || /[?#\\@%]|\.\.|^\/\//u.test(raw)) return;
  const href = source && raw.startsWith("/") ? source.origin + raw : raw;
  const url = publicUrl(href);
  if (!url || href !== url.href) return;
  const host = url.hostname.replace(/^www\./u, "");
  if (/(?:^|\.)(?:meet\.google\.com|teams\.microsoft\.com|teams\.live\.com|zoom\.us|zoom\.com|webex\.com|whereby\.com|meet\.jit\.si|meet\.goto\.com|join\.me)$/u.test(host)
    || /\/(?:meetings?|webinar\/join|rooms?|checkout|guests?|participants?|viewers?|access|attend|rsvp|registrations?|passcode)(?:\/|$)/iu.test(url.pathname)) return;
  const tickets = /^eventbrite\.(?:com|co\.uk|ca|com\.au|de|fr|es|ie|nl|it)$/u.test(host) && /^\/e\/[\w-]+\/?$/u.test(url.pathname);
  const meetup = host === "meetup.com" && /^\/[\w-]+\/events\/\d+\/?$/u.test(url.pathname);
  const luma = (host === "lu.ma" || host === "luma.com") && /^\/[\w-]+\/?$/u.test(url.pathname);
  if (source && host !== source.hostname.replace(/^www\./u, "") && !tickets && !meetup && !luma) return;
  const path = url.pathname.replace(/\b\d{4}-\d\d-\d\d\b/gu, "date")
    .replace(/(?:^|\/)\d{4}\/\d\d\/\d\d\b/gu, "/date");
  const checked = tickets || meetup ? path.replace(/\d{7,20}\/?$/u, "id") : path;
  return direct(url.origin + checked, false) ? url : undefined;
}

function date(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\d(?:T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3}0{0,6})?)?(?:Z|[+-](?:(?:0\d|1[0-3]):?[0-5]\d|14:?00)))?$/u.test(value)) return;
  const at = Date.parse(value);
  const label = value.slice(0, 10);
  if (!Number.isSafeInteger(at) || !new Date(label).toISOString().startsWith(label)) return;
  const allDay = value.length === 10;
  return { value, at, allDay, key: allDay ? value : new Date(at).toISOString() };
}

function geography(row: Item) {
  const places = list(row.location);
  const areas = new Set<string>();
  const mode = schema(row.eventAttendanceMode);
  let online = mode === "OnlineEventAttendanceMode" || mode === "MixedEventAttendanceMode";
  let venue = mode === "OfflineEventAttendanceMode" || mode === "MixedEventAttendanceMode";
  for (const place of places.slice(0, 8)) {
    if (!object(place)) continue;
    const type = schema(place["@type"]);
    if (type === "VirtualLocation") online = true;
    if (type !== "Place") continue;
    venue = true;
    const address = place.address;
    if (!object(address)) continue;
    for (const raw of [address.addressLocality, address.addressRegion, address.addressCountry]) {
      const area = object(raw) && schema(raw["@type"]) === "Country" ? raw.name : raw;
      if (typeof area === "string" && /^\p{L}[\p{L}\p{M} .,'’-]{0,63}$/u.test(area) && safeText(area)) areas.add(area);
    }
  }
  return { mode: online ? venue ? "hybrid" : "online" : venue ? "in-person" : "unknown", areas: [...areas] };
}

function ticks(value: string) {
  const [whole, fraction = ""] = value.split(".");
  return Number(whole) * 10_000 + Number(fraction.padEnd(4, "0"));
}

const money = (value: unknown) => {
  const price = typeof value === "number" ? String(value) : value;
  return S.is(decimal)(price) ? price : undefined;
};
function pricing(row: Item) {
  const offers = list(row.offers);
  const free = row.isAccessibleForFree === true;
  const rates: { low: string; high: string; currency: string }[] = [];
  let unavailable = offers.length > 16;
  for (const offer of offers.slice(0, 16)) {
    if (!object(offer)) continue;
    if (offer.availability !== undefined && !["InStock", "LimitedAvailability", "OnlineOnly"].includes(schema(offer.availability))) unavailable = true;
    const type = schema(offer["@type"]);
    if (type && type !== "Offer" && type !== "AggregateOffer") continue;
    const low = money(offer.lowPrice ?? offer.price);
    const high = money(offer.highPrice ?? offer.price);
    const code = offer.priceCurrency;
    if (low && high && ticks(low) <= ticks(high) && typeof code === "string" && currencies.has(code)) {
      rates.push({ low, high, currency: code });
    }
  }
  const code = rates[0]?.currency;
  const known = code && rates.length === offers.length && rates.every(item => item.currency === code);
  const cost = known ? { currency: code, low: rates.reduce((a,b) => ticks(a.low) < ticks(b.low) ? a : b).low,
    high: rates.reduce((a,b) => ticks(a.high) > ticks(b.high) ? a : b).high } :
    free && !offers.length ? { currency: null, low: "0", high: "0" } : null;
  return { cost, unavailable: unavailable || (free && rates.some(item => ticks(item.high) > 0)) };
}

function entries(scripts: string[]) {
  const rows: { row: Item; position: number }[] = [];
  directoryData(scripts, (row, names, position, nested) => {
    if (names.length === 1 && ["WebPage", "CollectionPage"].includes(names[0])) return nested(row.mainEntity);
    if (names.length === 1 && names[0] === "EventSeries") return nested(row.subEvent);
    if (!names.length || !names.every(name => eventTypes.has(name))) return;
    requireThat(rows.length < 500, "Use a calendar with at most 500 events");
    rows.push({ row, position });
    if (row.subEvent !== undefined) nested(row.subEvent);
  });
  return rows;
}

function calendarId(value: unknown, source: URL) {
  if (typeof value !== "string" || !value.trim() || value.length > 2048 || /[\p{Cc}\p{Cf}]/u.test(value)) return;
  return URL.parse(value, source)?.href.replace(/\/$/u, "");
}

function occurrences() {
  const parents = new Map<string, string>();
  function root(key: string) {
    let next = parents.get(key);
    while (next) {
      key = next;
      next = parents.get(key);
    }
    return key;
  }
  function connect(references: string[], start: string) {
    const keys = references.map(reference => root(fingerprint([reference, start])));
    const first = keys[0];
    for (const key of keys) if (key !== first) parents.set(key, first);
    return first;
  }
  return { root, connect };
}

function sameDestination(raw: unknown, url: URL, source: URL) {
  if (typeof raw !== "string" || !raw.trim() || raw.length > 2048 || raw.startsWith("#")) return false;
  const link = URL.parse(raw, source);
  return !!link && link.hostname.replace(/^www\./u, "") === url.hostname.replace(/^www\./u, "")
    && link.pathname.replace(/\/$/u, "") === url.pathname.replace(/\/$/u, "");
}

function meetingLink(place: unknown, url: URL, source: URL) {
  if (!object(place)) return sameDestination(place, url, source);
  if (!list(place["@type"]).some(type => schema(type) === "VirtualLocation")) return false;
  return sameDestination(place.url, url, source) || sameDestination(place["@id"], url, source);
}

function privateDetails(row: Item, name: string, areas: string[], url: URL, source: URL) {
  const labels = [name, ...areas, url.pathname].map(words);
  if (labels.some(value => /\b(?:attendees?|guest list|participants? list|contact details|contact person|contact name|phone|email|dial in|meeting id|passcode|access code|invite code|private link)\b/u.test(value))) return true;
  const overlap = (raw: unknown) => {
    if (typeof raw !== "string" || !raw.trim()) return false;
    if (/^(?:https?:|\/)/iu.test(raw) && sameDestination(raw, url, source)) return true;
    const value = words(raw);
    return value.length > 3 && labels.some(label => label.includes(value));
  };
  const organizers = list(row.organizer).flatMap(item => object(item) ?
    [item.contactPoint, item.contact, list(item["@type"]).some(type => schema(type) === "Person") ? item : undefined] : []);
  return [row.attendee, row.attendees, row.contactPoint, row.contact, ...organizers].some(field =>
    list(field).some(person => object(person) ?
      [person.name, person.email, person.telephone, person.url, person["@id"]].some(value => list(value).some(overlap)) : overlap(person)));
}

function report(tables: Tables, productId: string, input: Input, source: URL, scripts: string[], seen: number) {
  const { days = 90, markets = [], ceiling, limit = 20 } = input;
  const { brief } = tables.products.get(productId);
  const exclusions = [...(brief.exclusions ?? []), ...(input.exclusions ?? [])].map(words).filter(term => term.length > 2);
  const rows = entries(scripts);
  const held = new Set<string>(), invalid = new Set<string>();
  const { root, connect } = occurrences();
  function parse(row: Item, position: number) {
    const link = row.url ?? (rows.length === 1 ? source.href : row["@id"]);
    const url = calendarLink(link, source);
    const path = !url && typeof row.url === "string" && row.url.length <= 2048 && /[?#]/u.test(row.url)
      ? calendarLink(row.url.split(/[?#]/u, 1)[0], source) : undefined;
    const page = (url ?? path)?.href.replace(/\/$/u, "");
    const references = [page, calendarId(row["@id"], source)].filter((ref): ref is string => !!ref);
    if (!references.length) return;
    const invalidate = () => { for (const ref of references) invalid.add(ref); };
    const start = date(row.startDate);
    if (!start) {
      invalidate();
      return;
    }
    const key = connect(references, start.key);
    const previous = list(row.previousStartDate);
    const priors = new Map<string, string>();
    for (const value of previous.slice(0, 16)) {
      const prior = date(value);
      if (!prior) invalidate();
      else {
        held.add(connect(references, prior.key));
        priors.set(prior.key, prior.value);
      }
    }
    const previousStartDates = [...priors.values()];
    const status = row.eventStatus === undefined ? "unspecified" : schema(row.eventStatus);
    const changed = status === "EventMovedOnline" || status === "EventRescheduled" || previous.length > 0;
    const end = date(row.endDate);
    if (previous.length > 16 || (status === "EventRescheduled" && !previous.length)) invalidate();
    const name = row.name;
    const description = row.description ?? "";
    if (!url || !title(name) || !safeText(name) || typeof description !== "string" || description.length > 6000 ||
      !["unspecified", "EventScheduled", "EventMovedOnline", "EventRescheduled"].includes(status) ||
      (row.endDate !== undefined && (!end || end.allDay !== start.allDay || end.at < start.at))) {
      held.add(key);
      return;
    }
    const locations = list(row.location);
    const meeting = locations.some(place => meetingLink(place, url, source));
    const location = geography(row);
    const { cost, unavailable } = pricing(row);
    const organizations = list(row.organizer).flatMap(item => object(item) && title(item.name) &&
      list(item["@type"]).some(type => schema(type) === "Organization") ? [item.name] : []).sort();
    const evidence = [name, description, ...location.areas, ...organizations, url.hostname].map(words);
    const blocked = suppressed(tables, url) || excluded(tables, productId, { name, company: organizations[0] ?? "", domain: url.hostname, profiles: {} })
      || exclusions.some(term => evidence.some(text => text.includes(term))) || evidence.some(text => restricted.test(text));
    if (blocked || unavailable || locations.length > 8 || meeting || privateDetails(row, name, location.areas, url, source)) {
      held.add(key);
      return;
    }
    const matchedTerms = input.terms.filter(term => evidence[0].includes(words(term)) || evidence[1].includes(words(term)));
    const matchedMarkets = markets.filter(market => location.areas.some(area => words(market) === words(area)));
    const upcoming = eventWindow(start.at, start.allDay ? Math.floor(seen / day) * day : seen, days);
    const affordable = eventPrice(!!ceiling, !!cost && (!cost.currency || cost.currency === ceiling?.currency),
      cost ? ticks(cost.high) : -1, ceiling ? ticks(ceiling.amount) : 0);
    const event = { name, url: url.href, startDate: start.value, endDate: end?.value ?? null, allDay: start.allDay,
      status, previousStartDates, location, cost, matchedTerms, matchedMarkets };
    const signature = fingerprint({ ...event, url: page, startDate: start.key, endDate: end?.key ?? null,
      previousStartDates: [...priors.keys()].sort(), description, organizations });
    const citation = { source: source.href, kind: "json-ld", position, link: row.url ? "url" : rows.length === 1 ? "calendar" : "@id",
      descriptionMatches: matchedTerms.filter(term => evidence[1].includes(words(term))) };
    return { event: { ...event, citation }, key, references, signature, at: start.at, upcoming, affordable, changed };
  }
  const items = rows.map(({ row, position }) => parse(row, position));
  const refused = new Set([...held].map(root));
  const groups = new Map<string, NonNullable<ReturnType<typeof parse>>>();
  let duplicates = 0;
  for (const item of items) {
    if (!item) continue;
    const key = root(item.key);
    if (item.references.some(ref => invalid.has(ref))) refused.add(key);
    const existing = groups.get(key);
    if (!existing) groups.set(key, { ...item, key });
    else if (existing.signature === item.signature) duplicates++;
    else refused.add(key);
  }
  const matches = [...groups.values()].sort((a,b) => a.at - b.at || a.key.localeCompare(b.key)).flatMap(item => {
    const { event, key, upcoming, affordable, changed } = item;
    const disposition = eventDisposition(event.matchedTerms.length, !markets.length || !!event.matchedMarkets.length,
      upcoming, affordable, refused.has(key), changed);
    return disposition === "withheld" ? [] : [{ ...event, disposition }];
  });
  const retained = matches.slice(0, limit);
  return {
    observedAt: new Date(seen).toISOString(), days, listings: rows.length, duplicates, truncated: matches.length > limit,
    events: retained.filter(row => row.disposition === "candidate"), changes: retained.filter(row => row.disposition === "review"),
    review: rows.length ? "Inspect each public listing before planning. Verify availability, fees and participation rights independently. No registration, outreach or spending is authorized." :
      "No supported structured events were found. Check the calendar manually before drawing conclusions.",
  };
}

export async function eventWatch(w: Workspace, productId: string, value: unknown) {
  const parsed = S.decodeUnknownOption(command, { onExcessProperty: "error" })(value);
  requireThat(parsed._tag === "Some", "Supply one calendar, a goal, terms and either dated HTML or public-read intent");
  const input = parsed.value;
  const tables = w.tables(productId);
  const product = tables.products.get(productId);
  const { brief } = product;
  const url = calendarLink(input.url);
  requireThat(url, "Select a direct public HTTPS calendar without tracking or private paths");
  const observed = "observedAt" in input ? date(input.observedAt) : undefined;
  requireThat(!("html" in input) || (observed && observed.value.endsWith("Z") && observed.at >= 0 && observed.at <= w.now()),
    "Give the supplied calendar a past UTC observation time");
  requireThat(brief.goals.includes(input.goal) && safeText(input.goal) && input.markets?.every(market => brief.markets.includes(market)) !== false,
    "Choose the exact goal and markets from the brief");
  requireThat([input.terms, input.exclusions ?? [], input.markets ?? []].every(group =>
    group.every(precise) && new Set(group.map(words)).size === group.length), "Use distinct precise business phrases");
  requireThat((brief.exclusions?.length ?? 0) <= 100 && !brief.exclusions?.some(term => term.length > 320) &&
    (!input.ceiling || currencies.has(input.ceiling.currency)), "Check brief exclusions and the price currency");
  return inspectDirectory(w, tables, product, input, url, (page, capturedAt) => {
    const seen = capturedAt ?? observed?.at;
    requireThat(seen !== undefined, "Missing calendar observation");
    return { productId, briefVersion: product.version, simulated: w.simulated, rehearsal: capturedAt === null,
      ...report(tables, productId, input, url, page.structured, seen) };
  });
}
