import { createHash } from "node:crypto";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { chromium } from "playwright";
import { expect, test } from "vitest";
import { renderDashboard, type Dashboard } from "../src/dashboard.ts";

const prototypeHtml = readFileSync(new URL("../../../prototype/campaign.html", import.meta.url), "utf8");
const campaign: Dashboard = {
  product: "Lark & Reed", motion: "fundraise", simulated: false, asOf: "2026-11-24T10:00:00.000Z",
  totals: {
    sent: 400, replies: 75, positive: 18, stopped: 3, responseBps: 1875,
    spendCents: 17341, reservedCents: 2309, revenueCents: 561, committedCents: 875000, fundedCents: 341923,
  },
  channels: [
    { channel: "email", sent: 400, replies: 75, spendCents: 0, views: 0, clicks: 0, conversions: 1 },
    { channel: "meta-ads", sent: 2, replies: 0, spendCents: 17341, views: 3800, clicks: 144, conversions: 55 },
  ],
  audiences: [{ audience:"Pilot operators", campaign:"spring", hypothesis:"Test a walkthrough", delivered:400,
    replies:75, positive:18, spendCents:17341, goal:"Verified pilot", successes:8 }],
  analytics: { campaigns:[{ campaign:"spring", trackedDeliveries:100, opens:22, openBps:2200,
    clicks:9, filteredHits:45, pageViews:82, ctaClicks:14, conversionSignals:6 }] },
  tasks: [{ title: "Review fit", status: "ready", agent: "Research" }, { title: "Check ad placements", status: "waiting" }],
  pipeline: [{ company: "Fablewren", segment: "Seed", stage: "diligence", nextStep: "Review milestone", score: 90 }],
  actions: [{ id: "boost-042", channel: "meta-ads", campaign: "seed", kind: "ad", phase: "Uncertain" }],
  videos: [
    { label: "Studio tour", channel: "meta-ads", views: 3100, completionBps: 7425, watchSeconds: 8452 },
    { label: "Teaser", channel: "meta-ads", views: 700, completionBps: null, watchSeconds: null },
  ],
  alerts: ["Check account status", "Reconcile boost-042 before retrying this account."],
  accounts: [{ id: "paid-social", channel: "meta-ads", status: "takeover" }],
};

