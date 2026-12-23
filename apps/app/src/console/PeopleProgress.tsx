import { useRef, useState } from "react";
import { type Desk } from "./desk.ts";
import { type PersonRow, type Step } from "./people-rows.ts";
import { Button, Details, Status } from "./ui.tsx";

const STEPS = ["Follow", "Email", "Reply"] as const;
const SPOKEN: Readonly<Record<Step, string>> = { done: "done", now: "next", later: "later", skipped: "skipped", halted: "stopped" };
const MARKS: Readonly<Record<Step, string>> = {
  done: "fill-primary stroke-primary",
  now: "fill-card stroke-primary",
  later: "fill-card stroke-input",
  skipped: "fill-input stroke-input",
  halted: "fill-destructive stroke-destructive",
};

function ProgressLine({ steps, labelled = false }: { steps: Step[]; labelled?: boolean }) {
  const [start, gap] = labelled ? [20, 70] : [8, 45];
  return (
    <svg
      role="img"
      aria-label={steps.map((step, index) => `${STEPS[index]} ${SPOKEN[step]}`).join(", ")}
      viewBox={labelled ? "0 0 180 36" : "0 0 104 16"}
      className={`block shrink-0 ${labelled ? "h-9 w-45" : "h-4 w-26"}`}
    >
      {steps.slice(1).map((step, index) => (
        <path
          key={STEPS[index]}
          d={`M${start + 7 + index * gap} 8h${gap - 14}`}
          className={`stroke-2 ${steps[index] === "done" && step !== "later" ? "stroke-primary" : "stroke-border"}`}
        />
      ))}
      {steps.map((step, index) => (
        <circle key={STEPS[index]} cx={start + index * gap} cy="8" r={step === "skipped" ? 2 : step === "now" ? 5 : 4} className={`stroke-2 ${MARKS[step]}`} />
      ))}
      {labelled ? STEPS.map((step, index) => (
        <text key={step} x={start + index * gap} y="32" textAnchor="middle" className="fill-muted-foreground text-xs">{step}</text>
      )) : null}
    </svg>
  );
}

function NextStep({ person }: { person: PersonRow }) {
  if (!person.next) return null;
  return person.tone ? <Status tone={person.tone}>{person.next}</Status>
    : <span className={person.waiting ? "font-medium" : "text-muted-foreground"}>{person.next}</span>;
}

function PersonLine({ person, onOpen }: { person: PersonRow; onOpen: () => void }) {
  return (
    <li className="relative -mx-3 flex flex-col gap-x-6 gap-y-3 rounded-lg px-3 py-4 hover:bg-secondary sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={onOpen}
          className="text-left font-medium after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-ring"
        >
          {person.name}
        </button>
        <p className="text-sm text-muted-foreground">
          {[person.role, person.planned ? "" : person.company].filter(Boolean).join(", ")}
        </p>
      </div>
      {person.planned ? (
        <div className="flex flex-col gap-x-8 gap-y-2 text-sm sm:flex-row sm:items-center">
          <ProgressLine steps={person.steps} />
          <div className="sm:w-68"><NextStep person={person} /></div>
        </div>
      ) : person.next ? <div className="text-sm sm:w-68"><NextStep person={person} /></div> : null}
    </li>
  );
}

