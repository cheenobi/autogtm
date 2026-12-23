import { useState } from "react";
import { type GojiberrySnapshot, type GojiberryVariantMetric } from "./gojiberry-types.ts";
import { HqInput } from "./HqControls.tsx";
import { buildPipelineRows, type PipelineLeadRow } from "./hq-helpers.ts";

export interface HqPipelineTabProps {
  snapshot: GojiberrySnapshot;
}

type PipelineFilter = "all" | "hot" | "ir_clear" | "replied" | "fenced";

const INITIAL_VISIBLE_ROWS = 28;

function CopyComparisonBar({ metrics }: { metrics: GojiberryVariantMetric[] }) {
  const list =
    metrics.length > 0
      ? metrics
      : [
          {
            variant: "A",
            sent: 0,
            genuineOpens: 0,
            genuineClicks: 0,
            replies: 0,
            stopped: 0,
            bounced: 0,
            clickRateBps: null,
            replyRateBps: null,
            clickPct: null,
            replyPct: null,
          },
          {
            variant: "B",
            sent: 0,
            genuineOpens: 0,
            genuineClicks: 0,
            replies: 0,
            stopped: 0,
            bounced: 0,
            clickRateBps: null,
            replyRateBps: null,
            clickPct: null,
            replyPct: null,
          },
        ];

  return (
    <section
      aria-label="Copy variant reply rate comparison"
      className="rounded-lg border border-border bg-card p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
          Copy A vs Copy B Reply Rate
        </h2>
        <span className="text-xs text-muted-foreground">
          Low-volume test batches · Bot clicks filtered
        </span>
      </div>

      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        {list.map((metric) => {
          const replyPct = metric.replyPct ?? 0;
          const clickPct = metric.clickPct ?? 0;
          const barWidth = Math.max(metric.sent > 0 ? 6 : 0, Math.min(100, Math.round(replyPct)));
          return (
            <div key={metric.variant} className="space-y-2">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="font-medium text-foreground">Copy {metric.variant}</span>
                <div className="flex items-center gap-3 tabular-nums text-muted-foreground">
                  <span>
                    <strong className="font-semibold text-foreground">
                      {metric.replyPct !== null ? `${metric.replyPct}%` : "—"}
                    </strong>{" "}
                    reply
                  </span>
                  <span>
                    {metric.clickPct !== null ? `${clickPct}%` : "—"} click
                  </span>
                  <span>{metric.sent} sent</span>
                </div>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-primary transition-all"
                  style={{ width: `${barWidth}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function StatusCell({ row }: { row: PipelineLeadRow }) {
  const dotClass =
    row.statusTone === "ok"
      ? "size-1.5 shrink-0 rounded-full bg-ok"
      : row.statusTone === "warn"
        ? "size-1.5 shrink-0 rounded-full bg-warn"
        : row.statusTone === "danger"
          ? "size-1.5 shrink-0 rounded-full bg-destructive"
          : "size-1.5 shrink-0 rounded-full bg-muted-foreground";
  const textClass =
    row.statusTone === "ok"
      ? "text-ok"
      : row.statusTone === "warn"
        ? "text-warn"
        : row.statusTone === "danger"
          ? "text-destructive"
          : "text-muted-foreground";

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${textClass}`}>
      <span aria-hidden="true" className={dotClass} />
      {row.statusLabel}
    </span>
  );
}

export function HqPipelineTab({ snapshot }: HqPipelineTabProps) {
  const [filter, setFilter] = useState<PipelineFilter>("all");
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);

  const allRows = buildPipelineRows(snapshot);
  const normalizedQuery = query.trim().toLowerCase();

  const filtered = allRows.filter((row) => {
    if (filter === "hot" && !row.isHot) return false;
    if (filter === "ir_clear" && row.irStatus !== "clear") return false;
    if (filter === "replied" && !row.isReplied) return false;
    if (filter === "fenced" && !row.isFenced) return false;
    if (normalizedQuery) {
      const hay = `${row.company} ${row.companyDomain ?? ""} ${row.person} ${row.title ?? ""}`.toLowerCase();
      if (!hay.includes(normalizedQuery)) return false;
    }
    return true;
  });

  const visible = showAll ? filtered : filtered.slice(0, INITIAL_VISIBLE_ROWS);

  const pills: ReadonlyArray<{ key: PipelineFilter; label: string; count: number }> = [
    { key: "all", label: "All", count: allRows.length },
    { key: "hot", label: "Hot", count: allRows.filter((r) => r.isHot).length },
    { key: "ir_clear", label: "IR Clear", count: allRows.filter((r) => r.irStatus === "clear").length },
    { key: "replied", label: "Replied", count: allRows.filter((r) => r.isReplied).length },
    { key: "fenced", label: "Fenced", count: allRows.filter((r) => r.isFenced).length },
  ];

  return (
    <div className="space-y-5">
      <CopyComparisonBar metrics={snapshot.variantMetrics} />

      <search className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {pills.map((pill) => {
            const active = filter === pill.key;
            return (
              <button
                key={pill.key}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setFilter(pill.key);
                  setShowAll(false);
                }}
                className={
                  active
                    ? "rounded-full bg-primary px-3 py-1 text-xs font-medium text-primary-foreground"
                    : "rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                }
              >
                {pill.label}{" "}
                <span className={active ? "tabular-nums opacity-75" : "tabular-nums text-muted-foreground"}>
                  {pill.count}
                </span>
              </button>
            );
          })}
        </div>

        <HqInput
          type="search"
          aria-label="Filter companies or people"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setShowAll(false);
          }}
          placeholder="Filter company or person..."
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          className="w-full rounded-md border border-border bg-card px-3 py-1.5 text-xs text-foreground placeholder:text-muted-foreground sm:w-56"
        />
      </search>

      <div
        tabIndex={0}
        role="region"
        aria-label="Pipeline table"
        data-hq-table-wrap=""
        className="rounded-lg border border-border bg-card"
      >
        <table className="w-full table-fixed border-collapse text-left text-xs">
          <thead className="border-b border-border bg-muted text-muted-foreground">
            <tr>
              <th scope="col" className="w-[27%] px-4 py-2.5 font-medium">Company</th>
              <th scope="col" className="w-[29%] px-4 py-2.5 font-medium">Person</th>
              <th scope="col" className="w-[10%] px-3 py-2.5 font-medium">Wave</th>
              <th scope="col" className="w-[11%] px-3 py-2.5 font-medium">Channel</th>
              <th scope="col" className="w-[9%] px-3 py-2.5 font-medium">Copy</th>
              <th scope="col" className="w-[14%] px-4 py-2.5 font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {visible.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                  No pipeline leads match this filter.
                </td>
              </tr>
            ) : (
              visible.map((row) => (
                <tr key={row.id} className="transition-colors hover:bg-muted/60">
                  <th scope="row" className="truncate px-4 py-2.5 font-medium text-foreground" title={row.company}>
                    <span>{row.company}</span>
                    {row.companyDomain ? (
                      <span className="ml-1.5 font-normal text-muted-foreground">{row.companyDomain}</span>
                    ) : null}
                  </th>
                  <td
                    className="truncate px-4 py-2.5 text-foreground"
                    title={row.title ? `${row.person} · ${row.title}` : row.person}
                  >
                    <span>{row.person}</span>
                    {row.title ? (
                      <span className="ml-1.5 text-muted-foreground">· {row.title}</span>
                    ) : null}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 tabular-nums text-muted-foreground">
                    {row.wave}
                  </td>
                  <td className="truncate px-3 py-2.5 text-muted-foreground">
                    {row.channel}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 font-mono text-muted-foreground">
                    {row.copyVariant}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5">
                    <StatusCell row={row} />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {filtered.length > INITIAL_VISIBLE_ROWS ? (
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span className="tabular-nums">
            Showing {visible.length} of {filtered.length} leads
          </span>
          <button
            type="button"
            onClick={() => setShowAll((prev) => !prev)}
            className="rounded-md border border-border bg-card px-3 py-1.5 font-medium text-foreground hover:bg-secondary"
          >
            {showAll ? "Show fewer" : `Show all ${filtered.length} leads`}
          </button>
        </div>
      ) : null}
    </div>
  );
}
