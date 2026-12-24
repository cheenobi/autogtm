// spec/engine/index.md, "Story: Run a local prospecting pipeline"
import { useState } from "react";
import { AUTHORITIES, binding, type BuyerRow, buyerRows, isLocked } from "./people-helpers.ts";
import { CompanyForm } from "./PeopleCompanies.tsx";
import { Area, Choice, Editor } from "./PeopleForm.tsx";
import { type PipelineTab } from "./PeopleLead.tsx";
import { Empty, Status } from "./ui.tsx";

function RoleForm({ desk, view, person, onDone }: Omit<PipelineTab, "query"> & { person: BuyerRow; onDone: () => void }) {
  const known = view.buyers.find((row) => row.contactId === person.contactId);
  return (
    <Editor
      desk={desk}
      name={`Review ${person.name}`}
      title={person.name}
      intro={<p className="text-muted-foreground">{[person.title, person.company].filter(Boolean).join(", ")}</p>}
      submit="Save role"
      onDone={onDone}
      change={(read) => {
        const authority = AUTHORITIES.find((item) => item === read("authority"));
        return authority && person.domain
          ? { op: "buyer", contactId: person.contactId, domain: person.domain, authority, evidence: read("evidence") } : null;
      }}
    >
      <Choice label="Buying role" name="authority" items={AUTHORITIES} defaultValue={known?.authority ?? ""} />
      <Area label="Evidence" name="evidence" placeholder="How you know their role" defaultValue={known?.evidence} />
    </Editor>
  );
}

function Buyer({ row, ranked, onOpen }: { row: BuyerRow; ranked: boolean; onOpen: () => void }) {
  return (
    <li className="relative -mx-3 flex items-baseline gap-4 rounded-lg px-3 py-4 has-[button]:hover:bg-secondary">
      {ranked ? <span className="w-5 shrink-0 text-right text-sm text-muted-foreground tabular-nums">{row.rank}</span> : null}
      <div className="flex min-w-0 flex-1 flex-col gap-x-8 gap-y-2 sm:flex-row sm:items-baseline">
        <div className="min-w-0 flex-1">
          {row.form ? (
            <button
              type="button"
              {...binding}
              aria-label={`Review ${row.name}`}
              onClick={onOpen}
              className="text-left font-medium after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-ring"
            >
              {row.name}
            </button>
          ) : <span className="font-medium">{row.name}</span>}
          <p className="text-sm text-muted-foreground">{[row.title, row.company].filter(Boolean).join(", ")}</p>
        </div>
        <p className="shrink-0 text-sm sm:w-68"><Status tone={row.state.tone}>{row.state.word}</Status></p>
      </div>
    </li>
  );
}

export function PeopleBuyers({ desk, view, query, inProgress }: PipelineTab & { inProgress: ReadonlySet<string> }) {
  const [selected, setSelected] = useState<BuyerRow | null>(null);
  const rows = buyerRows(view, inProgress);
  const shown = rows.filter((row) => `${row.name} ${row.title} ${row.company}`.toLowerCase().includes(query));
  if (selected) {
    const done = () => setSelected(null);
    return selected.form === "company" ? <CompanyForm desk={desk} view={view} row={selected.firm} buyer={selected} onDone={done} />
      : <RoleForm desk={desk} view={view} person={selected} onDone={done} />;
  }
  if (!rows.length) return <Empty>{view.people.length ? "Everyone here is already in progress." : "No contacts yet."}</Empty>;
  return (
    <fieldset disabled={isLocked(desk)} className="min-w-0">
      <ol aria-label="Outreach order" className="space-y-1">
        {shown.map((row) => <Buyer key={row.contactId} row={row} ranked={rows.some(({ rank }) => rank !== null)} onOpen={() => setSelected(row)} />)}
      </ol>
      {shown.length ? null : <p className="text-muted-foreground">No matches.</p>}
    </fieldset>
  );
}
