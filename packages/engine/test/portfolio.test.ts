// spec/engine/index.md, "Story: Work the operator agenda"
// spec/engine/index.md, "See which products need attention in a workspace"
// spec/engine/index.md, "Story: Freeze and isolate products"
// spec/engine/index.md, "Story: Qualify a deal"
// spec/engine/index.md, "Story: Attribute replies and honor opt-outs"
// spec/engine/index.md, "Story: Measure acquisition"
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { chromium } from "playwright";
import { expect, onTestFinished, test } from "vitest";
import { reserve } from "../src/dispatch.ts";
import { Workspace } from "../src/engine.ts";
import { portfolio, renderPortfolio } from "../src/portfolio.ts";

const brief = {
  name: "Private Studio", url: "https://studio.example/", description: "Private working description",
  audience: "Private research cohort", markets: ["West"], goals: ["Discuss a pilot"], channels: ["x"],
};

function seed(db: string) {
  const w = new Workspace(db);
  try {
    for (const id of ["alpha", "beta", "zeta"]) w.create({ brief: { ...brief, id } });
    w.run("beta", "advance", { milliseconds: 0 });
    w.run("beta", "account", { id: "private-account", channel: "x", sender: "private-sender", dailyCap: 4,
      warmupDay: 10, risk: 0, suspended: false, linkFree: false });
    w.run("beta", "draft", { id: "private-post", channel: "x", accountId: "private-account", kind: "post",
      campaign: "private-campaign", target: "public", rights: "Original footage", review: "Private review",
      source: "https://studio.example/notes", body: "Private message body" });
    const tables = w.tables("beta");
    const { fingerprint } = tables.actions.get("private-post");
    w.run("beta", "approve", { id: "private-post", reviewer: "private-reviewer", fingerprint });
    w.store.transaction(() => reserve(tables, "beta", "private-post", w.now(), fingerprint, { token: "private-flight" }));
    w.run("zeta", "pause", { reason: "Private reason" });
    return { ledger: w.store.verify(), fingerprint };
  } finally { w.close(); }
}

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), "portfolio-"));
  const db = join(dir, "workspace.sqlite");
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  const cli = fileURLToPath(new URL("../src/main.ts", import.meta.url));
  const run = (...args: string[]) => promisify(execFile)(process.execPath, [cli, "--db", db, "portfolio", ...args]);
  return { dir, db, run };
}

test("prioritizes frozen products and receipts while protecting the rest of the ledger", async () => {
  const { dir, db, run } = fixture();
  const file = join(dir, "summary.html");
  await expect(run("--out", file)).rejects.toMatchObject({ code: 1 });
  expect(existsSync(db)).toBe(false);
  const { ledger, fingerprint } = seed(db);
  for (const invalid of [{ products: [] }, { products: ["alpha","alpha"] }, { products: ["alpha","other"] }, { product: "alpha" }]) {
    await expect(run(JSON.stringify(invalid), "--out", file)).rejects.toMatchObject({ code: 1 });
    expect(existsSync(file)).toBe(false);
  }
  await expect(run("--live", "--out", file)).rejects.toMatchObject({ code: 1 });
  const { stdout } = await run("--out", file);
  const summary: unknown = JSON.parse(stdout);
  expect(summary).toMatchObject({ simulated: true, selection: "all", counts: { products: 3, paused: 1, safety: 1, receipts: 1 },
    rows: [
      { product: "zeta", priority: 0, next: { reason: "paused" }, pending: 1 },
      { product: "beta", priority: 1, next: { group: "receipts" }, receipts: 1 },
      { product: "alpha", safety: 0, receipts: 0, outreach: { measuredResponseBps: null, delivered: 0 } },
    ] });
  expect(statSync(file).mode & 0o077).toBe(0);
  const html = readFileSync(file, "utf8");
  for (const value of [html, stdout]) {
    expect(value).not.toMatch(/private[- ](studio|reviewer|account|sender|campaign|flight|post|working|message|research|reason)|studio\.example/iu);
    expect(value).not.toContain(fingerprint);
  }
  for (const product of ["alpha", "beta", "zeta"]) {
    const dashboard = readFileSync(join(dir, product + ".html"), "utf8");
    expect(html).toContain(`<a href="${product}.html">${product}</a>`);
    expect(dashboard).toContain('<a class="brand" href="summary.html"');
  }
  expect(JSON.parse(stdout)).toMatchObject({ dashboards: ["zeta", "beta", "alpha"].map(product => join(dir, product + ".html")) });
  const scoped = join(dir, "selected", "selected.html");
  mkdirSync(join(dir, "selected"));
  const selected = await run('{"products":["alpha"]}', "--out", scoped);
  expect(JSON.parse(selected.stdout)).toMatchObject({ selection: "selected", counts: { products: 1, receipts: 0, safety: 0 } });
  expect(selected.stdout).not.toMatch(/beta|zeta/u);
  expect(readFileSync(scoped, "utf8")).toContain('aria-label="Selected products"');
  expect(html).not.toContain('aria-label="Selected products"');
  await expect(run("--out", file)).rejects.toMatchObject({ code: 1 });
  expect(readFileSync(file, "utf8")).toEqual(html);
  const replay = new Workspace(db);
  try {
    expect(replay.store.verify()).toEqual(ledger);
    replay.run("alpha", "lockdown", { reason: "Do not release anything", reviewer: "operator" });
    const locked = portfolio(replay);
    expect(locked.rows.map(row => row.product)).toEqual(["alpha", "beta", "zeta"]);
    expect(locked.rows.every(row => row.locked && row.paused && row.next?.group === "safety")).toBe(true);
    expect(locked.counts).toEqual({ products: 3, paused: 3, safety: 3, receipts: 1 });
    const browser = await chromium.launch({ headless: true });
    try {
      const page = await browser.newPage({ offline: true });
      await page.setContent(renderPortfolio(locked));
      const rows = page.getByRole("list", { name: "Review queue" }).locator(":scope > li");
      expect(await rows.count()).toBe(3);
      for (const row of await rows.all()) {
        const state = row.getByText("Locked", { exact: true });
        expect(await state.isVisible()).toBe(true);
        expect(await state.getAttribute("data-quint")).toBe("operational");
        expect(await row.getByRole("img", { name: "Safety", exact: true }).getAttribute("title")).toContain("Workspace locked");
      }
    } finally { await browser.close(); }
  } finally { replay.close(); }
}, 60_000);

