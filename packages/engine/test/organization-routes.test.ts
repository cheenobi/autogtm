// spec/engine/index.md, "Story: Research markets and search visibility"
import { EventEmitter } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import type { RequestOptions } from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { Schema as S } from "effect";
import { afterEach, aroundAll, beforeEach, expect, it, vi } from "vitest";
import { Workspace } from "../src/engine.ts";
import { parse } from "../src/ledger.ts";
import { marketMap } from "../src/market-map.ts";
import { organizationRoutes } from "../src/organization-routes.ts";
import { brief, limits, prospect } from "../src/records.ts";
import type { ResearchBrowser } from "../src/research.ts";

const network = vi.hoisted(() => ({
  lookup: vi.fn<(host: string) => Promise<{ address: string }[]>>(),
  get: vi.fn<(options: RequestOptions, respond: (body: Readable) => void) => EventEmitter>(),
}));
vi.mock("node:dns/promises", () => ({ lookup: network.lookup }));
vi.mock("node:https", () => ({ get: network.get }));

const file = (name: string): unknown => JSON.parse(readFileSync(new URL("../../../examples/launch/" + name + ".json", import.meta.url), "utf8"));
const launch = parse(S.Struct({ brief, limits }), file("product"));
const sample = parse(S.Struct({ organization: S.Struct({ name: S.String, domain: S.String }), url: S.String,
  html: S.String, reviewer: S.String }), file("organization-routes"));
const product = launch.brief.id;
const page = { url: sample.url, html: sample.html };
const heading = "<h1>Fictional Market</h1>";
const publicRead = { organization: { name: "Fictional Market", domain: "market.example.org" },
  url: "https://market.example.org/contact", reviewer: "editor", intent: "public-read" };
let browser: ResearchBrowser;
let w: Workspace;

aroundAll(run => Workspace.withResearchBrowser(shared => {
  browser = shared;
  return run();
}));
beforeEach(() => {
  network.lookup.mockReset().mockRejectedValue(new Error("Unexpected DNS lookup"));
  network.get.mockReset().mockImplementation(() => { throw new Error("Unexpected HTTPS request"); });
  w = new Workspace(":memory:", true, browser);
  w.create(launch);
  w.run(product, "advance", { milliseconds: 0 });
});
afterEach(() => {
  w.close();
  expect(browser.activeContexts).toBe(0);
});

async function inspect(value: unknown = sample, workspace = w) {
  const result = await organizationRoutes(workspace, product, value);
  if (result.operation !== "inspect") throw new Error("Expected a route review");
  return result;
}

function choose(report: Awaited<ReturnType<typeof inspect>>, channel = "email") {
  const route = report.routes.find(row => row.channel === channel);
  if (!route) throw new Error("Missing route " + channel);
  return { op: "select", source: report.source, preview: report.preview, route, reviewer: "outlet-editor" };
}

