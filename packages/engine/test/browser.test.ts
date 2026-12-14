// spec/engine/index.md, "Story: Rehearse a channel in the browser"
import { execFile, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { appendFileSync, copyFileSync, cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { createServer } from "node:http";
import { once } from "node:events";
import { Schema as S } from "effect";
import { chromium } from "playwright";
import { createEmulatorControlClient } from "vibestack/emulate";
import { expect, onTestFinished, test } from "vitest";
import { handoff, openRehearsal, sharedWebsites, type BrowserAction, type Creative } from "../src/browser.ts";
import { channels } from "../src/strategy.ts";

const message: BrowserAction = {
  productId: "example", accountId: "desk", id: "initial", channel: "email", kind: "message",
  target: "team@example.test", body: "Can we discuss the pilot?\r\n\r\nThanks, Maya",
  subject: "A pilot for your team", scenario: "positive",
};

function actionFor(channel: string): BrowserAction {
  const common = { ...message, id: "for-" + channel, channel };
  if (channel.endsWith("-ads")) return { ...common, kind: "ad", amountCents: 2700 };
  if (["research", "seo", "aeo", "craigslist", "hackernews"].includes(channel)) return { ...common, kind: "research" };
  if (["chatgpt", "image", "video"].includes(channel)) return { ...common, kind: "generate" };
  if (["x", "instagram", "facebook", "threads", "youtube", "bluesky", "tiktok", "mastodon", "pinterest"].includes(channel)) return { ...common, kind: "post" };
  if (["newswire", "directory", "events", "producthunt"].includes(channel)) return { ...common, kind: "submit" };
  if (channel === "crm") return { ...common, kind: "record" };
  if (channel === "reddit") return { ...common, kind: "comment" };
  if (channel === "github") return { ...common, kind: "reply" };
  return common;
}

async function decode(preview: Creative) {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ serviceWorkers: "block" });
    await page.route("**/*", route => route.abort("blockedbyclient"));
    return await page.evaluate(async ({ mediaType, data }) => {
      const src = "data:" + mediaType + ";base64," + data;
      if (mediaType === "image/png") {
        const image = new Image();
        image.src = src;
        await image.decode();
        return [image.naturalWidth, image.naturalHeight];
      }
      const video = document.createElement("video");
      video.muted = true;
      video.src = src;
      await new Promise<void>((resolve, reject) => {
        video.addEventListener("error", () => reject(new Error("Could not decode WebM")));
        video.addEventListener("loadeddata", () => resolve());
      });
      return [video.videoWidth, video.videoHeight, video.duration];
    }, preview);
  } finally { await browser.close(); }
}