function PersonCard({ person, onReview }: { person: PersonRow; onReview: () => void }) {
  const handle = person.xHandle?.replace(/^@/u, "");
  const link = "inline-flex min-h-10 items-center font-medium text-primary underline-offset-4 hover:underline";
  return (
    <div className="space-y-8">
      {person.why ? <p className="text-lg text-pretty">{person.why}</p> : null}
      {person.planned || person.next ? (
        <div className="space-y-4">
          {person.planned ? <ProgressLine steps={person.steps} labelled /> : null}
          <p><NextStep person={person} /></p>
          {person.hold ? <p>{person.hold}</p> : null}
          {person.waiting ? <Button kind="primary" onClick={onReview}>Review message</Button> : null}
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
        {person.linkedin ? <a href={person.linkedin} target="_blank" rel="noreferrer" className={link}>LinkedIn</a> : null}
        {handle ? <a href={`https://x.com/${encodeURIComponent(handle)}`} target="_blank" rel="noreferrer" className={link}>X</a> : null}
        {person.email ? <span className="wrap-anywhere text-muted-foreground select-all">{person.email}</span> : null}
      </div>
      {person.facts.length || person.copy || person.contactId ? (
        <Details label="Details">
          <ul className="space-y-1 text-sm text-muted-foreground">
            {person.facts.map((fact) => <li key={fact}>{fact}</li>)}
            {person.copy ? <li>Copy {person.copy}</li> : null}
            {person.contactId ? <li>{person.contactId}</li> : null}
          </ul>
        </Details>
      ) : null}
    </div>
  );
}

const FILTERS = [["active", "All"], ["replied", "Replied"], ["stopped", "Stopped"]] as const;

export function PeopleProgress({ desk, people, query }: { desk: Desk; people: PersonRow[]; query: string }) {
  const [filter, setFilter] = useState<PersonRow["state"]>("active");
  const [open, setOpen] = useState<PersonRow | null>(null);
  const drawerRef = useRef<HTMLDialogElement>(null);
  const filters = FILTERS.filter(([state]) => state === "active" || people.some((person) => person.state === state));
  const shown = people.filter((person) => (filter === "active" || person.state === filter) &&
    `${person.name} ${person.role} ${person.company}`.toLowerCase().includes(query));
  const urgency = (rows: PersonRow[]) =>
    rows.some((row) => row.waiting) ? 0 : rows.some((row) => row.state === "replied") ? 1 : rows.every((row) => row.state === "stopped" || row.hold) ? 3 : 2;
  const companies = Object.entries(Object.groupBy(shown.filter((person) => person.planned), (person) => person.company))
    .map(([company, rows = []]) => ({ company, rows })).sort((a, b) => urgency(a.rows) - urgency(b.rows));
  const found = shown.filter((person) => !person.planned);
  const show = (person: PersonRow) => {
    setOpen(person);
    drawerRef.current?.showModal();
  };
  return (
    <div className="space-y-10">
      {filters.length > 1 ? (
        <div role="group" aria-label="Filter people" className="-mt-3 flex gap-6 text-sm">
          {filters.map(([state, label]) => (
            <button
              key={state}
              type="button"
              aria-pressed={filter === state}
              onClick={() => setFilter(state)}
              className="min-h-10 text-muted-foreground hover:text-foreground aria-pressed:font-semibold aria-pressed:text-foreground"
            >
              {label}
            </button>
          ))}
        </div>
      ) : null}
      {companies.map(({ company, rows }) => (
        <section key={company} aria-label={company} className="space-y-2">
          <h2 className="text-base font-semibold">{company}</h2>
          <ul>{rows.map((person) => <PersonLine key={person.id} person={person} onOpen={() => show(person)} />)}</ul>
        </section>
      ))}
      {found.length ? (
        <section aria-label="Not started" className="space-y-2">
          <h2 className="text-base font-semibold">Not started</h2>
          <ul>{found.map((person) => <PersonLine key={person.id} person={person} onOpen={() => show(person)} />)}</ul>
        </section>
      ) : null}
      {shown.length ? null : <p className="text-muted-foreground">No matches.</p>}
      <dialog
        ref={drawerRef}
        aria-label={open?.name ?? "Person"}
        {...{ closedby: "any" }}
        className="mr-0 ml-auto h-dvh max-h-none w-full max-w-md overflow-y-auto border-l border-border bg-popover p-6 text-popover-foreground shadow-lg backdrop:bg-background/80 sm:p-8"
      >
        {open ? (
          <div className="space-y-8">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <h2 className="text-xl font-semibold tracking-tight">{open.name}</h2>
                <p className="text-muted-foreground">{[open.role, open.company].filter(Boolean).join(", ")}</p>
              </div>
              <Button kind="quiet" onClick={() => drawerRef.current?.close()}>Close</Button>
            </div>
            <PersonCard key={open.id} person={open} onReview={() => desk.go("inbox")} />
          </div>
        ) : null}
      </dialog>
    </div>
  );
}