it("connects a shortlisted organization to visible routes, reviews one exact result and persists digests only", async () => {
  const inspections = browser.inspections;
  await w.research(product, page);
  const map = marketMap(w, product, file("market-map"));
  expect(map.companies.find(row => row.domain === sample.organization.domain)?.decision).toBe("shortlist");
  const report = await inspect();
  expect(report).toMatchObject({ status: "review", permissionGranted: false, truncated: false,
    source: { organization: sample.organization, url: page.url, origin: "document", matched: "heading",
      inspectedAt: new Date(w.now()).toISOString() } });
  expect(report.routes.map(row => [row.kind, row.channel, row.destination])).toEqual([
    ["section", "website", "https://market.example/newsroom"],
    ["section", "website", "https://market.example/partnerships"],
    ["role-inbox", "email", "press@market.example"],
    ["profile", "linkedin", "https://www.linkedin.com/company/fictional-market/"],
    ["profile", "x", "https://x.com/FictionalMarket"],
    ["profile", "instagram", "https://www.instagram.com/fictional.market/"],
    ["profile", "youtube", "https://www.youtube.com/@FictionalMarket"],
    ["contact-form", "website", page.url],
  ]);
  const review = choose(report);
  expect(review.route.position).toBe(3);
  const apply = (change: object = {}) => organizationRoutes(w, product, { ...review, ...change });
  await expect(apply({ route: { ...review.route, destination: "info@market.example" } })).rejects.toThrow("changed");
  await expect(apply({ source: { ...review.source, digest: "other" } })).rejects.toThrow("changed");
  await expect(apply({ reviewer: "" })).rejects.toThrow("Supply");
  const selected = await apply();
  expect(selected).toMatchObject({ operation: "select", route: review.route, source: report.source, permissionGranted: false });
  const audit = w.store.verify();
  expect(await apply()).toEqual(selected);
  await expect(organizationRoutes(w, product, choose(report, "linkedin"))).rejects.toThrow("One reviewed route");
  expect(w.store.verify()).toEqual(audit);
  const records = w.store.db.prepare("SELECT data FROM documents WHERE collection LIKE 'organization-route-%'").all();
  expect(records).toHaveLength(2);
  expect(JSON.stringify(records)).not.toMatch(/market\.example|@|outlet-editor|Fictional|workshop|textarea/iu);
  expect(w.tables(product).contacts.list()).toEqual([]);
  expect(w.tables(product).actions.list()).toEqual([]);
  expect(browser.inspections - inspections).toBe(2);
  expect(network.lookup).not.toHaveBeenCalled();
  expect(network.get).not.toHaveBeenCalled();
});

it("withholds private, foreign, hidden, indirect and conflicting routes without following or submitting links", async () => {
  const html = heading + [
    '<script>fetch("https://untrusted.example/")</script><img src="https://untrusted.example/pixel">',
    '<a href="mailto:writer@market.example">Writer</a><a href="mailto:press@external.example">Press</a>',
    '<a href="mailto:tips@market.example?cc=person@market.example">Send tips</a>',
    '<a href="https://www.linkedin.com/in/fictional-market">Director</a>',
    '<a href="https://www.linkedin.com/company/other">Sponsor</a>',
    '<a href="https://instagram.com.evil.example/fictionalmarket">Instagram</a>',
    '<a href="https://www.instagram.com/fictionalmarket/?utm_source=private">Share</a>',
    '<a href="/newsroom" rel="sponsored">Newsroom</a><aside><a href="/careers">Careers</a></aside>',
    '<a href="/media" hidden>Media</a><a href="/sales" style="display:none">Sales</a>',
    '<a href="/press" onclick="go()">Press</a><a href="/pitch" ping="/track">Pitch</a>',
    '<a href="/redirect?url=https://bad.example">Press</a><a href="//external.example/contact">Contact</a>',
    '<a href="https://x.com/market">X</a><a href="https://twitter.com/FictionalMarket">Twitter</a>',
    '<form method="post" action="https://foreign.example/api/contact"><input type="email"><textarea></textarea><button>Submit</button></form>',
    '<a href="/investor-relations">Investors</a><a href="/investor-relations">Contact</a>',
    '<a href="mailto:pitch@market.example">Pitch</a>',
  ].join("");
  const report = await inspect({ ...sample, html });
  expect(report.conflictingProfiles).toEqual(["x"]);
  expect(report.routes.map(row => row.destination)).toEqual(["https://market.example/investor-relations", "pitch@market.example"]);
  expect(JSON.stringify(report)).not.toMatch(/untrusted\.example|foreign|writer|linkedin|instagram|external|private|bad\.example/iu);
  const mail = ["press", "newsroom", "sales", "contact", "jobs", "careers"].map(name =>
    '<a href="mailto:' + name + '@market.example">Department</a>');
  const links = ["about", "company", "en", "press"].flatMap(folder =>
    ["sales", "jobs", "careers", "partners", "media", "tips"].map(path =>
      '<a href="/' + folder + "/" + path + '">Info</a>'));
  const limited = await inspect({ ...sample, op: "inspect", html: heading + mail.join("") + links.join("") });
  expect(limited.truncated).toBe(true);
  expect(limited.routes).toHaveLength(24);
  expect(limited.routes.filter(row => row.kind === "role-inbox")).toHaveLength(4);
  expect(network.lookup).not.toHaveBeenCalled();
  expect(network.get).not.toHaveBeenCalled();
});

