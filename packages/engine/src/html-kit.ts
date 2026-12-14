// spec/engine/index.md, "Story: Measure acquisition"
// spec/engine/index.md, "Story: Coordinate parallel agents"
// spec/engine/index.md, "Story: Rehearse the plan offline"
// spec/engine/index.md, "Story: Review an action before release"
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { requireThat } from "./ledger.ts";

const tokens = readFileSync(new URL("../../design-system/generated/tokens.css", import.meta.url), "utf8");

const groups = {
  core: `
:root { --gutter: clamp(1rem, 2.2vw, 1.75rem); --space: clamp(1rem, 1.7vw, 1.375rem); --radius-panel: calc(var(--radius) * 2) }
* { box-sizing: border-box; min-width: 0 }
body { margin: 0; background: var(--background); color: var(--foreground); font: .9rem/1.5 var(--font-sans); font-variant-numeric: tabular-nums; overflow-wrap: anywhere }
h1, h2, h3, p, ul, ol, dl, dd { margin: 0 }
svg { flex: none; display: block }
code, pre, kbd, samp, .mono { font-family: var(--font-mono) }
code, pre { font-size: .8rem }
[hidden] { display: none !important }
:focus-visible { outline: 3px solid var(--ring); outline-offset: 2px }
[title] { cursor: help }
.wrap { width: min(73rem, 92%); margin-inline: auto }
header { background: var(--card); border-bottom: 1px solid var(--border) }
header .wrap { display: flex; flex-wrap: wrap; align-items: center; gap: 0 clamp(1.25rem, 4vw, 4rem); min-height: 4.5rem }
.brand { display: flex; align-items: center; gap: .5rem; color: inherit; font-size: 1.25rem; font-weight: 760; letter-spacing: -.055em; text-decoration: none; cursor: pointer }
.brand svg { color: var(--primary) }
header nav { display: flex; flex-wrap: wrap; gap: 0 clamp(.875rem, 2.1vw, 2rem) }
header nav :is(a, button) { display: flex; align-items: center; gap: .4rem; min-height: 2.75rem; padding: 0; border: 0; border-radius: 0; background: none; color: var(--muted-foreground); font: inherit; font-size: .875rem; font-weight: 550; text-decoration: none; cursor: pointer }
header nav :is(a:hover, [aria-current], [aria-pressed="true"]) { color: var(--primary) }
header nav [aria-pressed="true"] { box-shadow: inset 0 -2px var(--primary) }
h1 { font-size: clamp(1.875rem, 3.5vw, 2.5rem); letter-spacing: -.05em; line-height: 1.15; font-weight: 710 }
h2 { display: flex; align-items: center; gap: .625rem; font-size: 1.0625rem; font-weight: 660; letter-spacing: -.025em }
h2 svg { width: 1.25rem; height: 1.25rem; color: var(--primary) }
main { display: grid; gap: var(--space); padding-block: var(--space) }
section { scroll-margin-top: 1rem }
.panel { background: var(--card); border: 1px solid var(--border); border-radius: var(--radius-panel); box-shadow: var(--shadow-sm) }
.panel > h2, .panel > .head { padding: 1.25rem var(--gutter) }
.head, .row { display: flex; flex-wrap: wrap; align-items: center; gap: .4rem }
.pill { display: inline-flex; align-items: center; gap: .35rem; width: fit-content; padding: .2rem .6rem; border-radius: 2rem; background: var(--accent); color: var(--primary); font-size: .78rem; font-weight: 600; letter-spacing: 0 }
.pill.ok { background: var(--ok-wash); color: var(--ok) }
.pill.warn { background: var(--warn-wash); color: var(--warn) }
.pill.bad { background: var(--destructive-wash); color: var(--destructive) }
.pill.muted { background: var(--muted); color: var(--muted-foreground) }
:is(.pill, .info, .n) svg { width: 1rem; height: 1rem }
.dot { display: inline-block; width: .6rem; height: .6rem; border-radius: 50%; background: currentColor }
.quiet { color: var(--muted-foreground); font-size: .8125rem }
.info { display: inline-flex; color: var(--muted-foreground) }
.n { display: inline-flex; align-items: center; gap: .3rem; color: var(--muted-foreground); font-weight: 620 }
.n.on { color: var(--primary) }
.n.on.ok { color: var(--ok) }
.n.on.warn { color: var(--warn) }
.n.on.bad { color: var(--destructive) }
.n.zero { opacity: .55 }
.alert { display: flex; flex-wrap: wrap; align-items: center; gap: .6rem; padding: .75rem 1.25rem; border-radius: var(--radius-panel); background: var(--warn-wash); color: var(--warn); font-weight: 600 }
.alert.bad { background: var(--destructive-wash); color: var(--destructive) }
.alert > svg { width: 1.25rem; height: 1.25rem }
svg.tile-icon { width: 2rem; height: 2rem; padding: .375rem; border-radius: var(--radius); background: var(--accent); color: var(--primary) }
`,
  table: `
table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: .875rem; text-align: left }
th, td { border-top: 1px solid var(--border); padding: .75rem .6rem }
th { background: var(--background); color: var(--muted-foreground); font-size: .75rem; font-weight: 600 }
.panel > table tr > :first-child { padding-left: var(--gutter) }
.panel > table tr > :last-child { padding-right: var(--gutter) }
`,
  stat: `
.stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(8rem, 100%), 1fr)); gap: var(--space) }
.stat { display: grid; align-content: start; gap: .6rem; padding: var(--gutter) }
.stat h2 { flex-wrap: wrap; gap: .375rem .5rem; padding: 0; overflow-wrap: normal; color: var(--muted-foreground); font-size: .875rem; font-weight: 600 }
.stat strong { font-size: clamp(1.75rem, 4vw, 2.5rem); line-height: 1; font-weight: 710; letter-spacing: -.05em }
.stat.bad strong { color: var(--destructive) }
.stat.warn strong { color: var(--warn) }
`,
  bar: `
svg.bar { display: block; width: 100%; height: .4rem; border-radius: 1rem; background: var(--border); color: var(--primary); overflow: hidden }
.bar :is(.ok), .bar.ok { color: var(--ok) }
.bar :is(.warn), .bar.warn { color: var(--warn) }
.bar :is(.bad), .bar.bad { color: var(--destructive) }
.bar :is(.muted) { color: var(--muted-foreground) }
`,
  buttons: `
button, .button { display: inline-flex; align-items: center; justify-content: center; gap: .4rem; padding: .45rem .9rem; border: 1px solid var(--input); border-radius: var(--radius); background: var(--card); color: var(--foreground); font: inherit; font-weight: 600; text-decoration: none; cursor: pointer }
:is(button, .button).primary { border-color: var(--primary); background: var(--primary); color: var(--primary-foreground) }
:is(button, .button) svg { width: 1rem; height: 1rem }
button.icon { padding: .45rem }
button:disabled { opacity: .5; cursor: default }
`,
  fields: `
input, select, textarea { width: 100%; padding: .5rem .8rem; border: 1px solid var(--input); border-radius: var(--radius); background: var(--card); color: var(--foreground); font: inherit }
input:is([type="checkbox"], [type="radio"]) { flex: none; width: 1.05rem; height: 1.05rem; padding: 0; accent-color: var(--primary) }
`,
};

