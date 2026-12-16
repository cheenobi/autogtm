import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const root = process.cwd();
assert.equal(process.argv.length, 3, "Usage: node check-missions.mjs OUTPUT");
const output = resolve(process.argv[2]);
mkdirSync(output, { recursive: true });
const { chromium } = createRequire(join(root, "package.json"))("playwright");
const load = file => import(pathToFileURL(file).href);
const { prepareWebsites } = await load(join(root, "emulators/website-bundle.mjs"));
const run = "mission-" + randomUUID();
const home = mkdtempSync(join(tmpdir(), "autogtm-missions-"));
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
const save = () => writeFileSync(join(output, "missions.json"), JSON.stringify(records, null, 2) + "\n");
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


const story = {
  signIn: "Enter a simulation", verify: "Enter a simulation",
  search: "Find and select", selectItem: "Find and select", profile: "Find and select",
  readMessage: "Exchange messages", reply: "Exchange messages",
  participate: "Participate on a site",
  addToCart: "Review and confirm", review: "Review and confirm", checkout: "Review and confirm",
};
const orders = {
  chase: ["Review payment", "Schedule payment", 6420],
  instacart: ["Check out", "Place order", 329],
  taskrabbit: ["Review booking", "Confirm booking", 4200],
  uber: ["Review ride", "Request ride", 1625],
};

async function provider(path) {
  const url = new URL(path, server.origin);
  assert.equal(url.origin, server.origin);
  const response = await fetch(url, {redirect: "error", signal: AbortSignal.timeout(8000),
    headers: { "x-vibestack-namespace": run }});
  assert.equal(response.status, 200, "Provider readback " + path);
  return response.json();
}

async function crossCheck(id, match) {
  if (id === "gmail") {
    const base = "/gmail/v1/users/me/messages";
    const sent = await provider(base + "?labelIds=SENT");
    assert.equal(sent.resultSizeEstimate, 1);
    const [{ id, threadId }] = sent.messages;
    assert.equal(threadId, match.id);
    assert.match(id, /^sent-\d+$/);
    const message = await provider(base + "/" + id);
    assert.equal(message.threadId, match.id);
    assert.deepEqual(message.labelIds, ["SENT"]);
    assert.equal(Buffer.from(message.payload.body.data, "base64url").toString(), "Friday works for me.");
    return { path: base + "/" + id, thread: message.threadId, labels: message.labelIds, text: message.snippet };
  }
  if (id === "gcal") {
    const path = "/calendar/v3/calendars/primary/events/" + match.id;
    const event = await provider(path);
    assert.equal(event.summary, match.title);
    const response = event.attendees.find(a => a.self)?.responseStatus;
    assert.equal(response, "accepted");
    return { path, title: event.summary, response };
  }
  if (id === "cloudflare") {
    const path = "/client/v4/zones/lantern/dns_records?name=docs.lantern.test";
    const {success, result} = await provider(path);
    assert.equal(success, true);
    assert.equal(result.length, 1);
    const [{name, type, content}] = result;
    assert.deepEqual([name, type, content], ["docs.lantern.test", "A", "192.0.2.42"]);
    return { path, name, type, content };
  }
  if (id === "wikipedia") {
    const path = "/w/api.php?action=query&list=search&srsearch=solar&format=json";
    const {query} = await provider(path);
    const article = query.search.find(entry => entry.title === match.title);
    assert.equal(article?.snippet, "An edited planetary system.");
    return { path, title: article.title, snippet: article.snippet };
  }
}

