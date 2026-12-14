import { once } from "node:events";
import { createServer } from "node:http";
import { createEmulatorControlClient } from "vibestack/emulate";
import { expect, it, onTestFinished } from "vitest";
import { apolloEnrich, apolloSearch, decodeApolloMatch, decodeApolloSearch, startApolloEmulator } from "../src/apollo.ts";

const search = "/api/v1/mixed_people/api_search";
const match = "/api/v1/people/match";
const query = { person_titles: ["Founder"], q_organization_domains_list: ["orbit.example"] };
const id = "000000000000000000000001";
const person = {
  id, name: "Avery Rowan", title: "Founder", organization: { name: "Orbit Tools", primary_domain: "orbit.example" },
  email_status: "verified", email: "Avery@Orbit.Example", match_confidence: "high",
};
const expected = { id, name: "Avery Rowan", company: "Orbit Tools", title: "Founder", domain: "orbit.example" };
const privateMatch = {
  id, reveal_personal_emails: false, reveal_phone_number: false, run_waterfall_email: false, run_waterfall_phone: false,
};

async function rehearsal() {
  const service = await startApolloEmulator();
  onTestFinished(service.close);
  return { service, control: createEmulatorControlClient(service.origin) };
}

// spec/engine/index.md, "Story: Enrich a selected professional through Apollo"
it("preserves masked names and unknown fields without trusting email hints or nested contact records", () => {
  const profile = {
    id, first_name: "Avery", last_name_obfuscated: "R***", title: null, organization: { name: "Orbit Tools" },
    has_email: true, has_direct_phone: "Yes", contact: person, personal_emails: ["private@personal.example"],
  };
  expect(decodeApolloSearch({ people: [profile, { ...person, id: "second" }] }, 2)).toEqual([
    { id, name: "Avery R***", title: "", company: "Orbit Tools", domain: "", verified: false },
    { ...expected, id: "second", verified: false },
  ]);
  expect(decodeApolloSearch({ people: [] }, 1)).toEqual([]);
  expect(() => decodeApolloSearch({ people: [profile, person] }, 2)).toThrow("Duplicate Apollo person IDs");
  expect(() => decodeApolloSearch({ people: [profile, person] }, 1)).toThrow("Invalid Apollo search response");
  expect(() => decodeApolloSearch({ people: Array.from({ length: 101 }, () => person) }, 100)).toThrow("Invalid Apollo search response");
  expect(() => decodeApolloSearch({ people: [{ ...person, id: null }] }, 1)).toThrow("Invalid Apollo search response");
});

// spec/engine/index.md, "Story: Enrich a selected professional through Apollo"
it("requires a high-confidence identity, a verified status and a matching organization before exposing a work address", () => {
  const row = {
    ...person, contact: { email: "other@orbit.example" }, phone_numbers: ["5550100000"], personal_emails: ["private@personal.example"],
    linkedin_url: "http://www.linkedin.com/in/fixture-avery",
  };
  expect(decodeApolloMatch(id, { person: row })).toEqual({
    ...expected, email: "avery@orbit.example", verified: true, linkedin: "https://www.linkedin.com/in/fixture-avery",
  });
  for (const field of ["email_status", "match_confidence", "name", "organization", "email"]) {
    const missing = Object.fromEntries(Object.entries(row).filter(([key]) => key !== field));
    expect(decodeApolloMatch(id, { person: missing }).verified).toBe(false);
    expect(decodeApolloMatch(id, { person: missing })).not.toHaveProperty("email");
  }
  for (const patch of [
    { email_type: "personal" }, { personal_emails: ["avery@orbit.example"] }, { email_status: "unverified" },
    { email: "info@orbit.example" }, { email: "avery@evil.example" }, { email: "avery@orbit.example\n" },
    { email: "avery@gmail.com", organization: { name: "Orbit Tools", primary_domain: "gmail.com" } },
  ]) expect(decodeApolloMatch(id, { person: { ...row, ...patch } })).not.toHaveProperty("email");
  expect(decodeApolloMatch(id, { person: { ...row, linkedin_url: "https://linkedin.com.evil.example/in/fixture" } })).not.toHaveProperty("linkedin");
});

// spec/engine/index.md, "Story: Enrich a selected professional through Apollo"
it("discards mismatched, ambiguous and error-bearing responses even if they contain a verified record", () => {
  for (const payload of [
    { person: null }, { person: { ...person, id: "wrong" } }, { person: { ...person, person_id: "wrong" } },
    { person: { ...person, match_confidence: "low" } }, { person, match_confidence: "none" },
    { person, ok: false }, { person, error: "private" }, { person, error_details: { message: "private" } },
  ]) expect(() => decodeApolloMatch(id, payload)).toThrow(/^(?:Invalid Apollo match response|Apollo did not match the selected person|Conflicting Apollo person IDs)\.$/);
});

