// spec/engine/index.md, "Story: Research markets"
// spec/engine/index.md, "Classify company signals before proposing research"
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { Schema as S } from "effect";
import { afterEach, aroundAll, beforeEach, expect, it, vi } from "vitest";
import { marketSignals } from "../../../emulators/.shared/emulators/gtm/fixtures/provider-responses.ts";
import { day } from "../src/contacts.ts";
import { Workspace } from "../src/engine.ts";
import { fingerprint, parse } from "../src/ledger.ts";
import { marketMap } from "../src/market-map.ts";
import { brief, limits } from "../src/records.ts";
import type { ResearchBrowser } from "../src/research.ts";
import { signalWatch } from "../src/signal-watch.ts";

const network = await vi.hoisted(async () => {
  const { address, researchTransport } = await import("../../../emulators/.shared/emulators/gtm/fixtures/research.ts");
  const transport = researchTransport();
  return { address, ...transport, lookup: vi.fn(transport.lookup), get: vi.fn(transport.get) };
});
vi.mock("node:dns/promises", () => ({ lookup: network.lookup }));
vi.mock("node:https", () => ({ get: network.get }));

const file = (name: string) => fileURLToPath(new URL("../../../examples/launch/" + name + ".json", import.meta.url));
const data = (name: string): unknown => JSON.parse(readFileSync(file(name), "utf8"));
const launch = parse(S.Struct({ brief, limits }), data("product"));
const input = parse(S.Record(S.String, S.Json), data("signal-watch"));
const product = launch.brief.id;
const url = "https://market.example/projects";
const { hiring, rfp, html } = marketSignals;
const read = (fact: string, source = url) => w.research(product, { url: source, html: html(fact) });
const report = () => signalWatch(w, product, input);
const advance = (milliseconds = day) => w.run(product, "advance", { milliseconds });
let browser: ResearchBrowser;
let w: Workspace;
let dir: string;
let db: string;

aroundAll(run => Workspace.withResearchBrowser(shared => {
  browser = shared;
  return run();
}));
beforeEach(() => {
  network.reset();
  network.lookup.mockReset();
  network.get.mockReset();
  dir = mkdtempSync(join(tmpdir(), "signal-watch-"));
  db = join(dir, "private.sqlite");
  w = new Workspace(db, true, browser);
  w.create(launch);
  advance(0);
});
afterEach(() => {
  w.close();
  rmSync(dir, { recursive: true, force: true });
  expect(browser.activeContexts).toBe(0);
});

// spec/engine/index.md, "Shortlist companies from current first-party observations"
it("reads saved captures through the CLI, separates dates and passes one reviewed scope to market-map without writing", async () => {
  const [prior] = await read(hiring);
  await read(hiring);
  expect(report().accounts[0].signals[1]).toMatchObject({ status: "uncertain", next: null });
  advance();
  const [current] = await read(rfp + "</p><p>" + hiring);
  const audit = w.store.verify();
  const run = (arg: string) => promisify(execFile)(process.execPath, [
    fileURLToPath(new URL("../src/main.ts", import.meta.url)), "--db", db, "signal-watch", product, arg,
  ]);
  const { stdout } = await run("@" + file("signal-watch"));
  const result = report();
  const fromCli: unknown = JSON.parse(stdout);
  expect(fromCli).toEqual(result);
  expect(result.summary).toEqual({ companies: 2, signals: 6, reviews: 2 });
  const [company, missing] = result.accounts;
  expect(company.signals.map(item => item.status)).toEqual(["new", "recurring", "quiet"]);
  expect(missing.signals.every(item => item.status === "missing")).toBe(true);
  const [signal] = company.signals;
  expect(signal.evidence).toMatchObject([{ url, origin: "document", observedAt: new Date(current.at).toISOString(),
    quote: rfp, capture: fingerprint(current), previous: { observedAt: new Date(prior.at).toISOString(), matched: false } }]);
  expect(signal.next).toMatchObject({ command: "market-map", productId: product, input: {
    companies: [{ name: "Fictional Market", domain: "market.example" }], matchTerms: ["audio guide RFP"] } });
  expect(marketMap(w, product, signal.next?.input).rollup.shortlisted).toBe(1);
  const excluded = signalWatch(w, product, { ...input, titles: ["School Groups"] });
  expect(excluded.accounts[0].signals[0]).toMatchObject({ status: "excluded", next: null, evidence: [] });
  const aliases = [company.domain, "www." + company.domain].map(domain => ({ name: company.name, domain }));
  expect(() => signalWatch(w, product, { ...input, companies: aliases })).toThrow(/one company domain/);
  await expect(run(JSON.stringify({ ...input, windowDays: 91 }))).rejects.toMatchObject({ code: 1 });
  expect(w.store.verify()).toEqual(audit);
  expect(network.get).not.toHaveBeenCalled();
  expect(network.lookup).not.toHaveBeenCalled();
}, 90_000);

