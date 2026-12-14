// spec/engine/index.md, "Story: Enrich a contact"
import { request as httpRequest, type IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import { Schema as S } from "effect";

import {
  apolloApiKey, apolloFilters, arrays, domainSchema, invalid, matchPath, maxQueryBytes, personIdSchema, searchPath, searchQuery, switches, validApolloId,
} from "../../../emulators/.shared/emulators/gtm/api/apollo-query.ts";
export { apolloFilters, validApolloId };
export { startApolloEmulator } from "../../../emulators/.shared/emulators/gtm/api/apollo-emulator.ts";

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
function loopback(transport: Transport): string {
  const value = transport?.origin;
  const url = typeof value === "string" ? URL.parse(value) : null;
  if (!url || url.protocol !== "http:" || url.hostname !== "127.0.0.1" || Number(url.port) < 1024 ||
    (value !== url.origin && value !== url.origin + "/")) throw new Error("Expected an Apollo loopback origin with an explicit port.");
  return url.origin;
}

export function apolloRoute(path: string, params: URLSearchParams, body?: unknown) {
  const query = params.toString();
  if (body !== undefined || Buffer.byteLength(query) > maxQueryBytes) throw invalid();
  if (path === matchPath) {
    if (!validApolloId(params.get("id")) || params.size !== switches.length + 1 ||
      switches.some(name => params.get(name) !== "false")) throw invalid();
  } else {
    if (path !== searchPath) throw invalid();
    const fields: Record<string, unknown> = {};
    for (const key of arrays) if (params.has(key + "[]")) fields[key] = params.getAll(key + "[]");
    if (params.has("q_keywords")) fields.q_keywords = params.get("q_keywords");
    for (const key of ["page", "per_page"]) if (params.has(key)) fields[key] = Number(params.get(key));
    if (searchQuery(apolloFilters(fields)).toString() !== query) throw invalid();
  }
  return path + "?" + query;
}

async function post(path: typeof searchPath | typeof matchPath, params: URLSearchParams, transport?: Transport): Promise<unknown> {
  const route = apolloRoute(path, params);
  const live = transport === undefined;
  const origin = live ? "https://api.apollo.io" : loopback(transport);
  const configured = process.env.APOLLO_API_KEY?.trim();
  const key = live ? configured : apolloApiKey;
  if (live && (!key || key === apolloApiKey || key.length > 8192 || !/^[!-~]+$/.test(key))) throw new Error("Apollo API key is missing or invalid.");
  if (configured && [...params.values()].some(value => value.includes(configured))) throw invalid();
  const target = origin + route;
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