export const prototypes = {
  campaign: ["core", "table", "bar"],
  portfolio: ["core", "table", "stat", "bar"],
  coverage: ["core", "table", "stat", "bar", "fields"],
  handoff: ["core", "buttons", "fields"],
  inspection: ["core", "stat", "buttons", "fields"],
  pages: ["core", "fields"],
  lab: ["core", "table", "buttons", "fields"],
  index: [],
} as const satisfies Record<string, (keyof typeof groups)[]>;

export type Prototype = keyof typeof prototypes;

export function sharedStyle(name: Prototype) {
  return tokens + prototypes[name].map(group => groups[group]).join("");
}

export const styleHash = (css: string) => "'sha256-" + createHash("sha256").update(css).digest("base64") + "'";

export function prototype(name: Prototype) {
  const html = readFileSync(new URL("../../../prototype/" + name + ".html", import.meta.url), "utf8");
  const styles = [...html.matchAll(/<style>([\s\S]*?)<\/style>/gu)].map(match => match[1]);
  requireThat(styles[0] === sharedStyle(name), "prototype/" + name + ".html has a stale shared style. Run pnpm prototypes");
  return { html, styles: styles.map(css => "<style>" + css + "</style>").join("\n"), policy: styles.map(styleHash).join(" ") };
}