it("requires a named first party and prevents stale, superseded or restricted evidence from justifying a selection", async () => {
  const email = '<a href="mailto:press@market.example">Press</a>';
  for (const [body, status] of [
    ["<h1>Other News</h1>" + email, "missing-identity"],
    [heading + "<p>Welcome.</p>", "no-routes"],
    [heading + email + "<footer>No unsolicited pitches.</footer>", "restricted"],
    [heading + email + "<p>We serve school groups.</p>", "restricted"],
  ]) expect(await inspect({ ...sample, html: body })).toMatchObject({ status, routes: [] });
  const initial = choose(await inspect());
  await inspect({ ...sample, html: heading });
  const select = (review: ReturnType<typeof choose>) => organizationRoutes(w, product, review);
  await expect(select(initial)).rejects.toThrow("changed");
  const current = choose(await inspect());
  await w.research(product, { url: sample.url, html: "<h1>Access denied</h1>" });
  await expect(select(current)).rejects.toThrow("changed");
  const fresh = choose(await inspect());
  w.run(product, "advance", { milliseconds: 30 * 86_400_000 });
  await expect(select(fresh)).rejects.toThrow("expired");
  await expect(inspect({ ...sample, observedOn: fresh.source.observedOn })).rejects.toThrow("current document date");
  expect(network.lookup).not.toHaveBeenCalled();
});

it("rechecks the brief, workspace and recipient fence before recording a review, including after erasure", async () => {
  const review = choose(await inspect());
  const select = () => organizationRoutes(w, product, review);
  w.create({ brief: { ...launch.brief, id: "second" } });
  await expect(organizationRoutes(w, "second", review)).rejects.toThrow("Inspect");
  w.run(product, "pause", { reason: "Review the site" });
  await expect(select()).rejects.toThrow("paused");
  w.run(product, "resume", { reason: "Check recipient" });
  const contact = parse(prospect, file("prospect"));
  w.run("second", "contact", { ...contact, profiles: { email: review.route.destination } });
  w.run("second", "stop", { contactId: contact.id, reason: "Opted out" });
  w.run("second", "forget", { id: contact.id });
  await expect(select()).rejects.toThrow("restricted");
  const after = await inspect();
  expect(after.routes.some(row => row.channel === "email")).toBe(false);
  const social = choose(after, "instagram");
  const amendment = { brief: { ...launch.brief, exclusions: ["market.example"] }, reason: "Respect the publisher's request" };
  const { preview } = S.decodeUnknownSync(S.Struct({ preview: S.String }))(w.run(product, "brief-review", amendment));
  w.run(product, "brief-review", { ...amendment, preview, reviewer: "Operator" });
  await expect(organizationRoutes(w, product, social)).rejects.toThrow("changed");
  await expect(inspect()).rejects.toThrow("excluded");
  expect(w.tables(product).contacts.list()).toEqual([]);
  expect(w.tables(product).actions.list()).toEqual([]);
});

it("rejects missing reviewer, implicit reads, source substitution, private URLs and mixed modes before any traffic", async () => {
  const { organization, url, reviewer } = sample;
  for (const value of [
    { organization, url, reviewer }, { ...sample, reviewer: "" }, { ...sample, intent: "public-read" },
    { ...sample, observedOn: "2099-02-29" }, { ...sample, html: "€".repeat(340_000) },
    { ...publicRead, organization: { name: "Market", domain: "different.example.org" } },
    ...["https://127.0.0.1/", "http://market.example.org/", "https://market.example.org/author/bob",
      "https://market.example.org/login", "https://market.example.org/news?tracking=hidden",
      "https://x.com/", "https://www.craigslist.org/", "https://market.example.org/#contact",
      "https://admin:secret@market.example.org/", "https://bit.ly/contact"].map(url => ({
        ...publicRead, url, organization: { name: "Market", domain: new URL(url).hostname },
      })),
  ]) await expect(inspect(value)).rejects.toThrow(/Supply|Use/);
  const pending = inspect();
  w.run(product, "lockdown", { reviewer, reason: "Stop during review" });
  await expect(pending).rejects.toThrow("paused");
  await expect(inspect(publicRead)).rejects.toThrow("paused");
  expect(network.lookup).not.toHaveBeenCalled();
  expect(network.get).not.toHaveBeenCalled();
});

