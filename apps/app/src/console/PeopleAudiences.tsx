// spec/engine/index.md, "Story: Run a local prospecting pipeline"
import { useState } from "react";
import { type Desk } from "./desk.ts";
import { formatProjectLabel } from "./format.ts";
import { audienceId, audienceState, binding, isLocked } from "./people-helpers.ts";
import { Area, Choice, Editor, Field } from "./PeopleForm.tsx";
import { type PipelineTab, PipelineLead } from "./PeopleLead.tsx";
import { type ProspectingView, type ProspectSegment } from "./types.ts";
import { Button, CopyButton, Empty, Status } from "./ui.tsx";

const unusedAudiences = (desk: Desk, view: ProspectingView) =>
  desk.detail.audiences.filter((area) => !view.segments.some((item) => item.id === area.id));

function AudienceForm({ desk, view, row, onDone }: { desk: Desk; view: ProspectingView; row: ProspectSegment | null; onDone: () => void }) {
  const unused = unusedAudiences(desk, view);
  const [areaId, setAreaId] = useState(unused.length === 1 ? unused[0].id : "");
  const [name, setName] = useState(row?.name ?? (unused.length === 1 ? unused[0].audience : ""));
  return (
    <Editor
      desk={desk}
      name={row ? `Edit ${row.name}` : "New audience"}
      title={row ? `Edit ${row.name}` : "New audience"}
      submit="Save for review"
      onDone={onDone}
      change={(read) => ({
        op: "segment",
        id: row?.id ?? (areaId || audienceId(read("name"), view.segments.map((item) => item.id))),
        name: read("name"),
        problem: read("problem"),
        roles: read("roles").split(",").map((role) => role.trim()).filter(Boolean),
        pitch: read("pitch"),
        ask: read("ask"),
        evidence: read("evidence"),
      })}
    >
      {!row && unused.length > 1 ? (
        <Choice
          label="Audience in the brief"
          value={areaId}
          onChange={(event) => {
            setAreaId(event.target.value);
            setName(unused.find((area) => area.id === event.target.value)?.audience ?? name);
          }}
          items={unused.map((area) => ({ id: area.id, name: area.audience }))}
        />
      ) : null}
      <Field label="Who" name="name" value={name} onChange={(event) => setName(event.target.value)} />
      <Area label="Their problem" name="problem" defaultValue={row?.problem} />
      <Area label="Your pitch" name="pitch" defaultValue={row?.pitch} />
      <Area label="Your ask" name="ask" defaultValue={row?.ask} />
      <Field
        label="Roles"
        name="roles"
        placeholder="Operations director, Fleet manager"
        pattern={String.raw`\s*[^,\s][^,]*(,\s*[^,\s][^,]*){0,7}`}
        title="One to eight roles, separated by commas"
        defaultValue={row?.roles.join(", ")}
      />
      <Area label="Evidence" name="evidence" placeholder="Where you learned this" defaultValue={row?.evidence} />
    </Editor>
  );
}

function Audience({ desk, view, row, onEdit }: { desk: Desk; view: ProspectingView; row: ProspectSegment; onEdit: () => void }) {
  const state = desk.hold ? null : audienceState(row, view);
  const stale = state?.word === "Brief changed";
  const decide = (status: "approved" | "focused" | "disabled") => () => void desk.prospect({ op: "decide", id: row.id, status });
  return (
    <article className="space-y-5 border-t border-border pt-10 first:border-0 first:pt-0">
      <div className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <h2 className="text-lg font-semibold">{row.name}</h2>
          {state ? <span role="status" aria-label={`${row.name}: ${state.word}`} className="text-sm"><Status tone={state.tone}>{state.word}</Status></span> : null}
        </div>
        <p className="max-w-prose">{row.problem}</p>
        <p className="text-sm text-muted-foreground">{row.roles.join(", ")}</p>
      </div>
      <figure className="max-w-prose space-y-2 border-l-2 border-primary pl-4">
        <blockquote>{row.pitch} <strong className="font-medium">{row.ask}</strong></blockquote>
        <figcaption className="text-sm text-muted-foreground">{row.evidence}</figcaption>
      </figure>
      <div className="flex flex-wrap items-center gap-2">
        {row.status === "proposed" ? (
          <Button
            data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"'
            data-quint="prospectDecision"
            kind="primary"
            aria-label={`Approve ${row.name}`}
            onClick={decide("approved")}
          >
            Approve
          </Button>
        ) : null}
        {row.status === "approved" && !stale ? <Button {...binding} aria-label={`Focus on ${row.name}`} onClick={decide("focused")}>Focus</Button> : null}
        {row.status === "focused" && !stale ? <Button {...binding} aria-label={`Stop focusing on ${row.name}`} onClick={decide("approved")}>Stop focusing</Button> : null}
        {row.status === "disabled" ? <Button {...binding} aria-label={`Turn on ${row.name}`} onClick={decide("approved")}>Turn on</Button> : null}
        <Button {...binding} kind={stale ? "primary" : "plain"} aria-label={`Edit ${row.name}`} onClick={onEdit}>Edit</Button>
        {row.status === "disabled" ? null
          : <Button {...binding} kind="quiet" aria-label={`Turn off ${row.name}`} onClick={decide("disabled")}>Turn off</Button>}
      </div>
    </article>
  );
}

const ORDER = { proposed: 0, focused: 1, approved: 2, disabled: 3 };

export function PeopleAudiences({ desk, view }: Omit<PipelineTab, "query">) {
  const [editing, setEditing] = useState<ProspectSegment | "new" | null>(null);
  if (editing) {
    return <AudienceForm desk={desk} view={view} row={editing === "new" ? null : editing} onDone={() => setEditing(null)} />;
  }
  const spent = desk.detail.audiences.length > 0 && !unusedAudiences(desk, view).length;
  const add = (kind: "plain" | "primary") => <Button {...binding} kind={kind} onClick={() => setEditing("new")}>New audience</Button>;
  if (!view.segments.length) {
    return <fieldset disabled={isLocked(desk)}><Empty action={add("primary")}>No audiences yet.</Empty></fieldset>;
  }
  return (
    <fieldset disabled={isLocked(desk)} className="min-w-0 space-y-10">
      <PipelineLead desk={desk} view={view}>
        {spent ? (
          <CopyButton
            label="Ask agent for an audience"
            value={`Add one more audience to the ${formatProjectLabel(desk.detail.productId)} brief, then propose it for review.`}
          />
        ) : add("plain")}
      </PipelineLead>
      <div className="space-y-10">
        {view.segments.toSorted((a, b) => ORDER[a.status] - ORDER[b.status]).map((row) => (
          <Audience key={row.id} desk={desk} view={view} row={row} onEdit={() => setEditing(row)} />
        ))}
      </div>
    </fieldset>
  );
}