export const escape = (value: string) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
const numbers = new Intl.NumberFormat("en-US");
export const count = (value: number) => numbers.format(value);
const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
export const money = (cents: number) => usd.format(cents / 100);
export const stamp = new Intl.DateTimeFormat("en-US", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
  timeZoneName: "short", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
const share = (value: number, max: number) => max > 0 ? Math.min(100, Math.max(0, value / max * 100)) : 0;
export const bar = (value: number, max: number, tone = "") =>
  `<svg class="bar${tone ? " " + tone : ""}" aria-hidden="true" width="100%" height="6"><rect width="${share(value, max)}%" height="6" rx="3" fill="currentColor"/></svg>`;

export function split(label: string, parts: readonly { value: number; title: string }[]) {
  const total = parts.reduce((sum, part) => sum + part.value, 0);
  let offset = 0;
  const rects = parts.map((part, index) => {
    const x = offset;
    offset += share(part.value, total);
    return `<rect x="${x}%" width="${share(part.value, total)}%" height="100%" class="${["", "ok", "warn", "bad", "muted"][index % 5]}" fill="currentColor"><title>${escape(part.title)}</title></rect>`;
  });
  return `<svg class="bar split" role="img" aria-label="${escape(label)}" width="100%" height="10">${rects.join("")}</svg>`;
}

export const paths = {
  users: "M3 18v-1a5 5 0 0 1 10 0v1 M5 7a3 3 0 1 0 6 0 3 3 0 1 0-6 0 M15 5a3 3 0 0 1 0 6 M16 13q5 0 5 5",
  accounts: "M8 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M2 20a6 6 0 0 1 12 0 M15 4a4 4 0 0 1 0 8 M17 15q5 1 5 5",
  contact: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M4 21a8 8 0 0 1 16 0",
  pulse: "M2 12h5l3-8 4 16 3-8h5",
  flask: "M9 3h6 M10 3v7L4 19q-1 2 1.5 2h13q2.5 0 1.5-2l-6-9V3 M7 15h10",
  live: "M5 12h.1 M3 12h4l3-8 4 16 3-8h4",
  warn: "M10.3 4a2 2 0 0 1 3.4 0l8 14a2 2 0 0 1-1.7 3H4a2 2 0 0 1-1.7-3z M12 9v4 M12 17h.01",
  growth: "M2 17l7-7 4 4 8-9 M14 5h7v7",
  wallet: "M20 8H5a2 2 0 0 1 0-4h12v4 M3 6v12a2 2 0 0 0 2 2h15V8 M21 12h-5a2 2 0 0 0 0 4h5z",
  dollar: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M15 9h-4a1.5 1.5 0 0 0 0 3h2a1.5 1.5 0 0 1 0 3H9 M12 7v2 M12 15v2",
  chart: "M4 20v-6h3v6z M11 20V4h3v16z M18 20V9h3v11z",
  video: "M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z M10 9l5 3-5 3z",
  pipeline: "M3 4h18v3H3z M6 11h12v3H6z M10 18h4v2h-4z",
  stages: "M3 5h18 M6 12h12 M10 19h4",
  tasks: "M2 6l2 2 4-5 M11 6h10 M2 16l2 2 4-5 M11 16h10",
  bolt: "M13 2 3 14h8l-1 8 11-13h-9z",
  mail: "M3 5h18v14H3z M3 6l9 7 9-7",
  ads: "M3 9h5l12-5v16L8 15H3z M8 9v6l2 6H6l-2-6",
  network: "M9 3 5 21 M19 3l-4 18 M4 9h18 M2 15h18",
  globe: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M3 12h18 M12 3q4 4.5 0 18 M12 3q-4 4.5 0 18",
  chat: "M4 5h16v11H9l-5 4z",
  doc: "M6 3h9l4 4v14H6z M14 3v5h5 M9 13h6 M9 17h6",
  search: "M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13z M15.5 15.5 21 21",
  rows: "M4 4h16v4H4z M4 10h16v4H4z M4 16h16v4H4z",
  info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M12 16v-4 M12 8h.01",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M12 7v5l3 2",
  check: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M8 12l3 3 5-6",
  target: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10z M12 11a1 1 0 1 0 0 2 1 1 0 0 0 0-2z",
  ban: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M6 6l12 12",
  shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z",
  verified: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z M9 12l2 2 4-4",
  receipt: "M6 3h12v18l-3-2-3 2-3-2-3 2z M9 8h6 M9 12h6",
  send: "M22 2 11 13 M22 2l-7 20-4-9-9-4z",
  sliders: "M4 6h10 M18 6h2 M4 18h4 M12 18h8 M16 4v4 M10 16v4",
  layers: "M3 7l9-4 9 4-9 4z M3 12l9 4 9-4 M3 17l9 4 9-4",
  repeat: "M17 2l4 4-4 4 M3 11V9a3 3 0 0 1 3-3h15 M7 22l-4-4 4-4 M21 13v2a3 3 0 0 1-3 3H3",
  filter: "M3 4h18l-7 9v6l-4 2v-8z",
  pause: "M8 5v14 M16 5v14",
  lock: "M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3",
  swap: "M4 8h15l-4-4 M20 16H5l4 4",
  outgoing: "M7 17 17 7 M8 7h9v9",
  incoming: "M17 7 7 17 M16 17H7V8",
  up: "M12 20V4 M5 11l7-7 7 7",
};

export type Icon = keyof typeof paths;

export const icon = (key: Icon, size = 20, className = "") =>
  `<svg${className ? ` class="${className}"` : ""} aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[key]}"/></svg>`;

export const brandMark = `<svg aria-hidden="true" viewBox="0 0 36 32" width="36" height="32" fill="currentColor"><path d="M0 29 15 3h7L7 29zm11 0 13-22 4 7-9 15zm12 0 7-12 6 12z"/></svg>`;

export const brand = (href = "", attributes = "") =>
  href ? `<a class="brand" href="${href}"${attributes}>${brandMark}AutoGTM</a>` : `<div class="brand">${brandMark}AutoGTM</div>`;
