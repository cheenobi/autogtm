// spec/engine/index.md, "Story: Coordinate parallel agents"
// spec/engine/index.md, "See which products need attention in a workspace"
import { Schema as S } from "effect";
import { portfolioPriority, portfolioSelection } from "../gen/engine.ts";
import { agenda } from "./agenda.ts";
import { bar, brand, count, escape, icon, money, prototype, stamp, type Icon } from "./html-kit.ts";
import type { Workspace } from "./engine.ts";
import { parse, requireThat } from "./ledger.ts";
import { pipeline } from "./pipeline.ts";
import { id, product } from "./records.ts";
import { snapshot } from "./report.ts";

const selection = S.Struct({ products: S.optionalKey(S.NonEmptyArray(id)) });

function reading(w: Workspace, key: string, at: number) {
  const tables = w.tables(key);
  const { brief } = tables.products.get(key);
  const { totals, tasks } = snapshot(tables, key, at, w.simulated);
  const { groups, total, paused, locked, items } = agenda(w, key, { limit: 1 });
  const { open, achieved, lost, incompleteHistory } = pipeline(w, key);
  const { measuredSpendCents, budgetExposureCents, reservedCents, revenueCents, committedCents, fundedCents,
    delivered, replies, measuredResponseBps, positive, ambiguousReplies, unmeasuredPlacements } = totals;
  const safety = groups.safety ?? 0, receipts = groups.receipts ?? 0;
  const [first] = items;
  const next = first ? { group: first.group, summary: first.summary, reason: first.reason } : null;
  return {
    product: key, motion: brief.target ? "custom" : brief.motion ?? "product", paused, locked,
    priority: portfolioPriority(safety, receipts, first?.priority ?? 9), pending: total, safety, receipts, next,
    tasks: { ready: tasks.filter(row => row.status === "ready").length, total: tasks.length },
    pipeline: { open, achieved, lost, incompleteHistory },
    outreach: { delivered, replies, measuredResponseBps, positive, ambiguousReplies },
    finance: { measuredSpendCents, unmeasuredPlacements, budgetExposureCents, reservedCents, revenueCents, committedCents, fundedCents },
  };
}

export function portfolio(w: Workspace, input: unknown = {}) {
  const { products } = parse(selection, input);
  const read = () => {
    const at = w.now();
    const records = w.store.collection("workspace", "product", product);
    const keys = products ?? records.list().map(row => row.brief.id);
    const requested = new Set(keys);
    const matches = [...requested].filter(key => records.find(key)?.brief.id === key);
    requireThat(portfolioSelection(keys.length, requested.size, matches.length), "Select distinct products in this workspace");
    const rows = matches.map(key => reading(w, key, at)).sort((a, b) =>
      a.priority - b.priority || (a.product < b.product ? -1 : a.product > b.product ? 1 : 0));
    return {
      asOf: new Date(at).toISOString(), simulated: w.simulated, selection: products ? "selected" : "all",
      counts: { products: rows.length, paused: rows.filter(r => r.paused).length,
        safety: rows.filter(r => r.safety).length, receipts: rows.filter(r => r.receipts).length },
      rows, guidance: "Use agenda PRODUCT on the same ledger. Recipient counts, measures and funds belong to each product separately.",
    };
  };
  return w.store.db.isTransaction ? read() : w.store.transaction(read);
}

export type Portfolio = ReturnType<typeof portfolio>;

const amount = (cents: number | null) => cents === null ? "Unknown" : money(cents);
const groups = {
  safety: ["bad", "shield"], receipts: ["warn", "receipt"], contacts: ["", "contact"], publishing: ["", "send"],
  measurement: ["", "chart"], pipeline: ["", "pipeline"], agents: ["", "accounts"], setup: ["", "sliders"],
} as const satisfies Record<string, readonly [string, Icon]>;

type Row = Portfolio["rows"][number];

function counter(key: Icon, [one, many]: readonly [string, string], value: number, tone = "") {
  const name = `${count(value)} ${value === 1 ? one : many}`;
  return `<span class="n${value ? " on" + (tone && " " + tone) : " zero"}" role="img" aria-label="${name}" title="${name}">${icon(key)}${count(value)}</span>`;
}

// spec/engine/index.md, "Story: Freeze and isolate products"
function queued(row: Row) {
  const state = row.locked ? ["bad", "Locked"] : row.paused ? ["warn", "Paused"] : ["ok", "Active"];
  const group = row.next?.group;
  const check = group && group in groups ? group : null;
  const first = check
    ? `<span class="check ${groups[check][0]}" title="${escape(row.next?.summary ?? "")}">${icon(groups[check][1])}${check.charAt(0).toUpperCase() + check.slice(1)}</span>`
    : `<span class="check ok" title="No checks due">${icon("check")}Clear</span>`;
  return `<li><div><b>${escape(row.product)}</b><span class="quiet">${escape(row.motion)}</span></div>
<span class="pill ${state[0]}" data-story='spec/engine/index.md, "Story: Freeze and isolate products"' data-quint="operational"><i class="dot"></i>${state[1]}</span>
<div class="counts">${counter("tasks", ["pending", "pending"], row.pending)}${counter("shield", ["safety check", "safety checks"], row.safety, "bad")}${counter("receipt", ["receipt", "receipts"], row.receipts, "warn")}</div>
${first}</li>`;
}

