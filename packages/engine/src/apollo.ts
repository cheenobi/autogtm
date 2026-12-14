// spec/engine/index.md, "Story: Enrich a selected professional through Apollo"
import { request as httpRequest, type IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import { Schema as S } from "effect";

export type ApolloCandidate = {
  id: string;
  name: string;
  company: string;
  title: string;
  domain: string;
  linkedin?: string;
  email?: string;
  verified: boolean;
};

type Transport = { origin: string };
const searchPath = "/api/v1/mixed_people/api_search";
const matchPath = "/api/v1/people/match";
const personIdSchema = S.String.check(S.isPattern(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$/));
const domainPattern = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
const domainSchema = S.String.check(S.isMaxLength(253), S.isPattern(domainPattern));
const term = S.NonEmptyString.check(S.isTrimmed(), S.isMaxLength(200), S.isPattern(/^[^@\p{Cc}\p{Cf}]+$/u));
const terms = S.Array(term).check(S.isMinLength(1), S.isMaxLength(99));
const seniority = S.Literals(["owner", "founder", "c_suite", "partner", "vp", "head", "director", "manager", "senior", "entry", "intern"]);
const filters = S.Struct({
  person_titles: S.optionalKey(terms),
  person_locations: S.optionalKey(terms),
  person_seniorities: S.optionalKey(S.Array(seniority).check(S.isMinLength(1), S.isMaxLength(11))),
  organization_locations: S.optionalKey(terms),
  q_organization_domains_list: S.optionalKey(S.Array(domainSchema).check(S.isMinLength(1), S.isMaxLength(100))),
  q_keywords: S.optionalKey(term),
  page: S.optionalKey(S.Int.check(S.isBetween({ minimum: 1, maximum: 500 }))),
  per_page: S.optionalKey(S.Int.check(S.isBetween({ minimum: 1, maximum: 100 }))),
});

const arrays = ["person_titles", "person_locations", "person_seniorities", "organization_locations", "q_organization_domains_list"] as const;
const switches = ["reveal_personal_emails", "reveal_phone_number", "run_waterfall_email", "run_waterfall_phone"] as const;
const maxQueryBytes = 4096;
const invalid = () => new Error("Invalid Apollo search filters.");
const secret = /(?:^|[^a-z\d])(?:bearer\b|authorization\b|(?:api|private)[ _-]?key|(?:access|refresh)[ _-]?token|client[ _-]?secret|(?:password|secret|token)[:= _-]|sk[-_]|gh[pousr]_|github_pat_|xox[baprs]-|(?:AKIA|ASIA)[A-Z0-9]{16}|AIza[\w-]{20}|eyJ[\w-]{12})/iu;

export function validApolloId(value: unknown): value is string {
  return S.is(personIdSchema)(value) && !secret.test(value) && !/^(?:[0-9]-?){7,15}$/.test(value);
}

function safeTerm(value: string) {
  const normalized = value.normalize("NFKC");
  return !secret.test(normalized) && !/[@＝=\\?<>|\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\uFFFD]|%[a-f\d]{2}/iu.test(normalized) &&
    !/(?:\p{Nd}[ .()+-]*){7}|\b(?:\d{1,3}\.){3}\d{1,3}\b|(?:mailto|tel|https?|ftp):|\/\/|\bwww\.|[\p{L}\d-]+\.[\p{L}]{2,}(?=$|[^\p{L}])/iu.test(normalized);
}

export function apolloFilters(query: unknown) {
  if (!query || typeof query !== "object" || Array.isArray(query) ||
    (Object.getPrototypeOf(query) !== Object.prototype && Object.getPrototypeOf(query) !== null) ||
    Object.values(query).some(value => Array.isArray(value) && value.length > 100)) throw invalid();
  const decoded = S.decodeUnknownOption(filters, { onExcessProperty: "error" })(query);
  if (decoded._tag === "None") throw invalid();
  const { page = 1, per_page = 25, ...criteria } = decoded.value;
  if (!Object.keys(criteria).length) throw new Error("Apollo search requires a filter.");
  for (const key of arrays) {
    const values = criteria[key] ?? [];
    const distinct = new Set(values.map(value => value.normalize("NFKC").replace(/\s+/gu, " ").toLowerCase()));
    if (distinct.size !== values.length ||
      values.some(value => key === "q_organization_domains_list" ? secret.test(value) : !safeTerm(value))) throw invalid();
  }
  if (criteria.q_keywords && !safeTerm(criteria.q_keywords)) throw invalid();
  return { ...criteria, page, per_page };
}

function searchQuery(input: ReturnType<typeof apolloFilters>) {
  const params = new URLSearchParams();
  for (const key of arrays) for (const value of input[key] ?? []) params.append(key + "[]", value);
  if (input.q_keywords) params.set("q_keywords", input.q_keywords);
  params.set("page", String(input.page));
  params.set("per_page", String(input.per_page));
  return params;
}

function readSearch(params: URLSearchParams) {
  const values: Record<string, unknown> = {};
  let seen = 0;
  for (const key of arrays) {
    const items = params.getAll(key + "[]");
    if (items.length) values[key] = items;
    seen += items.length;
  }
  for (const key of ["q_keywords", "page", "per_page"]) {
    const item = params.get(key);
    if (item === null) continue;
    if (key !== "q_keywords" && !/^[1-9]\d{0,2}$/.test(item)) throw invalid();
    values[key] = key === "q_keywords" ? item : Number(item);
    seen++;
  }
  if (seen !== params.size) throw invalid();
  return apolloFilters(values);
}

function wireQuery(url: URL) {
  const raw = url.search.slice(1);
  return !url.hash && raw.length > 0 && Buffer.byteLength(raw) <= maxQueryBytes &&
    raw.split("&").every(pair => /^[a-z_]+(?:\[\]|%5b%5d)?=[^=]+$/i.test(pair) && !/%(?![a-f\d]{2})/i.test(pair));
}

function loopback(transport: Transport): string {
  const value = transport?.origin;
  const url = typeof value === "string" ? URL.parse(value) : null;
  if (!url || url.protocol !== "http:" || url.hostname !== "127.0.0.1" || Number(url.port) < 1024 ||
    (value !== url.origin && value !== url.origin + "/")) throw new Error("Expected an Apollo loopback origin with an explicit port.");
  return url.origin;
}

async function post(path: typeof searchPath | typeof matchPath, params: URLSearchParams, transport?: Transport): Promise<unknown> {
  const query = params.toString();
  if (Buffer.byteLength(query) > maxQueryBytes) throw invalid();
  const live = transport === undefined;
  const origin = live ? "https://api.apollo.io" : loopback(transport);
  const configured = process.env.APOLLO_API_KEY?.trim();
  const key = live ? configured : undefined;
  if (live && (!key || key.length > 8192 || !/^[!-~]+$/.test(key))) throw new Error("Apollo API key is missing or invalid.");
  if (configured && [...params.values()].some(value => value.includes(configured))) throw invalid();
  const target = origin + path + "?" + query;
  const signal = AbortSignal.timeout(live ? 15_000 : 2_000);
  const response = await new Promise<IncomingMessage>((resolve, reject) => {
    const options = { method: "POST", signal, agent: false, rejectUnauthorized: true };
    const req = live ? httpsRequest(target, options, resolve) : httpRequest(target, options, resolve);
    req.on("error", reject);
    req.setHeader("accept", "application/json");
    req.setHeader("cache-control", "no-cache");
    req.setHeader("content-type", "application/json");
    req.setHeader("content-length", "0");
    if (key) req.setHeader("x-api-key", key);
    req.end();
  }).catch(() => {
    throw new Error(signal.aborted ? "Apollo request timed out. Outcome uncertain." : "Apollo connection failed. Outcome uncertain.");
  });
  try {
    if (response.statusCode !== 200) throw new Error("Apollo request failed (HTTP " + String(response.statusCode) + ").");
    if (!/^application\/json(?:\s*;|$)/i.test(response.headers["content-type"] ?? "")) throw new Error("Expected Apollo JSON.");
    return await readJson(response).catch(() => {
      throw new Error(signal.aborted ? "Apollo request timed out. Outcome uncertain." : "Invalid or incomplete Apollo response.");
    });
  } finally {
    response.destroy();
  }
}

async function readJson(response: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of response) {
    if (!Buffer.isBuffer(chunk) || (size += chunk.length) > 2 * 1024 * 1024) throw new Error("Invalid Apollo body.");
    chunks.push(chunk);
  }
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)));
}