// spec/engine/index.md, "Story: Enrich a selected professional through Apollo"
it("searches without spending, then returns a verified work address only for the selected ID", async () => {
  const { service, control } = await rehearsal();
  const rows = await apolloSearch(query, service);
  expect(rows).toEqual([{ ...expected, name: "Avery R***", domain: "", verified: false }]);
  expect(await control.state()).toMatchObject({ searches: 1, matches: 0, credits: 0, receipts: [] });
  expect(await apolloEnrich(rows[0].id, service)).toEqual({
    ...expected, linkedin: "https://www.linkedin.com/in/fixture-avery", email: "avery@orbit.example", verified: true,
  });
  expect(await control.state()).toMatchObject({
    searches: 1, matches: 1, credits: 1, receipts: [{ request_id_str: "sim-1", id, credits: 1 }],
  });
  expect(await control.requests()).toEqual([]);
  await control.reset();
  expect(await control.state()).toMatchObject({ searches: 0, matches: 0, credits: 0, receipts: [] });
});

// spec/engine/index.md, "Story: Enrich a selected professional through Apollo"
it("paginates and separates the professional's location from company headquarters", async () => {
  const { service, control } = await rehearsal();
  const filters = { person_locations: ["New York"], per_page: 1 };
  const first = await apolloSearch({ ...filters, organization_locations: ["San Francisco"], person_seniorities: ["head"] }, service);
  const second = await apolloSearch({ ...filters, page: 2 }, service);
  expect(first.map(row => row.title)).toEqual(["Head of Sales"]);
  expect(second.map(row => row.title)).toEqual(["Marketing Director"]);
  expect(await apolloSearch({ ...filters, page: 3 }, service)).toEqual([]);
  expect(await apolloSearch({ q_keywords: "unknown company" }, service)).toEqual([]);
  for (const row of [...first, ...second]) {
    const candidate = await apolloEnrich(row.id, service);
    expect(candidate.verified).toBe(false);
    expect(candidate).not.toHaveProperty("email");
  }
  expect(await control.state()).toMatchObject({ searches: 4, matches: 2, credits: 2 });
});

// spec/engine/index.md, "Story: Enrich a selected professional through Apollo"
it("sends only the documented POST bodies without authentication and ignores extra contact data", async () => {
  const { service, control } = await rehearsal();
  const profile = { ...person, personal_emails: ["private@personal.example"], phone_numbers: ["5550100000"] };
  await control.armFault({ path: search, status: 200, body: { people: [profile] } });
  expect(await apolloSearch(query, service)).toEqual([{ ...expected, verified: false }]);
  const [request] = await control.requests();
  expect(request).toMatchObject({ method: "POST", path: search, query: {} });
  expect(request.body).toEqual({ ...query, page: 1, per_page: 25 });
  await control.armFault({ path: match, status: 200, body: { person: profile } });
  expect(await apolloEnrich(id, service)).toEqual({ ...expected, verified: true, email: "avery@orbit.example" });
  const [enrichment] = await control.requests();
  expect(enrichment).toMatchObject({ method: "POST", path: match, query: {} });
  expect(enrichment.body).toEqual(privateMatch);
  for (const { headers } of [request, enrichment]) {
    expect(headers["content-type"]).toBe("application/json");
    expect(Object.keys(headers)).not.toContain("x-api-key");
    expect(Object.keys(headers)).not.toContain("authorization");
  }
});

// spec/engine/index.md, "Story: Enrich a selected professional through Apollo"
it("refuses unbounded, ambiguous and reveal-capable inputs before any HTTP request", async () => {
  const service = { origin: "http://127.0.0.1" };
  for (const input of [
    null, "Founder", {}, { page: 1 }, { person_titles: [] }, { person_titles: [" "] }, { person_titles: ["a\nb"] },
    { ...query, person_seniorities: ["chief"] }, { ...query, page: 501 }, { ...query, page: 1.5 }, { ...query, per_page: 101 },
    { ...query, per_page: 0 }, { ...query, q_organization_domains_list: ["https://orbit.example/"] },
    { ...query, api_key: "fixture" }, { ...query, reveal_personal_emails: true }, { ...query, reveal_phone_number: true },
    { ...query, run_waterfall_email: true }, { ...query, webhook_url: service.origin }, { ...query, origin: service.origin },
  ]) await expect(apolloSearch(input, service)).rejects.toThrow(/filter/);
  for (const badId of ["", " a", "a/b", "a?reveal_phone_number=true", "a@b.example", "a".repeat(101)]) {
    await expect(apolloEnrich(badId, service)).rejects.toThrow("Invalid Apollo person ID");
  }
  await expect(apolloSearch(query, service)).rejects.toThrow("loopback");
  await expect(apolloEnrich(id, service)).rejects.toThrow("loopback");
});

