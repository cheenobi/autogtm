// spec/engine/index.md, "Story: Run a local prospecting pipeline"
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium, type Locator, type Page } from "playwright";
import { expect, it } from "vitest";
import { defaultEngineMainPath } from "../server/console-bridge.ts";
import { createHttpConsoleClient } from "../src/console/client.ts";

const story = 'spec/engine/index.md, "Story: Run a local prospecting pipeline"';
const product = "fleet-sales";
const revisedPitch = "Keep inspection notes with each vehicle.";

async function bound(locator: Locator, quint = "prospectDecision") {
  expect(await locator.getAttribute("data-story")).toBe(story);
  expect(await locator.getAttribute("data-quint")).toBe(quint);
  return locator;
}

async function press(page: Page, name: string, quint?: string) {
  const button = await bound(page.getByRole("button", { name, exact: true }), quint);
  await button.click();
}

async function fill(page: Page, fields: Record<string, string>, quint?: string) {
  for (const [name, value] of Object.entries(fields)) {
    const field = await bound(page.getByLabel(name, { exact: true }), quint);
    await field.fill(value);
  }
}

async function choose(page: Page, name: string, value: string, quint?: string) {
  const field = await bound(page.getByRole("combobox", { name, exact: true }), quint);
  await field.selectOption(value);
}

async function visit(page: Page, name: "People" | "Inbox") {
  await page.getByRole("navigation", { name: "Views" }).getByRole("button", { name }).click();
  return page.getByRole("region", { name: name === "People" ? "Prospecting pipeline" : "Inbox", exact: true });
}

async function tab(page: Page, name: string) {
  await page.getByRole("navigation", { name: "People" }).getByRole("button", { name, exact: true }).click();
}

async function open(page: Page, name: RegExp) {
  await page.getByRole("region", { name: "Inbox", exact: true }).getByRole("button", { name }).click();
}

const narrow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

it("reviews an audience, holds a company and assigns a next step in the standalone prototype", async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 840 } });
    await page.goto(new URL("../../../prototype/prospecting.html", import.meta.url).href);
    const shows = async (text: string) => { expect(await page.getByText(text, { exact: true }).isVisible()).toBe(true); };
    const audience = async (word: string) => { expect(await page.getByRole("status", { name: `Fleet teams: ${word}` }).isVisible()).toBe(true); };
    await audience("To review");
    await press(page, "Approve Fleet teams");
    await press(page, "Focus on Fleet teams");
    await audience("Focused");
    await shows("Outside focus");
    await shows("Check Rowan’s role and permission before drafting.");
    for (const [decision, warning] of [["relationship", "Existing relationship. Check with the account owner."],
      ["excluded", "Company excluded from research."]]) {
      await tab(page, "Companies");
      expect(await page.locator("#next").isVisible()).toBe(false);
      await press(page, "Review Northfield Transit");
      await choose(page, "Decision", decision);
      await press(page, "Save company");
      await shows(warning);
      await tab(page, "Buyers");
      expect(await page.getByText("Ready", { exact: true }).count()).toBe(0);
    }
    await tab(page, "Companies");
    await press(page, "Review Northfield Transit");
    await choose(page, "Decision", "prospect");
    await press(page, "Save company");
    await tab(page, "Buyers");
    await shows("Ready");
    await shows("After Rowan");
    await tab(page, "Audiences");
    await press(page, "Turn off Fleet teams");
    await audience("Off");
    await press(page, "Edit Fleet teams");
    await fill(page, { Roles: "buyer,,manager" });
    await press(page, "Save for review");
    expect(await page.getByRole("form", { name: "Edit audience" }).isVisible()).toBe(true);
    await fill(page, { Roles: "buyer, manager", "Your pitch": revisedPitch });
    await press(page, "Save for review");
    await shows(revisedPitch);
    await audience("To review");
    const inbox = await visit(page, "Inbox");
    await open(page, /^Rowan Day/u);
    await shows("Waiting for audience approval.");
    expect(await inbox.getByRole("button", { name: "Mark reviewed" }).count()).toBe(0);
    await inbox.getByRole("button", { name: "Back" }).click();
    await visit(page, "People");
    await press(page, "Approve Fleet teams");
    await visit(page, "Inbox");
    await open(page, /^Rowan Day/u);
    await press(page, "Mark reviewed", "prospectSocialReady");
    expect(await inbox.getByText("Reviewed", { exact: true }).count()).toBe(0);
    await (await bound(page.getByRole("checkbox", { name: "I verified this source, profile and target" }), "prospectSocialReady")).check();
    await press(page, "Mark reviewed", "prospectSocialReady");
    expect(await inbox.getByRole("article").getByText("Reviewed", { exact: true }).isVisible()).toBe(true);
    await inbox.getByRole("button", { name: "Back" }).click();
    await open(page, /^Drew Lane.*May have sent/u);
    await shows("Check the receipt. Do not send it again.");
    await inbox.getByRole("button", { name: "Back" }).click();
    await open(page, /^Sam Reed.*Overdue/u);
    await press(page, "Later");
    await press(page, "In 3 days");
    await inbox.getByRole("button", { name: "Back" }).click();
    await open(page, /^Sam Reed.*Due Jun 21/u);
    await press(page, "Later");
    await press(page, "Pick a date");
    await fill(page, { Owner: "office", "Due date": "2027-06-25", "Next action": "Review notes" });
    await press(page, "Save follow-up");
    await shows("office, due Jun 25");
    await press(page, "Answered");
    expect(await narrow(page)).toBe(true);
    await inbox.getByRole("button", { name: "Back" }).click();
    expect(await inbox.getByRole("button", { name: /^Sam Reed.*Done/u }).isVisible()).toBe(true);
    expect(await narrow(page)).toBe(true);
  } finally {
    await browser.close();
  }
}, 60_000);

