// spec/engine/index.md, "Story: Research markets and search visibility"
import { EventEmitter } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import type { RequestOptions } from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { Schema as S } from "effect";
import { afterEach, aroundAll, beforeEach, expect, it, vi } from "vitest";
import { session } from "../src/assistant-tools.ts";
import { discovery } from "../src/discovery.ts";
import { Workspace } from "../src/engine.ts";
import { fingerprint } from "../src/ledger.ts";
import { marketMap } from "../src/market-map.ts";
import { pressWatch, withFeedBrowser } from "../src/press-watch.ts";
import { inspectHtml, inspectPages, type ResearchBrowser } from "../src/research.ts";
import { planLaunch } from "../src/strategy.ts";
import { visibility } from "../src/visibility.ts";
import { setupReview } from "./chat-review-fixture.ts";

const network = vi.hoisted(() => ({
  lookup: vi.fn<(host: string) => Promise<{ address: string }[]>>(),
  get: vi.fn<(options: RequestOptions, respond: (body: Readable) => void) => EventEmitter>(),
}));

vi.mock("node:dns/promises", () => ({ lookup: network.lookup }));
vi.mock("node:https", () => ({ get: network.get }));

let browser: ResearchBrowser;
aroundAll(async run => {
  await Workspace.withResearchBrowser(shared => {
    browser = shared;
    return run();
  });
  expect(browser.closed).toBe(true);
  expect(browser.connected).toBe(false);
});
afterEach(() => {
  expect(browser.activeContexts).toBe(0);
});

beforeEach(() => {
  network.lookup.mockReset();
  network.get.mockReset();
});

function reply(statusCode: number, html: string | Buffer = "", headers: Record<string, string> = {}, onResponse?: () => void) {
  network.get.mockImplementationOnce((_, respond) => {
    respond(Object.assign(Readable.from([typeof html === "string" ? Buffer.from(html) : html]), {
      statusCode,
      headers: { "content-type": "text/html; charset=UTF-8", ...headers },
    }));
    onResponse?.();
    return new EventEmitter();
  });
}

function assistantEvidence(w: Workspace, id: string) {
  const call = session(w, id);
  const jsonrpc = "2.0";
  call({ jsonrpc, id: 1, method: "initialize", params: {
    protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "local", version: "1" },
  } });
  call({ jsonrpc, method: "notifications/initialized" });
  const result = S.decodeUnknownSync(S.Struct({ result: S.Struct({
    content: S.NonEmptyArray(S.Struct({ text: S.fromJsonString(S.Struct({ sharedEvidence: S.Int })) })),
  }) }));
  return () => result(call({ jsonrpc, id: 2, method: "tools/call", params: { name: "gtm_status", arguments: {} } }))
    .result.content[0].text.sharedEvidence;
}

const allowPublicRead = () => true;
const source = "https://acme.test/";
const empty = { title: "", summary: "", facts: [], profiles: {}, recommendations: [] };

it("reads public market evidence and company references without following links or executing the page", async () => {
  const page = await inspectHtml(source, `
    <title>Acme &amp; Co</title>
    <meta name="description" content="Warehouse planning for small retailers.">
    <link rel="canonical" href="/">
    <link rel="preconnect" href="https://unused.invalid/">
    <script type="application/ld+json">
      {"@graph":[{"@type":"Organization","sameAs":["https://www.linkedin.com/company/acme/?trk=abc","mailto:personal@acme.test"]},
                 {"@type":"Person","sameAs":"https://github.com/personal"}]}
    </script>
    <script>document.title = "Script ran"; document.cookie = "tracking=1"</script>
    <style>.hidden { display: none }</style>
    <nav><a href="/pricing?utm_source=test#plans">Pricing</a><a href="/login">Account</a></nav>
    <main>
      <h1>Warehouse planning</h1>
      <h2>Who uses Acme?</h2><p>We serve 60 shops in Oregon.</p>
      <p>We serve 60 shops in Oregon.</p>
      <p hidden>Hidden text</p><p class="hidden">Hidden claim</p>
      <p>Contact Jane&#64;acme.test</p><p>Jane [at] acme [dot] test</p>
      <img src="https://unused.invalid/media"><iframe src="https://unused.invalid/frame"></iframe>
      <a href="mailto:jane@acme.test">Email</a>
      <a href="https://linkedin.com/in/personal">Founder</a>
      <a href="https://github.com/personal">Author</a>
      <a href="https://x.com/acme/status/123">Post</a>
      <a href="https://acme.test.evil.test/about">External</a>
      <a href="https://x.com.evil.test/acme">External</a>
      <a href="https://user:password@acme.test/team">Private</a>
      <a href="http://acme.test/careers">Insecure</a>
      <a href="/contact?email=jane%40acme.test">Personal</a>
      <a href="/unrelated">Other</a>
    </main>
    <footer>
      <a href="https://x.com/acme?ref=tracker">Follow us</a><a href="/about">About</a>
      <a href="https://github.com/personal">Website by Jane</a>
      <a href="https://www.youtube.com/@acme">Acme videos</a>
    </footer>
  `, browser);
  expect(page.error).toBeUndefined();
  expect(page).toMatchObject({ url: source, title: "Acme & Co", summary: "Warehouse planning for small retailers." });
  expect(page.profiles).toEqual({
    about: source + "about",
    pricing: source + "pricing",
    linkedin: "https://www.linkedin.com/company/acme/",
    x: "https://x.com/acme",
    youtube: "https://www.youtube.com/@acme",
  });
  expect(page.facts.filter(fact => fact.includes("60 shops"))).toEqual(["We serve 60 shops in Oregon."]);
  expect(page.facts.join(" ")).toContain("JSON-LD types include Organization, Person");
  expect(JSON.stringify(page)).not.toMatch(/hidden|script ran|jane|personal|tracking|unused|password/i);
  expect(page.recommendations).toEqual([]);
  expect(network.lookup).not.toHaveBeenCalled();
  expect(network.get).not.toHaveBeenCalled();
});

it("keeps adjacent public restrictions without promoting hidden material, neighboring panels or footers", async () => {
  const paragraph = "Order individual tickets here.";
  const primary = "<h1>Walking tours</h1><p>" + paragraph + "</p>";
  const longer = "Visible notice ".repeat(45);
  const html = "<main>" + primary + "</main><p>We serve school groups.</p>" +
    "<p hidden>Invisible restriction</p><p aria-hidden='TRUE'>Unlisted visitors</p>" +
    "<p style='display:none'>Hidden notice</p><p>Private visitor@example.org</p><p>" + longer + "</p>" +
    "<aside><p>Sidebar promotion</p></aside><footer><p>Footer promotion</p></footer><nav><p>Navigation text</p></nav>";
  const page = await inspectHtml(source, html, browser);
  expect(page.summary).toBe(paragraph);
  expect(page.facts).toEqual(["Walking tours", paragraph, "We serve school groups.", longer.slice(0, 400)]);
  expect(network.lookup).not.toHaveBeenCalled();
  expect(network.get).not.toHaveBeenCalled();
});