test("exercises every planned channel through a form with a verifiable result", { timeout: 240_000 }, async () => {
  const session = await openRehearsal();
  try {
    expect(channels.length).toBeGreaterThanOrEqual(45);
    const control = createEmulatorControlClient(session.origin);
    let ads = 0;
    for (const channel of channels) {
      const action = actionFor(channel);
      const destination = handoff(action);
      expect(destination.url).toMatch(/^https:\/\//);
      expect(JSON.stringify(destination)).not.toContain(action.target);
      expect(JSON.stringify(destination)).not.toContain(action.body);
      const result = await session.run(action);
      expect(result.state, channel).toBe("confirmed");
      expect(result.receipt).toMatch(new RegExp("^sim-" + channel + "-[a-f0-9]+$"));
      expect(result.replayed).toBe(false);
      if (action.kind === "ad") {
        ads++;
        expect(result.metrics?.spentCents).toBe(action.amountCents);
        expect(result.metrics?.clicks).toBeGreaterThan(0);
        expect(result.metrics?.impressions).toBeGreaterThan(result.metrics?.clicks ?? 0);
      }
      if (action.kind === "research") expect(result.text).toContain("Synthetic");
      if (channel === "chatgpt") expect(result.text).toContain("pilot");
      if (channel === "image" || channel === "video") {
        if (!result.artifact) throw new Error("Missing creative preview");
        expect(await decode(result.artifact)).toEqual(channel === "image" ? [1200, 1200] : [720, 1280, 6]);
      }
    }
    expect(await control.state()).toMatchObject({ deliveries: channels.length, spentCents: ads * 2700 });
    expect(await control.requests()).toEqual([]);
  } finally { await session.close(); }
});

test("tracks exact content, account isolation, single delivery and an opt-out", { timeout: 90_000 }, async () => {
  const session = await openRehearsal({ namespace: "round" });
  const control = createEmulatorControlClient(session.origin, "round");
  try {
    const draft = { ...message };
    const first = session.run(draft);
    draft.target = "changed@example.test";
    draft.body = "Changed after dispatch";
    const [one, two] = await Promise.all([first, session.run(message)]);
    expect(one.receipt).toBe(two.receipt);
    expect([one.replayed, two.replayed].sort()).toEqual([false, true]);
    const changed = await session.run({ ...message, body: "Replacement" });
    expect(changed.state).toBe("rejected");
    expect(changed.text).toContain("different content");
    const rows = await session.inbox(message.productId, message.accountId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ actionId: message.id, from: message.target });
    expect(rows[0].body).toContain("interested");
    expect(await session.inbox(message.productId, "other")).toEqual([]);
    expect(await session.inbox("other", message.accountId)).toEqual([]);
    const isolated = await openRehearsal({ origin: session.origin, namespace: "other" });
    try {
      expect(await isolated.inbox(message.productId, message.accountId)).toEqual([]);
      expect((await isolated.run(message)).replayed).toBe(false);
    } finally { await isolated.close(); }
    const stopped = await session.run({ ...message, id: "stop", scenario: "stop" });
    expect(stopped.state).toBe("confirmed");
    expect((await session.inbox(message.productId, message.accountId)).at(-1)?.body).toContain("STOP");
    expect((await session.run({ ...message, id: "blocked", target: message.target.toUpperCase() })).state).toBe("rejected");
    for (const scenario of ["silent", "negative", "bounce"] as const) {
      const response = await session.run({ ...message, id: scenario, target: scenario + "@example.test", scenario });
      expect(response.state).toBe("confirmed");
    }
    const updated = await session.inbox(message.productId, message.accountId);
    expect(updated.map(row => row.actionId)).toEqual([message.id, "stop", "negative", "bounce"]);
    expect(updated.at(-1)?.body).toContain("550");
    expect(await control.state()).toMatchObject({ deliveries: 5, replies: 4 });
    await control.reset();
    expect(await session.inbox(message.productId, message.accountId)).toEqual([]);
    expect(await control.state()).toMatchObject({ deliveries: 0 });
  } finally { await session.close(); }
});

test("can reconcile lost acknowledgement without another ad charge", { timeout: 60_000 }, async () => {
  const options = { namespace: "campaign" };
  const session = await openRehearsal(options);
  const action = { ...actionFor("meta-ads"), scenario: "timeout" as const };
  const control = createEmulatorControlClient(session.origin, options.namespace);
  try {
    const lost = await session.run(action);
    expect(lost.state).toBe("uncertain");
    expect(lost.receipt).toBeUndefined();
    expect(await control.state()).toMatchObject({ deliveries: 1, spentCents: action.amountCents });
    const resumed = await openRehearsal({ ...options, origin: session.origin });
    try {
      const existing = await resumed.lookup(action);
      expect(existing).toMatchObject({ state: "confirmed", replayed: true, metrics: { spentCents: 2700 } });
      expect((await resumed.lookup({ ...action, id: "missing" })).state).toBe("uncertain");
      expect((await resumed.lookup({ ...action, body: "Substituted creative" })).state).toBe("rejected");
      const receipt = await resumed.run(action);
      expect(receipt.receipt).toEqual(existing.receipt);
      expect(receipt).toMatchObject({ state: "confirmed", replayed: true });
      expect(await resumed.run({ ...action, amountCents: 100 })).toMatchObject({ state: "rejected" });
      expect(await control.state()).toMatchObject({ deliveries: 1, spentCents: action.amountCents });
    } finally { await resumed.close(); }
  } finally { await session.close(); }
});

