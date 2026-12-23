import { useState } from "react";
import { type Desk, projectNeed, type View } from "./desk.ts";
import { formatProjectLabel } from "./format.ts";
import { StopControl } from "./StopControl.tsx";
import { type ConsoleBootstrap } from "./types.ts";
import { Status } from "./ui.tsx";

const VIEWS: ReadonlyArray<{ view: View; label: string; path: string }> = [
  { view: "inbox", label: "Inbox", path: "M3 11h4l1.5 3h3L13 11h4M3 11l2.5-7h9L17 11v5H3z" },
  { view: "people", label: "People", path: "M10 9.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM4 16.5c.5-3 2.8-4.5 6-4.5s5.5 1.5 6 4.5" },
  { view: "results", label: "Results", path: "M4 16V10M10 16V4M16 16V7" },
  { view: "accounts", label: "Accounts", path: "M12.5 9.5a3.5 3.5 0 1 0-3-1.8L3.5 13.7V16.5H7v-2h2v-2h1.2z" },
  { view: "settings", label: "Settings", path: "M3 6h8M15 6h2M3 14h2M9 14h8M13 4v4M7 12v4" },
];

// spec/engine/index.md, "Story: Coordinate parallel agents"
function Projects({ bootstrap, active, busy, open, onSelect }: {
  bootstrap: ConsoleBootstrap;
  active: string | null;
  busy: boolean;
  open: boolean;
  onSelect: (productId: string) => void;
}) {
  return (
    <nav
      id="projects"
      aria-label="Projects"
      data-story='spec/engine/index.md, "Story: Coordinate parallel agents"'
      data-quint="portfolioPriority"
      className={`${open ? "block" : "hidden"} absolute inset-x-0 top-full z-20 border-b border-border bg-background p-3 shadow-md lg:static lg:block lg:min-h-0 lg:overflow-y-auto lg:border-0 lg:p-0 lg:shadow-none`}
    >
      <ul className="space-y-1">
        {bootstrap.portfolio.rows.map((row) => {
          const need = projectNeed(row);
          const current = row.product === active;
          return (
            <li key={row.product}>
              <button
                type="button"
                data-story='spec/app/index.md, "Story: Browse the workspace"'
                data-quint="open"
                aria-current={current ? "true" : undefined}
                disabled={busy}
                onClick={() => onSelect(row.product)}
                className={`flex min-h-10 w-full items-baseline justify-between gap-3 rounded-md px-3 py-2 text-left text-sm ${current ? "bg-accent font-semibold" : "hover:bg-secondary"}`}
              >
                <span className="truncate">{formatProjectLabel(row.product)}</span>
                {need ? (
                  <span
                    data-story='spec/engine/index.md, "Story: Coordinate parallel agents"'
                    data-quint="agendaPriority"
                    className={need.tone === "neutral" ? "size-2 shrink-0 self-center rounded-full bg-primary" : `shrink-0 text-xs font-normal ${need.tone === "danger" ? "text-destructive" : "text-warn"}`}
                  >
                    <span className={need.tone === "neutral" ? "sr-only" : undefined}>{need.word}</span>
                  </span>
                ) : null}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function ConsoleRail({ desk, bootstrap, view, waiting, attention, busy, hold, onSelect, onGo, onPause, onLock }: {
  desk: Desk | null;
  bootstrap: ConsoleBootstrap;
  view: View;
  waiting: number;
  attention: boolean;
  busy: boolean;
  hold: Desk["hold"];
  onSelect: (productId: string) => void;
  onGo: (view: View) => void;
  onPause: (reason: string) => void;
  onLock: (reason: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const project = desk ? formatProjectLabel(desk.detail.productId) : null;
  return (
    <aside aria-label="Console" className="relative z-10 flex shrink-0 items-center gap-2 border-b border-border bg-background px-3 py-2 lg:w-64 lg:flex-col lg:items-stretch lg:gap-6 lg:border-r lg:border-b-0 lg:p-4">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="projects"
        onClick={() => setOpen(!open)}
        className="flex min-h-10 min-w-0 flex-1 items-center gap-2 rounded-md px-2 text-left font-semibold lg:hidden"
      >
        <span className="truncate">{project ?? "Choose a project"}</span>
        <svg aria-hidden="true" viewBox="0 0 20 20" className="size-4 shrink-0 fill-none stroke-current stroke-2"><path d="m5 8 5 5 5-5" /></svg>
      </button>
      <Projects
        bootstrap={bootstrap}
        active={desk?.detail.productId ?? null}
        busy={busy}
        open={open}
        onSelect={(productId) => {
          setOpen(false);
          onSelect(productId);
        }}
      />
      {desk ? (
        <nav
          aria-label="Views"
          className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-border bg-background pb-safe-bottom lg:static lg:flex lg:flex-col lg:gap-1 lg:border-t lg:pt-6 lg:pb-0"
        >
          {VIEWS.map((item) => (
            <button
              key={item.view}
              type="button"
              aria-current={view === item.view ? "page" : undefined}
              onClick={() => onGo(item.view)}
              className={`relative flex min-h-14 flex-col items-center justify-center gap-1 text-xs lg:min-h-10 lg:flex-row lg:justify-start lg:gap-3 lg:rounded-md lg:px-3 lg:text-sm ${view === item.view ? "font-semibold text-primary lg:bg-accent lg:text-foreground" : "text-muted-foreground hover:text-foreground lg:hover:bg-secondary"}`}
            >
              <svg aria-hidden="true" viewBox="0 0 20 20" className="size-5 shrink-0 fill-none stroke-current stroke-[1.5]"><path d={item.path} strokeLinecap="round" strokeLinejoin="round" /></svg>
              {item.label}
              {item.view === "inbox" && waiting > 0 ? (
                <span className="absolute top-1 left-1/2 ml-3 rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-foreground tabular-nums lg:static lg:ml-auto lg:bg-transparent lg:px-0 lg:text-foreground">
                  {waiting}<span className="sr-only"> waiting</span>
                </span>
              ) : null}
              {item.view === "accounts" && attention ? (
                <span className="absolute top-2 left-1/2 ml-3 size-2 rounded-full bg-destructive lg:static lg:ml-auto"><span className="sr-only">Login needed</span></span>
              ) : null}
            </button>
          ))}
        </nav>
      ) : null}
      <div className="flex items-center gap-3 lg:mt-auto lg:justify-between lg:border-t lg:border-border lg:pt-4">
        <div className="text-sm last:pr-2">
          <Status tone={bootstrap.mode.simulated ? "neutral" : "warn"}>{bootstrap.mode.simulated ? "Simulation" : "Live"}</Status>
        </div>
        <StopControl project={project} hold={hold} busy={busy} onPause={onPause} onLock={onLock} />
      </div>
    </aside>
  );
}
