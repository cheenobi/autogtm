// spec/engine/index.md, "Story: Work the operator agenda"
// spec/engine/index.md, "See which products need attention in a workspace"
import { Schema as S } from "effect";
import { portfolioPriority, portfolioSelection } from "../gen/engine.ts";
import { agenda, type Group } from "./agenda.ts";
import { asOfMark, bar, brand, count, counter, escape, icon, label, mode, panel, percent, plural, prototype, reportedMoney, split, stat,
  unknown, type Icon } from "./html-kit.ts";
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
  const { measuredSpendCents, budgetExposureCents, revenueCents, committedCents, fundedCents,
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
    finance: { measuredSpendCents, unmeasuredPlacements, budgetExposureCents, revenueCents, committedCents, fundedCents },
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
      rows,
    };
  };
  return w.store.db.isTransaction ? read() : w.store.transaction(read);
}

type Portfolio = ReturnType<typeof portfolio>;

const groups = {
  safety: ["bad", "shield"], receipts: ["warn", "receipt"], contacts: ["", "contact"], publishing: ["", "send"],
  measurement: ["", "chart"], pipeline: ["", "pipeline"], agents: ["", "accounts"], setup: ["", "sliders"],
} as const satisfies Record<Group, readonly [string, Icon]>;

type Row = Portfolio["rows"][number];

const open = (row: Row) => `<b title="${escape(row.motion)}"><a href="${encodeURIComponent(row.product)}.html">${escape(row.product)}</a></b>`;

// spec/engine/index.md, "Story: Freeze and isolate products"
// spec/engine/index.md, "Story: Coordinate parallel agents"
function queued(row: Row) {
  const binding = `data-story='spec/engine/index.md, "Story: Freeze and isolate products"' data-quint="operational"`;
  const state = row.locked ? `<span class="pill bad" ${binding}><i class="dot"></i>Locked</span>`
    : row.paused ? `<span class="pill warn" ${binding}><i class="dot"></i>Paused</span>`
    : `<i class="dot ok" role="img" aria-label="Active" title="Active" ${binding}></i>`;
  const [tone, symbol] = row.next ? groups[row.next.group] : ["ok", "check"] as const;
  const name = row.next ? label(row.next.group) : "Clear";
  const figure = `${count(row.tasks.ready)}/${count(row.tasks.total)}`;
  return `<li>${open(row)}${state}
<div class="counts">${counter("tasks", row.pending, "pending")}${counter("shield", row.safety, "safety checks", "bad")}${counter("receipt", row.receipts, "receipts", "warn")}</div>
<div class="meter" title="${figure} tasks ready" data-story='spec/engine/index.md, "Story: Coordinate parallel agents"' data-quint="assignable">${bar(row.tasks.ready, row.tasks.total)}<span>${figure}</span></div>
<span class="check${tone ? " " + tone : ""}" role="img" aria-label="${name}" title="${escape(row.next?.summary ?? "No checks due")}">${icon(symbol)}</span></li>`;
}

function table(key: string, symbol: Icon, binding: string, title: string, columns: string[], rows: Row[], cells: (row: Row) => string[]) {
  return panel(key, symbol, binding, title, ["Product", ...columns], rows.map(row => [open(row), ...cells(row)]));
}

// spec/engine/index.md, "Story: Work the operator agenda"
// spec/engine/index.md, "See which products need attention in a workspace"
// spec/engine/index.md, "Story: Qualify a deal"
// spec/engine/index.md, "Story: Attribute replies and honor opt-outs"
// spec/engine/index.md, "Story: Measure acquisition"
export function renderPortfolio({ rows, counts, asOf, simulated, selection }: Portfolio): string {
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
<main aria-label="Workspace overview" class="wrap" data-story='spec/engine/index.md, "Story: Work the operator agenda"' data-quint="portfolioPriority">
<div class="top"><h1>Workspace overview</h1>${mode(simulated)}${
  selection === "selected" ? `<span class="pill" role="img" aria-label="Selected products" title="Selected products">${icon("filter")}</span>` : ""
}${asOfMark(asOf)}</div>
<div class="stats">
${stat("layers", "Products", counts.products, "", split(`${count(active)} active · ${count(counts.paused)} paused`,
    [{ value: active, title: "Active", tone: "ok" }, { value: counts.paused, title: "Paused", tone: "warn" }]))}
${stat("shield", "Safety", counts.safety, counts.safety ? "bad" : "", "", "Products with safety checks")}
${stat("receipt", "Receipts", counts.receipts, counts.receipts ? "warn" : "", "", "Products with pending receipts")}
</div>
<section class="panel" aria-labelledby="queue-title">
<h2 id="queue-title">${icon("tasks")}Review queue</h2>
<ul class="queue" aria-label="Review queue">${rows.map(queued).join("\n")}</ul>
</section>
${table("pipeline", "pipeline", `data-story='spec/engine/index.md, "Story: Qualify a deal"' data-quint="pipelineHistory"`, "Pipeline",
    ["Open", "Achieved", "Lost"], rows, ({ pipeline: p }) => [count(p.open) + (p.incompleteHistory
      ? ` <i class="dot warn" role="img" aria-label="${plural(p.incompleteHistory, "incomplete histories")}" title="${plural(p.incompleteHistory, "incomplete histories")}"></i>` : ""),
    count(p.achieved), count(p.lost)])}
${table("outreach", "mail", `data-story='spec/engine/index.md, "Story: Attribute replies and honor opt-outs"' data-quint="humanReply"`, "Outreach",
    ["Recipients", "Responders", "Positive", "Replies in review", "Response rate"], rows, ({ outreach: o }) => [
    count(o.delivered), count(o.replies), count(o.positive), count(o.ambiguousReplies),
    o.measuredResponseBps === null ? unknown : `<div class="measure">${bar(o.measuredResponseBps, 10000)}<b>${percent(o.measuredResponseBps)}</b></div>`])}
${table("money", "wallet", `data-story='spec/engine/index.md, "Story: Measure acquisition"' data-quint="capCharge"`, "Spend & revenue",
    ["Measured spend", "Budget exposure", "Revenue", "Committed", "Funded"], rows, ({ finance: f }) => [
    reportedMoney(f.measuredSpendCents), reportedMoney(f.budgetExposureCents), reportedMoney(f.revenueCents),
    reportedMoney(f.committedCents), reportedMoney(f.fundedCents)])}
</main>
</body>
</html>
`;
}

const page = prototype("portfolio");
