import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { prototypes, sharedStyle, styleHash } from "../packages/engine/src/html-kit.ts";

if (process.argv.length !== 2) throw new Error("Usage: pnpm prototypes");
for (const name of Object.keys(prototypes)) {
  const path = new URL("../prototype/" + name + ".html", import.meta.url);
  const before = readFileSync(path, "utf8");
  if (!/<style>[\s\S]*?<\/style>\s*<style>/u.test(before)) throw new Error("prototype/" + name + ".html needs a shared <style> followed by its own <style>");
  let html = before.replace(/<style>[\s\S]*?<\/style>/u, () => "<style>" + sharedStyle(name) + "</style>");
  const hashes = [...html.matchAll(/<style>([\s\S]*?)<\/style>/gu)].map(match => styleHash(match[1])).join(" ");
  html = html.replace(/style-src 'sha256-[^;"]*/u, () => "style-src " + hashes);
  if (html !== before) writeFileSync(path, html);
  process.stdout.write("prototype/" + name + ".html " + createHash("sha256").update(html).digest("hex") + "\n");
}
