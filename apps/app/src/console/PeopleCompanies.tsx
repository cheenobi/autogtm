// spec/engine/index.md, "Story: Run a local prospecting pipeline"
import { useState } from "react";
import { formatDay } from "./format.ts";
import {
  activeCompanies, binding, capital, DECISIONS, isLocked, latestSignals, SIGNALS, signalLine, WARNINGS,
} from "./people-helpers.ts";
import { Area, Choice, Editor, Field, Scale } from "./PeopleForm.tsx";
import { LinkedText, PipelineLead, type PipelineTab } from "./PeopleLead.tsx";
import { type ProspectCompany, type ProspectingView } from "./types.ts";
import { Button, Empty, Status } from "./ui.tsx";

type Decision = keyof typeof DECISIONS;
const decisions = (Object.keys(DECISIONS) as Decision[]).map((id) => ({ id, name: DECISIONS[id] }));

function CompanyForm({ desk, view, row, onDone }: Omit<PipelineTab, "query"> & { row: ProspectCompany | null; onDone: () => void }) {
  const [status, setStatus] = useState<Decision>(row?.status ?? "prospect");
  const audiences = view.segments.filter((item) => item.active || item.id === row?.segment);
  const signals = row ? latestSignals(view, row.domain) : [];
  return (
    <Editor
      name={row ? `Review ${row.name}` : "New company"}
      title={row?.name ?? "New company"}
      intro={row ? (
        <div className="space-y-4">
          <p><LinkedText>{`https://${row.domain}`}</LinkedText></p>
          {signals.length ? (
            <ul aria-label="Signals" className="space-y-4 border-l-2 border-border pl-4">
              {signals.map((signal) => (
                <li key={JSON.stringify(signal)} className="space-y-1">
                  <p>{signal.evidence}</p>
                  <p className="text-sm text-muted-foreground">
                    {capital(signal.kind)}, {formatDay(signal.observedOn)}{signal.current ? "" : ", expired"}. <LinkedText>{signal.source}</LinkedText>
                  </p>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      submit="Save company"
      onCancel={onDone}
      onSave={(read) => void desk.prospect({
        op: "company",
        domain: row?.domain ?? read("domain").toLowerCase().replace(/^www\./u, ""),
        name: row?.name ?? read("name"),
        segment: read("segment"),
        status,
        value: Number(read("value")),
        urgency: Number(read("urgency")),
        evidence: read("evidence"),
      }).then((saved) => saved && onDone())}
    >
      {row ? null : (
        <>
          <Field label="Company name" name="name" />
          <Field label="Website" name="domain" placeholder="northfield.example" />
        </>
      )}
      <Choice label="Audience" name="segment" items={audiences} defaultValue={row?.segment ?? (audiences.length === 1 ? audiences[0].id : "")} />
      <Choice label="Decision" name="status" items={decisions} value={status} onChange={(event) => {
        const picked = decisions.find((item) => item.id === event.target.value);
        if (picked) setStatus(picked.id);
      }} />
      {WARNINGS[status] ? <p className="text-warn">{WARNINGS[status]}</p> : null}
      <div className="grid gap-6 sm:grid-cols-2">
        <Scale label="Value" name="value" value={row?.value ?? 50} />
        <Scale label="Urgency" name="urgency" value={row?.urgency ?? 50} />
      </div>
      <Area label="Evidence" name="evidence" placeholder="Why this company fits" defaultValue={row?.evidence} />
    </Editor>
  );
}

function SignalForm({ desk, view, onDone }: Omit<PipelineTab, "query"> & { onDone: () => void }) {
  const companies = activeCompanies(view);
  return (
    <Editor
      name="New signal"
      title="New signal"
      submit="Save signal"
      onCancel={onDone}
      onSave={(read) => {
        const kind = SIGNALS.find((item) => item === read("kind"));
        if (kind) {
          void desk.prospect({
            op: "signal", domain: read("domain"), kind, source: read("source"), observedOn: read("observedOn"), evidence: read("evidence"),
          }).then((saved) => saved && onDone());
        }
      }}
    >
      <Choice label="Company" name="domain" items={companies.map((item) => ({ id: item.domain, name: item.name }))}
        defaultValue={companies.length === 1 ? companies[0].domain : ""} />
      <Choice label="Signal" name="kind" items={SIGNALS} defaultValue="" />
      <Area label="What happened" name="evidence" />
      <Field label="Source" name="source" placeholder="https://company.example/careers" />
      <Field label="Seen on" name="observedOn" type="date" max={new Date(view.asOf).toISOString().slice(0, 10)} />
    </Editor>
  );
}

function Weight({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
      <span aria-hidden="true">{label}</span>
      <svg role="img" aria-label={`${label} ${value} of 100`} viewBox="0 0 100 6" preserveAspectRatio="none" className="block h-1.5 w-20 overflow-hidden rounded-full bg-secondary">
        <rect width={value} height="6" className={label === "Value" ? "fill-primary" : "fill-muted-foreground"} />
      </svg>
    </div>
  );
}

function CompanyRow({ view, row, onOpen }: { view: ProspectingView; row: ProspectCompany; onOpen: () => void }) {
  const [signal] = latestSignals(view, row.domain);
  const warning = WARNINGS[row.status];
  return (
    <li className="relative -mx-3 flex flex-col gap-3 rounded-lg px-3 py-4 hover:bg-secondary sm:flex-row sm:items-center sm:gap-8">
      <div className="min-w-0 flex-1 space-y-1">
        <button
          type="button"
          {...binding}
          aria-label={`Review ${row.name}`}
          onClick={onOpen}
          className="text-left font-medium after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-ring"
        >
          {row.name}
        </button>
        {view.segments.length > 1 ? (
          <p className="text-sm text-muted-foreground">{view.segments.find((item) => item.id === row.segment)?.name ?? row.segment}</p>
        ) : null}
        {warning ? <p className="text-sm"><Status tone={row.status === "excluded" ? "neutral" : "warn"}>{warning}</Status></p>
          : signal?.current ? <p className="text-sm">{signalLine(signal)}</p> : null}
      </div>
      {warning ? null : (
        <div className="flex gap-6 sm:flex-col sm:gap-1">
          <Weight label="Value" value={row.value} />
          <Weight label="Urgency" value={row.urgency} />
        </div>
      )}
    </li>
  );
}

export function PeopleCompanies({ desk, view, query, onAudiences }: PipelineTab & { onAudiences: () => void }) {
  const [editing, setEditing] = useState<ProspectCompany | "new" | "signal" | null>(null);
  const done = () => setEditing(null);
  const ready = view.segments.some((item) => item.active);
  const shown = view.companies
    .filter((row) => `${row.name} ${row.domain}`.toLowerCase().includes(query))
    .sort((a, b) => Number(a.status !== "prospect") - Number(b.status !== "prospect") || b.value * 2 + b.urgency - a.value * 2 - a.urgency);
  if (editing) {
    return (
      <fieldset disabled={isLocked(desk)} className="min-w-0">
        {editing === "signal" ? <SignalForm desk={desk} view={view} onDone={done} />
          : <CompanyForm desk={desk} view={view} row={editing === "new" ? null : editing} onDone={done} />}
      </fieldset>
    );
  }
  if (!view.companies.length && !ready) {
    return <Empty action={<Button {...binding} onClick={onAudiences}>Open Audiences</Button>}>Approve an audience before adding companies.</Empty>;
  }
  return (
    <fieldset disabled={isLocked(desk)} className="min-w-0 space-y-10">
      <PipelineLead desk={desk} view={view}>
        {activeCompanies(view).length ? <Button {...binding} onClick={() => setEditing("signal")}>Add signal</Button> : null}
        {ready ? <Button {...binding} onClick={() => setEditing("new")}>Add company</Button> : null}
      </PipelineLead>
      <ul className="space-y-1">
        {shown.map((row) => <CompanyRow key={row.domain} view={view} row={row} onOpen={() => setEditing(row)} />)}
      </ul>
      {view.companies.length && !shown.length ? <p className="text-muted-foreground">No matches.</p> : null}
    </fieldset>
  );
}