it("reuses only the offline browser and closes separate contexts even when an inspection throws", async () => {
  const inspected = browser.inspections;
  await expect(browser.withContext(async context => {
    expect(browser.activeContexts).toBe(1);
    await context.addCookies([{ url: source, name: "synthetic", value: "one" }]);
    expect((await context.cookies()).map(cookie => cookie.name)).toEqual(["synthetic"]);
    const page = await context.newPage();
    const responses: string[] = [];
    context.on("response", response => { responses.push(response.url()); });
    const [blocked] = await Promise.all([
      page.waitForEvent("requestfailed"),
      page.setContent('<body><p>Original</p><script>document.querySelector("p").remove()</script><img src="https://unused.invalid/pixel">'),
    ]);
    expect(blocked.url()).toBe("https://unused.invalid/pixel");
    expect(blocked.failure()).toBeTruthy();
    expect(await page.locator("p").textContent()).toBe("Original");
    expect(responses).toEqual([]);
    throw new Error("Inspection ended");
  })).rejects.toThrow("Inspection ended");
  expect(browser.activeContexts).toBe(0);
  expect(browser.connected).toBe(true);
  await browser.withContext(async context => {
    expect(context.pages()).toEqual([]);
    expect(await context.cookies()).toEqual([]);
  });
  expect(browser.inspections - inspected).toBe(2);
  expect(browser.activeContexts).toBe(0);
  const retired = await Workspace.withResearchBrowser(scope => Promise.resolve(scope));
  await expect(inspectPages([source], retired, allowPublicRead)).rejects.toThrow(/active offline/u);
  expect(network.lookup).not.toHaveBeenCalled();
  expect(network.get).not.toHaveBeenCalled();
});

it("distinguishes quoted claims from SEO and answer suggestions on incomplete pages", async () => {
  const page = await inspectHtml(source, `
    <meta name="robots" content="NOINDEX, nosnippet">
    <script type="application/ld+json">{oops</script>
    <p>Acme measures inventory daily.</p>
  `, browser);
  expect(page.summary).toBe("Acme measures inventory daily.");
  expect(page.facts).toContain(page.summary);
  expect(page.facts.join(" ")).not.toMatch(/ranking|AI answers/);
  const actions = page.recommendations.join(" ");
  for (const signal of ["title", "meta description", "H1", "canonical", "noindex", "snippet", "invalid JSON", "AI answers"]) {
    expect(actions).toContain(signal);
  }
});

it("declines sign-ins, client redirects and empty or oversized documents without evidence", async () => {
  for (const [html, reason] of [
    ['<title>Portal</title><input type="password">', "Authentication"],
    ['<meta http-equiv="refresh" content="0;url=https://unused.invalid/"><p>Redirect</p>', "redirect"],
    ["<h1>Verify you are human</h1>", "challenge"],
    ["<script>document.write('Not a public fact')</script>", "No public text"],
    ["x".repeat(2 * 1024 * 1024 + 1), "2 MiB"],
  ]) {
    const result = await inspectHtml(source, html, browser);
    expect(result.error).toContain(reason);
    expect(result).toMatchObject(empty);
  }
  expect(network.lookup).not.toHaveBeenCalled();
  expect(network.get).not.toHaveBeenCalled();
});

it("refuses unsafe targets and prohibited social hosts before DNS", async () => {
  const urls = [
    "not a url", "file:///etc/hosts", "http://acme.com", "https://acme.com:8443/",
    "https://user:password@acme.com/", "https://acme.com/?token=secret", "https://acme.com/%6cogin", "https://login.acme.com/",
    "https://localhost.", "https://printer.local", "https://intranet", "https://db.internal",
    "https://127.1", "https://0x7f000001", "https://[::ffff:127.0.0.1]", "https://169.254.169.254",
    "https://www.linkedin.com./company/acme", "https://m.facebook.com/acme", "https://x.com/acme",
  ];
  const pages = await inspectPages(urls, browser, allowPublicRead);
  expect(pages).toHaveLength(urls.length);
  expect(JSON.stringify(pages)).not.toMatch(/password|secret/);
  for (const page of pages) {
    expect(page.error).toBeTruthy();
    expect(page).toMatchObject(empty);
  }
  expect(network.lookup).not.toHaveBeenCalled();
  expect(network.get).not.toHaveBeenCalled();
});

const address = "93.184.216.34";

it("refuses the entire DNS answer when even one address is non-public", async () => {
  for (const unsafe of ["10.2.3.4", "100.64.0.1", "169.254.169.254", "192.168.0.1", "198.18.0.1",
    "::1", "::ffff:10.1.2.3", "fc00::1", "fe80::1", "64:ff9b::7f00:1", "2002:7f00:1::", "2001:db8::1"]) {
    network.lookup.mockResolvedValueOnce([{ address }, { address: unsafe }]);
    const [result] = await inspectPages(["https://example.org"], browser, allowPublicRead);
    expect(result.error).toMatch(/private/);
    expect(result).toMatchObject(empty);
  }
  expect(network.get).not.toHaveBeenCalled();
});

it("finishes each page before resolving the next and returns sanitized failures in order", async () => {
  const ipv6 = "2606:4700:4700::1111";
  network.lookup.mockResolvedValueOnce([{ address: ipv6 }]).mockRejectedValueOnce(new Error("private DNS detail"));
  reply(503);
  const pending = inspectPages(["https://example.org/", "https://example.com/"], browser, allowPublicRead);
  expect(network.lookup).toHaveBeenCalledTimes(1);
  const pages = await pending;
  expect(network.get).toHaveBeenCalledTimes(1);
  expect(network.get.mock.calls[0][0].hostname).toBe(ipv6);
  expect(pages.map(page => page.url)).toEqual(["https://example.org/", "https://example.com/"]);
  expect(pages[0].error).toContain("503");
  expect(pages[1].error).toBeTruthy();
  expect(pages[1]).toMatchObject(empty);
  expect(pages[1]).toMatchObject({ requestedUrl: "https://example.com/", finalUrl: null });
  expect(JSON.stringify(pages)).not.toContain("private DNS detail");
});

it("pins the verified address through same-origin redirects, never forwards cookies and preserves TLS identity", async () => {
  network.lookup.mockResolvedValueOnce([{ address }]).mockResolvedValueOnce([{ address: "10.0.0.2" }]);
  reply(302, "", { location: "/market", "set-cookie": "session=secret" });
  reply(401);
  const [page, later] = await inspectPages(["https://example.org/start", "https://example.org/again"], browser, allowPublicRead);
  expect(page.error).toContain("401");
  expect(page).toMatchObject(empty);
  expect(later.error).toMatch(/private/);
  expect(network.lookup).toHaveBeenCalledWith("example.org", { all: true, order: "ipv4first" });
  expect(network.get.mock.calls.map(([options]) => options.path)).toEqual(["/start", "/market"]);
  for (const [options] of network.get.mock.calls) {
    expect(options).toMatchObject({
      hostname: address, servername: "example.org", headers: { Host: "example.org" }, agent: false, rejectUnauthorized: true,
    });
    expect(JSON.stringify(options.headers)).not.toMatch(/cookie|secret|authorization/i);
  }
});