// spec/engine/index.md, "Shortlist companies from current first-party observations"
it("holds employer aliases and subdomains before signal and Apollo handoff without excluding a similarly named company", async () => {
  const key = "restricted-markets";
  w.create({ brief: { ...launch.brief, id: key, exclusions: ["@www.market.example", "blocked.example"] } });
  const companies = ["market.example", "sales.blocked.example", "othermarket.example"].map(domain => ({ name: "Fictional Market", domain }));
  for (const fact of [hiring, rfp]) {
    if (fact === rfp) advance();
    for (const { domain } of companies) await w.research(key, { url: "https://" + domain + "/projects", html: html(fact) });
  }
  const before = w.store.verify();
  const result = signalWatch(w, key, { ...input, companies });
  expect(result.accounts.map(row => row.signals[0].status)).toEqual(["excluded", "excluded", "new"]);
  expect(result.accounts.slice(0, 2).every(row => row.signals.every(item => !item.next && !item.evidence.length))).toBe(true);
  const next = result.accounts[2].signals[0].next;
  if (!next) throw new Error("Expected the eligible employer to reach the market map");
  const map = marketMap(w, key, { ...next.input, companies });
  expect(map.companies).toMatchObject([
    { decision: "excluded", profiles: [], apolloSearch: null },
    { decision: "excluded", profiles: [], apolloSearch: null },
    { decision: "shortlist", apolloSearch: { q_organization_domains_list: ["othermarket.example"] } },
  ]);
  expect(JSON.stringify(map)).not.toContain("@www.market.example");
  expect(w.store.verify()).toEqual(before);
  expect(network.get).not.toHaveBeenCalled();
}, 90_000);

it("keeps an on-hold notice out of both current hiring proposals and the history of prior openings", async () => {
  const scope = { ...input, triggers: [{ kind: "hiring", phrase: "hiring" }] };
  const watch = () => signalWatch(w, product, scope).accounts[0].signals[0];
  await read("Our team is based in Brooklyn.");
  expect(watch()).toMatchObject({ status: "quiet", next: null });
  advance();
  const [hold] = await read("Hiring is on hold.");
  expect(watch()).toMatchObject({ status: "negative", next: null,
    evidence: [{ quote: null, contrary: "Hiring is on hold.", capture: fingerprint(hold) }] });
  advance();
  await read("We are hiring.");
  expect(watch()).toMatchObject({ status: "new", next: { command: "market-map", input: { matchTerms: ["hiring"] } },
    evidence: [{ quote: "We are hiring.", previous: { matched: false, capture: fingerprint(hold) } }] });
}, 90_000);

it("blocks freezes, lapsed RFPs and deferred grants while distinguishing ordinary holds and grant awards", async () => {
  const scope = { ...input, triggers: [{ kind: "hiring", phrase: "hiring" },
    { kind: "buying", phrase: "audio guide RFP" }, { kind: "funding", phrase: "innovation grants" }] };
  const watch = () => signalWatch(w, product, scope).accounts[0].signals;
  await read("Public notices for Brooklyn.");
  for (const statements of [
    ["We have a hiring freeze.", "The audio guide RFP deadline has passed.", "Innovation grants are on temporary hold."],
    ["Hiring has been halted.", "The audio guide RFP was awarded.", "Innovation grants have been deferred."],
    ["We are freezing all hiring.", "The audio guide RFP was rescinded.", "Innovation grants are on-hold."],
  ]) {
    advance();
    await read(statements.join("</p><p>"));
    expect(watch()).toMatchObject(statements.map(contrary => ({ status: "negative", next: null,
      evidence: [{ quote: null, contrary }] })));
  }
  advance();
  await read("We hold weekly hiring events.</p><p>" + rfp + "</p><p>We awarded innovation grants to local venues.");
  expect(watch().map(item => item.status)).toEqual(["new", "new", "new"]);
  await read("We hold weekly hiring events.</p><p>Hiring is frozen.");
  expect(watch()[0]).toMatchObject({ status: "conflicting", next: null,
    evidence: [{ quote: "We hold weekly hiring events.", contrary: "Hiring is frozen." }] });
}, 90_000);

it("withholds private or superseded statements, detects conflicting evidence and never revives an older capture", async () => {
  await read(rfp, "https://market.example/news?draft=private_code");
  await read(rfp, "https://market.example/people/private_profile");
  await read(rfp, "https://market.example.other.example/");
  expect(report().accounts[0].sources).toEqual([]);
  await read(rfp);
  advance();
  await read("Fictional Market announced a new venue.");
  expect(report().accounts[0].signals[0]).toMatchObject({ status: "withdrawn", next: null,
    evidence: [{ quote: null, previous: { matched: true } }] });
  expect(JSON.stringify(report())).not.toContain(rfp);
  await read(rfp);
  await read("The audio guide RFP has closed.", "https://market.example/news");
  expect(report().accounts[0].signals[0]).toMatchObject({ status: "conflicting", next: null });
  for (const exclusion of ["School-groups", "Online only"]) {
    await read(exclusion, "https://market.example/news");
    expect(report().accounts[0].signals[0]).toMatchObject({ status: "excluded", next: null, evidence: [] });
  }
  for (const statement of ["Call 212 555 0123 about the audio guide RFP.", "Audio guide RFP token=private_code",
    "Audio guide RFP " + "x".repeat(400)]) {
    await read(statement, "https://market.example/news");
    expect(report().accounts[0].signals[0]).toMatchObject({ status: "held", next: null });
    expect(JSON.stringify(report())).not.toMatch(/private_code|private_profile|212 555|other\.example/u);
  }
}, 90_000);

