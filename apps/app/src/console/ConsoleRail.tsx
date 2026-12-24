import { useRef, useState } from "react";
import { type Desk, projectNeed, projectRisk, type View } from "./desk.ts";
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
      tabIndex={-1}
      aria-label="Projects"
      data-story='spec/engine/index.md, "Story: Coordinate parallel agents"'
      data-quint="portfolioPriority"
      className={`${open ? "block" : "hidden"} absolute inset-x-0 top-full z-20 max-h-[calc(100dvh-10.5rem)] overflow-y-auto overscroll-contain border-b border-border bg-background p-3 shadow-md lg:static lg:block lg:max-h-none lg:min-h-0 lg:border-0 lg:p-0 lg:shadow-none`}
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
                aria-disabled={busy || undefined}
                onClick={() => busy ? undefined : onSelect(row.product)}
                className={`flex min-h-10 w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left text-sm ${current ? "bg-accent font-semibold" : "hover:bg-secondary"}`}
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
  onPause: () => void;
  onLock: () => void;
}) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLButtonElement>(null);
  const active = desk?.detail.productId ?? null;
  const project = active ? formatProjectLabel(active) : null;
  const { rows } = bootstrap.portfolio;
  const risks = rows.flatMap((row) => row.product === active ? [] : projectRisk(row) ?? []);
  const risk = risks.find(({ tone }) => tone === "danger") ?? risks[0];
  const closeMenu = () => {
    menuRef.current?.focus();
    setOpen(false);
  };
  return (
    <aside aria-label="Console" className="relative z-10 flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-background px-3 py-2 lg:w-64 lg:flex-col lg:flex-nowrap lg:items-stretch lg:gap-6 lg:border-r lg:border-b-0 lg:p-4">
      <div
        className="contents"
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape" && open) closeMenu();
        }}
      >
        {rows.length ? (
          <button
            ref={menuRef}
            type="button"
            aria-expanded={open}
            aria-controls="projects"
            onClick={() => setOpen(!open)}
            className="flex min-h-10 min-w-0 flex-1 basis-24 items-center gap-2 rounded-md px-2 text-left font-semibold lg:hidden"
          >
            <span className="truncate">{project ?? "Choose a project"}</span>
            <svg aria-hidden="true" viewBox="0 0 20 20" className="size-4 shrink-0 fill-none stroke-current stroke-2"><path d="m5 8 5 5 5-5" /></svg>
            {risk && !open ? (
              <span className={`size-2 shrink-0 rounded-full ${risk.tone === "danger" ? "bg-destructive" : "bg-warn"}`}>
                <span className="sr-only">{risk.word} in another project</span>
              </span>
            ) : null}
          </button>
        ) : null}
        <Projects
          bootstrap={bootstrap}
          active={active}
          busy={busy}
          open={open}
          onSelect={(productId) => {
            if (open) closeMenu();
            onSelect(productId);
          }}
        />
      </div>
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
              className={`relative flex min-h-14 flex-col items-center justify-center gap-1 text-[min(0.75rem,4vw)] lg:min-h-10 lg:flex-row lg:justify-start lg:gap-3 lg:rounded-md lg:px-3 lg:text-sm ${view === item.view ? "font-semibold text-primary lg:bg-accent lg:text-foreground" : "text-muted-foreground hover:text-foreground lg:hover:bg-secondary"}`}
            >
              <svg aria-hidden="true" viewBox="0 0 20 20" className="size-5 shrink-0 fill-none stroke-current stroke-[1.5]"><path d={item.path} strokeLinecap="round" strokeLinejoin="round" /></svg>
              {item.label}
              {item.view === "inbox" && waiting > 0 ? (
                <span className="absolute top-1 left-1/2 ml-[min(0.5rem,2.5vw)] rounded-full bg-primary px-1 text-[min(0.75rem,4vw)] font-semibold text-primary-foreground tabular-nums lg:static lg:ml-auto lg:bg-transparent lg:px-0 lg:text-foreground">
                  {waiting}<span className="sr-only"> waiting</span>
                </span>
              ) : null}
              {item.view === "accounts" && attention ? (
                <span className="absolute top-2 left-1/2 ml-[min(0.75rem,4vw)] size-2 rounded-full bg-destructive lg:static lg:ml-auto"><span className="sr-only">Login needed</span></span>
              ) : null}
            </button>
          ))}
        </nav>
      ) : null}
      <div className="ml-auto flex max-w-full items-center gap-3 lg:mt-auto lg:ml-0 lg:justify-between lg:border-t lg:border-border lg:pt-4">
        <div className="min-w-0 text-sm last:pr-2">
          {bootstrap.mode.simulated ? <Status tone="neutral"><span className="truncate">Simulation</span></Status> : (
            <span className="rounded-md bg-warn px-2.5 py-1 font-semibold text-background">Live</span>
          )}
        </div>
        {rows.length ? <StopControl project={project} hold={hold} onPause={onPause} onLock={onLock} /> : null}
      </div>
    </aside>
  );
}