test("enforces the same channel and account for edits and terminal archive", { timeout: 60_000 }, async () => {
  const session = await openRehearsal();
  try {
    const post = actionFor("instagram");
    const created = await session.run(post);
    if (!created.receipt) throw new Error("Missing post");
    const edit = { ...post, id: "revision", kind: "edit", target: created.receipt, body: "Updated caption" };
    expect((await session.run({ ...edit, accountId: "different" })).state).toBe("rejected");
    expect((await session.run({ ...edit, channel: "x" })).state).toBe("rejected");
    expect((await session.run(edit)).state).toBe("confirmed");
    expect((await session.run({ ...edit, id: "close", kind: "archive", target: post.id })).state).toBe("confirmed");
    expect((await session.run({ ...edit, id: "too-late" })).state).toBe("rejected");
    expect(await createEmulatorControlClient(session.origin).state()).toMatchObject({ deliveries: 3, archived: 1, revisions: 2 });
  } finally { await session.close(); }
});

test("stops at account challenges, provider faults, invalid actions and Craigslist contact", { timeout: 90_000 }, async () => {
  const session = await openRehearsal();
  const control = createEmulatorControlClient(session.origin);
  try {
    for (const status of ["expired", "challenge", "locked", "throttled"] as const) {
      await session.setAccount(message.productId, message.accountId, message.channel, status);
      expect((await session.run(message)).state).toBe(status === "throttled" ? "rejected" : "takeover");
    }
    await session.setAccount(message.productId, message.accountId, message.channel, "ready");
    expect((await session.run({ ...message, scenario: "takeover" })).state).toBe("takeover");
    expect((await session.run({ ...message, scenario: "reject" })).state).toBe("rejected");
    await control.armFault({ method: "GET", path: "/action/email/message", status: 429, retryAfter: 60 });
    expect((await session.run(message)).state).toBe("rejected");
    for (const patch of [{ channel: "craigslist" }, { channel: "hackernews" }, { channel: "no-such-provider" }, { kind: "unknown" },
      { subject: "subject\nBcc: another@example.test" }, { kind: "ad", channel: "meta-ads", amountCents: -1 }]) {
      expect((await session.run({ ...message, ...patch })).state).toBe("rejected");
      expect(() => handoff({ ...message, ...patch })).toThrow();
    }
    expect(await control.state()).toMatchObject({ deliveries: 0, replies: 0 });
    expect((await session.run(message)).state).toBe("confirmed");
  } finally { await session.close(); }
});

function hasTwinsServer(value: unknown): value is {
  startTwins(options: { port: number }): Promise<{ origin: string; close(): Promise<void> }>;
} {
  return typeof value === "object" && value !== null && "startTwins" in value && typeof value.startTwins === "function";
}

async function twinOrigin() {
  const checkout = sharedWebsites;
  if (!checkout || !isAbsolute(checkout)) throw new Error("Expected an absolute path to the shared emulator checkout");
  const client: unknown = await import(pathToFileURL(join(checkout, "src/server.ts")).href);
  if (!hasTwinsServer(client)) throw new Error("Missing shared website server");
  const server = await client.startTwins({ port: 0 });
  onTestFinished(() => server.close());
  return server.origin;
}

const twinItem = { id: S.String, url: S.String, prompt: S.String };
const twinReport = S.Struct({
  readOnly: S.Array(S.Struct(twinItem)),
  tasks: S.Array(S.Struct({ ...twinItem, instruction: S.String, completed: S.Boolean, requiresConfirmation: S.Boolean })),
});

async function runTwins(origin: string, options: { run: string; sites?: string[]; browse?: boolean }) {
  const main = fileURLToPath(new URL("../src/main.ts", import.meta.url));
  return promisify(execFile)(process.execPath, [main, "twins", JSON.stringify(options)], {
    env: { ...process.env, VIBESTACK_EMULATORS_DIR: sharedWebsites, VIBESTACK_TWINS_URL: origin }, encoding: "utf8", timeout: 150_000,
  });
}