const field = S.optionalKey(S.NullOr(S.String.check(S.isMaxLength(2048))));
const flag = S.optionalKey(S.NullOr(S.Boolean));
const profile = S.Struct({
  id: personIdSchema, person_id: field, name: field, first_name: field, last_name: field, last_name_obfuscated: field,
  title: field, linkedin_url: field, organization: S.optionalKey(S.NullOr(S.Struct({
    name: field, primary_domain: field, free_domain: flag,
  }))),
});
const person = S.Struct({
  ...profile.fields,
  match_confidence: field, email: field, email_status: field, email_type: field, free_domain: flag,
  email_unsubscribed: flag, is_personal_email: flag, personal_emails: S.optionalKey(S.NullOr(S.Array(S.String))),
});
const envelope = {
  error: S.optionalKey(S.Null), errors: S.optionalKey(S.Null), error_details: S.optionalKey(S.Null),
  success: S.optionalKey(S.Literal(true)), ok: S.optionalKey(S.Literal(true)),
};
const searchResult = S.Struct({ ...envelope, people: S.Array(profile).check(S.isMaxLength(100)) });
const matchResult = S.Struct({ ...envelope, person: S.NullOr(person), match_confidence: field });

function label(value?: string | null): string {
  const text = value?.normalize("NFKC").trim() ?? "";
  return text.length > 320 || /[@\p{Cc}\p{Cf}]|%40|(?:\d[ .()-]*){8}/u.test(text) ? "" : text;
}

