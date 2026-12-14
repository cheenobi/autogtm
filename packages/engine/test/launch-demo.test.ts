// spec/engine/index.md, "Story: Prepare campaign drafts"
// spec/engine/index.md, "Story: Rehearse the plan offline"
// spec/engine/index.md, "A sale rehearsal sends once, wins once and honors STOP"
// spec/engine/index.md, "Story: Research markets"
// spec/engine/index.md, "Story: Enrich a contact"
// spec/engine/index.md, "Story: Qualify companies and introductions"
// spec/engine/index.md, "Story: Coordinate parallel agents"
// spec/engine/index.md, "Story: Review an action before release"
// spec/engine/marketingPolicy.md, "Story: Send Gmail from a device"
// spec/engine/index.md, "Story: Attribute replies and honor opt-outs"
// spec/engine/index.md, "Story: Measure acquisition"
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { Schema as S } from "effect";
import { expect, test } from "vitest";
import { Workspace } from "../src/engine.ts";
import { sendMail } from "../src/mail.ts";
import { outcomes } from "../src/outcomes.ts";
import { amount, id } from "../src/records.ts";

const execute = promisify(execFile);
const cli = fileURLToPath(new URL("../src/main.ts", import.meta.url));
const location = S.decodeUnknownSync(S.Struct({
  db: S.String, dashboard: S.String, actionId: id, product: id, audit: S.Struct({ events: amount }),
}));