it("stops unsafe redirects and refuses non-HTML, failed and oversized responses", async () => {
  network.lookup.mockResolvedValue([{ address }]);
  reply(301, "", { location: "//other.org/landing" });
  reply(307, "", { location: "https://127.0.0.1/" });
  reply(302, "", { location: "/auth/login" });
  reply(403, "<p>Private</p>");
  reply(200, "media", { "content-type": "video/mp4" });
  reply(200, "x".repeat(2 * 1024 * 1024 + 1));
  const paths = ["/cross", "/private", "/redirect", "/unavailable", "/media", "/large"];
  const results = await inspectPages(paths.map(path => "https://example.org" + path), browser, allowPublicRead);
  expect(network.get.mock.calls.map(([options]) => options.path)).toEqual(paths);
  const reasons = ["redirect", "redirect", "redirect", "403", "HTML", "2 MiB"];
  for (const [index, result] of results.entries()) {
    expect(result.error).toContain(reasons[index]);
    expect(result).toMatchObject(empty);
  }
});

it("caps redirect loops and refuses protocol downgrades before opening another connection", async () => {
  network.lookup.mockResolvedValue([{ address }]);
  for (let hop = 0; hop < 4; hop++) reply(308, "", { location: "/loop" });
  reply(302, "", { location: "http://example.org/target" });
  const [loop, downgrade] = await inspectPages(["https://example.org/loop", "https://example.org/start"], browser, allowPublicRead);
  expect(loop.error).toContain("Too many redirects");
  expect(downgrade.error).toContain("Blocked");
  expect(network.get).toHaveBeenCalledTimes(5);
});

it("observes the final source and isolates successful pages on either side of a failed request", async () => {
  network.lookup.mockResolvedValue([{ address }]);
  reply(302, "", { location: "/market" });
  reply(200, '<title>Retail</title><h1>Oregon market</h1><a href="/pricing">Pricing</a>', { "x-robots-tag": "noindex" });
  reply(429);
  reply(200, "<p>Public page</p>");
  const inspected = browser.inspections;
  const [first, failed, last] = await inspectPages(["https://example.org", "https://example.org/busy", "https://example.com"], browser, allowPublicRead);
  expect(browser.inspections - inspected).toBe(2);
  expect(browser.activeContexts).toBe(0);
  expect(network.lookup).toHaveBeenCalledTimes(3);
  expect(network.get).toHaveBeenCalledTimes(4);
  expect(first.url).toBe("https://example.org/market");
  expect(first).toMatchObject({ requestedUrl: "https://example.org/", finalUrl: first.url, redirectedFrom: ["https://example.org/"] });
  expect(first.facts).toContain("Oregon market");
  expect(first.profiles).toEqual({ pricing: "https://example.org/pricing" });
  expect(first.recommendations.join(" ")).toContain("noindex");
  expect(failed.error).toContain("429");
  expect(last.facts).toEqual(["Public page"]);
  expect(last.title).toBe("");
  expect(last.profiles).toEqual({});
  expect(last.recommendations.join(" ")).not.toContain("noindex");
});

// spec/engine/index.md, "Story: Research markets and search visibility"
// spec/engine/index.md, "Story: Coordinate parallel agents"
it("keeps the current live page authoritative across document imports, withdrawals and failures", async () => {
  const dir = mkdtempSync(join(tmpdir(), "research-evidence-"));
  const workspace = new Workspace(join(dir, "live.sqlite"), false, browser);
  try {
    const id = "acme";
    const url = "https://example.org/market";
    const markets = ["Oregon"];
    const goal = "Review venues";
    workspace.create({ brief: { id, name: "Acme", url, description: "Venue research", markets,
      goals: [goal], audience: "Owners", channels: ["research"] } });
    visibility(workspace, id, { op: "plan", queries: [{ id: "walks", url, topic: "guided walks", query: "Where are guided walks?",
      engine: "search", language: "en", location: "Oregon", surface: "search" }] });
    const company = () => marketMap(workspace, id, { segment: "Guided walks", goal, markets, titles: ["Director"],
      companies: [{ name: "Acme", domain: "example.org" }] }).companies[0];
    const pasted = { url, html: "<p>Acme stopped guided walks in Oregon.</p>" };
    await workspace.research(id, pasted);
    expect(visibility(workspace, id)).toMatchObject({ queries: [{ page: { status: "unmeasured", evidence: null } }] });
    network.lookup.mockResolvedValue([{ address }]);
    const read = { intent: "public-read", urls: [url] };
    const claim = "Acme offers guided walks in Oregon.";
    reply(200, "<p>" + claim + "</p>");
    const [page] = await workspace.research(id, read);
    expect(page).toMatchObject({ origin: "page", usable: true, facts: [claim] });
    const shared = assistantEvidence(workspace, id);
    const entry = { url, observedOn: new Date(page.at).toISOString().slice(0, 10), claim, reviewer: "Owner", note: "Share claim with assistant" };
    workspace.run(id, "attest", entry);
    expect(shared()).toBe(1);
    const [document] = await workspace.research(id, pasted);
    expect(document.usable).toBe(true);
    await workspace.research(id, { ...pasted, url: url + "/notes" });
    expect(visibility(workspace, id)).toMatchObject({ queries: [{ page: { status: "observed", topicCovered: true,
      evidence: { origin: "page", facts: [claim] } } }] });
    expect(company()).toMatchObject({ decision: "shortlist", observations: [{ origin: "page", status: "current" }] });
    const task = workspace.claim(id, { taskId: "evidence", agent: "researcher" });
    expect(task.prompt).toContain(claim);
    expect(task.prompt).not.toContain(document.facts[0]);
    const report = { status: "ready", sources: [{ id: "s", url, claim, observedOn: new Date(page.at).toISOString().slice(0, 10) }],
      deliverables: task.deliverables.map(name => ({ name, content: claim, sourceIds: ["s"] })), gaps: [], nextStep: "Review." };
    expect(workspace.run(id, "report", { taskId: task.taskId, token: task.token, report })).toMatchObject({
      report: { status: "ready" }, provenance: [{ origin: "observed", capture: "page", supported: true }],
    });
    reply(200, "<p>Acme is in Oregon.</p>");
    await workspace.research(id, read);
    await workspace.research(id, { url, html: "<p>" + claim + "</p>" });
    expect(company()).toMatchObject({ decision: "gap", matchedTerms: [] });
    expect(workspace.run(id, "plan")).toContainEqual(expect.objectContaining({ id: "evidence", status: "blocked" }));
    expect(shared()).toBe(0);
    workspace.run(id, "attest", entry);
    expect(shared()).toBe(1);
    expect(workspace.run(id, "plan")).toContainEqual(expect.objectContaining({ id: "evidence", status: "ready",
      provenance: [expect.objectContaining({ origin: "attested", supported: true })] }));
    reply(503);
    reply(200, "<p>" + claim + "</p>");
    await workspace.research(id, { ...read, urls: [url, url + "?utm_source=guide"] });
    expect(company()).toMatchObject({ decision: "refresh", observations: [{ origin: "page", status: "unavailable" }] });
    expect(shared()).toBe(0);
    expect(visibility(workspace, id)).toMatchObject({ queries: [{ page: { status: "unavailable", topicCovered: null,
      evidence: { error: "Page unavailable (HTTP 503)." } } }] });
    reply(200, "<p>" + claim + "</p>");
    await workspace.research(id, read);
    expect(company().decision).toBe("shortlist");
    expect(workspace.run(id, "plan")).toContainEqual(expect.objectContaining({ id: "evidence", status: "ready" }));
    expect(network.get).toHaveBeenCalledTimes(5);
    reply(302, "", { location: "/relocated" });
    reply(200, "<p>" + claim + "</p>");
    const [landing] = await workspace.research(id, read);
    expect(landing).toMatchObject({ origin: "page", requestedUrl: url, finalUrl: publisherUrl + "relocated", facts: [claim] });
    await workspace.research(id, { url, html: "<p>" + claim + "</p>" });
    expect(workspace.run(id, "plan")).toContainEqual(expect.objectContaining({ id: "evidence", status: "blocked" }));
    expect(visibility(workspace, id)).toMatchObject({ queries: [{ page: { status: "unavailable", topicCovered: null } }] });
    expect(workspace.run(id, "research-review", { url })).toMatchObject({
      blocked: true, sources: [{ origin: "page", status: "redirected", activeClaims: [], finalUrl: landing.url }],
    });
    expect(network.get).toHaveBeenCalledTimes(7);
  } finally {
    workspace.close();
    rmSync(dir, { recursive: true, force: true });
  }
}, 120_000);

