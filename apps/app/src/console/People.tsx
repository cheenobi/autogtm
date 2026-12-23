// spec/app/index.md, "Six steps lead from a segment to a result"
import { useState } from "react";
import { NextStep } from "./NextStep.tsx";
import type { PartProps } from "./Project.tsx";
import { knownPages, prospect, useReturnFocus, when } from "./screen.ts";
import { button, Choice, Editor, Empty, Field, Panel, quiet, SearchBox, Stage } from "./ui.tsx";
import { authorities, type Person, stages } from "./view.ts";

export function People({ state, view, can, save }: PartProps) {
  const [editing, setEditing] = useState("");
  const [query, setQuery] = useState("");
  const [stage, setStage] = useState("all");
  const focus = useReturnFocus();
  const close = () => setEditing("");
  const done = (saved: boolean) => { if (saved) close(); };
  const busy = state.busy === "change";
  const openers = new Map(view.wave.map(row => [row.contactId, row]));
  const buyers = new Map(view.buyers.map(row => [row.contactId, row]));
  const steps = new Map(view.followups.filter(row => row.status === "open").map(row => [row.contactId, row]));
  const words = query.trim().toLowerCase();
  const rows = view.people.filter(row => (stage === "all" || row.stage === stage) &&
    [row.name, row.company, row.title, row.domain].join(" ").toLowerCase().includes(words));
  const used = stages.filter(item => (view.counts[item] ?? 0) > 0);
  const open = (key: string) => { focus.returnTo(key); setEditing(key); };
  const companies = view.companies.filter(row => row.status === "prospect").map(row => [row.domain, row.name] as const);

  const role = (row: Person) => (
    <Editor binding={prospect} title={"Role of " + row.name} submit="Save role" busy={busy} error={state.problem} onClose={close}
      note="Say how this person decides. Only someone who can decide gets an email." onSave={read => {
        const authority = authorities.find(item => item === read("authority"));
        if (authority) void save({ op: "buyer", contactId: row.contactId, domain: read("domain"), authority, evidence: read("evidence") }, row.name + "'s role is saved.").then(done);
      }}>
      <Choice binding={prospect} first label="Company" name="domain" value={row.domain} options={companies} />
      <Choice binding={prospect} label="Role in the decision" name="authority" value={buyers.get(row.contactId)?.authority} options={authorities.map(item => [item, item])} />
      <Field binding={prospect} label="Evidence" name="evidence" value={buyers.get(row.contactId)?.evidence} long={320} hint="Where you saw it, with a link" />
    </Editor>
  );
  const opening = (row: Person) => (
    <Editor binding={prospect} title={"Opening sentence for " + row.name} submit="Save sentence" busy={busy} error={state.problem} onClose={close}
      note="One true sentence about them, up to 240 characters, with no link. It goes before the pitch." onSave={read =>
        void save({ op: "opener", contactId: row.contactId, text: read("text"), source: read("source") }, "Opening sentence saved.").then(done)}>
      <Field binding={prospect} first label="Opening sentence" name="text" value={openers.get(row.contactId)?.opener ?? ""} long={240} />
      <Field binding={prospect} label="Public page it comes from" name="source" type="url" wide list={knownPages(view, row.contactId)} value={knownPages(view, row.contactId)[0]} />
    </Editor>
  );
  return (
    <Panel title="People" note="Each person has one stage. The line below it says what comes next or why they are held.">
      {view.people.length ? (
        <div className="grid max-w-2xl gap-3 px-4 pb-3 sm:grid-cols-2 lg:px-6">
          <div className="self-end"><SearchBox label="Find a person" value={query} onChange={setQuery} /></div>
          <Choice binding={{ "data-story": 'spec/app/index.md, "Story: Work one project from research to results"', "data-quint": "isSection" }} label="Stage" value={stage} onChange={setStage}
            options={[["all", "All stages"], ...used.map(item => [item, item + " (" + String(view.counts[item]) + ")"] as const)]} />
        </div>
      ) : <Empty title="No people yet"><p>Import contacts or look up a company. Nobody is contacted by adding them.</p></Empty>}
      {view.people.length && !rows.length ? <Empty title="Nobody matches" /> : null}
      <ul className="divide-y divide-border border-y border-border">
        {rows.map(row => {
          const { contactId: id, name } = row;
          const step = steps.get(id);
          const opener = openers.get(id)?.opener;
          if (editing === "role:" + id) return <li key={id}>{role(row)}</li>;
          if (editing === "open:" + id) return <li key={id}>{opening(row)}</li>;
          if (editing === "step:" + id) {
            return (
              <li key={id}>
                <NextStep view={view} contactId={id} name={name} operator={state.list?.operator ?? ""} busy={busy} error={state.problem} submit="Save next step"
                  note="Who does what, and by when." onClose={close} onSave={change => void save(change, "Next step saved.").then(done)} />
              </li>
            );
          }
          return (
            <li key={id}>
              <article aria-label={name} className="grid gap-x-6 gap-y-2 px-4 py-3 lg:grid-cols-12 lg:px-6">
                <div className="min-w-0 lg:col-span-4">
                  <h3 className="font-medium">{name}</h3>
                  <p className={quiet}>{[row.title || row.role, row.company].filter(Boolean).join(" · ")}</p>
                  <p className={quiet}>{row.routes.length ? row.routes.join(", ") : "No address or profile yet"} · {row.lastTouchAt ? "last contact " + when(row.lastTouchAt) : "never contacted"}</p>
                </div>
                <div className="min-w-0 space-y-1 lg:col-span-4">
                  <Stage name={row.stage} />
                  <p className="text-xs">{row.reason}</p>
                  {opener ? <p className={quiet + " wrap-anywhere"}>Opens with: {opener}</p> : null}
                  {step ? <p className={quiet}>{step.owner} by {step.due}: {step.next}</p> : null}
                </div>
                {row.stage === "Do not contact" ? null : (
                  <div className="flex flex-wrap content-start gap-1.5 lg:col-span-4 lg:justify-end">
                    {can(false) && companies.length ? <button type="button" className={button} ref={focus.opener("role:" + id)} onClick={() => open("role:" + id)}
                      data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectDecision">{buyers.has(id) ? "Change role" : "Set role"}</button> : null}
                    {can(false) && buyers.has(id) ? <button type="button" className={button} ref={focus.opener("open:" + id)} onClick={() => open("open:" + id)}
                      data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectDecision">Opening sentence</button> : null}
                    {can(true) ? <button type="button" className={button} ref={focus.opener("step:" + id)} onClick={() => open("step:" + id)}
                      data-story='spec/app/index.md, "Story: Work one project from research to results"' data-quint="reviewOpen">Next step</button> : null}
                  </div>
                )}
              </article>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
