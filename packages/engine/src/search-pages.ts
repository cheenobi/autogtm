// spec/engine/index.md, "Story: Research markets and search visibility"
import { createHash } from "node:crypto";
import { Schema as S } from "effect";
import { consoleValue } from "../gen/engine.ts";
import { requireThat } from "./ledger.ts";
import { boundedCsv } from "./prospect-csv.ts";
import { amount } from "./records.ts";
import { publicUrl } from "./research.ts";

const link = S.NonEmptyString.check(S.isMaxLength(2048));
const list = S.optionalKey(S.Array(link).check(S.isMaxLength(1000)));
export const knownZeros = S.Struct({ clicks: list, impressions: list });
export const page = S.Struct({ url: link, clicks: S.NullOr(amount), impressions: S.NullOr(amount) });
const unavailable = /^(?:|-+|—|N\/A)$/iu;
const privatePath = /(?:^|\/)(?:users?|members?|customers?|profile|checkout|cart|orders?|billing|invite|sessions?|tokens?|secrets?|api|private|dashboard)(?:[/.=_-]|$)|\d{7}|[a-f0-9]{24}|[@;=?#\s]/iu;

function canonical(raw: string) {
  const url = publicUrl(raw);
  requireThat(url && (url.href === raw || url.origin === raw) && !/[?#]/u.test(raw) &&
    !/%(?:2f|2e|5c)/iu.test(raw) && !privatePath.test(decodeURIComponent(url.pathname)),
  "Use canonical public HTTPS pages without credentials, personal paths, parameters or fragments");
  return url;
}

function belongs(url: URL, scope: URL) {
  const prefix = scope.pathname.endsWith("/") ? scope.pathname : scope.pathname + "/";
  return url.origin === scope.origin && (url.pathname === scope.pathname || url.pathname.startsWith(prefix));
}

export function ownedPrefix(product: string, property: string, simulated: boolean) {
  const site = publicUrl(product);
  const prefix = canonical(property);
  requireThat(site && belongs(prefix, site) && prefix.href === property &&
    (simulated || !/\.(?:example|test)$/u.test(prefix.hostname)), "Select a verified HTTPS URL prefix for this product site");
  return prefix;
}

function count(raw: string, verified: boolean, row: number) {
  const value = unavailable.test(raw) ? -1 : Number(raw.replaceAll(",", ""));
  requireThat((value === -1 && unavailable.test(raw) ||
    /^(?:0|[1-9]\d*|[1-9]\d{0,2}(?:,\d{3})+)$/u.test(raw) && Number.isSafeInteger(value * 10000)) &&
    (!verified || value === 0), "Check count and zero evidence in CSV record " + row);
  return consoleValue(value, verified) ? value : null;
}

export function searchPages(path: string, prefix: URL, ai: boolean, zeros?: typeof knownZeros.Type) {
  const { raw, head, data } = boundedCsv(path, 1000);
  const labels = head.map(value => value.toLowerCase().replace(/^(?:top )?pages?$/u, "pages").replace(/^average (ctr|position)$/u, "$1"));
  const allowed = ["pages", "clicks", "impressions", "ctr", ...(ai ? [] : ["position"])];
  requireThat(labels.length === new Set(labels).size && labels.every(label => allowed.includes(label)) &&
    ["pages", "clicks", "impressions"].every(label => labels.includes(label)),
  "Use the English Pages export with clicks and impressions, optional CTR and ordinary Search position only");
  const checked = { clicks: new Set(zeros?.clicks), impressions: new Set(zeros?.impressions) };
  requireThat(checked.clicks.size === (zeros?.clicks?.length ?? 0) && checked.impressions.size === (zeros?.impressions?.length ?? 0),
    "Check each zero only once");
  const seen = new Set<string>();
  const pages = data.map((cells, index) => {
    const row = index + 2;
    requireThat(cells.length === head.length, "Wrong column count in CSV record " + row);
    const cell = (name: string) => cells[labels.indexOf(name)] ?? "";
    const url = canonical(cell("pages"));
    requireThat(belongs(url, prefix) && !seen.has(url.href), "Duplicate page or outside the owned prefix in CSV record " + row);
    seen.add(url.href);
    const clicks = count(cell("clicks"), checked.clicks.delete(url.href), row);
    const impressions = count(cell("impressions"), checked.impressions.delete(url.href), row);
    const ctr = cell("ctr"), position = cell("position");
    requireThat((clicks === null || impressions === null || clicks <= impressions) &&
      (unavailable.test(ctr) || /^\d+(?:\.\d+)?%$/u.test(ctr) && Number(ctr.slice(0, -1)) <= 100) &&
      (unavailable.test(position) || /^\d+(?:\.\d+)?$/u.test(position)), "Invalid values in CSV record " + row);
    return { url: url.href, clicks, impressions };
  });
  requireThat(!checked.clicks.size && !checked.impressions.size, "A checked zero does not belong to the export");
  pages.sort((a, b) => a.url < b.url ? -1 : a.url > b.url ? 1 : 0);
  return { digest: createHash("sha256").update(raw).digest("hex"), pages };
}
