import { type ComponentProps, type ReactNode, type RefObject, useRef, useState } from "react";
import { type Tone } from "./desk.ts";
import { dismissable } from "./dialog.ts";

const DOTS: Readonly<Record<Tone, string>> = {
  ok: "bg-ok",
  warn: "bg-warn",
  danger: "bg-destructive",
  neutral: "bg-muted-foreground",
};

export function Status({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span className="inline-flex max-w-full items-center gap-2 whitespace-nowrap">
      <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${DOTS[tone]}`} />
      {children}
    </span>
  );
}

const BUTTONS = {
  primary: "bg-primary text-primary-foreground hover:opacity-90",
  plain: "border border-input bg-card text-foreground hover:bg-secondary",
  quiet: "text-muted-foreground hover:bg-secondary hover:text-foreground",
  danger: "bg-destructive text-destructive-foreground hover:opacity-90",
};

export function Button({ kind = "plain", ...props }: Omit<ComponentProps<"button">, "className"> & { kind?: keyof typeof BUTTONS }) {
  return (
    <button
      type="button"
      {...props}
      className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition-colors disabled:opacity-50 ${BUTTONS[kind]}`}
    />
  );
}

export function Ask({ title, trigger, cancel = "Cancel", dialogRef, children }: {
  title: string;
  trigger?: (open: () => void) => ReactNode;
  cancel?: string;
  dialogRef?: RefObject<HTMLDialogElement | null>;
  children: (close: () => void) => ReactNode;
}) {
  const ownRef = useRef<HTMLDialogElement>(null);
  const shownRef = dialogRef ?? ownRef;
  const close = () => shownRef.current?.close();
  return (
    <>
      {trigger?.(() => shownRef.current?.showModal())}
      <dialog
        ref={shownRef}
        aria-label={title}
        {...dismissable}
        className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-panel border border-border bg-popover p-6 text-popover-foreground shadow-lg backdrop:bg-background/80"
      >
        <div className="grid gap-2">
          <h2 className="pb-3 text-lg font-semibold">{title}</h2>
          {children(close)}
          <Button kind="quiet" onClick={close}>{cancel}</Button>
        </div>
      </dialog>
    </>
  );
}

export function Page({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="group/page mx-auto w-full max-w-4xl space-y-10 px-5 py-8 lg:px-10 lg:py-10">
        <header className="flex min-h-10 flex-wrap items-center justify-between gap-4">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </header>
        {children}
      </div>
    </div>
  );
}

export function Section({ title, actions, children, ...props }: Omit<ComponentProps<"section">, "title" | "className"> & { title: string; actions?: ReactNode }) {
  return (
    <section aria-label={title} {...props} className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold">{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

export function Empty({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-4 py-6 text-muted-foreground">
      <p className="max-w-prose">{children}</p>
      {action}
    </div>
  );
}

function Chevron({ open }: { open: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className={`size-4 shrink-0 fill-none stroke-muted-foreground stroke-2 transition-transform ${open ? "rotate-180" : ""}`}><path d="m5 8 5 5 5-5" /></svg>
  );
}

export function Details({ label, children }: { label: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <details open={open} onToggle={(event) => setOpen(event.currentTarget.open)} className="border-t border-border">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 text-sm font-medium text-muted-foreground hover:text-foreground">
        {label}
        <Chevron open={open} />
      </summary>
      {open ? <div className="pt-2 pb-6">{children}</div> : null}
    </details>
  );
}

export function Row({ title, note, aside, startOpen = false, children }: {
  title: ReactNode;
  note?: ReactNode;
  aside?: ReactNode;
  startOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(startOpen);
  return (
    <li className="border-b border-border last:border-b-0">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="group flex min-h-14 w-full items-center gap-4 py-3 text-left">
        <span className="grid min-w-0 flex-1 gap-x-6 sm:grid-cols-[10rem_1fr]">
          <span className="truncate font-medium group-hover:underline">{title}</span>
          {note ? <span className="truncate text-muted-foreground">{note}</span> : null}
        </span>
        {aside ? <span className="shrink-0 text-sm">{aside}</span> : null}
        <Chevron open={open} />
      </button>
      {open ? <div className="pt-2 pb-8">{children}</div> : null}
    </li>
  );
}

export function Facts({ children }: { children: ReactNode }) {
  return <dl className="space-y-4">{children}</dl>;
}

export function Fact({ label, copy, children }: { label: string; copy?: string; children: ReactNode }) {
  return (
    <div className="grid items-baseline gap-x-6 gap-y-1 sm:grid-cols-[10rem_1fr]">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="flex min-w-0 items-center justify-between gap-4">
        <span className="min-w-0 wrap-anywhere">{children}</span>
        {copy ? <CopyButton value={copy} what={label} /> : null}
      </dd>
    </div>
  );
}

export function CopyButton({ value, what, label = "Copy", kind = "plain" }: {
  value: string;
  what?: string;
  label?: string;
  kind?: keyof typeof BUTTONS;
}) {
  const [result, setResult] = useState<{ value: string; label: string } | null>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setResult({ value, label: "Copied" });
    } catch {
      setResult({ value, label: "Copy failed" });
    }
  };
  return (
    <Button kind={kind} onClick={() => void copy()}>
      {result?.value === value ? result.label : label}
      {what ? <span className="sr-only"> {what}</span> : null}
    </Button>
  );
}
