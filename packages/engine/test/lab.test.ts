// spec/engine/index.md, "Story: Test the marketing plan without provider credits"
import { chromium, type Browser, type Locator, type Page } from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";
import { startLab } from "../src/lab.ts";
import { channels } from "../src/strategy.ts";

const story = 'spec/engine/index.md, "Story: Test the marketing plan without provider credits"';
const prototype = new URL("../../../prototype/lab.html", import.meta.url).href;
let browser: Browser;
let lab: Awaited<ReturnType<typeof startLab>>;
beforeAll(async () => {
  lab = await startLab();
  browser = await chromium.launch();
}, 90000);
afterAll(async () => {
  try { await browser?.close(); } finally { await lab?.close(); }
}, 30000);

async function visit(run: (page: Page) => Promise<void>) {
  const context = await browser.newContext({ serviceWorkers: "block", acceptDownloads: false, javaScriptEnabled: false });
  context.setDefaultTimeout(15000);
  const unexpected: string[] = [];
  await context.routeWebSocket("**/*", socket => socket.close());
  await context.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin === lab.origin || url.href === prototype) return route.continue();
    unexpected.push(url.origin);
    return route.abort();
  });
  const page = await context.newPage();
  try {
    await run(page);
    expect(unexpected).toEqual([]);
  } finally {
    await context.close();
  }
}

async function activate(control: Locator, action: string) {
  expect(await control.getAttribute("data-story")).toBe(story);
  expect(await control.getAttribute("data-quint")).toBe(action);
  await control.click();
}

function press(page: Page, name: string, action = "labCommit") {
  return activate(page.getByRole("button", { name, exact: true }), action);
}

function follow(page: Page, name: string, action = "labCommit") {
  return activate(page.getByRole("link", { name, exact: true }).first(), action);
}

async function enter(page: Page, id: string) {
  await page.goto(lab.origin);
  const card = page.locator('a.card[href^="/' + id + '/"]');
  const name = await card.innerText();
  const label = name.split("\n")[0];
  await activate(page.getByRole("link", { name: label }).and(card), "labAccess");
  expect(await page.locator("input").count()).toBe(0);
  await press(page, "Use fixture account", "labAccess");
  expect(await page.locator("h1").innerText()).toBe("Second factor");
  await press(page, "Approve test challenge", "labAccess");
  expect(await page.locator("h1").innerText()).toBe("App authorization");
  await press(page, "Allow local access", "labAccess");
  expect(await page.locator("h1").innerText()).toBe(label);
  expect(await page.getByRole("feed").getByRole("article").count()).toBeGreaterThan(0);
}

test("the standalone prototype previews account, review and checkout", async () => {
  await visit(async page => {
    await page.goto(prototype);
    for (const [name, action] of [["Use fixture account", "labAccess"], ["Review fixture", "labCommit"], ["Preview checkout", "labCharge"]]) {
      await activate(page.getByText(name, { exact: true }), action);
    }
    expect(await page.getByRole("status").innerText()).toContain("500 cents");
  });
});

const operations = new Map([
  ["Save draft", "email press podcast partners referral creators vc sales"],
  ["Publish post", "x linkedin instagram facebook threads bluesky youtube tiktok mastodon pinterest reddit newsletter telegram github"],
  ["Share Reel", "instagram"],
  ["Comment", "linkedin x instagram facebook threads bluesky youtube tiktok pinterest mastodon reddit github newsletter community producthunt"],
  ["Send message", "email press podcast partners referral creators vc sales linkedin x instagram facebook threads bluesky tiktok mastodon pinterest reddit discord slack whatsapp sms telegram events"],
  ["Submit for review", "producthunt newswire directory community events"],
  ["Place test ad", "google-ads meta-ads linkedin-ads tiktok-ads x-ads"],
  ["Save record", "crm"],
  ["Generate preview", "image video chatgpt"],
  ["Match person", "apollo"],
]);
const readOnly = ["greenhouse", "lever", "ashby", "hackernews", "craigslist", "research", "seo", "aeo"];
const workspaces = [...channels, "greenhouse", "lever", "ashby", "apollo"];

