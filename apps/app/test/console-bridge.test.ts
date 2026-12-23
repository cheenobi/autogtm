import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  defaultEngineMainPath,
  sharedNodeCompileCacheDir,
  startConsoleBridgeServer,
  type ConsoleHttpServer,
} from "../server/console-bridge.ts";
import { type ConsoleBootstrap, type ConsoleMutationResponse, type ProductDetail } from "../src/console/types.ts";

function seedFixtureLedger(dbPath: string, videoFile: string, cacheDir: string): void {
  const registerUrl = pathToFileURL(createRequire(import.meta.url).resolve("vibelang/register")).href;
  const engineSrcDir = dirname(defaultEngineMainPath());
  const engineUrl = pathToFileURL(join(engineSrcDir, "engine.vibe")).href;
  const assetsUrl = pathToFileURL(join(engineSrcDir, "assets.vibe")).href;
  const script = `
    const { Workspace } = await import(${JSON.stringify(engineUrl)});
    const { registerAsset } = await import(${JSON.stringify(assetsUrl)});
    const [dbPath, videoFile] = process.argv.slice(1);
    const workspace = new Workspace(dbPath, true);
    try {
      workspace.create({
        brief: {
          id: "pilot-alpha",
          name: "Pilot Alpha",
          url: "https://pilot.example.com",
          description: "Opt-in local console test campaign.",
          audience: "NYC opted-in early testers",
          goals: ["Validate local review workflow"],
          markets: ["New York City"],
          channels: ["x", "youtube", "email"],
          evidence: ["https://pilot.example.com"],
          exclusions: ["Minors (under 18)"],
          audiences: [
            {
              id: "video-testers",
              campaign: "video-launch",
              audience: "Short video testers",
              hypothesis: "Clear opt-in cuts lift verified signups",
              channels: ["x", "youtube"],
              successMetric: "signup",
            },
          ],
        },
        limits: { turns: 20, sends: 0, perTask: 0, daily: 0, monthly: 0, armed: false },
      });
      workspace.create({
        brief: {
          id: "pilot-beta",
          name: "Pilot Beta",
          url: "https://beta.example.com",
          description: "Second portfolio product for switching tests.",
          audience: "Enterprise evaluators",
          goals: ["Test portfolio switcher"],
          markets: ["United States"],
          channels: ["email", "sales"],
        },
        limits: { turns: 20, sends: 0, perTask: 0, daily: 0, monthly: 0, armed: false },
      });
      workspace.run("pilot-alpha", "account", {
        id: "x-main",
        channel: "x",
        sender: "pilot-x",
        dailyCap: 4,
        warmupDay: 4,
        providerId: "101",
        risk: 0,
        linkFree: true,
        suspended: false,
      });
      registerAsset(workspace, "pilot-alpha", {
        id: "cold-open-cut-a",
        path: videoFile,
        description: "Test Cold Open MP4 cut",
      });
      workspace.run("pilot-alpha", "asset-review", {
        id: "cold-open-cut-a",
        stage: "VideoScript",
        evidence: "Script verified",
      });
      workspace.run("pilot-alpha", "asset-review", {
        id: "cold-open-cut-a",
        stage: "VideoVoiceRender",
        safetyLintPass: true,
        evidence: "ASR + disclosure lint passed",
      });
      workspace.run("pilot-alpha", "asset-review", {
        id: "cold-open-cut-a",
        stage: "VideoQa",
        qaApproved: true,
        evidence: "Operator screening room QA approved",
      });
      workspace.run("pilot-alpha", "draft", {
        id: "draft-approve-me",
        accountId: "x-main",
        channel: "x",
        kind: "post",
        body: "Opt-in introductions built without swipe decks.",
        target: "public",
        source: "https://pilot.example.com",
        campaign: "video-launch",
        rights: "Original synthetic cut cleared for simulation.",
        review: "Checked framing and copy.",
        original: true,
        provider: true,
        asset: "cold-open-cut-a",
      });
      workspace.run("pilot-alpha", "draft", {
        id: "draft-reject-me",
        accountId: "x-main",
        channel: "x",
        kind: "post",
        body: "Second variant held for operator revision.",
        target: "public",
        source: "https://pilot.example.com",
        campaign: "video-launch",
        rights: "Original synthetic cut cleared for simulation.",
        review: "Needs updated hook.",
        original: true,
        provider: true,
        asset: "cold-open-cut-a",
      });
      workspace.run("pilot-alpha", "contact", {
        id: "stop-contact-1",
        name: "Alex Stop",
        company: "Example Co",
        segment: "video-testers",
        role: "customer",
        profiles: { email: "alex.stop@example.com" },
        sources: ["https://pilot.example.com"],
        timeZone: "America/New_York",
        basis: "research",
        minor: false,
        banned: false,
        fit: { audience: true, market: true, stage: true, size: true },
      });
      workspace.run("pilot-alpha", "stop", { contactId: "stop-contact-1", reason: "Replied STOP" });
    } finally {
      workspace.close();
    }
  `;
  execFileSync(process.execPath, ["--import", registerUrl, "--input-type=module", "-e", script, dbPath, videoFile], {
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
    env: { ...process.env, NODE_COMPILE_CACHE: cacheDir },
  });
}