test.each(["running CLI", "prototype"])("%s workspace overview reads offline at three viewport sizes", async version => {
  const { dir, db, run } = fixture();
  const proto = version === "prototype";
  const path = proto ? fileURLToPath(new URL("../../../prototype/portfolio.html", import.meta.url)) : join(dir, "report.html");
  if (!proto) {
    seed(db);
    await run("--out", path);
  }
  const url = pathToFileURL(path).href;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const width of [1440, 390, 320]) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, serviceWorkers: "block", offline: true });
      const errors: string[] = [];
      page.on("request", r => { if (r.url() !== url) errors.push(r.url()); });
      page.on("pageerror", error => errors.push(error.message));
      page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
      await page.goto(url);
      const main = page.getByRole("main", { name: "Workspace overview", exact: true }).and(page.locator(
        `[data-story='spec/engine/index.md, "Story: Work the operator agenda"'][data-quint="portfolioPriority"]`));
      expect(await main.isVisible()).toBe(true);
      expect(await main.getByRole("img", { name: "Simulation", exact: true }).isVisible()).toBe(true);
      const queue = main.getByRole("list", { name: "Review queue" }).locator(":scope > li");
      expect(await queue.count()).toBe(proto ? 5 : 3);
      const first = queue.first();
      expect(await first.innerText()).toContain(proto ? "summit-compute" : "zeta");
      expect(await first.getByRole("link", { name: proto ? "summit-compute" : "zeta", exact: true }).getAttribute("href")).toBe(proto ? "campaign.html" : "zeta.html");
      const state = first.getByText(proto ? "Locked" : "Paused", { exact: true });
      expect(await state.isVisible()).toBe(true);
      expect(await state.getAttribute("data-story")).toBe('spec/engine/index.md, "Story: Freeze and isolate products"');
      expect(await state.getAttribute("data-quint")).toBe("operational");
      for (const [table, story, action] of [["Pipeline", "Qualify a deal", "pipelineHistory"],
        ["Outreach", "Attribute replies and honor opt-outs", "humanReply"], ["Spend & revenue", "Measure acquisition", "capCharge"]]) {
        const section = main.locator("section").filter({ has: page.getByRole("table", { name: table, exact: true }) });
        expect(await section.getAttribute("data-story")).toBe(`spec/engine/index.md, "Story: ${story}"`);
        expect(await section.getAttribute("data-quint")).toBe(action);
      }
      expect(await first.getByRole("img", { name: "1 safety check", exact: true }).isVisible()).toBe(true);
      expect(await first.getByRole("img", { name: "Safety", exact: true }).getAttribute("title")).toBe(proto
        ? "Workspace locked. Check the operator's freeze and keep all outbound work paused."
        : "Product paused. Review the pause before assigning or releasing work.");
      const receipts = queue.nth(1);
      expect(await receipts.innerText()).toContain(proto ? "fieldwork-seed" : "beta");
      expect(await receipts.getByRole("img", { name: "1 receipt", exact: true }).isVisible()).toBe(true);
      expect(await receipts.getByRole("img", { name: "Receipts", exact: true }).getAttribute("title")).toMatch(/receipt/iu);
      expect(await receipts.getByRole("img", { name: "Active", exact: true }).getAttribute("data-quint")).toBe("operational");
      expect(await main.getByRole("region", { name: "Receipts", exact: true }).getByText("1", { exact: true }).isVisible()).toBe(true);
      expect(await main.getByRole("table", { name: "Outreach" }).innerText()).toContain("Unknown");
      if (proto) expect(await main.getByRole("table", { name: "Spend & revenue" }).innerText()).toContain("$450.00");
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      expect(errors).toEqual([]);
      await page.close();
    }
  } finally { await browser.close(); }
}, 60_000);
