// spec/app/index.md, "Story: Work one project from research to results"
import { Input, Textarea } from "@autogtm/design-system";
import { type ReactNode, useId, useState } from "react";
import { type Binding, focusOnMount, when } from "./screen.ts";

export type Tone = "ok" | "warn" | "bad" | "quiet";

export const button = "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md border border-input bg-card px-3 py-1.5 text-sm font-medium text-foreground transition-colors duration-fast hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50";
export const primary = "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md border border-primary bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground transition-opacity duration-fast hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50";
export const danger = "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md border border-destructive bg-card px-3 py-1.5 text-sm font-medium text-destructive transition-colors duration-fast hover:bg-destructive-wash disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50";
export const control = "mt-1 block min-h-9 w-full min-w-0 rounded-md border border-input bg-card px-2.5 py-1.5 text-sm font-normal text-foreground placeholder:text-muted-foreground disabled:opacity-60";
export const quiet = "text-xs text-muted-foreground";
const tones: Record<Tone, string> = { ok: "bg-ok", warn: "bg-warn", bad: "bg-destructive", quiet: "bg-muted-foreground" };

export function Dot({ tone }: { tone: Tone }) {
  return <span aria-hidden="true" className={"inline-block size-2 shrink-0 rounded-full " + tones[tone]} />;
}

const stageTones: Partial<Record<string, Tone>> = {
  Ready: "ok", Emailed: "ok", Replied: "ok", Meeting: "ok", Warming: "warn", Enriched: "warn", "Do not contact": "bad",
};

export function Stage({ name }: { name: string }) {
  return <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs"><Dot tone={stageTones[name] ?? "quiet"} />{name}</span>;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="px-4 py-10 text-center">
      <p className="font-medium">{title}</p>
      {children ? <div className="mx-auto mt-1 max-w-md text-muted-foreground">{children}</div> : null}
    </div>
  );
}

export function Panel({ title, note, actions, children, label }: {
  title: string; note?: ReactNode; actions?: ReactNode; children: ReactNode; label?: string;
}) {
  return (
    <section aria-label={label ?? title} className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 lg:px-6">
        <div className="min-w-0">
          <h2 className="text-base font-semibold">{title}</h2>
          {note ? <p className={quiet}>{note}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      {children}
    </section>
  );
}

interface FieldProps {
  readonly binding: Binding; readonly label: string; readonly name: string; readonly value?: string | number; readonly hint?: string;
  readonly type?: "text" | "date" | "number" | "url" | "email"; readonly required?: boolean; readonly readOnly?: boolean; readonly max?: string;
  readonly long?: number; readonly first?: boolean; readonly wide?: boolean; readonly list?: readonly string[]; readonly placeholder?: string;
}

export function Field({ binding, label, name, value, hint, type = "text", required = true, readOnly, max, long, first, wide, list, placeholder }: FieldProps) {
  const id = useId();
  const shared = {
    ...binding, name, required, readOnly, placeholder, defaultValue: value, className: control, "aria-describedby": hint ? id : undefined,
    ref: first ? focusOnMount : undefined,
  };
  return (
    <div className={wide || long ? "min-w-0 sm:col-span-2" : "min-w-0"}>
      <label className="block text-xs font-medium">{label}
        {long ? <Textarea {...shared} rows={long > 400 ? 6 : 3} maxLength={long} />
          : <Input {...shared} type={type} maxLength={320} min={type === "number" ? 0 : undefined}
              max={type === "number" ? 100 : max} list={list ? id + "-list" : undefined} />}
      </label>
      {list ? <datalist id={id + "-list"}>{list.map(item => <option key={item} value={item} />)}</datalist> : null}
      {hint ? <p id={id} className={quiet + " mt-1"}>{hint}</p> : null}
    </div>
  );
}

export type Option = readonly [value: string, label: string];

export function Choice({ binding, label, name, value = "", options, first, onChange }: {
  binding: Binding; label: string; name?: string; value?: string; options: readonly Option[]; first?: boolean; onChange?: (value: string) => void;
}) {
  const selected = onChange ? { value, onChange: (event: { target: { value: string } }) => onChange(event.target.value) } : { defaultValue: value };
  return (
    <label className="block min-w-0 text-xs font-medium">{label}
      <select {...binding} {...selected} name={name} required className={control} ref={first ? focusOnMount : undefined}>
        {options.some(([id]) => id === value) ? null : <option disabled value="">Choose</option>}
        {options.map(([id, text]) => <option key={id} value={id}>{text}</option>)}
      </select>
    </label>
  );
}

export type Read = (name: string) => string;

export function Editor({ binding, title, note, submit, busy, error, children, onSave, onClose }: {
  binding: Binding; title: string; note?: string; submit: string; busy: boolean; error?: string; children: ReactNode;
  onSave: (read: Read) => void; onClose: () => void;
}) {
  return (
    <form {...binding} aria-label={title} autoComplete="off" className="min-w-0 space-y-3 border-b border-border bg-background p-4 lg:px-6"
      onKeyDown={event => { if (event.key === "Escape" && !busy) onClose(); }}
      onSubmit={event => {
        event.preventDefault();
        if (busy) return;
        const values = new FormData(event.currentTarget);
        onSave(name => {
          const value = values.get(name);
          return typeof value === "string" ? value.trim() : "";
        });
      }}>
      <div>
        <h3 className="font-semibold">{title}</h3>
        {note ? <p className={quiet}>{note}</p> : null}
      </div>
      <div className="grid max-w-3xl gap-3 sm:grid-cols-2">{children}</div>
      {error ? <p role="alert" className="text-destructive">{error}</p> : null}
      <div className="flex flex-wrap gap-2">
        <button {...binding} type="submit" className={primary} aria-disabled={busy}>{busy ? "Saving" : submit}</button>
        <button {...binding} type="button" className={button} onClick={onClose}>Cancel</button>
      </div>
    </form>
  );
}

export function CopyButton({ value, label, name }: { value: string; label: string; name?: string }) {
  const [result, setResult] = useState("");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setResult("Copied");
    } catch {
      setResult("Copy failed");
    }
  };
  return <button type="button" className={button} aria-label={name} onClick={() => void copy()}>{result || label}</button>;
}

export function Hold({ reason, nextAt }: { reason: string; nextAt?: number | null }) {
  return (
    <p className="flex items-start gap-1.5 text-xs text-warn">
      <span className="mt-1 flex"><Dot tone="warn" /></span>
      <span>{reason}{nextAt ? (/[.!?]$/u.test(reason) ? "" : ".") + " Next try " + when(nextAt) + "." : ""}</span>
    </p>
  );
}

export function SearchBox({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <Input type="search" aria-label={label} placeholder={label} value={value} onChange={event => onChange(event.target.value)} className={control} />;
}