function seedLedger(path: string, env: NodeJS.ProcessEnv) {
  const register = pathToFileURL(createRequire(import.meta.url).resolve("vibelang/register")).href;
  const script = String.raw`
    const [path, product, base] = process.argv.slice(1);
    const { Workspace } = await import(new URL("engine.vibe", base));
    const { reserve } = await import(new URL("dispatch.vibe", base));
    const w = new Workspace(path, true);
    try {
      w.startClock(Date.parse("2026-06-18T13:30:00Z"));
      const source = "https://pilot.example.com/guide";
      w.create({ brief: { id: product, name: "Field Notes", url: "https://pilot.example.com/", description: "Local fleet demo.",
        audience: "Fleet managers", goals: ["Review pilot"], markets: ["New York"], channels: ["email", "x"], evidence: [source] } });
      const tables = w.tables(product);
      const run = (command, input) => w.run(product, command, input);
      const caps = { dailyCap: 4, warmupDay: 10, risk: 0, linkFree: true, suspended: false };
      run("account", { ...caps, id: "fleet-mail", channel: "email", sender: "desk@pilot.example.com", postalAddress: "1 Demo Plaza" });
      run("account", { ...caps, id: "fleet-x", channel: "x", sender: "fleetdesk" });
      const person = { role: "buyer", title: "Operations director", segment: "fleet-teams", timeZone: "UTC", minor: false,
        banned: false, fit: { audience: true, market: true, stage: true, size: true } };
      run("contact", { ...person, id: "rowan", name: "Rowan Day", company: "Northfield Transit", basis: "research",
        profiles: { email: "rowan@northfield.example", x: "rowandemo" }, sources: ["https://northfield.example/team"] });
      for (const [contactId, name, company, domain] of [["sam", "Sam Reed", "Hill Works", "hill.example"],
        ["drew", "Drew Lane", "West Bay", "westbay.example"]]) {
        const email = contactId + "@" + domain;
        run("contact", { ...person, id: contactId, name, company, basis: "consent", permission: "Requested a checklist",
          profiles: { email }, sources: ["https://" + domain + "/team"] });
        const id = "checklist-" + contactId, reviewer = "operator";
        run("draft", { id, contactId, accountId: "fleet-mail", channel: "email", kind: "message", source, campaign: "pilot",
          subject: "Your requested checklist", body: name + ", here is your requested inspection checklist.\nField Notes · 1 Demo Plaza\nReply STOP to opt out." });
        const fingerprint = tables.actions.get(id).fingerprint;
        run("approve", { id, fingerprint, reviewer });
        w.store.transaction(() => reserve(tables, product, id, w.now(), fingerprint));
        if (contactId === "sam") {
          run("reconcile", { id, reviewer, outcome: "confirmed", evidence: "simulated-receipt" });
          run("reply", { id: "question", actionId: id, from: email, body: "When can we review?" });
        }
      }
    } finally { w.close(); }
  `;
  execFileSync(process.execPath, ["--import", register, "--input-type=module", "-e", script, path, product,
    pathToFileURL(defaultEngineMainPath()).href], { env });
}

