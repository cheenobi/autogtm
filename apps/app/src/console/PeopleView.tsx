import { Input } from "@autogtm/design-system";
import { useState } from "react";
import { type Desk } from "./desk.ts";
import { buildPipelineRows } from "./people-rows.ts";
import { binding, buyerRows, openAudiences } from "./people-helpers.ts";
import { PeopleAudiences } from "./PeopleAudiences.tsx";
import { PeopleBuyers } from "./PeopleBuyers.tsx";
import { PeopleCompanies } from "./PeopleCompanies.tsx";
import { PeopleProgress } from "./PeopleProgress.tsx";
import { Button, Page } from "./ui.tsx";

type Tab = "In progress" | "Audiences" | "Companies" | "Buyers";

// spec/engine/index.md, "Story: Run a local prospecting pipeline"
function Pipeline({ desk, tab, query, inProgress }: {
  desk: Desk;
  tab: Tab;
  query: string;
  inProgress: ReadonlySet<string>;
}) {
  const view = desk.prospects?.view;
  return (
    <section
      aria-label="Prospecting pipeline"
      aria-busy={desk.busy !== null}
      data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"'
      data-quint="prospectDecision"
      className="space-y-8 wrap-anywhere"
    >
      {desk.prospectError ? (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-warn-wash px-4 py-2 text-warn">
          <p role="alert">{desk.prospectError}</p>
          <Button {...binding} disabled={desk.busy !== null} onClick={() => void desk.refresh()}>Refresh</Button>
        </div>
      ) : null}
      {view?.observer ? <p>Read-only copy. Make changes on the main ledger.</p> : null}
      {view && tab === "Audiences" ? <PeopleAudiences desk={desk} view={view} /> : null}
      {view && tab === "Companies" ? <PeopleCompanies desk={desk} view={view} query={query} /> : null}
      {view && tab === "Buyers" ? <PeopleBuyers desk={desk} view={view} query={query} inProgress={inProgress} /> : null}
    </section>
  );
}

export function PeopleView({ desk }: { desk: Desk }) {
  const people = desk.snapshot ? buildPipelineRows(desk.snapshot, Date.parse(desk.detail.asOf)) : [];
  const inProgress = new Set(people.flatMap((person) => person.contactId ? [person.contactId] : []));
  const view = desk.prospects?.view;
  const tabs: Tab[] = [
    ...(people.length ? ["In progress" as const] : []),
    "Audiences",
    ...(view && (view.companies.length || openAudiences(desk, view).length) ? ["Companies" as const] : []),
    ...(view && (view.companies.length || view.wave.length) ? ["Buyers" as const] : []),
  ];
  const [picked, setPicked] = useState<Tab | null>(null);
  const [search, setSearch] = useState("");
  const tab = picked && tabs.includes(picked) ? picked : tabs[0];
  const query = search.trim().toLowerCase();
  const rows = tab === "In progress" ? people.length : tab === "Companies" ? view?.companies.length : tab === "Buyers" && view ? buyerRows(view, inProgress).length : 0;
  const open = (next: Tab) => {
    if (next !== tab) desk.unsaved.leave(() => {
      desk.clearProspectError();
      setPicked(next);
      setSearch("");
    });
  };
  return (
    <Page
      title="People"
      actions={(rows ?? 0) > 5 ? (
        <Input
          type="search"
          aria-label="Search people"
          placeholder="Search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="-my-1 min-h-10 w-56 group-has-[form]/page:hidden rounded-md border border-input bg-background px-3 text-base text-foreground placeholder:text-muted-foreground sm:text-sm"
        />
      ) : null}
    >
      {tabs.length > 1 ? (
        <nav aria-label="People" className="flex gap-5 overflow-x-auto border-b border-border sm:gap-8">
          {tabs.map((name) => (
            <button
              key={name}
              type="button"
              {...binding}
              aria-current={tab === name ? "page" : undefined}
              onClick={() => open(name)}
              className="min-h-11 shrink-0 border-b-2 border-transparent text-sm text-muted-foreground hover:text-foreground aria-[current]:border-primary aria-[current]:font-semibold aria-[current]:text-foreground"
            >
              {name}
            </button>
          ))}
        </nav>
      ) : null}
      {tab === "In progress" ? <PeopleProgress desk={desk} people={people} query={query} /> : (
        <Pipeline
          key={tab}
          desk={desk}
          tab={tab}
          query={query}
          inProgress={inProgress}
        />
      )}
    </Page>
  );
}
