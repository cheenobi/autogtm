// spec/app/index.md, "Story: Work one project from research to results"
import { reviewOpen } from "../../gen/app.ts";
import { Companies } from "./Companies.tsx";
import { HoldButton, type ScreenProps } from "./Console.tsx";
import { Email } from "./Email.tsx";
import { People } from "./People.tsx";
import { Posts } from "./Posts.tsx";
import { Results } from "./Results.tsx";
import { type Section, sections, toInbox, toProject, toSetup } from "./route.ts";
import { Segments } from "./Segments.tsx";
import { showOnMount, when } from "./screen.ts";
import { Dot, Empty, quiet } from "./ui.tsx";
import type { PipelineChange, PipelineView } from "./view.ts";
import { WarmUp } from "./WarmUp.tsx";

export interface PartProps extends ScreenProps {
  readonly project: string;
  readonly view: PipelineView;
  readonly can: (pullsBack: boolean) => boolean;
  readonly save: (change: PipelineChange, message?: string) => Promise<boolean>;
}

const parts = { segments: Segments, companies: Companies, people: People, "warm-up": WarmUp, email: Email, results: Results, posts: Posts };

function count(section: Section, { segments, companies, people, wave, social, drafts }: PipelineView) {
  if (section === "segments") return segments.filter(row => row.active).length;
  if (section === "companies") return companies.filter(row => row.status === "prospect").length;
  if (section === "people") return people.length;
  if (section === "warm-up") return social.proposed;
  if (section === "email") return wave.filter(row => row.ready).length;
  return section === "posts" ? drafts.filter(row => row.contactId === null && row.state !== "sent").length : 0;
}

export function Project({ store, state, project, section }: ScreenProps & { project: string; section: Section }) {
  const row = state.list?.projects.find(item => item.id === project);
  const view = state.views[project];
  if (!row) return <Empty title="This project is not in the ledger"><a className="underline" href="#/">Go to Today</a></Empty>;
  const held = row.paused || !!state.list?.lockdown;
  const Part = parts[section];
  const can = (pullsBack: boolean) => reviewOpen(!!view?.observer, held, pullsBack);
  const save = (change: PipelineChange, message?: string) => store.change(project, change, message);
  return (
    <>
      <header className="flex flex-wrap items-start justify-between gap-3 px-4 pt-4 pb-3 lg:px-6">
        <div className="min-w-0 max-w-3xl">
          <h1 className="flex items-center gap-2 text-lg font-semibold"><Dot tone={row.error ? "bad" : held ? "warn" : "ok"} />{row.name}</h1>
          {row.error ? null : <p>{view?.next ?? row.next}</p>}
          {row.paused ? <p className="text-warn">This project is paused. You can still disable a segment, set a company aside and note a next step.</p> : null}
          {view?.observer ? <p className="text-warn">This is a shared copy. Record decisions on the ledger that sends.</p> : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a className="px-1 text-sm underline" href={toInbox(project, row.toReply || !row.toApprove ? "reply" : "approve")}>Inbox</a>
          <a className="px-1 text-sm underline" href={toSetup(project)}>Accounts</a>
          <HoldButton key={row.paused ? "resume" : "pause"} store={store} op={row.paused ? "resume" : "pause"} project={project} />
        </div>
      </header>
      <nav aria-label="Project steps" className="flex gap-1 overflow-x-auto border-b border-border px-3 lg:px-5"
        data-story='spec/app/index.md, "Story: Work one project from research to results"' data-quint="isSection">
        {[...sections, ["posts", "Posts"] as const].map(([id, label]) => (
          <a key={id + String(id === section)} ref={id === section ? showOnMount : undefined} href={toProject(project, id)} aria-current={id === section ? "step" : undefined}
            className={"inline-flex min-h-10 shrink-0 items-center gap-1.5 border-b-2 px-2.5 text-sm " +
              (id === section ? "border-foreground font-medium" : "border-transparent text-muted-foreground hover:text-foreground")}>
            {label}{view && count(id, view) ? <span className="text-xs tabular-nums text-muted-foreground">{count(id, view)}</span> : null}
          </a>
        ))}
      </nav>
      {view ? <Part key={section} store={store} state={state} project={project} view={view} can={can} save={save} />
        : row.error ? <p role="alert" className="px-4 py-8 text-destructive lg:px-6">{row.error}</p>
          : state.loading ? <p role="status" className="px-4 py-10 text-center text-muted-foreground">Reading {row.name}</p> : null}
      {view ? <p className={quiet + " px-4 py-4 lg:px-6"}>Read {when(view.asOf)}</p> : null}
    </>
  );
}