function makeMinimalMp4(tag: string): Buffer {
  const ftyp = Buffer.from([
    0x00, 0x00, 0x00, 0x18,
    0x66, 0x74, 0x79, 0x70,
    0x69, 0x73, 0x6f, 0x6d,
    0x00, 0x00, 0x02, 0x00,
    0x69, 0x73, 0x6f, 0x6d,
    0x6d, 0x70, 0x34, 0x31,
  ]);
  return Buffer.concat([ftyp, Buffer.from(tag.repeat(64), "utf8")]);
}

describe("Local ledger API bridge", () => {
  let tempDir = "";
  let dbPath = "";
  let mediaDir = "";
  let mp4Bytes: Buffer = Buffer.alloc(0);
  let mp4Digest = "";
  let server: ConsoleHttpServer | undefined;

  beforeAll(async () => {
    tempDir = mkdtempSync(join(tmpdir(), "autogtm-console-bridge-"));
    dbPath = join(tempDir, "console-test.sqlite");
    mediaDir = join(tempDir, "media");
    mkdirSync(mediaDir, { mode: 0o700 });

    mp4Bytes = makeMinimalMp4("cold-open-cut-a");
    mp4Digest = createHash("sha256").update(mp4Bytes).digest("hex");
    const videoFile = join(mediaDir, "cold-open-cut-a.mp4");
    writeFileSync(videoFile, mp4Bytes, { mode: 0o600 });

    const secretFile = join(tempDir, "outside-secret.txt");
    writeFileSync(secretFile, "DO-NOT-EXFILTRATE", { mode: 0o600 });
    symlinkSync(secretFile, join(mediaDir, "symlink-trap.mp4"));

    seedFixtureLedger(dbPath, videoFile, sharedNodeCompileCacheDir());

    chmodSync(dbPath, 0o600);
    server = await startConsoleBridgeServer({ dbPath, mediaDir, port: 0 });
  }, 120_000);

  afterAll(async () => {
    await server?.close();
    if (tempDir) rmSync(tempDir, { recursive: true, force: true });
  });

  // spec/app/index.md, "Story: Browse the workspace"
  it("serves bootstrap portfolio, all 18 connections with zero provider reads, and global STOP suppressions", async () => {
    if (!server) throw new Error("Server failed to start");
    const response = await fetch(`${server.origin}/api/console/bootstrap`);
    expect(response.status).toBe(200);
    const data = (await response.json()) as ConsoleBootstrap;
    expect(data.enabled).toBe(true);
    expect(data.mode.simulated).toBe(true);
    expect(data.portfolio.rows.map((row) => row.product).sort()).toEqual(["pilot-alpha", "pilot-beta"]);
    expect(data.connections.providerReads).toBe(0);
    expect(data.connections.providers.map(({ provider }) => provider).sort()).toEqual([
      "apollo", "bluesky", "discord", "email", "eventbrite", "facebook", "instagram", "linkedin", "luma",
      "mastodon", "pinterest", "reddit", "slack", "telegram", "threads", "tiktok", "x", "youtube",
    ]);
    expect(data.suppressions.length).toBeGreaterThanOrEqual(1);
    expect(data.suppressions[0]?.reason).toBe("Replied STOP");
  });

  // spec/app/index.md, "Story: Browse the workspace"
  it("returns product details with drafts, fingerprints, channel rules, and all 3 video asset-review gates", async () => {
    if (!server) throw new Error("Server failed to start");
    const response = await fetch(`${server.origin}/api/console/products/pilot-alpha`);
    expect(response.status).toBe(200);
    const detail = (await response.json()) as ProductDetail;
    expect(detail.productId).toBe("pilot-alpha");
    expect(detail.drafts).toHaveLength(2);
    expect(detail.drafts[0]?.fingerprint).toMatch(/^[a-f0-9]{64}$/u);
    expect(detail.drafts[0]?.channelRule).toBeTruthy();
    expect(detail.assets).toHaveLength(1);
    const asset = detail.assets[0];
    expect(asset?.digest).toBe(mp4Digest);
    expect(asset?.streamAvailable).toBe(true);
    expect(asset?.gates.map((gate) => [gate.stage, gate.passed])).toEqual([
      ["VideoScript", true],
      ["VideoVoiceRender", true],
      ["VideoQa", true],
    ]);
  });

  // spec/app/index.md, "Story: Browse the workspace"
  it("streams digest-verified MP4 bytes with Range support and blocks traversal or unregistered assets", async () => {
    if (!server) throw new Error("Server failed to start");
    const full = await fetch(`${server.origin}/api/console/products/pilot-alpha/assets/cold-open-cut-a/stream`);
    expect(full.status).toBe(200);
    expect(full.headers.get("content-type")).toBe("video/mp4");
    expect(full.headers.get("accept-ranges")).toBe("bytes");
    expect(full.headers.get("x-autogtm-asset-digest")).toBe(mp4Digest);
    const fullBuf = Buffer.from(await full.arrayBuffer());
    expect(fullBuf.equals(mp4Bytes)).toBe(true);

    const partial = await fetch(`${server.origin}/api/console/products/pilot-alpha/assets/cold-open-cut-a/stream`, {
      headers: { Range: "bytes=0-15" },
    });
    expect(partial.status).toBe(206);
    expect(partial.headers.get("content-range")).toBe(`bytes 0-15/${mp4Bytes.length}`);
    const sliceBuf = Buffer.from(await partial.arrayBuffer());
    expect(sliceBuf.equals(mp4Bytes.subarray(0, 16))).toBe(true);

    const unregistered = await fetch(`${server.origin}/api/console/products/pilot-alpha/assets/symlink-trap/stream`);
    expect(unregistered.status).toBe(404);

    const traversal = await fetch(`${server.origin}/api/console/products/pilot-alpha/assets/..%2Foutside-secret.txt/stream`);
    expect(traversal.status).toBe(400);
  });

  // spec/app/index.md, "Story: Browse the workspace"
  it("enforces exact fingerprints on approve/reject, updates pause and lockdown, and blocks cross-site mutations", async () => {
    if (!server) throw new Error("Server failed to start");
    const detail = (await (await fetch(`${server.origin}/api/console/products/pilot-alpha`)).json()) as ProductDetail;
    const approveTarget = detail.drafts.find((item) => item.id === "draft-approve-me");
    const rejectTarget = detail.drafts.find((item) => item.id === "draft-reject-me");
    if (!approveTarget || !rejectTarget) throw new Error("Expected test drafts");

    const crossSite = await fetch(`${server.origin}/api/console/products/pilot-alpha/pause`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "https://evil.example" },
      body: JSON.stringify({ reason: "Cross-site attempt" }),
    });
    expect(crossSite.status).toBe(403);

    const wrongFp = await fetch(`${server.origin}/api/console/products/pilot-alpha/drafts/draft-approve-me/approve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fingerprint: "0".repeat(64), reviewer: "nubs-operator" }),
    });
    expect(wrongFp.status).toBe(400);

    const approvedRes = await fetch(`${server.origin}/api/console/products/pilot-alpha/drafts/draft-approve-me/approve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fingerprint: approveTarget.fingerprint, reviewer: "nubs-operator" }),
    });
    expect(approvedRes.status).toBe(200);
    const approvedData = (await approvedRes.json()) as ConsoleMutationResponse;
    expect(approvedData.detail.drafts.find((item) => item.id === "draft-approve-me")?.phase).toBe("Approved");

    const staleReject = await fetch(`${server.origin}/api/console/products/pilot-alpha/drafts/draft-reject-me/reject`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fingerprint: "f".repeat(64), reviewer: "nubs-operator", reason: "Hold copy" }),
    });
    expect(staleReject.status).toBe(409);

    const rejectedRes = await fetch(`${server.origin}/api/console/products/pilot-alpha/drafts/draft-reject-me/reject`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fingerprint: rejectTarget.fingerprint,
        reviewer: "nubs-operator",
        reason: "Copy needs revision before release",
      }),
    });
    expect(rejectedRes.status).toBe(200);
    const rejectedData = (await rejectedRes.json()) as ConsoleMutationResponse;
    expect(rejectedData.detail.drafts.find((item) => item.id === "draft-reject-me")?.phase).toBe("Cancelled");

    const pausedRes = await fetch(`${server.origin}/api/console/products/pilot-alpha/pause`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: "Operator precautionary pause" }),
    });
    expect(pausedRes.status).toBe(200);
    expect(((await pausedRes.json()) as ConsoleMutationResponse).detail.paused).toBe(true);

    const resumedRes = await fetch(`${server.origin}/api/console/products/pilot-alpha/resume`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: "Resume after review" }),
    });
    expect(resumedRes.status).toBe(200);
    expect(((await resumedRes.json()) as ConsoleMutationResponse).detail.paused).toBe(false);

    const lockRes = await fetch(`${server.origin}/api/console/lockdown`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: "Emergency lockdown test", reviewer: "nubs-operator" }),
    });
    expect(lockRes.status).toBe(200);
    expect(((await lockRes.json()) as ConsoleMutationResponse).lockdown?.locked).toBe(true);

    const unlockRes = await fetch(`${server.origin}/api/console/unlock`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: "Unlock after check", reviewer: "nubs-operator" }),
    });
    expect(unlockRes.status).toBe(200);
    expect(((await unlockRes.json()) as ConsoleMutationResponse).lockdown?.locked).toBe(false);

    const unknownSend = await fetch(`${server.origin}/api/console/products/pilot-alpha/deliver`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(unknownSend.status).toBe(404);
  }, 120_000);
});