const productId = "acme";
const publisherUrl = "https://example.org/";
const feedUrl = publisherUrl + "news.xml";
const press = { op: "read", intent: "public-read", productId, publisherUrl, feedUrl, topics: ["museums"] };
const feedType = { "content-type": 'application/rss+xml; charset="UTF-8"' };
const rss = '<rss version="2.0"><channel><title>Weekly</title><link>https://example.org/</link>' +
  '<item><title>Museums reopen</title><link>https://example.org/arts</link><author>Robin Lake</author>' +
  '<pubDate>Mon, 06 Jan 2025 12:00:00 GMT</pubDate></item></channel></rss>';
const atom = '<feed xmlns="http://www.w3.org/2005/Atom"><title>Weekly</title><link href="https://example.org/"/>' +
  '<link rel="self" href="https://example.org/news.xml"/><entry><title>Museums reopen</title>' +
  '<link href="https://example.org/arts"/><author><name>Mira Vale</name></author>' +
  '<updated>2025-01-06T12:00:00Z</updated></entry></feed>';
const pressBrief = { id: productId, name: "Acme", url: publisherUrl, description: "Venue research", markets: ["Oregon"],
  goals: ["Review venues"], audience: "Owners", channels: ["research"] };

// spec/engine/index.md, "Story: Prepare a paced campaign from sourced agent work"
// spec/engine/index.md, "Story: Coordinate parallel agents"
it("holds earlier supplied and shared claims across campaign and assistant review until an authoritative recheck", async () => {
  const w = new Workspace(":memory:", true, browser);
  try {
    const { brief, consent, run, selection } = setupReview(w);
    const read = (fact: string) => w.research(brief.id, { url: consent.url, html: "<p>" + fact + "</p>" });
    const review = () => run("chat-review", selection);
    const campaign = () => run("campaign-preview", selection.input);
    await read(consent.claim);
    expect(campaign()).toMatchObject({ preview: selection.preview });
    expect(review()).toMatchObject({ status: "private" });
    const [partial] = await read("Audio walks are under revision.");
    expect(partial.usable).toBe(true);
    expect(() => campaign()).toThrow("current sourced report");
    expect(() => review()).toThrow(/eligibility/);
    expect(w.tables(brief.id).actions.list()).toEqual([]);
    const [verified] = await read(consent.claim);
    expect(verified.at).toBe(partial.at);
    expect(campaign()).toMatchObject({ preview: selection.preview });
    expect(review()).toMatchObject({ status: "private" });
    expect(network.lookup).not.toHaveBeenCalled();
  } finally { w.close(); }
}, 90_000);

// spec/engine/index.md, "Story: Coordinate parallel agents"
it("orders fresh independent attestations after a withdrawal on a frozen clock and retains unrelated evidence", async () => {
  const w = new Workspace(":memory:", true, browser);
  try {
    w.create({ brief: pressBrief });
    const run = (command: string, value: unknown = {}) => w.run(productId, command, value);
    run("advance", { milliseconds: 0 });
    const url = publisherUrl + "launch";
    const claim = "Guided visits are open.";
    const observedOn = new Date(w.now()).toISOString().slice(0, 10);
    const entry = { url, claim, observedOn, reviewer: "Owner", note: "Share claim with assistant" };
    const read = (fact: string) => w.research(productId, { url, html: "<p>" + fact + "</p>" });
    const shared = assistantEvidence(w, productId);
    await read(claim);
    run("attest", entry);
    run("attest", { ...entry, url: url + "#pilot" });
    run("attest", { ...entry, claim: "The office opens on Monday." });
    run("attest", { ...entry, url: publisherUrl + "independent" });
    expect(shared()).toBe(4);
    const [removed] = await read("A new schedule is due.");
    expect(shared()).toBe(2);
    expect(run("attest", entry)).toMatchObject({ at: removed.at });
    expect(shared()).toBe(3);
    await read("A new schedule is due.");
    expect(shared()).toBe(3);
    await read(claim);
    expect(shared()).toBe(4);
    await read("A new schedule is due.");
    expect(shared()).toBe(2);
  } finally { w.close(); }
}, 90_000);

