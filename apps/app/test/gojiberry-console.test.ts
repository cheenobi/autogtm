// spec/app/index.md, "Story: Browse the workspace"
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { defaultEngineMainPath, startConsoleBridgeServer, type ConsoleHttpServer } from "../server/console-bridge.ts";
import { type ConsoleBootstrap, type ConsoleMutationResponse, type ProductDetail } from "../src/console/types.ts";

function seedGojiberryConsoleLedger(dbPath: string, cacheDir: string): void {
  const registerUrl = pathToFileURL(createRequire(import.meta.url).resolve("vibelang/register")).href;
  const engineSrcDir = dirname(defaultEngineMainPath());
  const engineUrl = pathToFileURL(join(engineSrcDir, "engine.vibe")).href;
  const simUrl = pathToFileURL(join(engineSrcDir, "simulate-e2e.vibe")).href;
  const cuaUrl = pathToFileURL(join(engineSrcDir, "cua-next-action.vibe")).href;
  const script = `
    const { Workspace } = await import(${JSON.stringify(engineUrl)});
    const { runGojiberryE2E } = await import(${JSON.stringify(simUrl)});
    const { nextActionCommand, recordOutcomeCommand } = await import(${JSON.stringify(cuaUrl)});
    const [dbPath] = process.argv.slice(1);
    const workspace = new Workspace(dbPath, true);
    try {
      await runGojiberryE2E(workspace);
      const next = nextActionCommand(workspace, { projectId: "alpha-phone" });
      if (!next.packet) throw new Error("Expected next CUA action packet");
      recordOutcomeCommand(workspace, {
        projectId: "alpha-phone",
        actionId: next.packet.actionId,
        status: "staged_ready_for_click",
        screenshotPath: "/tmp/console-test-staged.png",
        notes: "Staged pre-filled Gmail compose before Send",
      });
    } finally {
      workspace.close();
    }
  `;
  execFileSync(process.execPath, ["--import", registerUrl, "--input-type=module", "-e", script, dbPath], {
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
    env: { ...process.env, NODE_COMPILE_CACHE: cacheDir },
  });
}

