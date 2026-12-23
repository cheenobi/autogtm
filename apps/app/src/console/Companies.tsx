// spec/engine/index.md, "Review an audience before working on its companies"
import { useState } from "react";
import type { PartProps } from "./Project.tsx";
import { prospect, useReturnFocus } from "./screen.ts";
import { button, Choice, Editor, Empty, Field, Hold, Panel, quiet, type Read, SearchBox, Stage } from "./ui.tsx";
import { type Company, companyStates, signalKinds } from "./view.ts";

const stateWords: Record<Company["status"], string> = { prospect: "Can be contacted", relationship: "Existing relationship", excluded: "Do not contact" };

function readRows(text: string, segment: string) {
  return text.split("\n").map(line => line.trim()).filter(Boolean).map(line => {
    const [name = "", domain = "", value = "50", urgency = "50", ...evidence] = line.split("|").map(part => part.trim());
    return { name, domain: domain.toLowerCase(), segment, status: "prospect" as const, value: Number(value) || 0, urgency: Number(urgency) || 0, evidence: evidence.join(" | ") };
  });
}

export function Companies({ state, view, can, save }: PartProps) {
  const [editing, setEditing] = useState("");
  const [query, setQuery] = useState("");
  const focus = useReturnFocus();
  const usable = view.segments.filter(row => row.active).map(row => [row.id, row.name] as const);
  const open = (key: string) => { focus.returnTo(key); setEditing(key); };
  const close = () => setEditing("");
  const busy = state.busy === "change";
  const company = (read: Read, row?: Company) => ({
    op: "company" as const, domain: row?.domain ?? read("domain").toLowerCase(), name: read("name"), segment: read("segment"),
    status: companyStates.find(item => item === read("status")) ?? "prospect", value: Number(read("value")), urgency: Number(read("urgency")), evidence: read("evidence"),
  });
  const done = (saved: boolean) => { if (saved) close(); };
  const editor = (row?: Company) => (
    <Editor binding={prospect} title={row ? "Edit " + row.name : "Add a company"} submit="Save company" busy={busy} error={state.problem} onClose={close}
      onSave={read => void save(company(read, row), "Company saved.").then(done)}>
      <Field binding={prospect} first label="Company name" name="name" value={row?.name} />
      <Field binding={prospect} label="Website domain" name="domain" value={row?.domain} readOnly={!!row} placeholder="company.example" />
      <Choice binding={prospect} label="Segment" name="segment" value={row?.segment ?? usable[0]?.[0]} options={row ? view.segments.map(item => [item.id, item.name]) : usable} />
      <Choice binding={prospect} label="Contact" name="status" value={row?.status ?? "prospect"} options={companyStates.map(item => [item, stateWords[item]])} />
      <Field binding={prospect} label="Value, 0 to 100" name="value" type="number" value={row?.value ?? 50} />
      <Field binding={prospect} label="Urgency, 0 to 100" name="urgency" type="number" value={row?.urgency ?? 50} />
      <Field binding={prospect} label="Evidence" name="evidence" value={row?.evidence} long={320} hint="Why this company fits, with a link" />
    </Editor>
  );
  const batch = (
    <Editor binding={prospect} title="Add several companies" submit="Add companies" busy={busy} error={state.problem} onClose={close}
      note="All or none are added, up to 50 at a time." onSave={read => {
        const rows = readRows(read("rows"), read("segment"));
        void save({ op: "companies", rows }, String(rows.length) + " companies added.").then(done);
      }}>
      <Choice binding={prospect} first label="Segment" name="segment" value={usable[0]?.[0]} options={usable} />
      <Field binding={prospect} label="One company per line" name="rows" long={12_000} placeholder="Hill Works | hillworks.example | 70 | 60 | https://hillworks.example/jobs"
        hint="Name | domain | value | urgency | evidence" />
    </Editor>
  );
  const signal = (row: Company) => (
    <Editor binding={prospect} title={"Add a signal for " + row.name} submit="Save signal" busy={busy} error={state.problem} onClose={close}
      note="A signal is a public event that makes now a good time. It counts for 30 days." onSave={read => {
        const kind = signalKinds.find(item => item === read("kind"));
        if (kind) void save({ op: "signal", domain: row.domain, kind, source: read("source"), observedOn: read("observedOn"), evidence: read("evidence") }, "Signal saved.").then(done);
      }}>
      <Choice binding={prospect} first label="What happened" name="kind" options={signalKinds.map(item => [item, item])} />
      <Field binding={prospect} label="Seen on" name="observedOn" type="date" max={new Date(view.asOf).toISOString().slice(0, 10)} />
      <Field binding={prospect} label="Public page" name="source" type="url" wide />
      <Field binding={prospect} label="What it says" name="evidence" long={320} />
    </Editor>
  );
  const words = query.trim().toLowerCase();
  const rows = view.companies.filter(row => (row.name + " " + row.domain + " " + row.stage).toLowerCase().includes(words))
    .toSorted((a, b) => Number(!!a.held) - Number(!!b.held) || b.value * b.urgency - a.value * a.urgency);
  return (
    <Panel title="Companies" note={can(false) && !usable.length ? "Approve a segment first. Then add companies to it." : "Every company shows where it stands, or why it is held."}
      actions={can(false) && usable.length && !["new", "batch"].includes(editing) ? <>
        <button type="button" className={button} ref={focus.opener("new")} onClick={() => open("new")}
          data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectDecision">Add a company</button>
        <button type="button" className={button} ref={focus.opener("batch")} onClick={() => open("batch")}
          data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectDecision">Add several</button>
      </> : null}>
      {editing === "new" ? editor() : editing === "batch" ? batch : null}
      {view.companies.length > 8 ? <div className="max-w-sm px-4 pb-3 lg:px-6"><SearchBox label="Find a company" value={query} onChange={setQuery} /></div> : null}
      {!view.companies.length && !editing ? <Empty title="No companies yet"><p>Add the companies you want to reach. Set aside the ones you already know.</p></Empty> : null}
      {view.companies.length && !rows.length ? <Empty title="No company matches" /> : null}
      <ul className="divide-y divide-border border-y border-border">
        {rows.map(row => {
          const key = row.domain;
          const aside = row.status !== "prospect";
          return (
            <li key={key}>
              {editing === key ? editor(row) : editing === "signal:" + key ? signal(row) : (
                <article aria-label={row.name} className="grid gap-x-6 gap-y-2 px-4 py-3 lg:grid-cols-12 lg:px-6">
                  <div className="min-w-0 lg:col-span-4">
                    <h3 className="font-medium">{row.name}</h3>
                    <p className={quiet + " wrap-anywhere"}>{row.domain} · value {row.value} · urgency {row.urgency}</p>
                  </div>
                  <div className="min-w-0 space-y-1 lg:col-span-5">
                    <Stage name={row.stage} />
                    {row.held ? <Hold reason={row.held} nextAt={row.nextAt} /> : null}
                    {view.signals.filter(item => item.domain === key && item.current).map(item =>
                      <p key={item.kind + item.source} className={quiet + " wrap-anywhere"}>{item.kind}: {item.evidence}</p>)}
                  </div>
                  <div className="flex flex-wrap content-start gap-1.5 lg:col-span-3 lg:justify-end">
                    {can(false) ? <button type="button" className={button} ref={focus.opener(key)} onClick={() => open(key)}
                      data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectDecision">Edit</button> : null}
                    {can(false) && !aside ? <button type="button" className={button} ref={focus.opener("signal:" + key)} onClick={() => open("signal:" + key)}
                      data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectDecision">Add signal</button> : null}
                    {can(true) && !aside ? <button type="button" className={button} onClick={() => {
                      const { domain, name, segment, value, urgency, evidence } = row;
                      void save({ op: "company", domain, name, segment, value, urgency, evidence, status: "excluded" }, name + " is set aside. Nobody there will be contacted.");
                    }} data-story='spec/app/index.md, "Story: Work one project from research to results"' data-quint="reviewOpen">Set aside</button> : null}
                  </div>
                </article>
              )}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