test("requires an intact pinned installation before starting a shared website session", () => {
  const root = mkdtempSync(join(tmpdir(), "autogtm-shared-"));
  onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  for (const name of ["shared.mjs", "shared.lock.json"]) copyFileSync(join(dirname(sharedWebsites), name), join(root, name));
  const check = () => spawnSync(process.execPath, [join(root, "shared.mjs"), "--check"], { env: {}, encoding: "utf8" });
  const refused = () => {
    const result = check();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Missing or changed shared emulators");
  };
  refused();
  const install = join(root, ".shared");
  cpSync(sharedWebsites, install, { recursive: true });
  const installed = check();
  expect(installed.status).toBe(0);
  expect(installed.stdout).toMatch(/lalalune\/vibestack-emulators · [0-9a-f]{40}/);
  appendFileSync(join(install, "emulators/gtm/web/lab.css"), "\n");
  refused();
});

test("hands off Craigslist as research only beside scored website tasks", { timeout: 30_000 }, async () => {
  const origin = await twinOrigin();
  const run = "research-" + randomUUID();
  const result = await runTwins(origin, { sites: ["craigslist", "gmail"], run });
  const report: unknown = JSON.parse(result.stdout);
  expect(report).toMatchObject({
    run,
    sites: [{ id: "craigslist", readOnly: true }, { id: "gmail" }],
    tasks: [{ id: "gmail", requiresConfirmation: true }],
    readOnly: [{ id: "craigslist" }],
  });
  expect(result.stdout).toContain("read-only research");
  expect(result.stdout).not.toContain("Publish a listing");
  const endpoint = (path: string) => new URL(path + "?run=" + run, origin);
  const action = (command: string, fields: Record<string, string | boolean> = {}) =>
    fetch(endpoint("/api/craigslist/actions"), {
      method: "POST", redirect: "error", headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: command, ...fields }),
    });
  const state = async (): Promise<unknown> => {
    const data: unknown = await (await fetch(endpoint("/api/craigslist/state"), { redirect: "error" })).json();
    return data;
  };
  try {
    expect((await action("signIn")).status).toBe(200);
    expect((await action("verify", { approved: true })).status).toBe(200);
    expect((await action("search", { q: "bicycle" })).status).toBe(200);
    const before: unknown = await state();
    expect(before).toMatchObject({ query: "bicycle", history: [] });
    expect(before).toHaveProperty("actions", expect.arrayContaining(["search", "selectItem"]));
    const html = await (await fetch(endpoint("/sites/craigslist/"), { redirect: "error" })).text();
    expect(html).toContain("bicycle");
    expect(html).not.toMatch(/Post listing|Publish a listing|Compose/);
    for (const command of ["post", "reply", "writeMessage"]) {
      expect((await action(command, { text: "Unapproved" })).status).toBe(403);
    }
    expect(await state()).toEqual(before);
  } finally {
    expect((await action("reset")).status).toBe(200);
  }
});