// spec/engine/index.md, "Story: Enrich a selected professional through Apollo"
it("refuses override hosts, alternate encodings, credentials, paths and redirects", async () => {
  const service = { origin: "http://127.0.0.1:1234" };
  for (const origin of [
    "", "https://api.apollo.io", "http://localhost:1234", "http://127.1:1234", "http://[::1]:1234", "http://127.0.0.1",
    "http://127.0.0.1:22", "http://127.0.0.1.evil.example:1234", "http://user:fixture@127.0.0.1:1234",
    service.origin + "/admin", service.origin + "?x=1", service.origin + "#x", service.origin + "@other.example",
  ]) await expect(apolloEnrich(id, { origin })).rejects.toThrow("loopback");
  for (const port of [-1, 22, 1024.5, 65536]) await expect(startApolloEmulator(port)).rejects.toThrow("Invalid Apollo emulator port");
});

// spec/engine/index.md, "Story: Enrich a selected professional through Apollo"
it("blocks a redirect to the paid endpoint even on the same host", async () => {
  const { service, control } = await rehearsal();
  await control.armFault({ path: match, status: 307, headers: { location: service.origin + match } });
  await expect(apolloEnrich(id, service)).rejects.toThrow("HTTP 307");
  expect(await control.state()).toMatchObject({ matches: 0, credits: 0 });
});

// spec/engine/index.md, "Story: Enrich a selected professional through Apollo"
it("withholds unknown, personal, role, malformed and off-domain emails even when one field claims verification", async () => {
  const { service, control } = await rehearsal();
  for (const patch of [
    { email_status: undefined }, { email_status: null }, { email_status: "guessed" }, { email_status: "unverified" },
    { match_confidence: undefined }, { match_confidence: null }, { is_personal_email: true }, { email: "1234567890@orbit.example" },
    { email: null }, { email_type: "personal" }, { email_type: "unknown" }, { personal_emails: ["avery@orbit.example"] },
    { email_unsubscribed: true }, { free_domain: true }, { organization: { primary_domain: "orbit.example", free_domain: true } },
    { email: "avery@gmail.com", organization: { primary_domain: "gmail.com" } },
    { email: "avery@proton.me", organization: { primary_domain: "proton.me" } },
    { email: "info@orbit.example" }, { email: "no-reply@orbit.example" }, { email: "sales+tag@orbit.example" },
    { email: "email_not_unlocked@orbit.example" }, { email: "avery@mail.orbit.example" }, { email: "avery@another.example" },
    { email: "avery@orbit.example.evil.example" }, { email: "avery..rowan@orbit.example" }, { email: "a@b@orbit.example" },
    { email: "avery@orbit.example\r\nbcc:private@personal.example" }, { organization: null }, { organization: { name: "Orbit" } },
  ]) {
    await control.armFault({ path: match, status: 200, body: { person: { ...person, ...patch } } });
    const result = await apolloEnrich(id, service);
    expect(result.verified).toBe(false);
    expect(result).not.toHaveProperty("email");
  }
});

// spec/engine/index.md, "Story: Enrich a selected professional through Apollo"
it("rejects conflicting identities, provider errors and unmatched records without falling back to contact data", async () => {
  const { service, control } = await rehearsal();
  await expect(apolloEnrich("missing", service)).rejects.toThrow("did not match");
  expect(await control.state()).toMatchObject({ matches: 1, credits: 0, receipts: [{ id: "missing", credits: 0 }] });
  for (const body of [
    {}, { person: null }, { person: { ...person, id: undefined } }, { person: { ...person, id: "another" } },
    { person: { ...person, person_id: "another" } }, { person: { ...person, match_confidence: "low" } },
    { person, match_confidence: "none" }, { person, error: "private error" }, { person, success: false },
  ]) {
    await control.armFault({ path: match, status: 200, body });
    await expect(apolloEnrich(id, service)).rejects.toThrow(/^(?:Invalid Apollo match response|Apollo did not match the selected person|Conflicting Apollo person IDs)\.$/);
  }
  for (const body of [{ people: [person, person] }, { people: [{}] }, { people: "invalid" }, { error: "private", people: [] }]) {
    await control.armFault({ path: search, status: 200, body });
    await expect(apolloSearch(query, service)).rejects.toThrow(/^(?:Duplicate Apollo person IDs|Invalid Apollo search response)\.$/);
  }
});

