// spec/engine/index.md, "Story: Test the marketing plan without provider credits"
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import type { APIRequestContext } from "playwright";
import type { LabDocument } from "../src/lab.ts";
import { grace, landings, launchSites, sites } from "../src/lab-catalog.ts";
import { graceDetails } from "../src/lab-grace-pages.ts";
import { sourceDetails } from "../../../emulators/.shared/gtm/web/lab-reference.ts";

const template = readFileSync(new URL("../../../prototype/pages.html", import.meta.url), "utf8");
const digest = (bytes: string | Buffer) => createHash("sha256").update(bytes).digest("hex");
const scope = new Map([...launchSites, ...sites]);
type Snapshot = LabDocument & { site: string; sha256: string };
function provenance(id: string) {
  if (grace.has(id)) return "Grace feed data and adapted selectors";
  if (landings.has(id)) return landings.get(id)?.provenance;
  if (sites.get(id)?.section === "Mail" || ["events", "community", "linkedin", "x"].includes(id)) return "The Network fixture patterns with synthetic content";
  if (["greenhouse", "lever", "ashby"].includes(id)) return "Anonymous API shape with fictional jobs";
  return "AutoGTM synthetic workspace";
}

export function capturePages() {
  const pages = new Map<string, Snapshot>();
  const assets = new Map<string, string>();

  function record({ path, html, status }: LabDocument) {
    const id = path.split("/")[1];
    const site = scope.has(id) ? id : "_lab";
    const sha256 = digest(html);
    pages.set([path, status, sha256].join(" "), { path, site, status, html, sha256 });
  }

  function media(type: "image/jpeg" | "video/mp4", bytes: Buffer) {
    assets.set(digest(bytes), "data:" + type + ";base64," + bytes.toString("base64"));
  }

  async function includeMedia(origin: string, request: APIRequestContext) {
    for (const { html } of pages.values()) {
      for (const [, path, hash] of html.matchAll(/(?:src|poster)="(\/[a-z-]+\/media\/([a-f0-9]{64}))"/g)) {
        if (assets.has(hash)) continue;
        const response = await request.get(origin + path, { maxRedirects: 0 });
        const type = response.headers()["content-type"];
        const bytes = await response.body();
        if (response.status() !== 200 || digest(bytes) !== hash || (type !== "video/mp4" && type !== "image/jpeg")) {
          throw new Error("Unreviewed content for " + path);
        }
        media(type, bytes);
      }
    }
  }

  function render(full: boolean) {
    const rows = [...pages.values()];
    for (const { path, html } of rows) {
      if (!html.includes("data-story=") || html.includes("autogtm-qa-")) throw new Error("Unexpected response at " + path);
      for (const [, hash] of html.matchAll(/(?:src|poster)="\/[a-z-]+\/media\/([a-f0-9]{64})"/g)) {
        if (!assets.has(hash)) throw new Error("Missing reviewed media for " + path);
      }
    }
    const included = [...scope.keys()].filter(id => rows.some(row => row.site === id));
    if (full) {
      if (included.length !== scope.size || assets.size < 2) throw new Error("Missing browser workspace or reviewed media");
      for (const id of included) {
        const files = rows.filter(row => row.site === id);
        for (const text of ["Use fixture account", "Approve test challenge", "Allow local access", "Sign out"]) {
          if (!files.some(row => row.html.includes(text))) throw new Error("Missing page in " + id + " for " + text);
        }
      }
    }
    const workspaces = Object.fromEntries(included.map(id => [id, { label: scope.get(id)?.label, source: provenance(id), reference: sourceDetails(id) ?? graceDetails(id) }]));
    const data = { workspaces, pages: rows, media: Object.fromEntries(assets) };
    const encoded = gzipSync(JSON.stringify(data)).toString("base64");
    return template.replace('id="payload"></script>', 'id="payload">' + encoded + "</script>");
  }
  return { record, media, includeMedia, render };
}
