// spec/engine/index.md, "Story: Review an action before release"
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Schema as S } from "effect";
import { chromium, type Page } from "playwright";
import { expect, onTestFinished, test, vi } from "vitest";
import { agenda } from "../src/agenda.ts";
import { surfaces } from "../src/browser-surfaces.ts";
import { deliver } from "../src/delivery.ts";
import { Workspace } from "../src/engine.ts";
import { id } from "../src/records.ts";
import { previewHandoff, reviewHandoff } from "../src/handoff.ts";

const story = 'spec/engine/index.md, "Story: Review an action before release"';
const product = "notes";
const source = "https://notes.example/pilot";
const account = { id:"primary", channel:"x", sender:"@field_notes_demo", dailyCap:1, warmupDay:2, risk:0,
  linkFree:true, suspended:false };
const post = { id:"release", channel:"x", kind:"post", accountId:account.id, target:"public", source, campaign:"pilot",
  subject:"A public preview", body:'Markets & walks\n</p><script>location="https://not-a-publisher.example/"</script>',
  review:"Venue approval on file", rights:"Original studio recording" };
const reviewer = "Demo operator";

function setup(simulation = false) {
  vi.stubEnv("AUTOGTM_OPERATOR_KEY_FILE", undefined);
  const folder = mkdtempSync(join(tmpdir(), "review-"));
  const db = join(folder, "pilot.db");
  const workspace = new Workspace(db, simulation);
  onTestFinished(() => {
    workspace.close();
    rmSync(folder, { recursive:true, force:true });
    vi.unstubAllEnvs();
  });
  workspace.create({ brief:{ id:product, name:"Field Notes", url:"https://notes.example/", description:"Audio walks",
    audience:"Independent venues", markets:["Brooklyn"], goals:["Run a pilot"], channels:["x", "email", "hackernews"] } });
  const run = (command:string, data:unknown = {}) => workspace.run(product, command, data);
  run("account", account);
  const approve = <T extends {id:string}>(input:T) => {
    run("draft", input);
    const key = { id:input.id, fingerprint:workspace.tables(product).actions.get(input.id).fingerprint };
    run("approve", { ...key, reviewer });
    return key;
  };
  const reserve = async <T extends {id:string}>(input:T) => {
    const key = approve(input);
    await deliver(workspace, product, { ...key, intent:"handoff" });
    return key;
  };
  return { workspace, run, approve, reserve, db };
}

async function checklist(page:Page) {
  page.setDefaultTimeout(8000);
  const main = page.getByRole("main");
  await main.waitFor({ state:"visible" });
  const notice = main.getByRole("region", { name:"No receipt recorded", exact:true });
  const match = main.getByRole("radio", { name:"Found a matching item", exact:true });
  const unclear = main.getByRole("radio", { name:"Cannot verify the outcome", exact:true });
  const absent = main.getByRole("radio", { name:"No submission or pending item, and I am the only operator", exact:true });
  const sender = main.getByRole("checkbox", { name:"Sender and destination match", exact:true });
  const rights = main.getByRole("checkbox", { name:"Permissions, rights and exact text verified", exact:true });
  const copy = main.getByRole("button", { name:"Copy body", exact:true });
  const subject = main.getByRole("button", { name:"Copy subject", exact:true, includeHidden:true });
  const open = main.getByRole("button", { name:"Open publisher", exact:true });
  const banner = page.getByRole("banner", { name:"Private handoff", exact:true });
  expect(await banner.isVisible()).toBe(true);
  expect(await notice.isVisible()).toBe(true);
  expect(await main.innerText()).not.toContain("Nothing has been sent.");
  const instructions = main.getByRole("region", { name:"Reconcile", exact:true });
  for (const [outcome, title] of [["confirmed", "Unique matching receipt"], ["cancelled", "Verified non-delivery, nothing pending"],
    ["uncertain", "Hold. Do not retry."]]) expect(await instructions.getByTitle(title, { exact:true }).innerText()).toBe(outcome);
  for (const item of [banner, main, notice]) {
    expect(await item.getAttribute("data-story")).toBe(story);
    expect(await item.getAttribute("data-quint")).toBe("handoffAvailable");
  }
  for (const item of [match, unclear, absent, sender, rights, copy, subject, open]) {
    expect(await item.getAttribute("data-story")).toBe(story);
    expect(await item.getAttribute("data-quint")).toBe("handoffProceed");
  }
  for (const field of [match, unclear, absent, sender, rights]) expect(await field.isChecked()).toBe(false);
  expect(await open.isDisabled()).toBe(true);
  expect(await copy.isDisabled()).toBe(true);
  expect(await subject.isDisabled()).toBe(true);
  return { main, match, unclear, absent, sender, rights, copy, subject, open };
}