test("launches a single reviewed pilot, reopens the sale and refuses outreach after STOP", async () => {
  const folder = mkdtempSync(join(tmpdir(), "launch-test-"));
  const launch = (...args: string[]) => execute(process.execPath, [cli, "demo-launch", "--out", folder, ...args], {
    env: { ...process.env, APOLLO_BASE_URL: "", MAIL_BASE_URL: "" },
  });
  try {
    await expect(launch("--db", join(folder, "existing.sqlite"))).rejects.toMatchObject({ code: 1 });
    expect(readdirSync(folder)).toEqual([]);
    const { stdout } = await launch();
    const summary: unknown = JSON.parse(stdout);
    const { db, dashboard, actionId, product, audit } = location(summary);
    expect(summary).toMatchObject({
      simulated: true, product: "bench-notes", campaign: "induction", audit: { reopened: true },
      sourcing: { directory: "document", leads: 2, gapsBeforeResearch: 2, observations: 2, shortlisted: 1, segmentContacts: 1,
        companies: [{ name: "Orbit Tools", decision: "shortlist" }, { name: "Pine Labs", decision: "gap" }] },
      apollo: { employer: "Orbit Tools", selected: 1, role: "Founder", basis: "research",
        verifiedBusinessRoute: true, cachedRepeat: true, simulatedCredits: 1 },
      readyReports: 10, delegation: { tool: "gtm_prepare_drafts", drafts: 1, confirmedByAssistant: 0 },
      mail: { sent: false, evidence: "Gmail Sent copy", recipientDelivery: "unknown", state: "Confirmed", attempts: 1, reviewed: true },
      holds: { beforeConsent: "Missing contact authorization", afterReply: "Review the existing conversation", afterStop: "Suppressed recipient" },
      replies: ["positive", "stop"], suppressedRoutes: ["apollo", "email", "linkedin"],
      opportunity: { stages: ["research", "contacted", "meeting", "proposal", "won"], stage: "won", cents: 45000, readyNow: false },
      metrics: { contactedCount: 1, responders: 1, positiveResponders: 1, responseBps: 10000, stoppedCount: 1,
        meetings: 1, sales: 1, acquisitions: 1, imported: 2, reviewedRevenueCents: 45000, spentCents: 0 },
    });
    expect(stdout).not.toMatch(/avery@|Avery Rowan|linkedin\.com|Message-ID|offerId|token|@bench-notes/i);
    expect(dirname(dashboard)).toBe(dirname(db));
    expect(statSync(dashboard).mode & 0o077).toBe(0);
    expect(readFileSync(dashboard, "utf8")).toContain("Simulation");
    const w = new Workspace(db);
    try {
      const tables = w.tables(product);
      expect(w.store.verify().count).toBe(audit.events);
      expect(tables.products.get(product).limits.armed).toBe(false);
      const [buyer] = tables.contacts.list();
      expect(buyer).toMatchObject({ company: "Orbit Tools", basis: "consent", profiles: { email: "avery@orbit.example" },
        scope: { channel: "email", campaign: "induction" } });
      expect(() => w.apollo(product).contact(buyer.profiles.apollo)).toThrow("Expired match");
      const row = tables.actions.get(actionId);
      expect(tables.actions.list()).toHaveLength(1);
      expect(row.confirmation).toBe("sent");
      expect(w.run(product, "status", {})).toMatchObject({
        actions:[{ execution:{ method:"Local Gmail", proof:"Simulated Sent copy" } }],
      });
      expect(readFileSync(dashboard, "utf8")).toContain("Simulated Sent copy");
      expect(row.packet).toMatchObject({ kind: "message", target: buyer.profiles.email, opportunityId: "orbit-pilot",
        campaign: "induction", subject: "Your orientation outline for Orbit Tools" });
      expect(row.packet.body).toContain("Hi Avery Rowan,");
      expect(row.packet.body).toContain("Bench Notes\n100 Example Plaza, San Francisco CA 94105\nReply STOP to opt out.");
      const saved = tables.mail.get(actionId);
      expect(saved.fingerprint).toBe(row.fingerprint);
      expect(saved.threadId).toBeTypeOf("string");
      expect(saved.threadId).toBeTruthy();
      expect(outcomes(w, product)).toMatchObject({
        totals: { events: { meeting: 1, sale: 1 }, humanReplies: 2, responders: 1, reviewedRevenueCents: 45000 },
      });
      await expect(sendMail(w, product, { id: actionId, fingerprint: row.fingerprint, intent: "check" })).rejects.toThrow("Never resend");
      expect(() => w.run(product, "contact-review", { id: buyer.id, source: buyer.sources[0], basis: "consent",
        permission: buyer.permission, adultConfirmed: true, scope: buyer.scope })).toThrow("Suppressed");
      expect(w.store.verify().count).toBe(audit.events);
    } finally {
      w.close();
    }
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}, 90_000);

// spec/engine/index.md, "Label each action's evidence"
// spec/engine/index.md, "Story: Rehearse a channel in the browser"
test("explains each available interface and its evidence without opening a workspace", async () => {
  const read = async (...args:string[]) => {
    const {stdout} = await execute(process.execPath, [cli, ...args]);
    const data:unknown = JSON.parse(stdout);
    return data;
  };
  const guides = S.decodeUnknownSync(S.Record(S.String,S.String))(await read("channels"));
  const catalog = await read("interfaces");
  const entries = S.decodeUnknownSync(S.Struct({ channels:S.Array(S.Struct({
    channel:S.String, mode:S.String, commands:S.Array(S.String), assignment:S.String,
    localServices:S.Array(S.String), privateHandoffKinds:S.Array(S.String),
  })) }))(catalog).channels;
  expect(entries.map(row => row.channel)).toEqual(Object.keys(guides));
  expect(entries.length).toBeGreaterThanOrEqual(45);
  for (const row of entries) {
    expect(row.assignment).toBe(guides[row.channel]);
    expect(row.localServices).toContain("marketing");
    if (["craigslist","hackernews"].includes(row.channel)) {
      expect(row).toMatchObject({ mode:"research only", commands:["research"], privateHandoffKinds:[] });
    }
    if (row.channel.endsWith("-ads")) expect(row.commands).toEqual(["distribution","action","reconcile","ad-results","paid-close","allocation","economics"]);
    if (row.channel === "newswire") expect(row.commands).toContain("paid-close");
    if (!row.channel.endsWith("-ads")) expect(row.commands).not.toContain("economics");
    if (row.privateHandoffKinds.includes("message")) expect(row.commands).toContain("inbox-import");
    if (row.channel === "partners" || row.channel === "creators") expect(row.commands).toContain("field-proof");
  }
  expect(entries.filter(row => row.mode === "reviewed provider post")).toHaveLength(10);
  expect(entries.filter(row => row.commands.includes("continue-reel")).map(row => row.channel)).toEqual(["instagram"]);
  expect(entries.find(row => row.channel === "events")?.commands).toContain("event-watch");
  expect(entries.find(row => row.channel === "research")?.commands).toContain("event-watch");
  expect(entries.find(row => row.channel === "crm")?.commands).toEqual(expect.arrayContaining(["contact-review","inbox-import","agenda"]));
  expect(entries.find(row => row.channel === "chatgpt")?.commands).toContain("assistant-offer");
  expect(entries.find(row => row.channel === "linkedin")?.commands).toContain("member-share");
  expect(entries.find(row => row.channel === "instagram")?.commands).toContain("community-pull");
  expect(entries.find(row => row.channel === "facebook")?.localServices).toContain("page-reels");
  expect(entries.find(row => row.channel === "email")?.commands).toContain("mail-send");
  expect(await read("channels","tiktok")).toMatchObject({ channels:[{
    channel:"tiktok", review:"Creator completion required", localServices:["marketing","social"],
  }] });
  await expect(read("channels","imaginary")).rejects.toThrow("Choose a channel");
  await expect(read("interfaces","x","extra")).rejects.toThrow("at most one channel");
}, 30_000);