// spec/engine/index.md, "Story: Measure acquisition and guard paid distribution"
test("embeds the same authorized stylesheet, local section links and story in both standalone documents", () => {
  const rendered = renderDashboard(campaign);
  const sheet = /<style>([\s\S]+?)<\/style>/u.exec(rendered)?.[1];
  if (!sheet) throw new Error("Missing dashboard stylesheet");
  const hash = createHash("sha256").update(sheet).digest("base64");
  for (const html of [rendered, prototypeHtml]) {
    expect(html).toContain(`<style>${sheet}</style>`);
    expect(html).toContain(`style-src 'sha256-${hash}'`);
    expect(html).toContain("Tracked recipients");
    expect(html).toContain(`<main aria-label="Campaign dashboard" data-story='spec/engine/index.md, "Story: Measure acquisition and guard paid distribution"' data-quint="responseBps"`);
    expect(html).not.toMatch(/<script|<iframe|<form|\ssrc=|\sstyle=|url\(/iu);
    const links = [...html.matchAll(/href="([^"]*)"/gu)].map(match => match[1]);
    expect(links).toEqual(["#audiences", "#analytics", "#channels", "#video", "#pipeline", "#tasks", "#accounts", "#actions", "#top"]);
    for (const href of links) expect(html).toContain(`id="${href.slice(1)}"`);
  }
});

// spec/engine/index.md, "Story: Measure acquisition and guard paid distribution"
test("separates held funds, commitments and receipts, including an empty campaign and measured zeroes", () => {
  const html = renderDashboard(campaign);
  for (const value of ["$173.41", "$23.09", "$5.61", "$8,750.00", "$3,419.23", "8,452 s", "74.25%"]) {
    expect(html).toContain(value);
  }
  expect(html).toContain("Verified pilot");
  expect(html).toContain("22 · 22%");
  expect(html).toContain("exclude recognized automated");
  const empty = renderDashboard({
    ...campaign, audiences:[], analytics:{ campaigns:[] }, channels: [], tasks: [], pipeline: [], accounts: [], actions: [], alerts: [], videos: [],
    totals: {
      sent: 0, replies: 0, positive: 0, stopped: 0, responseBps: 0,
      spendCents: 0, reservedCents: 0, revenueCents: 0, committedCents: 0,
    },
  });
  expect(empty).toContain("No tasks yet");
  expect(empty).toContain("No tracking data");
  expect(empty).toContain("no audience experiments");
  expect(empty).toContain("No channels selected");
  expect(empty).toContain("No video measurements");
  expect(empty).toContain("<strong>0%</strong>");
  expect(empty).not.toMatch(/Needs attention|NaN|Infinity|undefined/);
  const zero = renderDashboard({
    ...campaign, videos: [{ label: "Cut A", channel: "video", views: 10, completionBps: 0, watchSeconds: 0 }],
  });
  expect(zero).toContain("0 s");
  expect(zero).toContain("<b>0%</b>");
  expect(zero).not.toContain("Not reported");
});

// spec/engine/index.md, "Story: Measure acquisition and guard paid distribution"
test("treats every input as data, masks addresses and omits unrelated private fields", () => {
  const attack = `</style><img src=x onerror="alert('oops')">&`;
  const source = {
    ...campaign, audiences:campaign.audiences?.map(row => ({...row, audience:attack, goal:attack, hypothesis:attack})),
    analytics:{ campaigns:(campaign.analytics?.campaigns ?? []).map(row => ({ ...row, campaign:attack })) },
    product: attack, motion: attack, asOf: attack, recipient: "private-recipient",
    alerts: [attack, "Contact help@example.test via https://example.test/private-link"],
    channels: [{ ...campaign.channels[0], channel: attack }],
    pipeline: [{ company: attack, segment: attack, stage: attack, nextStep: attack, score: 100 }],
    tasks: [{ title: attack, agent: attack, status: attack }],
    actions: [{ id: attack, campaign: attack, channel: attack, kind: attack, phase: attack, body: "private-message" }],
    videos: [{ ...campaign.videos[0], label: attack, channel: attack }],
    accounts: [{ id: attack, channel: attack, status: attack, sender: "private-sender" }],
  };
  const html = renderDashboard(source);
  expect(html).toContain("&lt;/style&gt;&lt;img src=x onerror=&quot;alert(&#39;oops&#39;)&quot;&gt;&amp;");
  expect(html).not.toMatch(/<img|<script|example\.test|private-(recipient|message|link|sender)/i);
  expect(html).toContain("default-src 'none'");
  expect(html).toContain("script-src 'none'");
  expect(html).toContain("style-src 'sha256-");
  expect(html).not.toContain("unsafe-inline");
});

// spec/engine/index.md, "Story: Measure acquisition and guard paid distribution"
test.each(["rendered", "prototype"])("%s dashboard stays readable and navigable offline on desktop and mobile", { timeout: 60_000 }, async version => {
  const prototype = version === "prototype";
  const html = prototype ? prototypeHtml : renderDashboard(campaign);
  const server = createServer((_req, res) => {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(html);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Expected a loopback address");
    const url = `http://127.0.0.1:${address.port}/campaign.html`;
    const browser = await chromium.launch({ headless: true });
    try {
      for (const width of [1440, 390, 320]) {
        const page = await browser.newPage({ viewport: { width, height: 900 }, serviceWorkers: "block" });
        const unexpected: string[] = [];
        await page.route("**/*", route => {
          if (route.request().url() === url && route.request().isNavigationRequest()) return route.continue();
          unexpected.push(route.request().url());
          return route.abort();
        });
        page.on("console", message => {
          if (message.type() === "error") unexpected.push(message.text());
        });
        await page.goto(url);
        await page.context().setOffline(true);
        const main = page.getByRole("main", { name: "Campaign dashboard", exact: true })
          .and(page.locator(`[data-story='spec/engine/index.md, "Story: Measure acquisition and guard paid distribution"'][data-quint="responseBps"]`));
        expect(await main.isVisible()).toBe(true);
        expect(await main.getByRole("heading", { name: prototype ? "Orbitvale Studio" : "Lark & Reed" }).isVisible()).toBe(true);
        for (const label of [prototype ? "Simulation" : "Live mode", prototype ? "4 of 6 tasks ready" : "1 of 2 tasks ready", "18.75%"]) {
          expect(await main.getByText(label, { exact: true }).isVisible()).toBe(true);
        }
        const alerts = main.getByRole("region", { name: "Alerts" });
        expect(await alerts.getByRole("listitem").count()).toBe(prototype ? 1 : 2);
        expect(await alerts.getByText(/Reconcile boost-042/).isVisible()).toBe(true);
        const channels = main.getByRole("table", { name: "Channel performance" });
        expect(await channels.getByRole("row").filter({ hasText: /meta ads/i }).getByText("55", { exact: true }).isVisible()).toBe(true);
        const videos = main.getByRole("table", { name: "Video performance" });
        expect(await videos.getByText("74.25%").isVisible()).toBe(true);
        expect(await videos.getByText("Not reported").count()).toBe(2);
        expect(await page.locator("script, [style], iframe, img, form, button").count()).toBe(0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
        expect(await page.locator(".overview").evaluate(node => getComputedStyle(node).display)).toBe("grid");
        for (const [name, content] of [
          ["Audiences", prototype ? "Independent creators" : "Verified pilot"], ["Analytics", prototype ? "studio-trial" : "22 · 22%"],
          ["Channels", "Meta Ads"], ["Video", "Studio tour"], ["Pipeline", prototype ? "Confirm pilot scope" : "Review milestone"],
          ["Tasks", "Check ad placements"], ["Accounts", "paid-social"], ["Actions", "Uncertain"],
        ]) {
          await page.getByRole("link", { name, exact: true }).click();
          await page.waitForURL(url + "#" + name.toLowerCase());
          const section = main.locator(":target");
          expect(await section.getByText(content).isVisible()).toBe(true);
          const box = await section.boundingBox();
          expect(box && box.y >= 0 && box.y < 900).toBe(true);
        }
        await page.getByRole("link", { name: "Back to top" }).click();
        expect(await page.evaluate(() => window.scrollY)).toBe(0);
        expect(unexpected).toEqual([]);
        await page.close();
      }
    } finally { await browser.close(); }
  } finally { server.close(); }
});

// spec/engine/index.md, "Story: Measure acquisition and guard paid distribution"
test("opens the standalone files without a connection", { timeout: 30_000 }, async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    for (const markup of [renderDashboard(campaign), prototypeHtml]) {
      for (const width of [1440, 390, 320]) {
        const page = await browser.newPage({ viewport: { width, height: 900 }, serviceWorkers: "block", offline: true });
        await page.setContent(markup);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
        expect(await page.locator(".overview").evaluate(node => getComputedStyle(node).display)).toBe("grid");
        const growth = await page.getByRole("region", { name: "Growth" }).boundingBox();
        const finance = await page.getByRole("region", { name: "Spend and revenue" }).boundingBox();
        if (!growth || !finance) throw new Error("Missing summary panels");
        if (width === 1440) expect(finance.x).toBeGreaterThan(growth.x + growth.width);
        else expect(finance.y).toBeGreaterThan(growth.y + growth.height);
        const row = page.getByRole("table", { name: "Channel performance" }).getByRole("row").filter({ hasText: "Meta Ads" });
        expect(await row.evaluate(node => getComputedStyle(node).display)).toBe(width === 1440 ? "table-row" : "grid");
        expect(await page.getByRole("main", { name: "Campaign dashboard" }).isVisible()).toBe(true);
        await page.close();
      }
    }
  } finally { await browser.close(); }
});
