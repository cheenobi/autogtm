import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { request } from "playwright";
import "./shared.mjs";
import { paths, prototypes, scriptHash, sharedStyle, styleHash } from "../packages/engine/src/html-kit.vibe";
import { inlineModel } from "../packages/engine/src/lab-catalog.vibe";

if (process.argv.length !== 2) throw new Error("Usage: pnpm prototypes");
for (const name of Object.keys(prototypes)) {
  const path = new URL("../prototype/" + name + ".html", import.meta.url);
  const before = readFileSync(path, "utf8");
  if (!/<style>[\s\S]*?<\/style>\s*<style>/u.test(before)) throw new Error("prototype/" + name + ".html needs a shared <style> followed by its own <style>");
  let html = inlineModel(before.replace(/<style>[\s\S]*?<\/style>/u, () => "<style>" + sharedStyle(name) + "</style>")
    .replace(/^const glyphs = .*;$/mu, () => "const glyphs = " + JSON.stringify(paths) + ";"));
  const hashes = [...html.matchAll(/<style>([\s\S]*?)<\/style>/gu)].map(match => styleHash(match[1])).join(" ");
  html = html.replace(/style-src 'sha256-[^;"]*/u, () => "style-src " + hashes);
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gu)].map(match => scriptHash(match[1])).join(" ");
  if (scripts) html = html.replace(/script-src 'sha256-[^;"]*/u, () => "script-src " + scripts);
  if (html !== before) writeFileSync(path, html);
}
const samples = await import("../packages/engine/test/prototype-samples.vibe");
const { renderDashboard } = await import("../packages/engine/src/dashboard.vibe");
const { renderPortfolio } = await import("../packages/engine/src/portfolio.vibe");
const { renderGrowth } = await import("../packages/engine/src/growth-report.vibe");
const { unsubscribePrototype } = await import("../packages/engine/src/unsubscribe-http.vibe");
for (const [name, html] of [["campaign", renderDashboard(samples.dashboard, "portfolio.html")], ["portfolio", renderPortfolio(samples.portfolio, samples.pages)],
  ["growth", renderGrowth(samples.growth)], ["unsubscribe", unsubscribePrototype()]]) {
  const path = new URL("../prototype/" + name + ".html", import.meta.url);
  if (html !== readFileSync(path, "utf8")) writeFileSync(path, html);
}
const lab = new URL("../prototype/lab.html", import.meta.url);
const { labPrototype, startLab } = await import("../packages/engine/src/lab.vibe");
const before = readFileSync(lab, "utf8");
const generated = labPrototype(before);
if (generated !== before) writeFileSync(lab, generated);
const report = new URL("../prototype/coverage.html", import.meta.url);
const { coveragePrototype } = await import("../packages/engine/src/lab-report.vibe");
const page = readFileSync(report, "utf8");
const coverage = coveragePrototype(page);
if (coverage !== page) writeFileSync(report, coverage);
const pages = new URL("../prototype/pages.html", import.meta.url);
const { capturePages } = await import("../packages/engine/test/lab-archive.vibe");
const archive = capturePages();
const labServer = await startLab();
try {
  const session = await request.newContext({ baseURL: labServer.origin, extraHTTPHeaders: { origin: labServer.origin }, maxRedirects: 0 });
  try {
    const path = "/instagram/feed";
    async function recordPage() {
      const response = await session.get(path);
      if (response.status() !== 200) throw new Error("Unexpected archive response " + response.status());
      archive.record({ path, status: response.status(), html: await response.text() });
    }
    await recordPage();
    for (const action of ["login", "verify", "allow"]) {
      const response = await session.post("/instagram/access/" + action, { form: {} });
      if (response.status() !== 303 || response.headers().location !== path) throw new Error("Refused archive step " + action);
    }
    await recordPage();
    await archive.includeMedia(labServer.origin, session);
    const preview = archive.render(false);
    if (preview !== readFileSync(pages, "utf8")) writeFileSync(pages, preview);
  } finally {
    await session.dispose();
  }
} finally {
  await labServer.close();
}
for (const name of Object.keys(prototypes)) {
  const html = readFileSync(new URL("../prototype/" + name + ".html", import.meta.url));
  process.stdout.write("prototype/" + name + ".html " + createHash("sha256").update(html).digest("hex") + "\n");
}