it("compares GPU procurement requests literally, treats an interrupted refresh as unknown and expires old evidence", async () => {
  const id = "compute";
  const goal = "Review a capacity request";
  const markets = ["Test West"];
  w.create({ brief: { ...launch.brief, id, motion: "gpu", markets, goals: [goal] } });
  const filters = { ...input, goal, markets, segment: "Inference teams", titles: ["Infrastructure lead"],
    companies: [{ name: "Test Lab", domain: "lab.example" }],
    triggers: [{ kind: "buying", phrase: "GPU capacity RFP" }, { kind: "buying", phrase: "C++ integration" }] };
  const watch = () => signalWatch(w, id, filters).accounts[0].signals;
  const capture = (body: string) => w.research(id, { url: "https://lab.example/orders", html: "<h1>Test Lab</h1>" + body });
  const demand = "<p>We published a GPU capacity RFP for Test West.</p><p>We need a C++ integration.</p>";
  await capture("<p>GPU capacity RFPs and C integration are historical topics.</p>");
  expect(watch().map(signal => signal.status)).toEqual(["quiet", "quiet"]);
  advance();
  await capture('<input type="password">');
  expect(watch()[0]).toMatchObject({ status: "held", next: null });
  await capture(demand);
  expect(watch()[0]).toMatchObject({ status: "uncertain", next: null });
  advance();
  await capture(demand);
  expect(watch().map(signal => signal.status)).toEqual(["recurring", "recurring"]);
  advance(7 * day);
  expect(watch()[0]).toMatchObject({ status: "stale", evidence: [], next: null });
  advance(23 * day);
  await capture(demand);
  expect(watch()[0]).toMatchObject({ status: "uncertain", next: null });
  expect(report().accounts[0].sources).toEqual([]);
}, 90_000);

it("requires live provenance and retires a redirected page without using a supplied document or transferring its baseline", async () => {
  const live = new Workspace(join(dir, "live.sqlite"), false, browser);
  try {
    live.create(launch);
    const original = "https://market.example.org/projects";
    const scope = { ...input, companies: [{ name: "Fictional Market", domain: "market.example.org" }] };
    const current = () => signalWatch(live, product, scope).accounts[0];
    await live.research(product, { url: original, html: html(rfp) });
    expect(current().signals[0]).toMatchObject({ status: "held", evidence: [] });
    network.lookup.mockResolvedValue([{ address: network.address }]);
    function response(statusCode: number, location?: string) {
      network.reply(statusCode, html(rfp), { "content-type": "text/html", ...(location ? { location } : {}) });
    }
    const request = { urls: [original], intent: "public-read" };
    response(200);
    await live.research(product, request);
    expect(current().signals[0]).toMatchObject({ status: "uncertain", evidence: [{ origin: "page", url: original }] });
    response(301, "/new");
    response(200);
    await live.research(product, request);
    const audit = live.store.verify();
    expect(current().sources).toContainEqual(expect.objectContaining({ url: original, status: "superseded" }));
    expect(current().signals[0]).toMatchObject({ status: "held", next: null,
      evidence: [{ url: "https://market.example.org/new", previous: null }] });
    expect(network.get).toHaveBeenCalledTimes(3);
    expect(live.store.verify()).toEqual(audit);
  } finally { live.close(); }
}, 90_000);

it("rejects unsupported filters, private sites, repeated triggers, scope changes and paused research", () => {
  const triggers = [{ kind: "funding", phrase: "seed round" }];
  for (const change of [
    { triggers: [] }, { triggers: [...triggers, { ...triggers[0], phrase: "SEED ROUND" }] },
    { maxAgeDays: 31 }, { goal: "Unknown goal" }, { markets: ["Austin"] }, { contact: "forbidden" },
    { triggers: [{ kind: "buying", phrase: "GPU.*" }] }, { exclusions: ["private@market.example"] },
    ...["127.0.0.1", "team.local", "linkedin.com", "docs?code=private", "github.com", "gmail.com", "bit.ly"].map(domain =>
      ({ companies: [{ name: "Test", domain }] })),
  ]) expect(() => signalWatch(w, product, { ...input, ...change })).toThrow();
  w.run(product, "pause", { reason: "Pause research" });
  expect(report).toThrow("paused");
});
