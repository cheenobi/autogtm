// spec/engine/index.md, "Review an audience before working on its companies"
import { useState } from "react";
import type { PartProps } from "./Project.tsx";
import { prospect, useReturnFocus } from "./screen.ts";
import { button, Choice, Dot, Editor, Empty, Field, Panel, primary, quiet, type Tone } from "./ui.tsx";
import type { Segment } from "./view.ts";

const words: Record<Segment["status"], readonly [string, Tone]> = {
  proposed: ["Waiting for your decision", "warn"], approved: ["Approved", "ok"], focused: ["In focus. Other segments wait", "ok"],
  disabled: ["Off", "quiet"],
};

export function Segments({ state, project, view, can, save }: PartProps) {
  const [editing, setEditing] = useState("");
  const focus = useReturnFocus();
  const audiences = state.desks[project]?.audiences ?? [];
  const known = new Set(view.segments.map(row => row.id));
  const free = audiences.filter(row => !known.has(row.id));
  const open = (key: string) => { focus.returnTo(key); setEditing(key); };
  const close = () => setEditing("");
  const decide = (row: Segment, status: "approved" | "focused" | "disabled", message: string) =>
    void save({ op: "decide", id: row.id, status }, message);
  const editor = (row?: Segment) => (
    <Editor binding={prospect} title={row ? "Edit " + row.name : "Add a segment"} submit="Save segment" busy={state.busy === "change"}
      note="A changed segment waits for approval again. Emails use the exact pitch and ask." error={state.problem} onClose={close}
      onSave={read => {
        const followup = { pitch: read("followupPitch"), ask: read("followupAsk") };
        void save({
          op: "segment", id: row?.id ?? read("id"), name: read("name"), problem: read("problem"),
          roles: read("roles").split(",").map(role => role.trim()).filter(Boolean), pitch: read("pitch"), ask: read("ask"), evidence: read("evidence"),
          ...(followup.pitch && followup.ask ? { followup } : {}),
        }, "Segment saved. It waits for approval.").then(done => { if (done) close(); });
      }}>
      {row ? null : free.length ? <Choice binding={prospect} first label="Audience" name="id" options={free.map(item => [item.id, item.audience])} />
        : <Field binding={prospect} first label="Short ID" name="id" hint="Lowercase letters, numbers and hyphens" />}
      <Field binding={prospect} first={!!row} label="Name" name="name" value={row?.name} />
      <Field binding={prospect} label="Buying roles" name="roles" value={row?.roles.join(", ")} hint="Separate roles with commas" />
      <Field binding={prospect} label="Problem they have" name="problem" value={row?.problem} long={320} />
      <Field binding={prospect} label="Pitch" name="pitch" value={row?.pitch} long={320} />
      <Field binding={prospect} label="Ask" name="ask" value={row?.ask} long={320} />
      <Field binding={prospect} label="Follow-up pitch" name="followupPitch" value={row?.followup?.pitch} long={320} required={false}
        hint="Used once, at least 14 days after the first email, when nobody replied" />
      <Field binding={prospect} label="Follow-up ask" name="followupAsk" value={row?.followup?.ask} long={320} required={false} />
      <Field binding={prospect} label="Evidence" name="evidence" value={row?.evidence} long={320} hint="Where this comes from, with a link" />
    </Editor>
  );
  return (
    <Panel title="Segments" note="Who you write to and what you say. Only an approved segment can be used."
      actions={editing === "new" || !can(false) || audiences.length > 0 && !free.length ? null : (
        <button type="button" className={button} ref={focus.opener("new")} onClick={() => open("new")}
          data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectDecision">Add a segment</button>
      )}>
      {editing === "new" ? editor() : null}
      {!view.segments.length && !editing ? <Empty title="No segments yet"><p>Name one group with the same problem, then write the pitch and the ask.</p></Empty> : null}
      <ul className="divide-y divide-border border-y border-border">
        {view.segments.map(row => {
          const [label, tone] = words[row.status];
          return (
            <li key={row.id}>
              {editing === row.id ? editor(row) : (
                <article aria-label={row.name} className="grid gap-3 px-4 py-4 lg:grid-cols-12 lg:px-6">
                  <div className="min-w-0 lg:col-span-8">
                    <h3 className="font-semibold">{row.name}</h3>
                    <p className="flex items-center gap-1.5 text-xs"><Dot tone={tone} />{label}{row.active || row.status === "disabled" || row.status === "proposed" ? "" : ". Not in use now"}</p>
                    <p className="mt-2">{row.problem}</p>
                    <p className="mt-2 rounded-md bg-background p-3 whitespace-pre-wrap">{row.pitch} {row.ask}</p>
                    {row.followup ? <p className="mt-2 rounded-md bg-background p-3"><span className={quiet}>Follow-up: </span>{row.followup.pitch} {row.followup.ask}</p>
                      : <p className={quiet + " mt-2"}>No follow-up text yet.</p>}
                    <p className={quiet + " mt-2 wrap-anywhere"}>{row.roles.join(", ")} · {row.evidence}</p>
                  </div>
                  <div className="flex flex-wrap content-start gap-1.5 lg:col-span-4 lg:justify-end">
                    {can(false) && row.status !== "approved" ? <button type="button" className={row.status === "proposed" ? primary : button}
                      onClick={() => decide(row, "approved", row.name + " is approved.")}
                      data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectDecision">Approve</button> : null}
                    {can(false) && row.status === "approved" ? <button type="button" className={button}
                      onClick={() => decide(row, "focused", row.name + " is in focus.")}
                      data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectDecision">Focus on this</button> : null}
                    {can(false) ? <button type="button" className={button} ref={focus.opener(row.id)} onClick={() => open(row.id)}
                      data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectDecision">Edit</button> : null}
                    {can(true) && row.status !== "disabled" ? <button type="button" className={button}
                      onClick={() => decide(row, "disabled", row.name + " is off.")}
                      data-story='spec/app/index.md, "Story: Work one project from research to results"' data-quint="reviewOpen">Turn off</button> : null}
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