function candidate(row: typeof profile.Type): ApolloCandidate {
  if (!validApolloId(row.id)) throw new Error("Invalid Apollo person ID.");
  if (row.person_id != null && row.person_id !== row.id) throw new Error("Conflicting Apollo person IDs.");
  const name = label(row.name) || [label(row.first_name), label(row.last_name ?? row.last_name_obfuscated)].filter(Boolean).join(" ");
  const domain = row.organization?.primary_domain?.toLowerCase() ?? "";
  const slug = /^https?:\/\/(?:www\.)?linkedin\.com\/in\/([a-z0-9][a-z0-9_-]{0,99})\/?$/i.exec(row.linkedin_url ?? "")?.[1];
  return {
    id: row.id, name: label(name), company: label(row.organization?.name), title: label(row.title),
    domain: S.is(domainSchema)(domain) ? domain : "", verified: false,
    ...(slug ? { linkedin: "https://www.linkedin.com/in/" + slug } : {}),
  };
}

const consumer = /(?:^|\.)(?:(?:gmail|googlemail|yahoo|ymail|hotmail|outlook|live|msn|icloud|me|mac|aol|protonmail|gmx|mail|fastmail|qq|163|126|hey|yandex|tutanota)\.(?:com|net|org|de|fr|ru|co\.uk)|proton\.me|pm\.me|privaterelay\.appleid\.com)$/;
const shared = /^(?:abuse|admin|billing|careers|contact|hello|help|hr|info|jobs|legal|marketing|no[._-]?reply|office|postmaster|press|privacy|recruiting|sales|security|support|team|webmaster|email_not_unlocked|not_unlocked)(?:[+._-]|$)/;