it("holds a usable legacy page until a new public request records matching provenance", async () => {
  const w = new Workspace(":memory:", true, browser);
  try {
    w.create({ brief: pressBrief });
    const tables = w.tables(productId);
    const url = publisherUrl + "legacy";
    const fact = "Historical pilot offer.";
    const at = w.now() - 86_400_000;
    const legacy = { ...empty, at, url, facts: [fact], origin: "page" as const, usable: true };
    w.store.transaction(() => {
      tables.captures.put(fingerprint(legacy), legacy, at, "legacy capture");
      tables.research.put(fingerprint(url), legacy, at, "legacy observation");
    });
    const review = () => w.run(productId, "research-review", { url });
    expect(review()).toMatchObject({ blocked: true, sources: [{ status: "unverified", activeClaims: [],
      history: [{ available: false, requestedUrl: null, finalUrl: null }] }] });
    const assignment = w.claim(productId, { taskId: "evidence", agent: "researcher" });
    expect(assignment.prompt).not.toContain(fact);
    network.lookup.mockResolvedValue([{ address }]);
    reply(200, "<p>" + fact + "</p>");
    const [fresh] = await w.research(productId, { intent: "public-read", urls: [url] });
    expect(review()).toMatchObject({ blocked: false, sources: [{ status: "current", requestedUrl: url, finalUrl: url,
      activeClaims: [{ text: fact }], history: [{ available: false }, { available: true }] }] });
    const submit = (task: typeof assignment, when: number) => w.run(productId, "report", {
      taskId: task.taskId, token: task.token, report: { status: "ready", nextStep: "Review.", gaps: [],
        sources: [{ id: "page", claim: fact, url, observedOn: new Date(when).toISOString().slice(0, 10) }],
        deliverables: task.deliverables.map(name => ({ name, content: fact, sourceIds: ["page"] })) },
    });
    expect(submit(assignment, at)).toMatchObject({ report: { status: "blocked" } });
    const renewed = w.claim(productId, { taskId: "evidence", agent: "researcher" });
    expect(renewed.prompt).toContain(fact);
    expect(submit(renewed, fresh.at)).toMatchObject({ report: { status: "ready" } });
  } finally { w.close(); }
}, 90_000);

it("withholds relative queries in current and historical claims while preserving the original digest", async () => {
  const w = new Workspace(":memory:", true, browser);
  try {
    w.create({ brief: pressBrief });
    const url = publisherUrl + "guide?ref=not-displayed";
    const hidden = "View /tour?session=sample";
    const encoded = "Continue ../offers%3Fcode=private";
    const safe = "Can I visit?";
    await w.research(productId, { url, html: "<p>" + hidden + "</p><p>" + encoded + "</p><p>" + safe + "</p>" });
    const review = () => w.run(productId, "research-review", { url });
    const withheld = [hidden, encoded].map(value => ({ digest: fingerprint(value), text: null }));
    const first = review();
    expect(first).toMatchObject({ sources: [{ url: publisherUrl + "guide", activeClaims: [...withheld, { text: safe }] }] });
    await w.research(productId, { url, html: "<p>" + safe + "</p>" });
    const latest = review();
    expect(latest).toMatchObject({ sources: [{ history: [{ addedClaims: [...withheld, { text: safe }] }, { removedClaims: withheld }] }] });
    expect(JSON.stringify([first, latest])).not.toMatch(/session|sample|code=|not-displayed|private/iu);
  } finally { w.close(); }
}, 90_000);

// spec/engine/index.md, "Story: Freeze operations and separate product accounts"
it("stops before the first GET, the next redirect and the next batch lookup without committing a partial refresh", async () => {
  const dir = mkdtempSync(join(tmpdir(), "research-stop-"));
  const file = join(dir, "workspace.sqlite");
  const w = new Workspace(file, true, browser);
  const operator = new Workspace(file);
  try {
    w.create({ brief: pressBrief });
    const first = publisherUrl + "first";
    const read = { intent: "public-read", urls: [first, publisherUrl + "next"] };
    const pause = () => operator.run(productId, "pause", { reason: "Hold research" });
    const resume = () => operator.run(productId, "resume", { reason: "Reviewed" });
    const lock = () => operator.run(productId, "lockdown", { reason: "Freeze", reviewer: "Owner" });
    const tables = w.tables(productId);
    const [saved] = await w.research(productId, { url: first, html: "<p>Existing observation</p>" });
    const inspected = browser.inspections;
    network.lookup.mockResolvedValue([{ address }]).mockImplementationOnce(() => {
      pause();
      return Promise.resolve([{ address }]);
    });
    await expect(w.research(productId, read)).rejects.toThrow(/paused/);
    expect(network.lookup).toHaveBeenCalledTimes(1);
    expect(network.get).not.toHaveBeenCalled();
    await expect(w.research(productId, read)).rejects.toThrow(/paused/);
    expect(network.lookup).toHaveBeenCalledTimes(1);
    resume();
    reply(302, "", { location: "/landing" }, lock);
    await expect(w.research(productId, read)).rejects.toThrow(/paused/);
    expect(network.lookup).toHaveBeenCalledTimes(2);
    expect(network.get.mock.calls.map(([request]) => request.path)).toEqual(["/first"]);
    resume();
    await expect(w.research(productId, read)).rejects.toThrow(/paused/);
    operator.run(productId, "unlock", { reason: "Reviewed", reviewer: "Owner" });
    reply(503, "", {}, pause);
    await expect(w.research(productId, read)).rejects.toThrow(/paused/);
    expect(network.lookup).toHaveBeenCalledTimes(3);
    expect(network.get).toHaveBeenCalledTimes(2);
    resume();
    reply(200, "<p>Do not commit</p>");
    reply(200, "<p>Stopped</p>", {}, pause);
    await expect(w.research(productId, read)).rejects.toThrow(/paused/);
    expect(network.lookup).toHaveBeenCalledTimes(5);
    expect(network.get.mock.calls.map(([request]) => request.path)).toEqual(["/first", "/first", "/first", "/next"]);
    expect(browser.inspections - inspected).toBe(1);
    expect(tables.captures.list()).toEqual([saved]);
    expect(tables.research.list()).toEqual([saved]);
    const audit = w.store.verify();
    expect(w.run(productId, "research-review")).toMatchObject({
      operationsPaused: true, blocked: false, sources: [{ url: first, origin: "document", activeClaims: [{ text: "Existing observation" }] }],
    });
    expect(w.store.verify()).toEqual(audit);
    resume();
    const unlock = () => operator.run(productId, "unlock", { reason: "Ready", reviewer: "Owner" });
    for (const interrupt of [() => { pause(); resume(); }, () => { lock(); unlock(); }]) {
      const attempts = network.get.mock.calls.length;
      const lookups = network.lookup.mock.calls.length;
      reply(200, "<p>Withdrawn request</p>", {}, interrupt);
      await expect(w.research(productId, read)).rejects.toThrow(/paused/);
      expect(network.lookup).toHaveBeenCalledTimes(lookups + 1);
      expect(network.get).toHaveBeenCalledTimes(attempts + 1);
      expect(browser.inspections - inspected).toBe(1);
      expect(tables.research.list()).toEqual([saved]);
      expect(tables.captures.list()).toEqual([saved]);
    }
    w.create({ brief: { ...pressBrief, id: "other" } });
    reply(200, "<p>Fresh scope</p>", {}, () => { operator.run("other", "pause", { reason: "Unrelated" }); });
    expect(await w.research(productId, { ...read, urls: [first] })).toMatchObject([{ facts: ["Fresh scope"] }]);
    expect(tables.captures.list()).toHaveLength(2);
  } finally {
    operator.close();
    w.close();
    rmSync(dir, { recursive: true, force: true });
  }
}, 90_000);

