// spec/app/index.md, "Story: Browse the workspace"
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { Plugin } from "vite";

const id = "virtual:workspace";

const text = (html: string) => html.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&quot;", '"').replaceAll("&#39;", "'").replaceAll("&amp;", "&");

function page(html: string) {
  const title = text(/<title>([^<]*)<\/title>/u.exec(html)?.[1] ?? "");
  const name = text(/<h1>([^<]*)<\/h1>/u.exec(html)?.[1] ?? "") || title;
  const styles = [...html.matchAll(/<style>([\s\S]*?)<\/style>/gu)].map((match) => match[1]).join("\n");
  const [, id = "", body = ""] = /<body(?: id="([^"]*)")?>([\s\S]*)<\/body>/u.exec(html) ?? [];
  return { title, name, styles, id, body };
}

function render() {
  const cli = fileURLToPath(new URL("../../packages/engine/src/main.vibe", import.meta.url));
  const vibelangRegister = pathToFileURL(createRequire(import.meta.url).resolve("vibelang/register")).href;
  const folder = mkdtempSync(join(tmpdir(), "autogtm-workspace-"));
  const gtm = (...args: string[]) => JSON.parse(execFileSync(process.execPath, ["--import", vibelangRegister, cli, ...args], { encoding: "utf8" })) as { db: string };
  try {
    const pages = join(folder, "pages");
    const { db } = gtm("demo", "--out", folder);
    mkdirSync(pages);
    gtm("portfolio", "--db", db, "--out", join(pages, "index.html"));
    const read = (name: string) => page(readFileSync(join(pages, name), "utf8"));
    const products = Object.fromEntries(readdirSync(pages).filter((name) => name !== "index.html").map((name) => [name.slice(0, -".html".length), read(name)]));
    return { overview: read("index.html"), products };
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

let rendered: string | undefined;

export const workspace: Plugin = {
  name: "autogtm-workspace",
  resolveId: (source) => source === id ? "\0" + id : undefined,
  load(source) {
    if (source !== "\0" + id) return undefined;
    rendered ??= "export default " + JSON.stringify(render());
    return rendered;
  },
};