describe("Gojiberry v2 operator console bridge", () => {
  let dir = "";
  let dbPath = "";
  let server: ConsoleHttpServer | undefined;

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "autogtm-gojiberry-console-"));
    dbPath = join(dir, "sim-console.sqlite");
    seedGojiberryConsoleLedger(dbPath, join(dir, ".node-compile-cache"));
    server = await startConsoleBridgeServer({ dbPath, port: 0 });
  }, 120_000);

  afterAll(async () => {
    await server?.close();
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  it("loads all 4 seeded projects and exposes Gojiberry pipeline telemetry with 0 live sends", async () => {
    if (!server) throw new Error("Bridge server not started");
    const bootRes = await fetch(`${server.origin}/api/console/bootstrap`);
    expect(bootRes.status).toBe(200);
    const bootstrap = (await bootRes.json()) as ConsoleBootstrap;
    expect(bootstrap.mode.simulated).toBe(true);
    expect(bootstrap.portfolio.rows.map((r) => r.product).sort()).toEqual([
      "alpha-phone",
      "meat-proxy",
      "slop-tech",
      "the-network-vip",
    ]);

    const alphaRes = await fetch(`${server.origin}/api/console/products/alpha-phone`);
    expect(alphaRes.status).toBe(200);
    const alpha = (await alphaRes.json()) as ProductDetail;
    expect(alpha.gojiberry?.hasData).toBe(true);
    expect(alpha.gojiberry?.armed).toBe(false);
    expect(alpha.gojiberry?.sends).toBe(0);
    expect(alpha.gojiberry?.signals.length).toBeGreaterThanOrEqual(4);
    expect(alpha.gojiberry?.waves.some((w) => w.companyDomain === "dpr.com" && w.status === "fenced_stopped")).toBe(true);
    expect(alpha.gojiberry?.waves.some((w) => w.companyDomain === "wrenchgroup.com" && w.status === "paused_replied")).toBe(true);
    expect(alpha.gojiberry?.pixelTotals.filteredInstantScanners).toBeGreaterThanOrEqual(1);
    expect(alpha.gojiberry?.pixelTotals.genuineClicks).toBe(3);
    expect(alpha.gojiberry?.pixelAlerts.length).toBeGreaterThanOrEqual(1);
    expect(alpha.gojiberry?.variantMetrics.length).toBeGreaterThanOrEqual(2);
    expect(alpha.gojiberry?.cuaActions.some((a) => a.status === "staged_ready_for_click" && a.platform === "gmail")).toBe(true);

    const meatRes = await fetch(`${server.origin}/api/console/products/meat-proxy`);
    expect(meatRes.status).toBe(200);
    const meat = (await meatRes.json()) as ProductDetail;
    expect(meat.gojiberry?.hasData).toBe(true);
    expect(meat.gojiberry?.signals.length).toBeGreaterThanOrEqual(2);

    const networkRes = await fetch(`${server.origin}/api/console/products/the-network-vip`);
    expect(networkRes.status).toBe(200);
    const network = (await networkRes.json()) as ProductDetail;
    expect(network.gojiberry?.wow?.baselineUsers).toBe(10);
    expect(network.gojiberry?.wow?.targetUsers).toBe(300);

    const exportRes = await fetch(`${server.origin}/api/console/gojiberry/export`);
    expect(exportRes.status).toBe(200);
    const exported = (await exportRes.json()) as { schemaVersion: string; zeroSecretsVerified: boolean };
    expect(exported.schemaVersion).toBe("autogtm-shared-state/v2");
    expect(exported.zeroSecretsVerified).toBe(true);
  }, 120_000);

  it("enforces exact SHA-256 fingerprint on 1-click approve and skip endpoints", async () => {
    if (!server) throw new Error("Bridge server not started");
    const detail = (await (await fetch(`${server.origin}/api/console/products/alpha-phone`)).json()) as ProductDetail;
    const pendingContent = detail.gojiberry?.approvalQueue.find(
      (item) => item.kind === "content_item" && item.status === "pending",
    );
    expect(pendingContent).toBeTruthy();
    if (!pendingContent) return;

    const badRes = await fetch(
      `${server.origin}/api/console/products/alpha-phone/gojiberry/approval/content_item/${pendingContent.id}/approve`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fingerprint: "0".repeat(64), reviewer: "nubs-operator" }),
      },
    );
    expect(badRes.status).toBe(400);

    const okRes = await fetch(
      `${server.origin}/api/console/products/alpha-phone/gojiberry/approval/content_item/${pendingContent.id}/approve`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fingerprint: pendingContent.fingerprint, reviewer: "nubs-operator" }),
      },
    );
    expect(okRes.status).toBe(200);
    const mutated = (await okRes.json()) as ConsoleMutationResponse;
    const updatedItem = mutated.detail.gojiberry?.approvalQueue.find((i) => i.id === pendingContent.id);
    expect(updatedItem?.status).toBe("approved");

    const nextPending = mutated.detail.gojiberry?.approvalQueue.find(
      (item) => item.kind === "content_item" && item.status === "pending",
    );
    expect(nextPending).toBeTruthy();
    if (!nextPending) return;

    const skipRes = await fetch(
      `${server.origin}/api/console/products/alpha-phone/gojiberry/approval/content_item/${nextPending.id}/skip`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fingerprint: nextPending.fingerprint,
          reviewer: "nubs-operator",
          reason: "Holding for later launch window",
        }),
      },
    );
    expect(skipRes.status).toBe(200);
    const skipped = (await skipRes.json()) as ConsoleMutationResponse;
    expect(skipped.detail.gojiberry?.approvalQueue.find((i) => i.id === nextPending.id)?.status).toBe("skipped");
  }, 120_000);
});