async function exercise(site, record, taskFor) {
  const { id, url } = site;
  const [query, expected] = cases[id];
  const failures = [];
  let allow, current, page;
  const context = await browser.newContext({
    acceptDownloads: false, serviceWorkers: "block", viewport: {width: 1280, height: 800},
    locale: "en-US", timezoneId: "America/New_York", deviceScaleFactor: 1,
  });
  const capture = filename => page.screenshot({ path: join(output, filename), type: "jpeg",
    quality: 81, animations: "disabled", timeout: 9000 });
  const observe = async phase => {
    const next = await api(site.stateUrl);
    assert.deepEqual([next.site, next.run, next.phase], [id, run, phase]);
    assert.equal(next.readOnly ?? false, id === "craigslist");
    return next;
  };
  const verifyMission = async completed => {
    const task = await taskFor(id);
    assert.equal(task.completed, completed, id + " upstream mission");
    assert.equal(task.instruction, record.action);
    assert((await page.locator(".mission p").textContent()).includes(task.instruction));
    const label = (await page.locator(".mission summary").textContent()).trim();
    assert.equal(label, completed ? site.readOnly ? "Research complete" : "Task completed" : "Practice task");
    return label;
  };
  const step = async (name, action, scope = page) => {
    assert(site.actions.includes(action), id + " disallows " + action);
    if (site.readOnly) assert(["signIn", "verify", "search"].includes(action));
    const bound = Object.hasOwn(story, action) ? action : "participate";
    const control = scope.getByRole("button", {name, exact: true})
      .and(page.locator('[data-action="' + action + '"]')).first();
    assert.equal(await control.getAttribute("data-quint"), bound, name);
    assert.equal(await control.getAttribute("data-story"), 'spec/index.md, "Story: ' + story[bound] + '"', name);
    const before = current.version;
    allow = action;
    await control.click();
    await page.waitForLoadState("load");
    assert.equal(allow, undefined, "No form submitted for " + name);
    assert.equal(page.url(), url);
    current = await observe(action === "signIn" ? "challenge" : "active");
    assert.notEqual(current.version, before, "Unchanged state after " + name);
    record.steps.push({name, action, view: current.view});
    assert.deepEqual(failures, []);
    return current;
  };
  const last = (kind, target, text) => {
    const row = current.history.at(-1);
    assert.equal(row?.kind, kind);
    assert.equal(row.target, target);
    if (text !== undefined) assert.equal(row.text, text);
    return row;
  };
  try {
    context.setDefaultTimeout(8200);
    await context.routeWebSocket("**/*", socket => { failures.push("WebSocket denied"); return socket.close(); });
    await context.route("**/*", async route => {
      const req = route.request();
      const target = new URL(req.url());
      const deny = reason => { failures.push(reason); return route.abort("blockedbyclient"); };
      if (target.origin !== server.origin || target.username || target.password) return deny("Off-site request");
      if (req.method() !== "GET") {
        const form = new URLSearchParams(req.postData() ?? "");
        const op = form.get("operation");
        if (req.method() !== "POST" || target.href !== url || !allow || allow !== op ||
            form.get("version") !== current.version || (op === "search" && form.get(site.search.field) !== query) ||
            (op === "verify" && form.get("approved") !== "true"))
          return deny("Unexpected website action " + op);
        allow = undefined;
      }
      const response = await route.fetch({maxRedirects: 0, maxRetries: 0, timeout: 8500});
      try {
        const loc = response.headers().location;
        if (loc && new URL(loc, target).href !== url) return await deny("Unexpected redirect");
        if (response.status() >= 400) failures.push(target.pathname + " HTTP " + response.status());
        await route.fulfill({response});
      } finally {
        await response.dispose();
      }
    });
    page = await context.newPage();
    page.on("pageerror", error => failures.push(error.message));
    assert.equal((await page.goto(url))?.status(), 200);
    current = await observe("guest");
    assert.deepEqual(current.history, []);
    await verifyMission(false);
    await step("Sign in", "signIn");
    await step("Approve", "verify");
    if (site.readOnly) assert.equal(await page.locator('[data-action="post"],[data-action="compose"],[data-action="reply"]').count(), 0);
    const form = page.getByRole("search");
    const field = form.locator("input:not([type=hidden]), textarea").and(form.getByLabel(site.search.label, { exact: true }));
    assert.equal(await field.getAttribute("name"), site.search.field);
    await field.fill(query);
    await step("Search", "search", form);
    assert.equal(current.query, query);
    const match = current.results.find(row => row.id === expected);
    assert(match, "Expected result " + expected);
    record.item = match.title;
    const status = page.getByRole("status").filter({hasText: query});
    await status.waitFor({state: "visible"});
    assert((await status.innerText()).includes(query));
    if (id !== "craigslist") {
      await verifyMission(false);
      await step(match.title, id === "gmail" ? "readMessage" : "selectItem");
      assert.equal(current.selected, match.id);
    }
    const fill = value => page.locator('[name="text"]:visible:not([type=hidden])').fill(value);
    switch (id) {
      case "craigslist":
        assert.equal(record.action, "Use search for read-only research.");
        assert.deepEqual(current.history, []);
        record.result = "Read-only result · " + match.title;
        break;
      case "google":
        assert.equal(current.view, "item");
        record.result = "Opened " + match.title;
        break;
      case "linkedin":
      case "facebook":
        await step(match.author, "profile");
        assert.equal(current.view, "profile");
        await step(id === "linkedin" ? "Connect" : "Add friend", "friend");
        last("friend", match.author);
        assert((await page.locator("main").innerText()).includes("Request sent"));
        record.result = "Request sent to " + match.author;
        break;
      case "x":
      case "instagram":
      case "youtube":
        await page.getByRole("textbox", {name: "Add a comment", exact: true}).fill("Wonderful!");
        await step("Comment", "comment");
        last("comment", match.id, "Wonderful!");
        assert((await page.locator("main").innerText()).includes("Wonderful!"));
        record.result = "Comment saved on " + match.title;
        break;
      case "tiktok":
        await step("Play", "play");
        last("play", match.id);
        await verifyMission(false);
        await page.locator("video").first().waitFor({state: "attached"});
        await page.waitForFunction(() => Array.from(document.querySelectorAll("video")).some(v => v.currentTime > 0 && !v.paused));
        record.playingImage = id + "-playing.jpeg";
        await capture(record.playingImage);
        await step("Pause", "pause");
        last("pause", match.id);
        assert.equal(current.history.at(-2).kind, "play");
        record.result = "Played and paused " + match.title;
        break;
      case "spotify":
        await fill("Late night");
        await step("Add to playlist", "playlist");
        last("playlist", match.id, "Late night");
        assert.equal((await page.locator(".sp-detail + .sp-in").innerText()).trim(), "Late night");
        record.result = match.title + " saved to Late night";
        break;
      case "gmail":
        await fill("Friday works for me.");
        await step("Reply", "reply");
        last("reply", match.id, "Friday works for me.");
        assert((await page.locator("main").innerText()).includes("Friday works for me."));
        record.result = "Reply saved in Sent and linked to the original thread";
        break;
      case "gcal":
        await step("Yes", "respond");
        last("respond", match.id, "Yes");
        record.result = "Accepted " + match.title;
        break;
      case "cloudflare":
        await page.locator('#desktop-sidebar input[aria-label="Filter navigation"]').fill("records");
        await page.locator("#desktop-sidebar li:not([hidden]) a").click();
        await fill("docs");
        await step("Add record", "addRecord");
        assert.equal(last("addRecord", match.id, "docs").detail, "192.0.2.42");
        record.result = "docs.lantern.test resolves to 192.0.2.42 in the fixture";
        break;
      case "wikipedia":
        await page.locator("#ca-viewsource a").click();
        await page.getByRole("textbox", {name: "Edit source", exact: true}).fill("An edited planetary system.");
        await step("Publish changes", "editArticle");
        last("editArticle", match.id, "An edited planetary system.");
        assert.equal(await page.locator("#overview p[lang=en]:visible").textContent(), "An edited planetary system.");
        record.result = "Article edit persisted in the search index";
        break;
      case "instacart":
      case "taskrabbit":
      case "uber":
      case "chase": {
        const [review, commit, cents] = orders[id];
        if (id === "instacart") {
          await step("Add to cart", "addToCart");
          assert.equal(current.totalCents, cents);
          assert.deepEqual(current.cart, [match.id]);
        }
        await step(review, "review");
        await verifyMission(false);
        const quote = JSON.parse(current.pending);
        assert.equal(quote.total, cents);
        assert.deepEqual(current.receipts, []);
        record.reviewImage = id + "-review.jpeg";
        await capture(record.reviewImage);
        await step(commit, "checkout");
        assert.deepEqual(current.receipts, [quote]);
        assert.equal(current.pending, "");
        assert.deepEqual(current.cart, []);
        const amount = "$" + (cents / 100).toFixed(2);
        assert.equal(await page.locator(".outcome strong").textContent(), amount);
        record.receipt = quote;
        record.result = quote.title + " · " + amount + " simulated";
        break;
      }
      default: throw new Error("No mission for " + id);
    }
    await verifyMission(true);
    assert.equal((await page.reload())?.status(), 200);
    assert.equal(page.url(), url);
    const persisted = await observe("active");
    assert.deepEqual(persisted, current);
    record.completion = await verifyMission(true);
    record.history = current.history;
    record.persisted = true;
    record.provider = await crossCheck(id, match);
    await capture(record.image);
    assert.deepEqual(failures, []);
  } catch (error) {
    record.problems = failures;
    if (page && !page.isClosed()) await capture(id + "-failure.jpeg").catch(() => undefined);
    throw error;
  } finally {
    await context.close();
    await api(site.resetUrl, {});
    const reset = await observe("guest");
    assert.deepEqual(reset.history, []);
    assert.equal(reset.query, "");
    assert.equal((await taskFor(id)).completed, false);
    record.reset = true;
  }
}