it("holds an old choice on a failed refresh and refuses gates, indexing restrictions, cross-host bases and excess links", async () => {
  const first = choose(await inspect());
  for (const html of [
    '<meta http-equiv="refresh" content="0;URL=https://external.example/">',
    '<h1>Authentication required</h1>', '<input type="password">',
    '<meta name="robots" content="nofollow">', '<base href="https://foreign.example/">',
    '<link rel="canonical" href="https://foreign.example/">', '<a href="/press">Read</a>'.repeat(301),
  ]) await expect(inspect({ ...sample, html: html + heading })).rejects.toThrow(/bounded|restricts|Conflicting/);
  await expect(organizationRoutes(w, product, first)).rejects.toThrow("Inspect");
  expect(network.get).not.toHaveBeenCalled();
});

it("uses one pinned anonymous HTTPS request and no destination traffic in a live ledger, with refresh failures blocking old reviews", async () => {
  const directory = mkdtempSync(join(tmpdir(), "organization-routes-"));
  const live = new Workspace(join(directory, "test.sqlite"), false, browser);
  try {
    live.create(launch);
    await expect(inspect(sample, live)).rejects.toThrow("rehearsal");
    await expect(inspect({ ...sample, intent: "public-read" }, live)).rejects.toThrow("Supply");
    expect(network.lookup).not.toHaveBeenCalled();
    network.lookup.mockResolvedValue([{ address: "93.184.216.34" }]);
    function respond(statusCode: number, headers: Record<string, string>) {
      network.get.mockImplementationOnce((_, send) => {
        const body = heading + '<a href="mailto:press@market.example.org">Contact</a><a href="/newsroom">Newsroom</a>';
        send(Object.assign(Readable.from([Buffer.from(body)]), { statusCode, headers }));
        return new EventEmitter();
      });
    }
    respond(200, { "content-type": "text/html", "set-cookie": "ignored=value" });
    const report = await inspect(publicRead, live);
    expect(report.source).toMatchObject({ origin: "page", url: publicRead.url });
    expect(report.routes).toHaveLength(2);
    const review = choose(report);
    expect(await organizationRoutes(live, product, review)).toMatchObject({ operation: "select", permissionGranted: false });
    expect(network.lookup).toHaveBeenCalledTimes(1);
    expect(network.get).toHaveBeenCalledTimes(1);
    const request = network.get.mock.calls[0][0];
    expect(request).toMatchObject({ hostname: "93.184.216.34", servername: "market.example.org",
      path: "/contact", rejectUnauthorized: true, agent: false, headers: { Host: "market.example.org" } });
    expect(JSON.stringify(request.headers)).not.toMatch(/authorization|cookie|referer/iu);
    respond(302, { location: "/newsroom" });
    await expect(inspect(publicRead, live)).rejects.toThrow("redirected");
    await expect(organizationRoutes(live, product, review)).rejects.toThrow("Inspect");
    expect(network.get).toHaveBeenCalledTimes(2);
    network.lookup.mockImplementationOnce(() => {
      live.run(product, "pause", { reason: "Pause before connection" });
      return Promise.resolve([{ address: "93.184.216.34" }]);
    });
    await expect(inspect(publicRead, live)).rejects.toThrow("paused");
    expect(network.get).toHaveBeenCalledTimes(2);
    expect(live.tables(product).actions.list()).toEqual([]);
    expect(live.tables(product).contacts.list()).toEqual([]);
    live.run(product, "resume", { reason: "New read" });
    network.lookup.mockImplementationOnce(() => {
      live.run(product, "pause", { reason: "Pause during lookup" });
      live.run(product, "resume", { reason: "Rechecked" });
      return Promise.resolve([{ address: "93.184.216.34" }]);
    });
    await expect(inspect(publicRead, live)).rejects.toThrow("paused");
    expect(network.get).toHaveBeenCalledTimes(2);
  } finally {
    live.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