// spec/engine/index.md, "Story: Freeze operations and separate product accounts"
// spec/engine/index.md, "Story: Plan a launch from product evidence"
it("rechecks permission for discovery hops and rejects a superseded research batch before another lookup", async () => {
  const w = new Workspace(":memory:", true, browser);
  try {
    w.create({ brief: pressBrief });
    const url = publisherUrl + "guide";
    const intent = "public-read";
    const inspected = browser.inspections;
    network.lookup.mockResolvedValue([{ address }]);
    reply(307, "", { location: "/other" }, () => {
      w.run(productId, "pause", { reason: "Stop discovery" });
    });
    await expect(discovery(w, productId, { url, intent })).rejects.toThrow(/paused/);
    expect(network.get).toHaveBeenCalledTimes(1);
    w.run(productId, "resume", { reason: "Reviewed" });
    reply(302, "", { location: "/continued" });
    reply(200, "<h1>Public guide</h1>");
    expect(await discovery(w, productId, { url, intent })).toMatchObject({ origin: "page", page: { redirected: true } });
    reply(200, "<p>Old scope</p>", {}, () => {
      const amendment = { brief: { ...pressBrief, audience: "Museums" }, reason: "Change audience" };
      const { preview } = S.decodeUnknownSync(S.Struct({ preview: S.String }))(w.run(productId, "brief-review", amendment));
      w.run(productId, "brief-review", { ...amendment, preview, reviewer: "Operator" });
    });
    await expect(w.research(productId, { intent, urls: [url, publisherUrl] })).rejects.toThrow(/brief changed/);
    expect(network.get.mock.calls.map(([request]) => request.path)).toEqual(["/guide", "/guide", "/continued", "/guide"]);
    expect(network.lookup).toHaveBeenCalledTimes(3);
    expect(browser.inspections - inspected).toBe(1);
    expect(w.tables(productId).captures.list()).toEqual([]);
    expect(w.tables(productId).research.list()).toEqual([]);
    reply(302, "", { location: "/never" }, () => {
      w.run(productId, "pause", { reason: "Stop discovery" });
      w.run(productId, "resume", { reason: "Another operation may begin" });
    });
    await expect(discovery(w, productId, { url, intent })).rejects.toThrow(/paused/);
    expect(network.get).toHaveBeenCalledTimes(5);
    expect(browser.inspections - inspected).toBe(1);
  } finally { w.close(); }
}, 90_000);

// spec/engine/index.md, "Story: Prepare a paced campaign from sourced agent work"
// spec/engine/index.md, "Story: Coordinate parallel agents"
// spec/engine/index.md, "Story: Review one exact action before release"
it("retires each redirected source, keeps dated captures intact and holds the original campaign across reopen", async () => {
  const dir = mkdtempSync(join(tmpdir(), "research-campaign-"));
  const file = join(dir, "workspace.sqlite");
  const w = new Workspace(file, true, browser);
  try {
    const { product } = w.create({ brief: { ...pressBrief, channels: ["email"] } });
    const run = (command: string, value: unknown = {}) => w.run(productId, command, value);
    run("advance", { milliseconds: 0 });
    const a = publisherUrl + "visits", b = publisherUrl + "season", c = publisherUrl + "program";
    const intent = "public-read";
    const claim = "Guided walks are available.";
    const other = "Open on Saturdays.";
    const now = "Self-guided tours only.";
    const firstHtml = "<p>" + claim + "</p>";
    network.lookup.mockResolvedValue([{ address }]);
    reply(200, firstHtml);
    reply(200, "<p>" + other + "</p>");
    reply(200, "<p>Former program</p>");
    const [first, middle, destination] = await w.research(productId, { intent, urls: [a, b, c] });
    const observedOn = new Date(first.at).toISOString().slice(0, 10);
    for (const step of planLaunch(product.brief)) {
      if (step.id === "review") break;
      const task = w.claim(productId, { taskId: step.id, agent: "researcher" });
      const sources = [{ id: "visit", url: a, observedOn, claim }, { id: "season", url: b, observedOn, claim: other }];
      const report = { status: "ready", sources, gaps: [], nextStep: "Review the draft.",
        deliverables: task.deliverables.map(name => ({ name, content: "Consider a walk at {{company}}.", sourceIds: ["visit", "season"] })) };
      expect(run("report", { taskId: step.id, token: task.token, report })).toMatchObject({ report: { status: "ready" } });
    }
    run("account", { id: "studio", sender: "studio@field.example", postalAddress: "100 Example Plaza, NY", dailyCap: 8,
      warmupDay: 1, channel: "email", linkFree: true, suspended: false, risk: 0 });
    for (const id of ["one", "two"]) {
      run("contact", { id, name: "Visitor", company: "West Hall", segment: "Venue", role: "buyer",
        profiles: { email: id + "@west.example" }, sources: ["https://west.example/team"], timeZone: "UTC",
        basis: "consent", permission: "Requested an outline", minor: false, banned: false,
        fit: { audience: true, market: true, stage: true, size: true } });
    }
    const request = { id: "walks", accountId: "studio", taskId: "prepare-email", deliverable: "message-preview",
      segment: "Venue", subject: "A visit", limit: 2 };
    const { preview } = S.decodeUnknownSync(S.Struct({ preview: S.String }))(run("campaign-preview", request));
    run("campaign-draft", { ...request, preview });
    const tables = w.tables(productId);
    const [approved, draft] = tables.actions.list();
    run("approve", { id: approved.packet.id, fingerprint: approved.fingerprint, reviewer: "Operator" });
    expect(run("research-review")).toMatchObject({ blocked: false, affectedDraftCount: 0 });
    const actions = tables.actions.list();
    run("advance", { milliseconds: 86_400_000 });
    reply(301, "", { location: "/season" });
    reply(308, "", { location: "/program" });
    reply(200, "<p>" + now + "</p><script>document.title='never display'</script><p>Call 212 555 0134</p>");
    const [landing] = await w.research(productId, { intent, urls: [a + "#schedule"] });
    expect(landing).toMatchObject({ requestedUrl: a, finalUrl: c, url: c, redirectedFrom: [a, b], usable: true, origin: "page" });
    expect(tables.captures.list()).toEqual([first, middle, destination, landing]);
    for (const prior of [first, middle, destination]) {
      expect(run("research-history", { url: prior.url })).toEqual([prior, landing]);
    }
    expect(run("plan")).toContainEqual(expect.objectContaining({ id: "evidence", status: "blocked" }));
    expect(() => run("approve", { id: draft.packet.id, fingerprint: draft.fingerprint, reviewer: "Operator" }))
      .toThrow("Campaign evidence changed");
    expect(() => run("campaign-preview", request)).toThrow("current sourced report");
    expect(tables.actions.list()).toEqual(actions);
    run("lockdown", { reviewer: "Owner", reason: "Review evidence" });
    const reader = new Workspace(file, true, browser);
    try {
      const audit = reader.store.verify();
      const review = (value: unknown = {}) => reader.run(productId, "research-review", value);
      const report = review();
      expect(report).toMatchObject({
        productId, blocked: true, operationsPaused: true, affectedDraftCount: 2,
        sources: [
          { url: a, requestedUrl: a, finalUrl: c, status: "redirected", blocked: true, activeClaims: [], affectedDraftCount: 2,
            history: [{ at: first.at }, { at: landing.at, available: false, redirected: true, removedClaims: [{ text: claim }], addedClaims: [] }] },
          { url: b, requestedUrl: a, finalUrl: c, blocked: true, activeClaims: [], affectedDraftCount: 2,
            history: [{ at: middle.at }, { removedClaims: [{ text: other }] }] },
          { url: c, requestedUrl: a, finalUrl: c, origin: "page", blocked: false, affectedDraftCount: 0,
            activeClaims: [{ text: now }, { text: null }], history: [{ at: destination.at },
              { addedClaims: [{ text: now }, { text: null }], removedClaims: [{ text: "Former program" }] }] },
        ],
      });
      const removed = review({ url: a });
      expect(removed).toMatchObject({ affectedDraftCount: 2, sources: [{ url: a }] });
      expect(removed).toHaveProperty("sources.0.provenance",
        expect.arrayContaining([expect.objectContaining({ taskId: "evidence", observedOn, supported: false, origin: "failed" })]));
      expect(JSON.stringify(report)).not.toMatch(/@|212 555|never display|West Hall|Operator|Consider a walk|<script>|sourceIds/);
      expect(() => review({ url: a, html: "<p>Replace</p>" })).toThrow();
      expect(() => review({ url: a + "?token=hidden" })).toThrow();
      expect(() => review({ url: publisherUrl + "unknown" })).toThrow();
      expect(reader.store.verify()).toEqual(audit);
      expect(network.lookup).toHaveBeenCalledTimes(4);
      expect(network.get).toHaveBeenCalledTimes(6);
    } finally { reader.close(); }
    run("unlock", { reviewer: "Owner", reason: "Recheck" });
    reply(200, firstHtml);
    reply(200, "<p>" + other + "</p>");
    const [again] = await w.research(productId, { intent, urls: [a, b] });
    expect(run("research-history", { url: a })).toEqual([first, landing, again]);
    const restored = run("research-review", { url: a });
    expect(restored).toMatchObject({ blocked: false, affectedDraftCount: 0, sources: [{ activeClaims: [{ text: claim }] }] });
    expect(restored).toHaveProperty("sources.0.provenance",
      expect.arrayContaining([expect.objectContaining({ observedOn, supported: true, capture: "page", digest: fingerprint(first) })]));
    expect(run("approve", { id: draft.packet.id, fingerprint: draft.fingerprint, reviewer: "Operator" }))
      .toMatchObject({ state: { phase: "Approved" } });
  } finally {
    w.close();
    rmSync(dir, { recursive: true, force: true });
  }
}, 120_000);

