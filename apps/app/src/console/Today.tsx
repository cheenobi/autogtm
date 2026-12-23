// spec/app/index.md, "Story: See what every project needs today"
import { needsPerson } from "../../gen/app.ts";
import type { ScreenProps } from "./Console.tsx";
import { toInbox, toProject, toSetup } from "./route.ts";
import { when } from "./screen.ts";
import { Dot, Empty, primary, quiet } from "./ui.tsx";
import { type ProjectRow, stages } from "./view.ts";

const shown = stages.filter(stage => stage !== "Closed" && stage !== "Do not contact");

function Work({ row, tab, count, label }: { row: ProjectRow; tab: "reply" | "approve" | "click"; count: number; label: string }) {
  return count ? (
    <a href={toInbox(row.id, tab)} className="inline-flex min-h-9 items-center rounded-md border border-input bg-card px-2.5 text-xs font-medium hover:bg-secondary"
      data-story='spec/app/index.md, "Story: See what every project needs today"' data-quint="needsPerson">{count} {label}</a>
  ) : null;
}

export function Today({ state }: ScreenProps) {
  const { list } = state;
  if (!list) return null;
  if (!list.projects.length) {
    return (
      <Empty title="No projects yet">
        <p>Add a name, website and offer. AutoGTM starts with research and sends nothing.</p>
        <a className={primary + " mt-4"} href={toSetup()}>Add a project</a>
      </Empty>
    );
  }
  return (
    <section aria-label="Projects today">
      <h1 className="px-4 pt-4 text-lg font-semibold lg:px-6">Today</h1>
      <p className={quiet + " px-4 pb-3 lg:px-6"}>What needs a person first is on top.</p>
      <ol className="divide-y divide-border border-y border-border">
        {list.projects.map(row => (
          <li key={row.id} className="grid gap-x-6 gap-y-2 px-4 py-3 lg:grid-cols-12 lg:px-6"
            data-story='spec/app/index.md, "Story: See what every project needs today"' data-quint="needsPerson">
            <div className="min-w-0 lg:col-span-3">
              <a href={toProject(row.id)} className="flex min-h-9 items-center gap-2 font-medium hover:underline">
                <Dot tone={row.error ? "bad" : row.paused ? "warn" : "ok"} /><span className="truncate">{row.name}</span>
              </a>
              {row.paused ? <p className="text-xs text-warn">Paused</p> : null}
            </div>
            <div className="min-w-0 lg:col-span-5">
              {row.error ? <p role="alert" className="text-destructive">{row.error}</p> : <p>{row.next}</p>}
              {row.nextAt ? <p className={quiet}>Next contact opens {when(row.nextAt)}</p> : null}
            </div>
            <div className="flex min-w-0 flex-wrap items-center gap-1.5 lg:col-span-4 lg:justify-end">
              <Work row={row} tab="reply" count={row.toReply} label="to answer" />
              <Work row={row} tab="approve" count={row.toApprove} label="to approve" />
              <Work row={row} tab="click" count={row.toClick} label="to send by hand" />
              {!row.error && !needsPerson(row.toReply, row.toApprove, row.toClick) ? <span className={quiet}>Nothing waits for you</span> : null}
            </div>
            <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums lg:col-span-9 lg:col-start-4">
              {shown.map(stage => (
                <div key={stage} className={"flex gap-1 " + (row.counts[stage] ? "" : "text-muted-foreground")}>
                  <dt>{stage}</dt><dd className="font-medium">{row.counts[stage] ?? 0}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ol>
    </section>
  );
}