function verifiedEmail(row: typeof person.Type, domain: string): string | undefined {
  if (row.email_status !== "verified" || !row.email || !domain || consumer.test(domain) ||
    row.free_domain || row.organization?.free_domain || row.email_unsubscribed || row.is_personal_email ||
    (row.email_type != null && !/^(?:work|business|professional)$/i.test(row.email_type))) return;
  const email = row.email.toLowerCase();
  const local = email.slice(0, email.indexOf("@"));
  if (email.length > 254 || local.length > 64 || !/[a-z]/.test(local) || !/^[a-z0-9_'-]+(?:\.[a-z0-9_'-]+)*$/.test(local) ||
    shared.test(local) || email !== local + "@" + domain || row.personal_emails?.some(item => item.trim().toLowerCase() === email)) return;
  return email;
}

export function decodeApolloSearch(payload: unknown, perPage: number): ApolloCandidate[] {
  const result = S.decodeUnknownOption(searchResult)(payload);
  if (result._tag === "None" || result.value.people.length > perPage) throw new Error("Invalid Apollo search response.");
  const rows = result.value.people.map(candidate);
  if (new Set(rows.map(row => row.id)).size !== rows.length) throw new Error("Duplicate Apollo person IDs.");
  return rows;
}

export function decodeApolloMatch(personId: string, payload: unknown): ApolloCandidate {
  const result = S.decodeUnknownOption(matchResult)(payload);
  if (result._tag === "None") throw new Error("Invalid Apollo match response.");
  const { person: row, match_confidence } = result.value;
  if (!row || row.id !== personId || [row.match_confidence, match_confidence].some(value => value != null && value !== "high")) {
    throw new Error("Apollo did not match the selected person.");
  }
  const selected = candidate(row);
  const email = selected.name && selected.company && (row.match_confidence ?? match_confidence) === "high"
    ? verifiedEmail(row, selected.domain) : undefined;
  return email ? { ...selected, email, verified: true } : selected;
}

export async function apolloSearch(query: unknown, transport?: Transport): Promise<ApolloCandidate[]> {
  const input = apolloFilters(query);
  return decodeApolloSearch(await post(searchPath, searchQuery(input), transport), input.per_page);
}

export async function apolloEnrich(personId: string, transport?: Transport): Promise<ApolloCandidate> {
  if (!validApolloId(personId)) throw new Error("Invalid Apollo person ID.");
  const params = new URLSearchParams({ id: personId });
  for (const name of switches) params.set(name, "false");
  return decodeApolloMatch(personId, await post(matchPath, params, transport));
}

const samples = [
  {
    id: "000000000000000000000001", first_name: "Avery", last_name: "Rowan", title: "Founder",
    seniority: "founder", location: "San Francisco", company: "Orbit Tools", domain: "orbit.example",
    headquarters: "San Francisco", email: "avery@orbit.example", email_status: "verified",
  },
  {
    id: "000000000000000000000002", first_name: "Sam", last_name: "Reed", title: "Head of Sales",
    seniority: "head", location: "New York", company: "Orbit Tools", domain: "orbit.example",
    headquarters: "San Francisco", email: "sam@orbit.example", email_status: null,
  },
  {
    id: "000000000000000000000003", first_name: "Devin", last_name: "Vale", title: "Marketing Director",
    seniority: "director", location: "New York", company: "Pine Labs", domain: "pine.example",
    headquarters: "Boston", email: "devin@pine.example", email_status: "unverified",
  },
] as const;

function searchSamples(query: ReturnType<typeof apolloFilters>) {
  const matches = (value: string, choices?: readonly string[]) =>
    !choices || choices.some(item => value.toLowerCase().includes(item.toLowerCase()));
  const rows = samples.filter(row =>
    matches(row.title, query.person_titles) && matches(row.location, query.person_locations) &&
    matches(row.headquarters, query.organization_locations) &&
    (!query.person_seniorities || query.person_seniorities.includes(row.seniority)) &&
    (!query.q_organization_domains_list || query.q_organization_domains_list.some(domain => domain.toLowerCase() === row.domain)) &&
    matches(row.company + " " + row.title, query.q_keywords ? [query.q_keywords] : undefined));
  const offset = (query.page - 1) * query.per_page;
  const people = rows.slice(offset, offset + query.per_page).map(row => ({
    id: row.id, first_name: row.first_name, last_name_obfuscated: row.last_name.slice(0, 1) + "***",
    title: row.title, has_email: true, organization: { name: row.company },
  }));
  return { total_entries: rows.length, people };
}

