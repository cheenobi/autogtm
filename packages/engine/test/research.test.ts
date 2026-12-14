// spec/engine/index.md, "Story: Research markets and search visibility"
import { EventEmitter } from "node:events";
import type { RequestOptions } from "node:https";
import { Readable } from "node:stream";
import { beforeEach, expect, it, vi } from "vitest";
import { inspectHtml, inspectPages } from "../src/research.ts";

const network = vi.hoisted(() => ({
  lookup: vi.fn<(host: string) => Promise<{ address: string }[]>>(),
  get: vi.fn<(options: RequestOptions, respond: (body: Readable) => void) => EventEmitter>(),
}));

vi.mock("node:dns/promises", () => ({ lookup: network.lookup }));
vi.mock("node:https", () => ({ get: network.get }));

beforeEach(() => {
  network.lookup.mockReset();
  network.get.mockReset();
});

function reply(statusCode: number, html = "", headers: Record<string, string> = {}) {
  network.get.mockImplementationOnce((_, respond) => {
    respond(Object.assign(Readable.from([Buffer.from(html)]), {
      statusCode,
      headers: { "content-type": "text/html; charset=UTF-8", ...headers },
    }));
    return new EventEmitter();
  });
}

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
  `);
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

it("distinguishes quoted claims from SEO and answer suggestions on incomplete pages", async () => {
  const page = await inspectHtml(source, `
    <meta name="robots" content="NOINDEX, nosnippet">
    <script type="application/ld+json">{oops</script>
    <p>Acme measures inventory daily.</p>
  `);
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
    const result = await inspectHtml(source, html);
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
  const pages = await inspectPages(urls);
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
    const [result] = await inspectPages(["https://example.org"]);
    expect(result.error).toMatch(/private/);
    expect(result).toMatchObject(empty);
  }
  expect(network.get).not.toHaveBeenCalled();
});

it("finishes each page before resolving the next and returns sanitized failures in order", async () => {
  const ipv6 = "2606:4700:4700::1111";
  network.lookup.mockResolvedValueOnce([{ address: ipv6 }]).mockRejectedValueOnce(new Error("private DNS detail"));
  reply(503);
  const pending = inspectPages(["https://example.org/", "https://example.com/"]);
  expect(network.lookup).toHaveBeenCalledTimes(1);
  const pages = await pending;
  expect(network.get).toHaveBeenCalledTimes(1);
  expect(network.get.mock.calls[0][0].hostname).toBe(ipv6);
  expect(pages.map(page => page.url)).toEqual(["https://example.org/", "https://example.com/"]);
  expect(pages[0].error).toContain("503");
  expect(pages[1].error).toBeTruthy();
  expect(pages[1]).toMatchObject(empty);
  expect(JSON.stringify(pages)).not.toContain("private DNS detail");
});

it("pins the verified address through same-origin redirects, never forwards cookies and preserves TLS identity", async () => {
  network.lookup.mockResolvedValueOnce([{ address }]).mockResolvedValueOnce([{ address: "10.0.0.2" }]);
  reply(302, "", { location: "/market", "set-cookie": "session=secret" });
  reply(401);
  const [page, later] = await inspectPages(["https://example.org/start", "https://example.org/again"]);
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
  const results = await inspectPages(paths.map(path => "https://example.org" + path));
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
  const [loop, downgrade] = await inspectPages(["https://example.org/loop", "https://example.org/start"]);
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
  const [first, failed, last] = await inspectPages(["https://example.org", "https://example.org/busy", "https://example.com"]);
  expect(first.url).toBe("https://example.org/market");
  expect(first.facts).toContain("Oregon market");
  expect(first.profiles).toEqual({ pricing: "https://example.org/pricing" });
  expect(first.recommendations.join(" ")).toContain("noindex");
  expect(failed.error).toContain("429");
  expect(last.facts).toEqual(["Public page"]);
  expect(last.title).toBe("");
  expect(last.profiles).toEqual({});
  expect(last.recommendations.join(" ")).not.toContain("noindex");
});