// spec/engine/index.md, "Story: Enrich a selected professional through Apollo"
it("never converts arbitrary links or embedded contact details into routes", async () => {
  const { service, control } = await rehearsal();
  for (const link of [
    "javascript:alert(1)", "https://www.linkedin.com.evil.example/in/avery", "https://linkedin.com@evil.example/in/avery",
    "https://linkedin.com/company/orbit", "https://linkedin.com/in/avery?redirect=evil", "https://www.linkedin.com/in/..",
  ]) {
    const row = { id, name: "private@personal.example", title: "+1 (555) 010-0000", linkedin_url: link, contact: person };
    await control.armFault({ path: match, status: 200, body: { person: row } });
    expect(await apolloEnrich(id, service)).toEqual({ id, name: "", title: "", domain: "", company: "", verified: false });
  }
});

// spec/engine/index.md, "Story: Enrich a selected professional through Apollo"
it("does not replay provider failures or include the response body in errors", async () => {
  const { service, control } = await rehearsal();
  for (const status of [401, 408, 421, 429, 503]) {
    await control.armFault({ path: match, status, retryAfter: 0, body: { error: "sensitive fixture", person } });
    await expect(apolloEnrich(id, service)).rejects.toThrow(new Error("Apollo request failed (HTTP " + String(status) + ")."));
  }
  await control.armFault({ path: match, dropConnection: true });
  await expect(apolloEnrich(id, service)).rejects.toThrow("Outcome uncertain");
  expect(await control.state()).toMatchObject({ matches: 0, credits: 0, receipts: [] });
});

// spec/engine/index.md, "Story: Enrich a selected professional through Apollo"
it("leaves exactly one simulated credit receipt when the server accepts a match but never acknowledges it", async () => {
  const { service, control } = await rehearsal();
  const response = await fetch(service.origin + "/__control/timeout", { method: "POST" });
  expect(await response.json()).toEqual({ ok: true });
  await expect(apolloEnrich(id, service)).rejects.toThrow("timed out. Outcome uncertain");
  expect(await control.state()).toMatchObject({
    matches: 1, credits: 1, timeout: false, receipts: [{ request_id_str: "sim-1", id, credits: 1 }],
  });
});

// spec/engine/index.md, "Story: Enrich a selected professional through Apollo"
it("rejects malformed, oversized and non-JSON responses without exposing their contents", async () => {
  const replies = ["{private", JSON.stringify({ person, padding: "a".repeat(2 * 1024 * 1024) })];
  const server = createServer((req, res) => {
    req.resume();
    res.setHeader("content-type", replies.length ? "application/json" : "text/html");
    res.end(replies.shift() ?? "private");
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Expected test port");
    const local = { origin: "http://127.0.0.1:" + String(address.port) };
    await expect(apolloEnrich(id, local)).rejects.toThrow(new Error("Invalid or incomplete Apollo response."));
    await expect(apolloEnrich(id, local)).rejects.toThrow(new Error("Invalid or incomplete Apollo response."));
    await expect(apolloEnrich(id, local)).rejects.toThrow(new Error("Expected Apollo JSON."));
  } finally {
    server.close();
    await once(server, "close");
  }
});

// spec/engine/index.md, "Story: Enrich a selected professional through Apollo"
it("rejects unsafe requests at the emulator boundary without recording an enrichment", async () => {
  const { service, control } = await rehearsal();
  await control.armFault({ path: match, status: 422 });
  await expect(apolloEnrich("a?reveal_phone_number=true", service)).rejects.toThrow("Invalid Apollo person ID");
  await expect(apolloSearch({ ...query, reveal_personal_emails: true }, service)).rejects.toThrow(/filter/);
  expect(await control.requests()).toEqual([]);
  await control.clearFaults();
  const post = (route: string, body: object) => fetch(service.origin + route, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });
  for (const field of ["reveal_personal_emails", "reveal_phone_number", "run_waterfall_email", "run_waterfall_phone"]) {
    expect((await post(match, { ...privateMatch, [field]: true })).status).toBe(422);
  }
  expect((await post(match, { ...privateMatch, email: person.email })).status).toBe(422);
  expect((await post(match + "?reveal_phone_number=true", privateMatch)).status).toBe(400);
  expect((await post(match + "/extra", privateMatch)).status).toBe(404);
  expect(await control.state()).toMatchObject({ matches: 0, credits: 0, receipts: [] });
});