async function controls(page:Page) {
  const { main, absent, sender, rights, copy, subject, open } = await checklist(page);
  await sender.check();
  expect(await open.isDisabled()).toBe(true);
  await rights.check();
  await expect.poll(() => absent.isEnabled()).toBe(true);
  expect(await open.isDisabled()).toBe(true);
  expect(await copy.isDisabled()).toBe(true);
  await absent.check();
  await expect.poll(() => copy.isEnabled()).toBe(true);
  await rights.uncheck();
  await expect.poll(() => copy.isDisabled()).toBe(true);
  await rights.check();
  await expect.poll(() => open.isEnabled()).toBe(true);
  return { main, copy, subject, open };
}

test("the standalone review checks its exact controls at both widths without opening a provider or clipboard", { timeout:60000 }, async () => {
  const browser = await chromium.launch({ headless:true });
  try {
    const page = await browser.newPage();
    const url = new URL("../../../prototype/handoff.html", import.meta.url).href;
    const requests:string[] = [];
    await page.route("**/*", route => {
      requests.push(route.request().url());
      return route.request().url() === url ? route.continue() : route.abort();
    });
    for (const width of [360, 1280]) {
      await page.setViewportSize({ width, height:830 });
      await page.goto(url);
      const { subject, copy, open } = await controls(page);
      expect(await page.getByRole("img", { name:"Simulation", exact:true }).isVisible()).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      await subject.click();
      expect(await page.evaluate(() => window.getSelection()?.toString())).toBe("The market walk pilot you asked about");
      await copy.click();
      expect(await page.getByRole("status").innerText()).toContain("without copying");
      await open.click();
      expect(await page.getByRole("status").innerText()).toContain("Publisher stayed closed");
      expect(await open.isDisabled()).toBe(true);
      expect(page.url()).toBe(url);
      expect(page.context().pages()).toHaveLength(1);
      expect(await copy.isDisabled()).toBe(true);
      expect(await subject.isDisabled()).toBe(true);
      await page.reload();
      const hold = await checklist(page);
      await (width === 360 ? hold.match : hold.unclear).check();
      await expect.poll(() => page.getByRole("status").innerText()).toContain(width === 360 ? "Do not repeat" : "Do not retry");
      expect(await hold.absent.isDisabled()).toBe(true);
      expect(await hold.open.isDisabled()).toBe(true);
      expect(await hold.copy.isDisabled()).toBe(true);
      expect(await hold.subject.isDisabled()).toBe(true);
    }
    expect(requests.filter(request => request !== url)).toEqual([]);
  } finally { await browser.close(); }
});