it("keeps a newer redirect when another batch finishes late on the same clock", async () => {
  const w = new Workspace(":memory:", true, browser);
  try {
    w.create({ brief: pressBrief });
    w.run(productId, "advance", { milliseconds: 0 });
    const a = publisherUrl + "old", b = publisherUrl + "@venue", c = publisherUrl + "next";
    const intent = "public-read";
    network.lookup.mockResolvedValue([{ address }]).mockResolvedValueOnce([{ address }]).mockImplementationOnce(async () => {
      await w.research(productId, { intent, urls: [a] });
      return [{ address }];
    });
    reply(200, "<p>Stale claim</p>");
    reply(302, "", { location: "/@venue" });
    reply(200, "<p>Current claim</p>");
    reply(200, "<p>Uncommitted</p>");
    await expect(w.research(productId, { intent, urls: [a, c] })).rejects.toThrow(/newer refresh/);
    expect(network.get.mock.calls.map(([request]) => request.path)).toEqual(["/old", "/old", "/@venue", "/next"]);
    expect(w.tables(productId).captures.list()).toMatchObject([{ requestedUrl: a, finalUrl: b, facts: ["Current claim"] }]);
    const report = w.run(productId, "research-review");
    expect(report).toMatchObject({ sources: [
      { url: a, requestedUrl: a, finalUrl: null, finalDigest: fingerprint(b), status: "redirected", activeClaims: [] },
      { url: null, sourceDigest: fingerprint(b), status: "current", activeClaims: [{ text: "Current claim" }] },
    ] });
    expect(JSON.stringify(report)).not.toMatch(/@venue|Stale claim|Uncommitted/);
  } finally { w.close(); }
}, 90_000);

it("keeps failed redirects separate from blocked targets and does not invent captures at a frozen clock", async () => {
  const w = new Workspace(":memory:");
  try {
    w.create({ brief: pressBrief });
    w.run(productId, "advance", { milliseconds: 0 });
    const a = publisherUrl + "start", b = publisherUrl + "public", c = publisherUrl + "unrelated";
    const intent = "public-read";
    network.lookup.mockResolvedValue([{ address }]);
    reply(200, "<p>Original</p>");
    reply(200, "<p>Destination</p>");
    reply(200, "<p>Independent</p>");
    const [first, second, third] = await w.research(productId, { intent, urls: [a, b, c] });
    reply(302, "", { location: "/public" });
    reply(503, "<p>Withheld response</p>");
    const [failure] = await w.research(productId, { intent, urls: [a] });
    expect(failure).toMatchObject({ ...empty, url: b, requestedUrl: a, finalUrl: b, usable: false });
    expect(failure.error).toContain("503");
    const review = (url: string) => w.run(productId, "research-review", { url });
    expect(review(a)).toMatchObject({ blocked: true, sources: [{ status: "redirected", activeClaims: [] }] });
    expect(review(b)).toMatchObject({ blocked: true, sources: [{ status: "unavailable", activeClaims: [],
      history: [{ available: true }, { available: false, removedClaims: [], unverifiedClaims: [{ text: "Destination" }] }] }] });
    reply(302, "", { location: "/unrelated?token=hidden" });
    const [refused] = await w.research(productId, { intent, urls: [a] });
    expect(refused).toMatchObject({ url: a, requestedUrl: a, finalUrl: a, usable: false });
    expect(refused.error).toContain("Blocked");
    expect(review(c)).toMatchObject({ blocked: false, sources: [{ activeClaims: [{ text: "Independent" }] }] });
    expect(w.run(productId, "research-history", { url: a })).toEqual([first, failure, refused]);
    expect(w.run(productId, "research-history", { url: b })).toEqual([second, failure]);
    expect(network.get.mock.calls.map(([request]) => request.path)).toEqual(["/start", "/public", "/unrelated", "/start", "/public", "/start"]);
    reply(200, "<p>Original</p>");
    const [restored] = await w.research(productId, { intent, urls: [a] });
    expect(restored.at).toBe(first.at);
    expect(w.tables(productId).captures.list()).toEqual([first, second, third, failure, refused, restored]);
    expect(w.run(productId, "research-history", { url: a })).toEqual([first, failure, refused, restored]);
    const before = w.store.verify();
    await expect(w.research(productId, { intent, urls: [a, b + "?token=hidden"] })).rejects.toThrow(/HTTPS/);
    expect(w.store.verify()).toEqual(before);
    expect(network.lookup).toHaveBeenCalledTimes(6);
    expect(network.get).toHaveBeenCalledTimes(7);
    expect(JSON.stringify([w.tables(productId).captures.list(), w.run(productId, "research-review")]))
      .not.toMatch(/hidden|Withheld response/);
  } finally { w.close(); }
}, 120_000);

