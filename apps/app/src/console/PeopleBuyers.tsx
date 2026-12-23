// spec/engine/index.md, "Story: Run a local prospecting pipeline"
import { useState } from "react";
import { AUTHORITIES, binding, type BuyerRow, buyerRows, isLocked } from "./people-helpers.ts";
import { Area, Choice, Editor } from "./PeopleForm.tsx";
import { PipelineLead, type PipelineTab } from "./PeopleLead.tsx";
import { Button, Empty, Status } from "./ui.tsx";

function RoleForm({ desk, view, person, onDone }: Omit<PipelineTab, "query"> & { person: BuyerRow; onDone: () => void }) {
  const known = view.buyers.find((row) => row.contactId === person.contactId);
  return (
    <Editor
      name={`Review ${person.name}`}
      title={person.name}
      intro={<p className="text-muted-foreground">{[person.title, person.company].filter(Boolean).join(", ")}</p>}
      submit="Save role"
      onCancel={onDone}
      onSave={(read) => {
        const authority = AUTHORITIES.find((item) => item === read("authority"));
        if (authority && person.domain) {
          void desk.prospect({ op: "buyer", contactId: person.contactId, domain: person.domain, authority, evidence: read("evidence") })
            .then((saved) => saved && onDone());
        }
      }}
    >
      <Choice label="Buying role" name="authority" items={AUTHORITIES} defaultValue={known?.authority ?? ""} />
      <Area label="Evidence" name="evidence" placeholder="How you know their role" defaultValue={known?.evidence} />
    </Editor>
  );
}

function Buyer({ row, onOpen }: { row: BuyerRow; onOpen: () => void }) {
  return (
    <li className="relative -mx-3 flex items-baseline gap-4 rounded-lg px-3 py-4 has-[button]:hover:bg-secondary">
      <span className="w-5 shrink-0 text-right text-sm text-muted-foreground tabular-nums">{row.rank}</span>
      <div className="flex min-w-0 flex-1 flex-col gap-x-8 gap-y-2 sm:flex-row sm:items-baseline sm:justify-between">
        <div className="min-w-0">
          {row.domain ? (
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
        {row.state ? <p className="text-sm sm:text-right"><Status tone={row.state.tone}>{row.state.word}</Status></p> : null}
      </div>
    </li>
  );
}

export function PeopleBuyers({ desk, view, query, inProgress, onAudiences, onCompanies }: PipelineTab & {
  inProgress: ReadonlySet<string>;
  onAudiences: () => void;
  onCompanies: () => void;
}) {
  const [selected, setSelected] = useState<BuyerRow | null>(null);
  const rows = buyerRows(view, inProgress);
  const shown = rows.filter((row) => `${row.name} ${row.title} ${row.company}`.toLowerCase().includes(query));
  if (selected) {
    return (
      <fieldset disabled={isLocked(desk)} className="min-w-0">
        <RoleForm desk={desk} view={view} person={selected} onDone={() => setSelected(null)} />
      </fieldset>
    );
  }
  if (!view.segments.some((item) => item.active) && !view.wave.length) {
    return <Empty action={<Button {...binding} onClick={onAudiences}>Open Audiences</Button>}>Approve an audience to rank its buyers.</Empty>;
  }
  if (!view.companies.length) {
    return <Empty action={<Button {...binding} onClick={onCompanies}>Open Companies</Button>}>Add a company to rank its buyers.</Empty>;
  }
  if (!rows.length) return <Empty>No contacts yet.</Empty>;
  return (
    <fieldset disabled={isLocked(desk)} className="min-w-0 space-y-10">
      <PipelineLead desk={desk} view={view} />
      <ol aria-label="Outreach order" className="space-y-1">
        {shown.map((row) => <Buyer key={row.contactId} row={row} onOpen={() => setSelected(row)} />)}
      </ol>
      {shown.length ? null : <p className="text-muted-foreground">No matches.</p>}
    </fieldset>
  );
}
