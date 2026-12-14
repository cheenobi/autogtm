import path from "node:path";
import type { Providers } from "@alchemy.run/cloudflare/Providers";
import * as Workers from "@alchemy.run/cloudflare/Workers";
import * as Test from "@alchemy.run/test/Vitest";
import * as Alchemy from "alchemy";
import * as Effect from "effect/Effect";
import { chromium, type Request } from "playwright";
import { expect } from "vitest";
import { hashAssetDirectory, resolveStage, verifyDeploymentEndpoints, workerOnlyProviders } from "vibestack/alchemy";

const distDir = path.resolve(import.meta.dirname, "../dist");
const stage = resolveStage({ mode: "test", cwd: path.resolve(import.meta.dirname, "..") }).stage;
const providers = await workerOnlyProviders<Providers>({ from: import.meta.url });

const AppStack = Alchemy.Stack(
  "TemplateAppWorkerdTest",
  {
    providers,
    state: Alchemy.localState(),
  },
  Effect.gen(function* () {
    const assets = hashAssetDirectory(distDir);
    const worker = yield* Workers.Worker("App", {
      assets: {
        directory: assets.directory,
        hash: assets.hash,
        notFoundHandling: "single-page-application",
      },
      workersDev: true,
    });
    return { url: worker.url, assetHash: assets.hash };
  }),
);

const { test, beforeAll, afterAll, deploy, destroy } = Test.make({
  providers,
  dev: true,
  sidecar: false,
  stage,
});

const stack = beforeAll(deploy(AppStack));
afterAll(destroy(AppStack));

// spec/app/index.md, "Story: Say hello"
test("serves built SPA and falls back to index.html inside local workerd", Effect.gen(function* () {
  const outputs = yield* stack;
  expect(outputs?.url).toMatch(/^http:\/\/(?:localhost|127\.0\.0\.1):/);
  const url = outputs?.url;
  if (!url) throw new Error("Missing local workerd URL");
  const receipt = yield* Effect.promise(() =>
    verifyDeploymentEndpoints(
      url,
      [
        {
          path: "/",
          expectedStatus: 200,
          expectedHeaders: {
            "x-content-type-options": "nosniff",
            "x-frame-options": "DENY",
            "cache-control": "must-revalidate",
          },
          bodyIncludes: ['id="root"'],
        },
        {
          path: "/deep-link/greeting",
          expectedStatus: 200,
          expectedHeaders: {
            "x-content-type-options": "nosniff",
            "x-frame-options": "DENY",
            "cache-control": "must-revalidate",
          },
          bodyIncludes: ['id="root"'],
        },
      ],
      { assetHash: outputs.assetHash },
    ),
  );
  expect(receipt.ok).toBe(true);
  expect(receipt.probes).toHaveLength(2);
}));

// spec/app/echo.md, "Story: Hear back"
test("retries a lost hello without sending the visitor’s name to workerd", Effect.gen(function* () {
  const url = (yield* stack)?.url;
  if (!url) throw new Error("Missing local workerd URL");
  yield* Effect.promise(async () => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      const context = page.context();
      const endpoint = new URL("/echo/0.json", url).href;
      const name = "LocalOnlyVisitor";
      await page.goto(url);
      await context.addCookies([{ name: "visitor", value: name, url }]);
      expect(await context.cookies(endpoint)).toContainEqual(expect.objectContaining({ name: "visitor", value: name }));

      const requests: Request[] = [];
      page.on("request", (request) => {
        if (request.resourceType() === "fetch" || request.resourceType() === "xhr") requests.push(request);
      });
      await page.getByRole("textbox", { name: "Name" }).fill(name);
      await page.getByRole("button", { name: "Greet", exact: true }).click();
      await page.getByRole("heading", { name: "Hello, " + name + "!" }).waitFor();
      await context.setOffline(true);
      await page.getByRole("button", { name: "Ask for a reply" }).click();
      const retry = page.getByRole("button", { name: "Try again" });
      await retry.waitFor();
      expect(requests).toHaveLength(2);
      for (const request of requests) expect(request.failure()?.errorText).toContain("ERR_INTERNET_DISCONNECTED");

      await context.setOffline(false);
      await retry.click();
      const reply = page.getByRole("status", { name: "Reply" });
      await reply.waitFor();
      expect(await reply.textContent()).toBe("Hello back!");
      expect(requests).toHaveLength(3);
      for (const request of requests) {
        expect(request.method()).toBe("GET");
        expect(request.url()).toBe(endpoint);
        expect(request.postData()).toBeNull();
        const headers = await request.allHeaders();
        if (request.failure()) expect(headers.referer ?? "").toBe("");
        else expect(headers).not.toHaveProperty("referer");
        expect(headers).not.toHaveProperty("cookie");
        expect(JSON.stringify(headers)).not.toContain(name);
      }
      const response = await requests[2]?.response();
      if (!response) throw new Error("Missing reply from local workerd");
      expect(response.status()).toBe(200);
      await expect(response.json()).resolves.toEqual({ id: 0, reply: "Hello back!" });
    } finally {
      await browser.close();
    }
  });
}));
