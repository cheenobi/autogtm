import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { resolve } from "node:path";
import { createInterface } from "node:readline";
import { expect, it } from "vitest";

const entry = resolve(import.meta.dirname, "../../../../tools/network.ts");
const env = {
  ...process.env,
  NETWORK_DATABASE_URL: "postgres://example.invalid/network",
  MARKETING_HOST: "0.0.0.0",
  MARKETING_TOKEN: "untrusted-parent-value",
  MARKETING_LIVE_SEND: "1",
  MARKETING_LIVE_BILLING: "1",
  MARKETING_LIVE_DEVICE: "1",
  MARKETING_LIVE_AGENTS: "1",
  OPENAI_API_KEY: "synthetic",
  SURPLUS_API_KEY: "synthetic",
};

// spec/marketingPolicy.md, "Story: Send and review local-device Gmail outreach safely"
it("ignores inherited provider credentials, refuses database overrides and blocks send commands", () => {
  const cli = (...args: string[]) => spawnSync(process.execPath, [entry, "cli", ...args], { env, encoding: "utf8" });
  const doctor = cli("doctor", "--json");
  expect(doctor.status).toBe(0);
  expect(JSON.parse(doctor.stdout)).toMatchObject({
    databaseConfigured: false,
    llmProviders: { openaiKeyConfigured: false, surplusKeyConfigured: false },
    safetyDefaults: { liveSendEnabled: false, liveBillingEnabled: false, liveDeviceEnabled: false, liveAgentsEnabled: false },
  });
  for (const args of [["doctor", "--db=postgres://example.invalid"], ["gmail-send"]]) {
    const rejected = cli(...args);
    expect(rejected.status).toBe(1);
    expect(rejected.stderr).toContain("Usage: pnpm network");
  }
});

// spec/marketingPolicy.md, "Story: Hire and pay only verified adult participants within campaign limits"
it("serves the seeded in-memory campaign only on loopback with a fresh bearer and embedded twins", async () => {
  const server = spawn(process.execPath, [entry, "serve", "--port", "0"], {
    env, stdio: ["ignore", "pipe", "pipe"], timeout: 90_000,
  });
  const stopped = once(server, "close");
  try {
    for await (const line of createInterface({ input: server.stdout })) {
      const match = /^Marketing Command Center \(in-memory\): (http:\/\/127\.0\.0\.1:\d+)\/#token=(\S+)$/.exec(line);
      if (!match) continue;
      const [, origin, token] = match;
      const get = (path: string, bearer: string) => fetch(origin + path, {
        redirect: "error",
        headers: { authorization: "Bearer " + bearer },
        signal: AbortSignal.timeout(20_000),
      });
      expect((await get("/api/campaigns", env.MARKETING_TOKEN)).status).toBe(401);
      const campaigns = await get("/api/campaigns", token);
      expect(campaigns.status).toBe(200);
      expect(await campaigns.json()).toMatchObject({ campaigns: [expect.objectContaining({ city: "nyc" })] });
      const manifest = await get("/api/emulators/manifest", token);
      expect(await manifest.json()).toMatchObject({
        ok: true, emulateActive: true, embedded: true,
        mockBaseUrl: expect.stringMatching(/^http:\/\/127\.0\.0\.1:\d+$/),
        manifest: { entries: expect.arrayContaining([expect.objectContaining({ service: "gmail-web" })]) },
      });
      return;
    }
    throw new Error("The emulated console did not announce a loopback URL.");
  } finally {
    server.kill("SIGTERM");
    await stopped;
  }
});