test.each(workspaces)("walks the %s surface and checks stored effects after a reload", { timeout: 180000 }, async id => {
  await visit(async page => {
    await enter(page, id);
    const home = page.url();
    const visible = page.getByRole("feed").getByRole("article").first();
    const heading = await visible.getByRole("heading").innerText();
    await follow(page, heading);
    expect(await page.getByRole("feed").getByRole("article").count()).toBe(1);
    if (["instagram", "youtube", "facebook"].includes(id)) {
      expect(await page.getByRole("feed").getByRole("img").getAttribute("src")).toMatch(/^data:image\/svg\+xml/);
      expect(await page.locator("blockquote").count()).toBeGreaterThan(0);
    }
    await page.getByRole("searchbox").fill("no-match-9a33");
    await press(page, "Search");
    expect(await page.getByRole("feed").innerText()).toContain("No matching records");
    await page.goto(home);
    const names = [...operations].filter(([, ids]) => ids.split(" ").includes(id)).map(([op]) => op);
    expect(names.length === 0).toBe(readOnly.includes(id));
    for (const name of names) {
      if (name === "Comment") await follow(page, heading);
      await follow(page, name);
      await press(page, "Review fixture");
      const charge = name === "Place test ad" || id === "newswire";
      await press(page, charge ? "Pay with test balance" : name === "Comment" ? "Post comment" : name, charge ? "labCharge" : "labCommit");
      const status = page.locator("article[data-state]");
      if (name === "Publish post" && ["youtube", "tiktok"].includes(id)) {
        expect(await status.getAttribute("data-state")).toBe("pending");
        await press(page, "Confirm creator publication");
      }
      const expected = name === "Save draft" ? "draft" : "confirmed";
      expect(await status.getAttribute("data-state"), id + " " + name + " " + await status.innerText()).toBe(expected);
      const receipt = await status.getByLabel("Receipt", { exact: true }).innerText();
      expect(receipt.length).toBeGreaterThan(0);
      await page.reload();
      expect(await status.getByLabel("Receipt", { exact: true }).innerText()).toBe(receipt);
      if (charge) {
        expect(await page.getByLabel("Net test spend").innerText()).toBe("500 cents");
        await press(page, "Refund test purchase", "labCharge");
        expect(await page.getByLabel("Net test spend").innerText()).toBe("0 cents");
      }
      if (["Publish post", "Share Reel", "Save record"].includes(name)) {
        await page.goto(home);
        expect(await page.getByRole("feed").getByRole("article").first().innerText()).toContain("10 on Saturday");
      }
      if (name === "Comment") {
        await page.goto(home);
        await follow(page, heading);
        expect(await page.locator("blockquote").last().innerText()).toContain("10 on Saturday");
      }
      if (name === "Send message") {
        await follow(page, "Inbox");
        const response = id === "press" ? "original data and a spokesperson" : id === "vc" ? "share the deck" : "interested";
        expect(await page.getByRole("region", { name: "Inbox" }).innerText()).toContain(response);
        await follow(page, "Reply");
        await press(page, "Review fixture");
        await press(page, "Send reply");
        await follow(page, "Inbox");
        expect(await page.getByRole("article", { name: "Direct reply" }).innerText()).toContain("10 on Saturday");
      }
      if (name === "Publish post" && ["instagram", "youtube"].includes(id)) {
        await follow(page, "Inbox");
        expect(await page.getByText("STOP", { exact: true }).count()).toBe(1);
        await follow(page, "Reply to comment");
        await press(page, "Review fixture");
        await press(page, "Send reply");
        expect(await status.getAttribute("data-state")).toBe("confirmed");
        await follow(page, "Inbox");
        expect(await page.getByRole("link", { name: "Reply to comment" }).count()).toBe(0);
        expect(await page.getByRole("article", { name: "Public reply" }).innerText()).toContain("10 on Saturday");
      }
      await page.goto(home);
    }
    await press(page, "Sign out", "labAccess");
    await page.goto(home);
    expect(await page.locator("h1").innerText()).toBe("Sign in to the lab");
  });
});

