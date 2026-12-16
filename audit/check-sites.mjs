import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const root = process.cwd();
assert.equal(process.argv.length, 3, "Usage: node check-sites.mjs OUTPUT");
const output = resolve(process.argv[2]);
mkdirSync(output, { recursive: true });
const { chromium } = createRequire(join(root, "package.json"))("playwright");
const load = file => import(pathToFileURL(file).href);
const { prepareWebsites } = await load(join(root, "emulators/website-bundle.mjs"));
const run = "film-" + randomUUID();
const home = mkdtempSync(join(tmpdir(), "autogtm-sites-"));
const cases = {
  craigslist: ["bicycle", "bike"],
  linkedin: ["product designer", "lantern"],
  x: ["Lantern", "launch"],
  tiktok: ["North Star", "sky"],
  instagram: ["Sunrise", "sunrise"],
  facebook: ["picnic", "picnic"],
  chase: ["Electric", "power"],
  youtube: ["Solar System", "solar"],
  spotify: ["Moonlit", "moon"],
  instacart: ["Honeycrisp", "apples"],
  uber: ["Penn Station", "station"],
  taskrabbit: ["Furniture assembly", "desk"],
  wikipedia: ["Solar System", "solar"],
  google: ["Observatory", "lantern"],
  cloudflare: ["lantern.test", "lantern"],
  gmail: ["Observatory", "m1"],
  gcal: ["Planning", "planning"],
};
const records = [];
const save = () => writeFileSync(join(output, "sites.json"), JSON.stringify(records, null, 2) + "\n");
let browser, server;

async function api(url, data) {
  assert.equal(new URL(url).origin, server.origin);
  assert.equal(new URL(url).search, "?run=" + run);
  const response = await fetch(url, {
    redirect: "error", signal: AbortSignal.timeout(10000),
    ...(data && {method: "POST", headers: {"content-type": "application/json"}, body: JSON.stringify(data)}),
  });
  assert.equal(response.status, 200, url);
  return response.json();
}

async function exercise(site, record) {
  const { id, url } = site;
  const [query, expected] = cases[id];
  const state = async (phase, term = "") => {
    const s = await api(site.stateUrl);
    assert.deepEqual([s.site, s.run, s.phase, s.query], [id, run, phase, term]);
    return s;
  };
  const failures = [];
  const context = await browser.newContext({
    acceptDownloads: false, serviceWorkers: "block", viewport: { width: 1280, height: 720 },
    locale: "en-US", timezoneId: "America/New_York", deviceScaleFactor: 1,
  });
  try {
    context.setDefaultTimeout(8500);
    await context.routeWebSocket("**/*", socket => { failures.push("WebSocket denied"); return socket.close(); });
    await context.route("**/*", async route => {
      const req = route.request();
      const target = new URL(req.url());
      const deny = reason => { failures.push(reason); return route.abort("blockedbyclient"); };
      if (target.origin !== server.origin || target.username || target.password) return deny("Off-site request");
      if (req.method() !== "GET") {
        const form = new URLSearchParams(req.postData() ?? "");
        const op = form.get("operation");
        const allowed = op === "search" && form.get(site.search.field) === query ||
          id === "gmail" && op === "star" && form.get("item") === expected;
        if (req.method() !== "POST" || target.href !== url || !allowed || form.size !== 3 || !form.has("version"))
          return deny("Unexpected website action " + op);
      }
      const response = await route.fetch({ maxRedirects: 0, maxRetries: 0, timeout: 8500 });
      try {
        const loc = response.headers().location;
        if (loc && new URL(loc, target).href !== url) return await deny("Unexpected redirect");
        if (response.status() >= 400) failures.push(target.pathname + " HTTP " + response.status());
        await route.fulfill({ response });
      } finally {
        await response.dispose();
      }
    });
    await state("guest");
    await api(site.actionsUrl, { action: "signIn" });
    await state("challenge");
    await api(site.actionsUrl, { action: "verify", approved: true });
    const initial = await state("active");
    assert(initial.results.some(row => row.id === expected));
    if (id === "craigslist") assert.equal(initial.readOnly, true);
    const page = await context.newPage();
    page.on("pageerror", error => failures.push(error.message));
    assert.equal((await page.goto(url, { waitUntil: "load" }))?.status(), 200);
    if (id === "craigslist") assert.equal(await page.locator('[data-action="post"],[data-action="compose"],[data-action="reply"]').count(), 0);
    const form = page.getByRole("search");
    const field = form.locator("input:not([type=hidden]), textarea").and(form.getByLabel(site.search.label, { exact: true }));
    const button = form.getByRole("button", { name: "Search", exact: true });
    assert.equal(await button.getAttribute("data-story"), 'spec/index.md, "Story: Find and select"');
    assert.equal(await button.getAttribute("data-quint"), "search");
    assert.equal(await field.getAttribute("name"), site.search.field);
    const capture = filename => page.screenshot({ path: join(output, filename), type: "jpeg", quality: 78, animations: "disabled" });
    await capture(record.image);
    await field.fill(query);
    await button.click();
    const status = page.getByRole("status").filter({ hasText: query });
    await status.waitFor({ state: "visible" });
    record.status = (await status.innerText()).trim();
    assert(record.status.includes(query));
    const found = await state("active", query);
    assert.notEqual(found.version, initial.version);
    assert(found.results.length < initial.results.length);
    const match = found.results.find(row => row.id === expected);
    assert(match, "Expected result " + expected + " missing");
    record.matches = found.results.length;
    record.item = match.id;
    record.result = match.title;
    if (id === "gmail") {
      const star = page.getByRole("button", {name: "Star " + match.title, exact: true});
      assert.equal(await star.getAttribute("data-action"), "star");
      assert.equal(await star.getAttribute("data-quint"), "participate");
      assert.equal(await star.getAttribute("data-story"), 'spec/index.md, "Story: Participate on a site"');
      await star.click();
      const starred = page.getByRole("button", {name: "Unstar " + match.title, exact: true});
      await starred.waitFor({state: "visible"});
      assert.equal((await page.reload())?.status(), 200);
      assert.equal(await starred.getAttribute("aria-pressed"), "true");
      const mailbox = await state("active", query);
      assert(mailbox.history.some(e => e.kind === "star" && e.target === expected));
      record.result += " · Star retained after reload";
    }
    assert.equal(page.url(), url);
    record.resultImage = id + "-result.jpeg";
    await capture(record.resultImage);
    assert.deepEqual(failures, []);
  } finally {
    await context.close();
    await api(site.resetUrl, {});
    const reset = await state("guest");
    assert.deepEqual(reset.history, []);
    record.reset = true;
  }
}

