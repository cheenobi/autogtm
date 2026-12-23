// spec/engine/index.md, "Story: Run a local prospecting pipeline"
import { Input, Textarea } from "@autogtm/design-system";
import { type ComponentProps, type ReactNode, useId, useState } from "react";
import { binding, capital } from "./people-helpers.ts";
import { Button } from "./ui.tsx";

const control = "block min-h-10 w-full min-w-0 rounded-md border border-input bg-background px-3 py-2 text-base text-foreground sm:text-sm";

function Labelled({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="min-w-0 space-y-2">
      <label htmlFor={id} className="block text-sm font-medium">{label}</label>
      {children(id)}
    </div>
  );
}

export function Field({ label, ...props }: Omit<ComponentProps<"input">, "className"> & { label: string }) {
  return <Labelled label={label}>{(id) => <Input id={id} {...binding} required maxLength={320} className={control} {...props} />}</Labelled>;
}

export function Area({ label, ...props }: Omit<ComponentProps<"textarea">, "className"> & { label: string }) {
  return (
    <Labelled label={label}>
      {(id) => <Textarea id={id} {...binding} required maxLength={320} rows={2} className={`${control} field-sizing-content min-h-20 resize-none`} {...props} />}
    </Labelled>
  );
}

export function Choice({ label, items, ...props }: Omit<ComponentProps<"select">, "className"> & {
  label: string;
  items: ReadonlyArray<string | { id: string; name: string }>;
}) {
  return (
    <Labelled label={label}>
      {(id) => (
        <select id={id} {...binding} required className={control} {...props}>
          {items.length > 1 ? <option disabled value="">Choose</option> : null}
          {items.map((item) => typeof item === "string"
            ? <option key={item} value={item}>{capital(item)}</option>
            : <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      )}
    </Labelled>
  );
}

export function Scale({ label, name, value }: { label: string; name: string; value: number }) {
  const [shown, setShown] = useState(value);
  return (
    <div className="relative">
      <Labelled label={label}>
        {(id) => (
          <Input
            id={id}
            {...binding}
            type="range"
            name={name}
            min={0}
            max={100}
            value={shown}
            onChange={(event) => setShown(Number(event.target.value))}
            className="block min-h-10 w-full accent-primary"
          />
        )}
      </Labelled>
      <span aria-hidden="true" className="absolute top-0 right-0 text-sm text-muted-foreground tabular-nums">{shown}</span>
    </div>
  );
}

export function Editor({ name, title, intro, submit, children, onSave, onCancel }: {
  name: string;
  title: string;
  intro?: ReactNode;
  submit: string;
  children: ReactNode;
  onSave: (read: (field: string) => string) => void;
  onCancel: () => void;
}) {
  return (
    <form
      {...binding}
      aria-label={name}
      autoComplete="off"
      className="max-w-xl space-y-6"
      onSubmit={(event) => {
        event.preventDefault();
        const values = new FormData(event.currentTarget);
        onSave((field) => {
          const value = values.get(field);
          return typeof value === "string" ? value.replace(/\s+/gu, " ").trim() : "";
        });
      }}
    >
      <div className="space-y-2">
        <h2 className="text-lg font-semibold">{title}</h2>
        {intro}
      </div>
      {children}
      <div className="flex flex-wrap gap-2 pt-2">
        <Button {...binding} type="submit" kind="primary">{submit}</Button>
        <Button {...binding} kind="quiet" onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}