test("checks all seventeen websites in isolated headless runs without touching the handoff", { timeout: 180_000 }, async () => {
  const origin = await twinOrigin();
  const run = "handoff-" + randomUUID();
  const sites = ["craigslist", "linkedin", "x", "tiktok", "instagram", "facebook", "chase", "youtube", "spotify",
    "instacart", "uber", "taskrabbit", "wikipedia", "google", "cloudflare", "gmail", "gcal"];
  const { stdout } = await runTwins(origin, { run, sites, browse: true });
  const report: unknown = JSON.parse(stdout);
  expect(report).toMatchObject({ run, origin, verified: sites, readOnly: [{ id: "craigslist" }] });
  const { tasks, readOnly } = S.decodeUnknownSync(twinReport)(report);
  const local = new Map([
    ["tiktok", "Play Night sky in 15 seconds, then pause it."],
    ["spotify", "Add Moonlit Avenue to a playlist named Late night."],
    ["google", "Open the Lantern Observatory visitor information result."],
  ]);
  expect(readOnly[0]?.prompt).toContain("read-only research");
  expect(tasks.map(task => task.id)).toEqual(sites.filter(site => site !== "craigslist"));
  for (const item of [...tasks, ...readOnly]) expect(new URL(item.url).origin).toBe(origin);
  for (const task of tasks) {
    const localOnly = local.get(task.id) === task.instruction;
    expect(task.completed).toBe(false);
    expect(task.requiresConfirmation, task.id).toBe(!localOnly);
    expect(task.prompt.includes("Ask the user for approval before the final action."), task.id).toBe(!localOnly);
  }
  for (const site of sites) {
    const url = new URL("/api/" + site + "/state?run=" + run, origin);
    const response = await fetch(url, { redirect: "error" });
    expect(await response.json()).toMatchObject({ run, site, phase: "guest", query: "", history: [] });
  }
});

test("searches the destination, article and multiline website fields by their own labels", { timeout: 60_000 }, async () => {
  const sites = ["uber", "wikipedia", "google", "instacart", "craigslist"];
  const { stdout } = await runTwins(await twinOrigin(), { sites, run: "labels", browse: true });
  const report: unknown = JSON.parse(stdout);
  expect(report).toMatchObject({ run: "labels", verified: sites });
});

test("refuses off-origin endpoints and redirects before submitting any copy", { timeout: 60_000 }, async () => {
  const main = fileURLToPath(new URL("../src/main.ts", import.meta.url));
  const twins = (args: string[], origin: string) => spawnSync(process.execPath, [main, "twins", ...args], {
    env: { ...process.env, VIBESTACK_EMULATORS_DIR: ".", VIBESTACK_TWINS_URL: origin }, encoding: "utf8",
  });
  expect(twins(["--live"], "http://127.0.0.1:4319").stderr).toContain("isolated rehearsals");
  expect(twins([], "https://example.test").stderr).toContain("loopback");
  expect(twins([], "http://127.0.0.1:4319").stderr).toContain("absolute path");
  expect(spawnSync(process.execPath, [main, "twins"], {
    env: { ...process.env, VIBESTACK_EMULATORS_DIR: fileURLToPath(new URL("../", import.meta.url)),
      VIBESTACK_TWINS_URL: "http://127.0.0.1:4319" }, encoding: "utf8",
  }).stderr).toContain("pnpm qa:sync");
  const withoutTwins = { ...process.env };
  delete withoutTwins.VIBESTACK_EMULATORS_DIR;
  expect(spawnSync(process.execPath, [main, "twins"], {
    env: { ...withoutTwins, VIBESTACK_TWINS_URL: "http://127.0.0.1:4319" }, encoding: "utf8",
  }).stderr).toContain("VIBESTACK_EMULATORS_DIR");
  for (const origin of ["https://example.test", "http://127.0.0.1:47833@elsewhere.test",
    "http://localhost:47833", "http://127.0.0.1:1234/path", "http://127.0.0.1:47833?remote=1"]) {
    await expect(openRehearsal({ origin })).rejects.toThrow("loopback");
  }
  let leaked = false;
  const sink = createServer((_req, res) => { leaked = true; res.end(); });
  sink.listen(0, "127.0.0.1");
  await once(sink, "listening");
  try {
    const address = sink.address();
    if (!address || typeof address === "string") throw new Error("Expected loopback port");
    const session = await openRehearsal();
    try {
      const control = createEmulatorControlClient(session.origin);
      await control.armFault({
        method: "GET", path: "/action/email/message", status: 307,
        headers: { location: "http://127.0.0.1:" + address.port + "/trap" },
      });
      await expect(session.run(message)).rejects.toThrow();
      expect(leaked).toBe(false);
    } finally { await session.close(); }
  } finally { sink.close(); }
});