it("pins one reviewed feed per read and separates real observations from later imports on a simulated clock", () => withFeedBrowser(async feed => {
  const w = new Workspace(":memory:");
  try {
    w.create({ brief: pressBrief });
    w.run(productId, "advance", { milliseconds: 86_400_000 });
    network.lookup.mockResolvedValue([{ address }]);
    const before = Date.now();
    reply(200, rss, { ...feedType, "set-cookie": "ignored=private" });
    expect(await pressWatch(w, productId, press, feed)).toMatchObject({ op: "read", simulated: true,
      feeds: [{ origin: "feed", publisherUrl, feedUrl, seen: 1, matched: 1, inserted: 1 }] });
    reply(200, atom, { "content-type": "application/atom+xml" });
    await pressWatch(w, productId, press, feed);
    const after = Date.now();
    await pressWatch(w, productId, { op: "refresh", productId, topics: press.topics, observedAt: new Date(w.now()).toISOString(),
      feeds: [{ publisherUrl, xml: rss.replace("Robin Lake", "Local Writer") }] }, feed);
    const saved = await pressWatch(w, productId, {}, feed);
    if (saved.op !== "report") throw new Error("Expected press report");
    expect(saved.history).toMatchObject([
      { origin: "document", feedUrl: null, format: "rss" },
      { origin: "feed", feedUrl, format: "atom", articles: [{ bylines: ["Mira Vale"] }] },
      { origin: "feed", feedUrl, format: "rss", articles: [{ bylines: ["Robin Lake"] }] },
    ]);
    for (const snapshot of saved.history.slice(1)) {
      expect(Date.parse(snapshot.observedAt)).toBeGreaterThanOrEqual(before);
      expect(Date.parse(snapshot.observedAt)).toBeLessThanOrEqual(after);
      expect(snapshot.recordedAt).toBe(w.now());
    }
    expect(saved.rows).toMatchObject([{ origin: "document", byline: "Local Writer" }, { origin: "feed", feedUrl, byline: "Mira Vale" }]);
    expect(saved.publications).toHaveLength(2);
    expect(w.tables(productId).contacts.list()).toEqual([]);
    expect(w.tables(productId).actions.list()).toEqual([]);
    expect(network.lookup).toHaveBeenCalledTimes(2);
    expect(network.get).toHaveBeenCalledTimes(2);
    for (const [options] of network.get.mock.calls) {
      expect(options).toMatchObject({ hostname: address, servername: "example.org", path: "/news.xml", agent: false,
        rejectUnauthorized: true, headers: { Host: "example.org", "Accept-Encoding": "identity" } });
      expect(JSON.stringify(options.headers)).not.toMatch(/cookie|private|authorization|referer/i);
    }
    expect(feed.contexts()).toHaveLength(0);
  } finally { w.close(); }
}), 90_000);

it("refuses unreviewed or unsafe feeds before a request and discards changed, redirected or unsupported sources", () => withFeedBrowser(async feed => {
  const w = new Workspace(":memory:");
  try {
    w.create({ brief: pressBrief });
    const audit = w.store.verify();
    for (const change of [
      { intent: undefined }, { productId: undefined }, { productId: "other" }, { observedAt: "2025-01-08T00:00:00Z" },
      { topics: ["health"] }, { feedUrl: "https://other.org/feed" }, { feedUrl: feedUrl + "?utm_source=tracker" },
      { feedUrl: feedUrl + "#ref" }, { feedUrl: publisherUrl + "signin/feed" }, { feedUrl: "https://user@example.org/feed" },
      { publisherUrl: "https://x.com/", feedUrl: "https://x.com/feed" }, { feeds: [{ publisherUrl, xml: rss }] },
    ]) await expect(pressWatch(w, productId, { ...press, ...change }, feed)).rejects.toThrow();
    expect(network.lookup).not.toHaveBeenCalled();
    network.lookup.mockResolvedValueOnce([{ address }, { address: "127.0.0.1" }]).mockResolvedValue([{ address }]);
    await expect(pressWatch(w, productId, press, feed)).rejects.toThrow("private");
    expect(network.get).not.toHaveBeenCalled();
    reply(302, "", { ...feedType, location: "/other.xml" });
    await expect(pressWatch(w, productId, press, feed)).rejects.toThrow("redirect");
    expect(network.get).toHaveBeenCalledTimes(1);
    const invalid: Record<string, string>[] = [
      {}, { "content-type": "text/xml; charset=ISO-8859-1" }, { ...feedType, "content-encoding": "gzip" },
      { ...feedType, "content-length": "1000001" },
    ];
    for (const headers of invalid) {
      reply(200, rss, headers);
      await expect(pressWatch(w, productId, press, feed)).rejects.toThrow();
    }
    for (const xml of [
      "é".repeat(500_001), Buffer.of(0xff), '<?xml version="1.0" encoding="ISO-8859-1"?>' + rss,
      "<!DOCTYPE rss>" + rss, atom.replace("news.xml", "other.xml"),
      rss.replace("Mon, 06 Jan 2025", "01 Jan 2999"), rss.replace(".org/arts", ".com/arts"),
    ]) {
      reply(200, xml, { "content-type": "application/xml" });
      await expect(pressWatch(w, productId, press, feed)).rejects.toThrow();
    }
    expect(w.store.verify()).toEqual(audit);
    const pending = pressWatch(w, productId, press, feed);
    const calls = network.get.mock.calls.length;
    w.run(productId, "pause", { reason: "Hold research" });
    await expect(pending).rejects.toThrow("paused");
    expect(network.get).toHaveBeenCalledTimes(calls);
    w.run(productId, "resume", { reason: "Reviewed" });
    reply(200, rss, feedType, () => {
      w.run(productId, "lockdown", { reason: "Freeze the feed", reviewer: "Owner" });
      w.run(productId, "unlock", { reason: "Reviewed", reviewer: "Owner" });
    });
    await expect(pressWatch(w, productId, press, feed)).rejects.toThrow(/paused/);
    expect(await pressWatch(w, productId, {}, feed)).toMatchObject({ rows: [], history: [] });
    reply(200, rss, feedType, () => {
      const amendment = { brief: { ...pressBrief, audience: "Museums" }, reason: "Change audience" };
      const { preview } = S.decodeUnknownSync(S.Struct({ preview: S.String }))(w.run(productId, "brief-review", amendment));
      w.run(productId, "brief-review", { ...amendment, preview, reviewer: "Operator" });
    });
    await expect(pressWatch(w, productId, press, feed)).rejects.toThrow("brief changed");
    expect(await pressWatch(w, productId, {}, feed)).toMatchObject({ rows: [], history: [] });
    expect(feed.contexts()).toHaveLength(0);
  } finally { w.close(); }
}), 90_000);