function seedWaves(path: string, env: NodeJS.ProcessEnv) {
  const register = pathToFileURL(createRequire(import.meta.url).resolve("vibelang/register")).href;
  const script = String.raw`
    const [path, base] = process.argv.slice(1);
    const { Workspace } = await import(new URL("engine.vibe", base));
    const { runGojiberryE2E } = await import(new URL("simulate-e2e.vibe", base));
    const w = new Workspace(path, true);
    try { await runGojiberryE2E(w); } finally { w.close(); }
  `;
  execFileSync(process.execPath, ["--import", register, "--input-type=module", "-e", script, path,
    pathToFileURL(defaultEngineMainPath()).href], { env });
}

async function withConsole(seed: typeof seedLedger, run: (url: string) => Promise<void>) {
  const directory = mkdtempSync(join(tmpdir(), "prospecting-ui-"));
  const path = join(directory, "simulation.sqlite");
  const env = { ...process.env, NODE_COMPILE_CACHE: join(directory, "cache") };
  try {
    seed(path, env);
    const entry = fileURLToPath(new URL("../server/console.ts", import.meta.url));
    const server = spawn(process.execPath, [entry, "--db", path, "--port", "0"], { env, stdio: ["ignore", "pipe", "inherit"] });
    const output = createInterface({ input: server.stdout });
    try {
      for await (const line of output) {
        const url = /ready at (http:\/\/127\.0\.0\.1:\d+)\//u.exec(line)?.[1];
        if (url) {
          await run(url);
          return;
        }
      }
      throw new Error("The loopback operator console stopped before reporting a URL.");
    } finally {
      output.close();
      if (server.exitCode === null && server.signalCode === null) {
        const stopped = once(server, "exit");
        server.kill("SIGTERM");
        await stopped;
      }
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

const audience = (page: Page, word: string) => page.getByRole("status", { name: `Fleet teams: ${word}` });

async function reviewSocial(page: Page) {
  const quint = "prospectSocialReady";
  const inbox = await visit(page, "Inbox");
  await inbox.getByRole("button", { name: "New", exact: true }).click();
  await page.getByRole("menuitem", { name: "Suggestion", exact: true }).click();
  await choose(page, "Contact", "rowan", quint);
  await choose(page, "Interaction", "comment", quint);
  await fill(page, { "Campaign ID": "fleet-pilot", "Reason for this interaction": "Public checklist discussion.",
    "Post URL without tracking parameters": "https://x.com/rowandemo/status/12345",
    "Observed in the last 24 hours (UTC)": "2026-06-18T13:00",
    "Suggested comment, no links": "Do you check tires before or after the walkaround?" }, quint);
  await press(page, "Save suggestion", quint);
  await open(page, /^Rowan Day.*On hold/u);
  await page.getByRole("article", { name: "Rowan Day, X" }).waitFor();
  expect(await page.getByRole("button", { name: "Mark reviewed" }).count()).toBe(0);
  await press(page, "Edit", quint);
  await fill(page, { "Suggested comment, no links": "How do you handle a shift change?" }, quint);
  await press(page, "Save changes", quint);
  await open(page, /^Rowan Day.*How do you handle a shift change\?/u);
  await press(page, "Skip", quint);
  await inbox.getByRole("button", { name: "Done", exact: true }).click();
  await inbox.getByRole("button", { name: /^Rowan Day.*Skipped/u }).waitFor();
}

async function reviewCompanies(page: Page) {
  await tab(page, "Companies");
  await press(page, "Add company");
  await fill(page, { "Company name": "Northfield Transit", Website: "northfield" });
  await fill(page, { Evidence: "Confirmed project." });
  await press(page, "Save company");
  await page.getByRole("alert").waitFor();
  await page.getByRole("navigation", { name: "People" }).getByRole("button", { name: "Audiences", exact: true }).click();
  await page.getByRole("dialog", { name: "Discard your changes?" }).getByRole("button", { name: "Keep editing" }).click();
  expect(await page.getByLabel("Company name", { exact: true }).inputValue()).toBe("Northfield Transit");
  await press(page, "Cancel");
  expect(await page.getByRole("alert").count()).toBe(0);
  await press(page, "Add company");
  await fill(page, { "Company name": "Northfield Transit", Website: "https://www.northfield.example/en/about", Value: "90", Urgency: "72", Evidence: "Confirmed project." });
  await choose(page, "Audience", "fleet-teams");
  await choose(page, "Decision", "prospect");
  await press(page, "Save company");
  await page.getByRole("img", { name: "Value 90 of 100" }).waitFor();
  await press(page, "Add signal");
  await choose(page, "Company", "northfield.example");
  await choose(page, "Signal", "hiring");
  await fill(page, { Source: "https://northfield.example/careers", "Seen on": "2026-06-14", "What happened": "Open depot roles." });
  await press(page, "Save signal");
  await page.getByText("Hiring, Jun 14. Open depot roles.", { exact: true }).waitFor();
  await tab(page, "Buyers");
  await press(page, "Review Sam Reed");
  expect(await page.getByRole("form", { name: "New company" }).getByLabel("Company name", { exact: true }).inputValue()).toBe("Hill Works");
  await press(page, "Cancel");
  await press(page, "Review Rowan Day");
  await choose(page, "Buying role", "buyer");
  await fill(page, { Evidence: "The team page lists Rowan as operations director." });
  await press(page, "Save role");
  await page.getByRole("list", { name: "Outreach order" }).getByRole("listitem").filter({ hasText: "Rowan Day" }).filter({ hasText: "1" }).waitFor();
  await reviewSocial(page);
  await visit(page, "People");
  await tab(page, "Companies");
  await press(page, "Review Northfield Transit");
  await choose(page, "Decision", "relationship");
  await press(page, "Save company");
  await page.getByRole("button", { name: "Review Northfield Transit", exact: true }).waitFor();
  await page.getByText("Existing relationship. Check with the account owner.", { exact: true }).waitFor();
}

it("persists console decisions and refuses an operator who submits a stale revision", async () => {
  await withConsole(seedLedger, async origin => {
    const browser = await chromium.launch();
    const page = await browser.newPage();
    const errors: string[] = [];
    page.on("pageerror", error => { errors.push(error.message); });
    try {
      page.setDefaultTimeout(30_000);
      await page.goto(origin);
      const client = createHttpConsoleClient(origin);
      if (!client.loadProspecting || !client.updateProspecting) throw new Error("Missing prospect bridge");
      const baseline = await client.loadProduct(product);
      const people = await visit(page, "People");
      await people.waitFor();
      expect(await page.getByRole("navigation", { name: "People" }).count()).toBe(0);
      expect(await people.getByText("No audiences yet.", { exact: true }).isVisible()).toBe(true);
      await press(page, "New audience");
      await fill(page, { Who: "Fleet teams", "Their problem": "Missing vehicle inspections.", Roles: "Operations director, Fleet manager",
        "Your pitch": "Shared vehicle inspection log.", "Your ask": "Show us a shift handover?", Evidence: "Dispatch workshop notes." });
      await press(page, "Save for review");
      await audience(page, "To review").waitFor();
      await press(page, "Approve Fleet teams");
      await page.getByRole("button", { name: "Focus on Fleet teams" }).waitFor();
      const snapshot = await client.loadProspecting(product);
      expect(snapshot.segments).toMatchObject([{ id: "fleet-teams", status: "approved", active: true }]);
      await client.updateProspecting(product, { op: "decide", revision: snapshot.revision, reviewer: "another-operator", id: "fleet-teams", status: "focused" });
      await press(page, "Turn off Fleet teams");
      await people.getByRole("alert").getByText("This changed. Read it again before deciding.", { exact: true }).waitFor();
      expect((await client.loadProspecting(product)).segments[0].status).toBe("focused");
      await page.reload();
      await visit(page, "People");
      await tab(page, "Audiences");
      await audience(page, "Focused").waitFor();
      await press(page, "Turn off Fleet teams");
      await audience(page, "Off").waitFor();
      await press(page, "Edit Fleet teams");
      await fill(page, { "Your pitch": revisedPitch });
      await press(page, "Save for review");
      await audience(page, "To review").waitFor();
      expect((await client.loadProspecting(product)).segments[0]).toMatchObject({ active: false, pitch: revisedPitch });
      await press(page, "Approve Fleet teams");
      await press(page, "Focus on Fleet teams");
      await audience(page, "Focused").waitFor();
      await reviewCompanies(page);
      const inbox = await visit(page, "Inbox");
      expect(await inbox.getByRole("button", { name: /^Drew Lane.*May have sent/u }).isVisible()).toBe(true);
      await open(page, /^Sam Reed/u);
      await press(page, "Later");
      await press(page, "Pick a date");
      await fill(page, { Owner: "office", "Due date": "2026-06-17", "Next action": "Review notes" });
      await press(page, "Save follow-up");
      await inbox.getByRole("button", { name: /^Sam Reed.*Review notes.*Overdue/u }).waitFor();
      expect(await inbox.getByText("office, due Jun 17", { exact: true }).isVisible()).toBe(true);
      await press(page, "Answered");
      await inbox.getByRole("button", { name: "Done", exact: true }).click();
      await open(page, /^Sam Reed.*Review notes/u);
      await page.getByRole("button", { name: "Reopen", exact: true }).waitFor();
      await page.setViewportSize({ width: 390, height: 840 });
      for (const view of ["Inbox", "People"] as const) {
        await visit(page, view);
        expect(await narrow(page)).toBe(true);
      }
      const result = await client.loadProspecting(product);
      expect(result.companies).toMatchObject([{ status: "relationship", value: 90, urgency: 72 }]);
      expect(result.signals).toMatchObject([{ kind: "hiring", current: true }]);
      expect(result.social).toMatchObject({ skipped: 1, recorded: 0 });
      expect(result.followups).toMatchObject([{ contactId: "sam", owner: "office", status: "done", next: "Review notes" }]);
      expect(result.wave.some(item => item.ready)).toBe(false);
      expect((await client.loadProduct(product)).totals.sent).toBe(baseline.totals.sent);
      expect(errors).toEqual([]);
    } catch (cause) {
      const alerts = await page.getByRole("alert").allTextContents();
      if (alerts.length || errors.length) throw new Error([...alerts, ...errors].join("\n"), { cause });
      throw cause;
    } finally {
      await browser.close();
    }
  });
}, 180_000);

it("opens the waiting message of the person being read", async () => {
  await withConsole(seedWaves, async origin => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      page.setDefaultTimeout(30_000);
      await page.goto(origin);
      await page.getByRole("navigation", { name: "Views" }).getByRole("button", { name: "People" }).click();
      const people = page.getByRole("list", { name: "In progress" });
      expect(await people.getByRole("listitem").filter({ hasText: "David Chen" }).getByText("CTO, Otis Worldwide").isVisible()).toBe(true);
      await people.getByRole("button", { name: "Tomas Lindqvist" }).click();
      const message = page.getByRole("button", { name: "Review message" });
      expect(await page.getByRole("dialog", { name: "Tomas Lindqvist" }).getByText("After Priya", { exact: true }).isVisible()).toBe(true);
      expect(await message.count()).toBe(0);
      await page.keyboard.press("Escape");
      await people.getByRole("button", { name: "Priya Nair" }).click();
      await message.click();
      await page.getByRole("article", { name: "Priya Nair, LinkedIn" }).waitFor();
    } finally {
      await browser.close();
    }
  });
}, 180_000);