try {
  save();
  const { VIBESTACK_EMULATORS_DIR: checkout } = prepareWebsites(root, home, true);
  for (const [file, expected] of Object.entries({
    "src/server.ts": "f9ee116a52c6a6151c9c8ec9fa8490a5b4781a5b018351a92280a396ae1e40dd",
    "src/catalog.ts": "6b966b10baee0098c537996278889fab508183fa8a29a403220b1a38020b0b35",
    "src/workspace.ts": "729b7cb8ccccb86426c41fe9fc23121291016c05200c82ef65e24b93de7fff6b",
    "src/page.ts": "b4cbf46cb9023c73ad3a09d4a2c5a2753592c205e4aed1c60ac5ee03dfb4fd5a",
    "qa/consumer.mjs": "d52831e96472f36725a6b8ee8ab0d4b5552c76fc077f486b0d011950993734a7",
  })) assert.equal(createHash("sha256").update(readFileSync(join(checkout, file))).digest("hex"), expected, "Unexpected source for bebfcd2 " + file);
  const { startTwins } = await load(join(checkout, "src/server.ts"));
  const { discoverWebsiteTwins } = await load(join(checkout, "qa/consumer.mjs"));
  server = await startTwins({ port: 0 });
  assert.match(server.origin, /^http:\/\/127\.0\.0\.1:\d+$/);
  const { sites } = await discoverWebsiteTwins({ baseUrl: server.origin, run, readOnlySites: ["craigslist"] });
  assert.deepEqual(sites.map(s => s.id).sort(), Object.keys(cases).sort());
  browser = await chromium.launch({ headless: true, args: ["--no-proxy-server", "--disable-background-networking", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"] });
  for (const site of sites) {
    const { id, title } = site;
    const [query] = cases[id];
    const action = "Search for “" + query + "”" + (id === "gmail" ? " and star the message" : "");
    const record = { id, title, action, result: "", passed: false, image: id + ".jpeg", query, run, reset: false };
    records.push(record);
    try {
      await exercise(site, record);
      record.passed = true;
    } catch (error) {
      record.error = error.stack ?? String(error);
      process.exitCode = 1;
    }
    save();
    process.stderr.write(id + " " + (record.passed ? record.result : record.error) + "\n");
  }
  assert.equal(records.filter(r => r.passed).length, 17);
} finally {
  try { await browser?.close(); }
  finally {
    try { await server?.close(); }
    finally { rmSync(home, { recursive: true, force: true }); }
  }
}