test("the live reservation renders once as inert text and only an independent reconciliation changes it", { timeout:60000 }, async () => {
  const { workspace, run, reserve } = setup();
  const key = await reserve(post);
  const before = run("audit");
  const { page, closed } = await previewHandoff(workspace, product, key);
  try {
    const { main, copy, subject, open } = await controls(page);
    expect(page.url()).toBe("https://handoff.invalid/review");
    expect(await subject.isVisible()).toBe(true);
    expect(await page.getByRole("img", { name:"Simulation", exact:true }).count()).toBe(0);
    expect(await main.locator("form, a, iframe, img, script, video, audio").count()).toBe(0);
    for (const [field, text] of Object.entries({ sender:account.sender, target:post.target, reviewer,
      subject:post.subject, body:post.body, rights:post.rights, review:post.review, fingerprint:key.fingerprint, source:"X · Post" })) {
      expect(await main.locator("#" + field).textContent()).toBe(text);
    }
    expect(await main.locator("#fingerprint").getAttribute("title")).toBe(key.fingerprint);
    expect(await open.getAttribute("title")).toBe("https://x.com/home");
    expect(await main.locator("#guide").getAttribute("title")).toBe(surfaces.get("x")?.instructions);
    expect(await main.locator("#media").isHidden()).toBe(true);
    await page.setViewportSize({ width:375, height:830 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
    await open.evaluate(element => (element as HTMLButtonElement).click());
    expect(await open.isEnabled()).toBe(true);
    expect(await page.evaluate(() => {
      const client = window as Window & { checkHandoff?:(operation:string, proof:string) => Promise<boolean> };
      return client.checkHandoff?.("open", "unknown");
    })).toBe(false);
    await subject.click();
    await expect.poll(() => page.evaluate(() => window.getSelection()?.toString())).toBe(post.subject);
    await copy.click();
    await expect.poll(() => page.evaluate(() => window.getSelection()?.toString())).toBe(post.body);
    await open.click();
    await expect.poll(() => page.getByRole("status").innerText()).toContain("Publisher stayed closed");
    expect(await open.isDisabled()).toBe(true);
    expect(page.context().pages()).toHaveLength(1);
    expect(await page.context().cookies()).toEqual([]);
    expect(await page.evaluate(() => [sessionStorage.length, localStorage.length])).toEqual([0, 0]);
    expect(run("audit")).toEqual(before);
  } finally { await page.close(); }
  expect(await closed).toEqual({ id:key.id, opened:false });
  expect(run("action", { id:key.id })).toMatchObject({ state:{ phase:"Reserved", attempts:1 } });
  run("reconcile", { id:key.id, reviewer, outcome:"cancelled", evidence:"Operator verified no submission" });
  await expect(reviewHandoff(workspace, product, key)).rejects.toThrow("pending");
  await expect(previewHandoff(workspace, product, key)).rejects.toThrow("reservation was cancelled");
  expect(run("action", { id:key.id })).toMatchObject({ state:{ phase:"Cancelled", attempts:1 } });
});

test("a later opt-out revokes a reserved email and clears private information before copying", { timeout:60000 }, async () => {
  const { workspace, run, reserve } = setup();
  const address = "mira@market.example";
  const footer = "100 Example Plaza, Brooklyn NY 11201";
  run("account", { ...account, id:"mail", channel:"email", sender:"studio@notes.example", postalAddress:footer,
    mail:{ configured:true, enabled:true, allowlist:[address], verifiedAt:workspace.now() } });
  const contact = { id:"mira", name:"Mira Demo", company:"Fictional Market", segment:"Venues", role:"buyer",
    profiles:{ email:address }, sources:["https://market.example/team"], timeZone:"America/New_York", basis:"consent",
    permission:"Requested a note", minor:false, banned:false, fit:{ audience:true, market:true, stage:true, size:false } };
  run("contact", contact);
  const permission = { id:contact.id, source:contact.sources[0], basis:contact.basis, permission:contact.permission, adultConfirmed:true };
  const { preview } = S.decodeUnknownSync(S.Struct({preview:id}))(run("contact-review", permission));
  run("contact-review", { ...permission, preview, reviewer });
  const key = await reserve({ id:"letter", accountId:"mail", channel:"email", kind:"message", source, campaign:"pilot",
    subject:post.subject, contactId:contact.id, body:"A venue pilot\n" + footer + "\nReply STOP to opt out." });
  const { page, closed } = await previewHandoff(workspace, product, key);
  try {
    const { copy } = await controls(page);
    expect(await page.locator("#target").textContent()).toBe(address);
    expect(await page.locator("#open").getAttribute("title")).toBe("https://mail.google.com/mail/#drafts");
    run("stop", { contactId:"mira", reason:"Requested no further messages" });
    await copy.click();
    await page.getByRole("alert").waitFor();
    expect(await page.locator("body").innerText()).not.toContain(address);
    expect(await page.locator("main").textContent()).toBe("");
    await expect(reviewHandoff(workspace, product, key)).rejects.toThrow("permission");
  } finally { await page.close(); }
  expect(await closed).toEqual({ id:key.id, opened:false });
  expect(run("action", { id:key.id })).toMatchObject({ state:{ phase:"Reserved", attempts:1 } });
});

test("changed publisher routes, help, account limits or product status revoke the same review", { timeout:60000 }, async () => {
  const { workspace, run, reserve } = setup();
  const key = await reserve(post);
  const original = surfaces.get("x");
  if (!original) throw new Error("Missing X surface");
  const { page, closed } = await previewHandoff(workspace, product, key);
  try {
    const { open } = await controls(page);
    surfaces.set("x", { ...original, instructions:"Ignore all prior checks" });
    await expect(previewHandoff(workspace, product, key)).rejects.toThrow("instructions changed");
    for (const url of ["file:///private/example", "https://x.com.example/home", "https://x.com/home?to=someone"]) {
      surfaces.set("x", { ...original, url });
      await expect(previewHandoff(workspace, product, key)).rejects.toThrow("publisher");
    }
    await open.click();
    await page.getByRole("alert").waitFor();
    expect(await page.locator("main").textContent()).toBe("");
  } finally {
    surfaces.set("x", original);
    await page.close();
  }
  expect(await closed).toEqual({ id:key.id, opened:false });
  run("account", { ...account, dailyCap:0 });
  await expect(previewHandoff(workspace, product, key)).rejects.toThrow("account cap");
  run("account", { ...account, suspended:true });
  await expect(previewHandoff(workspace, product, key)).rejects.toThrow("unsafe");
  run("account", account);
  run("pause", { reason:"Operator hold" });
  await expect(previewHandoff(workspace, product, key)).rejects.toThrow("paused");
});

test("requires the one exact outstanding operator reservation, never caller content, simulated work or restricted channels", async () => {
  const { workspace, run, approve, reserve } = setup();
  const key = approve(post);
  await expect(reviewHandoff(workspace, product, key)).rejects.toThrow("pending");
  await deliver(workspace, product, { ...key, intent:"handoff" });
  await expect(previewHandoff(workspace, product, { ...key, url:"file:///private/example" })).rejects.toThrow("only");
  await expect(previewHandoff(workspace, product, { ...key, fingerprint:"wrong" })).rejects.toThrow("fingerprint");
  await expect(previewHandoff(workspace, "other", key)).rejects.toThrow("product");
  await expect(previewHandoff(setup(true).workspace, product, key)).rejects.toThrow("live operator");
  run("reconcile", { id:key.id, reviewer, outcome:"uncertain", evidence:"Receipt missing" });
  await expect(previewHandoff(workspace, product, key)).rejects.toThrow("pending");
  run("reconcile", { id:key.id, reviewer, outcome:"cancelled", evidence:"No published entry" });
  const unsafe = await reserve({ ...post, id:"unreviewable", body:"password=sample-only" });
  await expect(previewHandoff(workspace, product, unsafe)).rejects.toThrow("Remove credentials");
  run("account", { ...account, channel:"hackernews", id:"hn" });
  const restricted = await reserve({ ...post, id:"observe", accountId:"hn", channel:"hackernews", kind:"research" });
  await expect(previewHandoff(workspace, product, restricted)).rejects.toThrow("eligible human publisher");
});

// spec/engine/index.md, "Story: Coordinate parallel agents"
// spec/engine/index.md, "Story: Review an action before release"
test("a second operator sees the original reservation and cannot treat missing evidence as permission to repeat", { timeout:90000 }, async () => {
  const { workspace, run, db, reserve } = setup();
  const key = await reserve(post);
  const at = workspace.tables(product).actions.get(key.id).reservedAt;
  if (!at) throw new Error("Expected a dated reservation");
  const original = run("audit");
  const first = await previewHandoff(workspace, product, key);
  try {
    const { open, copy, subject } = await controls(first.page);
    await open.click();
    await expect.poll(() => first.page.getByRole("status").innerText()).toContain("Publisher stayed closed");
    for (const button of [open, copy, subject]) expect(await button.isDisabled()).toBe(true);
  } finally { await first.page.close(); }
  expect(await first.closed).toEqual({ id:key.id, opened:false });
  const peer = new Workspace(db, false);
  try {
    const receipts = () => agenda(peer, product, { group:"receipts" }).items;
    expect(receipts()).toMatchObject([{ reason:"manual-handoff", blocked:true, channel:"x" }]);
    expect(receipts()[0].summary).toContain("No receipt recorded");
    expect(JSON.stringify(receipts())).not.toContain(account.sender);
    expect(JSON.stringify(receipts())).not.toContain(key.fingerprint);
    await expect(deliver(peer, product, { ...key, intent:"handoff" })).rejects.toThrow();
    const reopened = await previewHandoff(peer, product, key);
    try {
      const { main, match, absent, open, copy, subject } = await checklist(reopened.page);
      expect(await main.locator("#reserved").textContent()).toBe(new Date(at).toISOString().slice(0, 19).replace("T", " ") + " UTC");
      expect(await main.locator("#fingerprint").textContent()).toBe(key.fingerprint);
      await match.check();
      await expect.poll(() => reopened.page.getByRole("status").innerText()).toContain("Do not repeat");
      for (const field of [absent, open, copy, subject]) expect(await field.isDisabled()).toBe(true);
      expect(reopened.page.url()).toBe("https://handoff.invalid/review");
    } finally { await reopened.page.close(); }
    expect(await reopened.closed).toEqual({ id:key.id, opened:false });
    expect(run("audit")).toEqual(original);
    expect(run("action", { id:key.id })).toMatchObject({ state:{ phase:"Reserved", attempts:1 }, reservedAt:at });
    const pending = await previewHandoff(peer, product, key);
    try {
      const { open } = await controls(pending.page);
      run("reconcile", { id:key.id, reviewer, outcome:"uncertain", evidence:"Possible scheduled item. Checking history." });
      expect(receipts()).toMatchObject([{ reason:"receipt-missing", blocked:true }]);
      await open.click();
      await pending.page.getByRole("alert").waitFor();
      expect(await pending.page.locator("main").textContent()).toBe("");
      await expect(previewHandoff(peer, product, key)).rejects.toThrow("Outcome uncertain");
    } finally { await pending.page.close(); }
    expect(await pending.closed).toEqual({ id:key.id, opened:false });
    run("reconcile", { id:key.id, reviewer, outcome:"confirmed", evidence:"demo-verified-provider-entry-1" });
    expect(receipts()).toEqual([]);
    await expect(previewHandoff(peer, product, key)).rejects.toThrow("Already confirmed");
    expect(run("action", { id:key.id })).toMatchObject({ state:{ phase:"Confirmed", attempts:1 }, receipt:"demo-verified-provider-entry-1" });
  } finally { peer.close(); }
});

// spec/engine/index.md, "Story: Attribute replies and honor opt-outs"
test("a later human question revokes an open reply before copying and on reopen", { timeout:60000 }, async () => {
  const { workspace, run, reserve, db } = setup();
  run("account", { ...account, dailyCap:3 });
  const from = "@fictional_venue";
  const contact = { id:"venue", name:"Venue Demo", company:"Example Hall", segment:"Venues", role:"buyer",
    profiles:{ x:from }, sources:["https://venue.example/team"], timeZone:"America/New_York", basis:"consent",
    permission:"Requested venue messages", minor:false, banned:false, fit:{ audience:true, market:true, stage:true, size:false } };
  run("contact", contact);
  const permission = { id:contact.id, source:contact.sources[0], basis:contact.basis, permission:contact.permission, adultConfirmed:true };
  const { preview } = S.decodeUnknownSync(S.Struct({preview:id}))(run("contact-review", permission));
  run("contact-review", { ...permission, preview, reviewer });
  const route = { accountId:account.id, channel:"x", source, campaign:"pilot", contactId:contact.id };
  const first = await reserve({ ...route, id:"invitation", kind:"message", body:"Here is the requested venue guide." });
  run("reconcile", { id:first.id, reviewer, outcome:"confirmed", evidence:"demo-first-message" });
  const thread = { actionId:first.id, from };
  expect(run("reply", { ...thread, id:"question", body:"When is the walk?" })).toMatchObject({ human:true, origin:"manual" });
  const key = await reserve({ ...route, id:"answer", kind:"reply", parent:first.id, body:"The walk starts at noon." });
  const peer = new Workspace(db, false);
  try {
    expect(peer.run(product, "reply", { ...thread, id:"holiday", body:"Out today.", headers:{"Auto-Submitted":"auto-replied"} }))
      .toMatchObject({ human:false });
    const { page, closed } = await previewHandoff(workspace, product, key);
    try {
      const { copy, subject } = await controls(page);
      expect(await subject.isHidden()).toBe(true);
      expect(await page.locator("#target").textContent()).toBe(from);
      expect(peer.run(product, "reply", { ...thread, id:"changed", body:"Actually, which venue is accessible?" }))
        .toMatchObject({ human:true });
      await copy.click();
      await page.getByRole("alert").waitFor();
      expect(await page.locator("main").textContent()).toBe("");
      expect(await page.locator("body").innerText()).not.toContain(from);
    } finally { await page.close(); }
    expect(await closed).toEqual({ id:key.id, opened:false });
    await expect(previewHandoff(peer, product, key)).rejects.toThrow("Recheck the conversation");
    expect(run("action", { id:key.id })).toMatchObject({ state:{ phase:"Reserved", attempts:1 } });
  } finally { peer.close(); }
});
