import { useRef, useState } from "react";
import { type Desk } from "./desk.ts";
import { dismissable } from "./dialog.ts";
import { inboxItems } from "./inbox-items.ts";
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

function ProgressLine({ steps }: { steps: Step[] }) {
  return (
    <svg
      role="img"
      aria-label={steps.map((step, index) => `${STEPS[index]} ${SPOKEN[step]}`).join(", ")}
      viewBox="0 0 180 36"
      className="block h-9 w-45"
    >
      {steps.slice(1).map((step, index) => (
        <path
          key={STEPS[index]}
          d={`M${27 + index * 70} 8h56`}
          className={`stroke-2 ${steps[index] === "done" && step !== "later" ? "stroke-primary" : "stroke-border"}`}
        />
      ))}
      {steps.map((step, index) => (
        <circle key={STEPS[index]} cx={20 + index * 70} cy="8" r={step === "skipped" ? 2 : step === "now" ? 5 : 4} className={`stroke-2 ${MARKS[step]}`} />
      ))}
      {STEPS.map((step, index) => (
        <text key={step} x={20 + index * 70} y="32" textAnchor="middle" className="fill-muted-foreground text-xs">{step}</text>
      ))}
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
    <li className="relative -mx-3 flex flex-col gap-x-6 gap-y-2 rounded-lg px-3 py-4 hover:bg-secondary sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={onOpen}
          className="text-left font-medium after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-ring"
        >
          {person.name}
        </button>
        <p className="text-sm text-muted-foreground">{[person.role, person.company].filter(Boolean).join(", ")}</p>
      </div>
      {person.next ? <div className="text-sm sm:w-68"><NextStep person={person} /></div> : null}
    </li>
  );
}

function PersonCard({ person, onReview }: { person: PersonRow; onReview: (() => void) | null }) {
  const handle = person.xHandle?.replace(/^@/u, "");
  const link = "inline-flex min-h-10 items-center font-medium text-primary underline-offset-4 hover:underline";
  return (
    <div className="space-y-8">
      {person.why ? <p className="text-lg text-pretty">{person.why}</p> : null}
      {person.planned || person.next ? (
        <div className="space-y-4">
          {person.planned ? <ProgressLine steps={person.steps} /> : null}
          <p><NextStep person={person} /></p>
          {person.hold ? <p>{person.hold}</p> : null}
          {onReview ? <Button kind="primary" onClick={onReview}>Review message</Button> : null}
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
  const planned = Object.values(Object.groupBy(shown.filter((person) => person.planned), (person) => person.company))
    .map((rows = []) => rows).sort((a, b) => urgency(a) - urgency(b)).flat();
  const found = shown.filter((person) => !person.planned);
  const message = open?.waiting ? inboxItems(desk).find(({ id, group }) =>
    group !== "done" && (id === `queue:${open.waiting}` || id === `draft:${open.waiting}`)) : undefined;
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
      {planned.length ? (
        <ul aria-label="In progress">{planned.map((person) => <PersonLine key={person.id} person={person} onOpen={() => show(person)} />)}</ul>
      ) : null}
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
        {...dismissable}
        className="mr-0 ml-auto h-dvh max-h-none w-full max-w-md overflow-y-auto border-l border-border bg-popover p-6 text-popover-foreground shadow-lg backdrop:bg-background/80 sm:p-8"
      >
        {open ? (
          <div className="space-y-8">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <h2 className="text-xl font-semibold tracking-tight">{open.name}</h2>
                <p className="text-muted-foreground">{[open.role, open.company].filter(Boolean).join(", ")}</p>
              </div>
              <div className="-mt-1 -mr-4"><Button kind="quiet" onClick={() => drawerRef.current?.close()}>Close</Button></div>
            </div>
            <PersonCard key={open.id} person={open} onReview={message ? () => desk.go("inbox", message.id) : null} />
          </div>
        ) : null}
      </dialog>
    </div>
  );
}
