import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { paths, prototypes, scriptHash, sharedStyle, styleHash } from "../packages/engine/src/html-kit.vibe";

if (process.argv.length !== 2) throw new Error("Usage: pnpm prototypes");
for (const name of Object.keys(prototypes)) {
  const path = new URL("../prototype/" + name + ".html", import.meta.url);
  const before = readFileSync(path, "utf8");
  if (!/<style>[\s\S]*?<\/style>\s*<style>/u.test(before)) throw new Error("prototype/" + name + ".html needs a shared <style> followed by its own <style>");
  let html = before.replace(/<style>[\s\S]*?<\/style>/u, () => "<style>" + sharedStyle(name) + "</style>")
    .replace(/^const glyphs = .*;$/mu, () => "const glyphs = " + JSON.stringify(paths) + ";");
  const hashes = [...html.matchAll(/<style>([\s\S]*?)<\/style>/gu)].map(match => styleHash(match[1])).join(" ");
  html = html.replace(/style-src 'sha256-[^;"]*/u, () => "style-src " + hashes);
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gu)].map(match => scriptHash(match[1])).join(" ");
  if (scripts) html = html.replace(/script-src 'sha256-[^;"]*/u, () => "script-src " + scripts);
  if (html !== before) writeFileSync(path, html);
}
const lab = new URL("../prototype/lab.html", import.meta.url);
const { labPrototype } = await import("../packages/engine/src/lab-pages.vibe");
const before = readFileSync(lab, "utf8");
const generated = labPrototype(before);
if (generated !== before) writeFileSync(lab, generated);
const report = new URL("../prototype/coverage.html", import.meta.url);
const { coveragePrototype } = await import("../packages/engine/src/lab-report.vibe");
const page = readFileSync(report, "utf8");
const coverage = coveragePrototype(page);
if (coverage !== page) writeFileSync(report, coverage);
for (const name of Object.keys(prototypes)) {
  const html = readFileSync(new URL("../prototype/" + name + ".html", import.meta.url));
  process.stdout.write("prototype/" + name + ".html " + createHash("sha256").update(html).digest("hex") + "\n");
}
