// spec/app/index.md, "Six steps lead from a segment to a result"
import { useState } from "react";
import type { PartProps } from "./Project.tsx";
import { day, prospect, useReturnFocus } from "./screen.ts";
import { button, Choice, Editor, Empty, Field, Panel, quiet } from "./ui.tsx";
import { type PipelineView, stages } from "./view.ts";

function Table({ title, rows }: { title: string; rows: PipelineView["results"] }) {
  return rows.length ? (
    <div className="overflow-x-auto border-y border-border">
      <table className="w-full min-w-80 text-left">
        <caption className="px-4 py-2 text-left font-medium lg:px-6">{title}</caption>
        <thead className="text-xs text-muted-foreground"><tr>
          <th scope="col" className="px-4 py-2 font-medium lg:px-6">Name</th>
          {["Emailed", "Replied", "Meetings"].map(item => <th key={item} scope="col" className="px-3 py-2 text-right font-medium">{item}</th>)}
        </tr></thead>
        <tbody className="divide-y divide-border tabular-nums">
          {rows.map(row => (
            <tr key={row.label}><th scope="row" className="px-4 py-2 font-normal lg:px-6">{row.label}</th>
              <td className="px-3 py-2 text-right">{row.emailed}</td><td className="px-3 py-2 text-right">{row.replied}</td><td className="px-3 py-2 text-right">{row.meetings}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : null;
}

export function Results({ state, view, can, save }: PartProps) {
  const [adding, setAdding] = useState(false);
  const focus = useReturnFocus();
  const { results, learning, testers, counts } = view;
  const sent = results.some(row => row.emailed > 0);
  const close = () => setAdding(false);
  return (
    <>
      <Panel title="Results" note="Counts of people, not messages.">
        <dl className="flex flex-wrap gap-x-6 gap-y-3 px-4 pb-4 lg:px-6">
          {stages.map(stage => <div key={stage}><dt className={quiet}>{stage}</dt><dd className="text-lg font-semibold tabular-nums">{counts[stage] ?? 0}</dd></div>)}
        </dl>
        {sent ? <>
          <Table title="By segment" rows={results.filter(row => row.kind === "segment")} />
          <Table title="By signal" rows={results.filter(row => row.kind === "signal")} />
        </> : <Empty title="No emails are confirmed as sent yet"><p>Replies and meetings appear here by segment and signal.</p></Empty>}
      </Panel>
      <Panel title="Early users" note="Why people leave in the first minute."
        actions={can(true) && !adding ? <button type="button" className={button} ref={focus.opener("tester")} onClick={() => { focus.returnTo("tester"); setAdding(true); }}
          data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectDecision">Log a user</button> : null}>
        {adding ? (
          <Editor binding={prospect} title="Log an early user" submit="Save" busy={state.busy === "change"} error={state.problem} onClose={close}
            note="Use a short made-up name. Do not write a real name here." onSave={read => void save({
              op: "tester", alias: read("alias"), joinedOn: read("joinedOn"), leftWithin60s: read("left") === "yes", reason: read("reason"), community: read("community"),
            }, "Saved.").then(done => { if (done) close(); })}>
            <Field binding={prospect} first label="Short name" name="alias" placeholder="tester-one" />
            <Field binding={prospect} label="Joined on" name="joinedOn" type="date" value={day(view.asOf)} max={day(view.asOf)} />
            <Choice binding={prospect} label="Left within 60 seconds" name="left" options={[["no", "No"], ["yes", "Yes"]]} />
            <Field binding={prospect} label="Where they came from" name="community" />
            <Field binding={prospect} label="What they said" name="reason" long={320} />
          </Editor>
        ) : null}
        {learning.testers ? (
          <div className="space-y-2 px-4 pb-4 lg:px-6">
            <p>{learning.testers} joined. {learning.left60s} left within 60 seconds.</p>
            <ul className="list-inside list-disc">{learning.reasons.map(row => <li key={row.reason}>{row.reason} <span className={quiet}>({row.count})</span></li>)}</ul>
            <p className={quiet}>Last: {testers.slice(-3).map(row => row.alias + " from " + row.community).join(", ")}</p>
          </div>
        ) : adding ? null : <p className={quiet + " px-4 pb-4 lg:px-6"}>Nobody is logged yet.</p>}
      </Panel>
    </>
  );
}