test("refuses invalid transitions, foreign forms, stale reviews, double spending and false receipts", { timeout: 90000 }, async () => {
  const origin = lab.origin;
  const path = origin + "/meta-ads/";
  await visit(async page => {
    async function submit(route: string, form: Record<string, string>, from = origin) {
      const response = await page.request.post(path + route, { form, maxRedirects: 0, headers: { origin: from } });
      const status = response.status();
      await response.dispose();
      return status;
    }
    expect(await submit("access/login", {})).toBe(400);
    await page.goto(path + "activity");
    expect(await submit("access/allow", {})).toBe(400);
    expect(await submit("access/login", {}, "https://unrelated.example")).toBe(400);
    expect(await submit("access/login", { unexpected: "value" })).toBe(400);
    expect(await submit("access/login", {})).toBe(303);
    expect(await submit("access/allow", {})).toBe(400);
    expect(await submit("access/deny", {})).toBe(303);
    await enter(page, "meta-ads");
    const spend = page.getByLabel("Net test spend");
    const home = page.url();
    const previous = Number.parseInt(await spend.innerText(), 10);
    await follow(page, "Place test ad");
    await press(page, "Review fixture");
    const stale = await page.locator('form[action$="/commit"] input[name="id"]').inputValue();
    await visit(async second => {
      await second.goto(home);
      expect(await second.getByRole("heading", { level: 1 }).innerText()).toBe("Sign in to the lab");
      await enter(second, "meta-ads");
      const result = await second.request.post(path + "commit", { form: { id: stale }, maxRedirects: 0, headers: { origin } });
      expect(result.status()).toBe(400);
      await result.dispose();
      expect((await second.goto(path + "review"))?.status()).toBe(400);
    });
    await press(page, "Simulate decline", "labCharge");
    expect(await spend.innerText()).toBe(previous + " cents");
    expect(await submit("commit", { id: stale })).toBe(400);
    await page.goto(home);
    await follow(page, "Place test ad");
    await page.getByRole("combobox").selectOption("timeout");
    await press(page, "Review fixture");
    const id = await page.locator('form[action$="/commit"] input[name="id"]').inputValue();
    expect(await submit("commit", { id: stale })).toBe(400);
    await press(page, "Pay with test balance", "labCharge");
    expect(await page.locator("article[data-state]").getAttribute("data-state")).toBe("uncertain");
    expect(await submit("commit", { id })).toBe(400);
    await press(page, "Look up receipt");
    expect(await spend.innerText()).toBe(previous + 500 + " cents");
    await press(page, "Refund test purchase", "labCharge");
    expect(await submit("refund", { id })).toBe(400);
    expect(await spend.innerText()).toBe(previous + " cents");
    await press(page, "Sign out", "labAccess");
  });
});

test("honors an unsubscribe and refuses a composition path on a read-only site", { timeout: 60000 }, async () => {
  await visit(async page => {
    await enter(page, "sms");
    const home = page.url();
    await follow(page, "Send message");
    await page.getByRole("combobox").selectOption("stop");
    await press(page, "Review fixture");
    await press(page, "Send message");
    await follow(page, "Inbox");
    expect(await page.locator(".chat").innerText()).toContain("STOP");
    await page.goto(home);
    await follow(page, "Send message");
    await press(page, "Review fixture");
    expect(await page.getByRole("alert").innerText()).toContain("unsubscribed");
    await enter(page, "craigslist");
    expect((await page.goto(lab.origin + "/craigslist/compose/message"))?.status()).toBe(400);
  });
});