function table(key: string, symbol: Icon, binding: string, title: string, columns: string[], rows: Row[], cells: (row: Row) => string[]) {
  return `<section class="panel" aria-labelledby="${key}-title" ${binding}>
<h2 id="${key}-title">${icon(symbol)}${title}</h2>
<table aria-label="${title}">
<thead><tr>${["Product", ...columns].map(label => `<th scope="col">${label}</th>`).join("")}</tr></thead>
<tbody>${rows.map(row => `<tr><td><b>${escape(row.product)}</b></td>${cells(row).map((cell, i) =>
    `<td data-label="${columns[i]}">${cell}</td>`).join("")}</tr>`).join("\n")}</tbody>
</table>
</section>`;
}

const stat = (key: Icon, title: string, hint: string, value: number, extra: string, tone = "") =>
  `<section class="panel stat${value && tone ? " " + tone : ""}" aria-label="${title}"><h2>${icon(key)}${title}</h2><strong title="${hint}">${count(value)}</strong>${extra}</section>`;

// spec/engine/index.md, "Story: Coordinate parallel agents"
// spec/engine/index.md, "See which products need attention in a workspace"
// spec/engine/index.md, "Story: Qualify a deal"
// spec/engine/index.md, "Story: Attribute replies and honor opt-outs"
// spec/engine/index.md, "Story: Measure acquisition"
export function renderPortfolio({ rows, counts, asOf, simulated, selection }: Portfolio): string {
  const mode = simulated ? ["", "flask", "Simulation"] as const : ["ok", "live", "Live"] as const;
  const active = counts.products - counts.paused;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'none'; style-src ${page.policy}; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer">
<meta name="format-detection" content="telephone=no,email=no,address=no">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Workspace overview · AutoGTM</title>
${page.styles}
</head>
<body>
<header><div class="wrap">${brand()}</div></header>
<main aria-label="Workspace overview" class="wrap" data-story='spec/engine/index.md, "Story: Coordinate parallel agents"' data-quint="portfolioPriority">
<div class="top"><h1>Workspace overview</h1><span class="pill ${mode[0]}" role="img" aria-label="${mode[2]}" title="${mode[2]}">${icon(mode[1])}</span>${
  selection === "selected" ? `<span class="pill" role="img" aria-label="Selected products" title="Selected products">${icon("filter")}</span>` : ""
}<time datetime="${asOf}" title="${stamp.format(new Date(asOf))}" aria-label="${stamp.format(new Date(asOf))}">${icon("clock")}</time></div>
<div class="stats">
${stat("layers", "Products", "Products", counts.products, `<span title="${count(active)} active · ${count(counts.paused)} paused">${bar(active, counts.products)}</span>`)}
${stat("shield", "Safety", "Products with safety checks", counts.safety, "", "bad")}
${stat("receipt", "Receipts", "Products with pending receipts", counts.receipts, "", "warn")}
</div>
<section class="panel" aria-labelledby="queue-title">
<h2 id="queue-title">${icon("tasks")}Review queue</h2>
<ul class="queue" aria-label="Review queue">${rows.map(queued).join("\n")}</ul>
</section>
${table("progress", "pipeline", `data-story='spec/engine/index.md, "Story: Qualify a deal"' data-quint="pipelineHistory"`, "Progress",
    ["Tasks ready", "Open", "Achieved", "Lost", "Incomplete"], rows, ({ tasks, pipeline: p }) => [
    `<div class="meter">${bar(tasks.ready, tasks.total)}<span>${count(tasks.ready)}/${count(tasks.total)}</span></div>`,
    count(p.open), count(p.achieved), count(p.lost), count(p.incompleteHistory)])}
${table("outreach", "mail", `data-story='spec/engine/index.md, "Story: Attribute replies and honor opt-outs"' data-quint="humanReply"`, "Outreach",
    ["Recipients", "Responders", "Positive", "In review", "Response rate"], rows, ({ outreach: o }) => [
    count(o.delivered), count(o.replies), count(o.positive), count(o.ambiguousReplies),
    o.measuredResponseBps === null ? `<span class="quiet">Unknown</span>`
      : `<div class="meter">${bar(o.measuredResponseBps, 10000)}<span>${count(o.measuredResponseBps / 100)}%</span></div>`])}
${table("money", "wallet", `data-story='spec/engine/index.md, "Story: Measure acquisition"' data-quint="capCharge"`, "Money in USD",
    ["Measured spend", "Reserved", "Exposure", "Net sales", "Committed", "Funded"], rows, ({ finance: f }) => [
    amount(f.measuredSpendCents), amount(f.reservedCents), amount(f.budgetExposureCents), amount(f.revenueCents),
    amount(f.committedCents), amount(f.fundedCents)])}
</main>
</body>
</html>
`;
}

const page = prototype("portfolio");