type Receipt = { request_id_str: string; id: string; credits: number };
type EmulatorState = { searches: number; matches: number; credits: number; receipts: Receipt[]; timeout: boolean };

export async function startApolloEmulator(port = 0): Promise<{ origin: string; close: () => Promise<void> }> {
  if (port !== 0 && (!Number.isSafeInteger(port) || port < 1024 || port > 65535)) throw new Error("Invalid Apollo emulator port.");
  const { createEmulatorServer, sendJson } = await import("vibestack/emulate");
  const server = await createEmulatorServer<EmulatorState>({
    options: { host: "127.0.0.1", port, maxBodyBytes: 256 * 1024, maxRequestLog: 1 },
    createInitial: () => ({ searches: 0, matches: 0, credits: 0, receipts: [], timeout: false }),
    onControl(req, res, ctx) {
      if (req.method !== "POST" || req.pathname !== "/__control/timeout" || req.headers.origin) return false;
      ctx.getState().timeout = true;
      sendJson(res, 200, { ok: true });
      return true;
    },
    onRequest(req, res, ctx) {
      ctx.requests.clear();
      if (req.method === "GET" && req.pathname === "/health") return sendJson(res, 200, { service: "apollo" });
      if (req.pathname !== searchPath && req.pathname !== matchPath) return sendJson(res, 404, { error: "Unknown route" });
      if (req.method !== "POST") return sendJson(res, 405, { error: "Expected POST" });
      if ("origin" in req.headers || "cookie" in req.headers || "x-api-key" in req.headers || "authorization" in req.headers ||
        "transfer-encoding" in req.headers || req.headers["content-type"] !== "application/json" ||
        "http://" + req.headers.host !== "http://127.0.0.1:" + String(res.socket?.localPort)) {
        return sendJson(res, 400, { error: "Invalid test request" });
      }
      if (req.rawBytes.length || !wireQuery(req.url)) {
        return sendJson(res, req.rawBytes.length && req.url.search ? 400 : 422, { error: "Expected query parameters only" });
      }
      const params = req.url.searchParams;
      const state = ctx.getState();
      if (req.pathname === searchPath) {
        try {
          const result = searchSamples(readSearch(params));
          state.searches++;
          return sendJson(res, 200, result);
        } catch {
          return sendJson(res, 422, { error: "Invalid filters" });
        }
      }
      const id = params.get("id");
      if (!validApolloId(id) || params.size !== switches.length + 1 || switches.some(name => params.get(name) !== "false")) {
        return sendJson(res, 422, { error: "Expected a private match by ID" });
      }
      if (state.receipts.length >= 10_000) return sendJson(res, 429, { error: "Reset the test service" });
      const row = samples.find(item => item.id === id);
      const request_id_str = "sim-" + String(++state.matches);
      const credits = row ? 1 : 0;
      state.credits += credits;
      state.receipts.push({ request_id_str, id, credits });
      if (state.timeout) {
        state.timeout = false;
        return;
      }
      const matched = row ? {
        id, first_name: row.first_name, last_name: row.last_name, title: row.title, match_confidence: "high",
        organization: { name: row.company, primary_domain: row.domain },
        linkedin_url: "http://www.linkedin.com/in/fixture-" + row.first_name.toLowerCase(),
        email: row.email, email_status: row.email_status,
      } : null;
      sendJson(res, 200, { person: matched, request_id_str });
    },
  });
  return { origin: server.origin, close: () => server.stop() };
}
