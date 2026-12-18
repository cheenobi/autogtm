// spec/app/index.md, "Story: Browse the workspace"
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { Plugin } from "vite";

const id = "virtual:workspace";

const text = (html: string) => html.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&quot;", '"').replaceAll("&#39;", "'").replaceAll("&amp;", "&");

function page(html: string) {
  const title = text(/<title>([^<]*)<\/title>/u.exec(html)?.[1] ?? "");
  const name = text(/<h1[^>]*>([^<]*)<\/h1>/u.exec(html)?.[1] ?? "") || title;
  const styles = [...html.matchAll(/<style>([\s\S]*?)<\/style>/gu)].map((match) => match[1]).join("\n");
  const [, id = "", body = ""] = /<body(?: id="([^"]*)")?>([\s\S]*)<\/body>/u.exec(html) ?? [];
  return { title, name, styles, id, body };
}

const watched = [
  "../../packages/engine/src/demo-pages.vibe",
  "../../packages/engine/src/demo-workspace.vibe",
  "../../packages/engine/src/dashboard.vibe",
  "../../packages/engine/src/portfolio.vibe",
  "../../packages/engine/src/growth-report.vibe",
  "../../packages/engine/src/product-pages.vibe",
  "../../packages/engine/src/html-kit.vibe",
];

function render() {
  const moduleUrl = new URL("../../packages/engine/src/demo-pages.vibe", import.meta.url).href;
  const vibelangRegister = pathToFileURL(createRequire(import.meta.url).resolve("vibelang/register")).href;
  const script = `import { appFile, demoPages } from ${JSON.stringify(moduleUrl)}; process.stdout.write(JSON.stringify(demoPages(appFile)));`;
  const entries = JSON.parse(execFileSync(process.execPath, ["--import", vibelangRegister, "--input-type=module", "-e", script], {
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  })) as (readonly [string, string])[];
  const byName = new Map(entries);
  const overviewHtml = byName.get("index.html");
  if (overviewHtml === undefined) throw new Error("Missing demo overview page");
  const products = Object.fromEntries(entries.filter(([name]) => name !== "index.html").map(([name, html]) => [name.slice(0, -".html".length), page(html)]));
  return { overview: page(overviewHtml), products };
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
  configureServer(server) {
    const files = new Set(watched.map((rel) => fileURLToPath(new URL(rel, import.meta.url))));
    server.watcher.add([...files]);
    server.watcher.on("change", (file) => {
      if (!files.has(file)) return;
      rendered = undefined;
      const mod = server.moduleGraph.getModuleById("\0" + id);
      if (mod) {
        server.moduleGraph.invalidateModule(mod);
        server.ws.send({ type: "full-reload" });
      }
    });
  },
};