try {
  save();
  const { VIBESTACK_EMULATORS_DIR: checkout } = prepareWebsites(root, home, true);
  for (const [file, expected] of Object.entries({
    "src/tasks.ts": "41b60bb25dc2d5b135546c844ed2dbaa2c166eca8e079a3e7424434bd5d96a5c",
    "src/bridge.ts": "3f060dd658ef97593c676aed3b9aedb7a3116f97d2ad62a83ce3c73130d91764",
    "src/server.ts": "f9ee116a52c6a6151c9c8ec9fa8490a5b4781a5b018351a92280a396ae1e40dd",
    "src/catalog.ts": "6b966b10baee0098c537996278889fab508183fa8a29a403220b1a38020b0b35",
    "src/workspace.ts": "729b7cb8ccccb86426c41fe9fc23121291016c05200c82ef65e24b93de7fff6b",
    "src/page.ts": "b4cbf46cb9023c73ad3a09d4a2c5a2753592c205e4aed1c60ac5ee03dfb4fd5a",
    "qa/consumer.mjs": "d52831e96472f36725a6b8ee8ab0d4b5552c76fc077f486b0d011950993734a7",
  })) assert.equal(createHash("sha256").update(readFileSync(join(checkout, file))).digest("hex"), expected, "Unexpected source for bebfcd2 " + file);
  const { startTwins } = await load(join(checkout, "src/server.ts"));
  const { discoverWebsiteTwins, practiceTasks } = await load(join(checkout, "qa/consumer.mjs"));
  server = await startTwins({ port: 0 });
  assert.match(server.origin, /^http:\/\/127\.0\.0\.1:\d+$/);
  const catalog = await discoverWebsiteTwins({ baseUrl: server.origin, run, readOnlySites: ["craigslist"] });
  const { sites } = catalog;
  const taskFor = async id => (await practiceTasks(catalog)).find(t => t.id === id);
  assert.deepEqual(sites.map(s => s.id).sort(), Object.keys(cases).sort());
  browser = await chromium.launch({ headless: true, args: ["--no-proxy-server", "--disable-background-networking", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"] });
  for (const site of sites) {
    const { id, title } = site;
    const [query] = cases[id];
    const task = await taskFor(id);
    const record = {id, title, action: task.instruction, result: "", passed: false, image: id + ".jpeg",
      query, run, steps: [], reset: false, persisted: false, readOnly: site.readOnly ?? false};
    records.push(record);
    try {
      await exercise(site, record, taskFor);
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
