// spec/engine/index.md, "Story: Coordinate parallel agents"
// spec/engine/index.md, "See which products need attention in a workspace"
import { Schema as S } from "effect";
import { portfolioPriority, portfolioSelection } from "../gen/engine.ts";
import { agenda } from "./agenda.ts";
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
