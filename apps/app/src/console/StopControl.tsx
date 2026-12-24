import { useState } from "react";
import { type Hold } from "./desk.ts";
import { when } from "./format.ts";
import { type LockdownState } from "./types.ts";
import { Ask, Button } from "./ui.tsx";

function useChanged(hold: Hold): boolean {
  const [first] = useState(hold);
  const [changed, setChanged] = useState(false);
  if (hold !== first && !changed) setChanged(true);
  return changed;
}

function catchFocus(control: HTMLElement | null): void {
  if (document.activeElement === document.body) control?.focus();
}

export function StopControl({ project, hold, onPause, onLock }: {
  project: string | null;
  hold: Hold;
  onPause: () => void;
  onLock: () => void;
}) {
  const changed = useChanged(hold);
  if (hold === "locked") return null;
  return (
    <Ask
      title="Stop sending"
      trigger={(open) => (
        <button
          key={hold}
          ref={changed ? catchFocus : undefined}
          type="button"
          onClick={open}
          className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-md px-3 text-sm font-medium text-destructive hover:bg-destructive-wash"
        >
          <span aria-hidden="true" className="size-2.5 rounded-sm bg-destructive" />
          Stop
        </button>
      )}
    >
      {(close) => (
        <>
          {project && hold !== "paused" ? (
            <Button onClick={() => {
              close();
              onPause();
            }}>Pause {project}</Button>
          ) : null}
          <Button kind="danger" onClick={() => {
            close();
            onLock();
          }}>Stop every project</Button>
        </>
      )}
    </Ask>
  );
}

const RESUME = "min-h-10 rounded-md border border-current px-4 font-medium aria-disabled:opacity-50";

export function HoldBar({ project, hold, lockdown, busy, onResume, onUnlock }: {
  project: string | null;
  hold: Hold;
  lockdown: LockdownState | null;
  busy: boolean;
  onResume: () => void;
  onUnlock: () => void;
}) {
  const ref = useChanged(hold) ? catchFocus : undefined;
  if (hold === null) return null;
  const locked = hold === "locked";
  return (
    <div
      role="status"
      aria-label="Sending is stopped"
      className={`flex shrink-0 flex-wrap items-center justify-between gap-3 px-5 py-2 text-sm ${locked ? "bg-destructive text-destructive-foreground" : "bg-warn-wash text-warn"}`}
    >
      <p>
        <strong className="font-semibold">{locked ? "Every project is stopped." : `${project ?? "This project"} is paused.`}</strong>
        {locked && lockdown ? ` ${lockdown.reviewer}, ${when(lockdown.at, true)}` : null}
      </p>
      {locked ? (
        <Ask
          title="Resume every project?"
          trigger={(open) => <button ref={ref} type="button" aria-disabled={busy || undefined} onClick={() => busy ? undefined : open()} className={RESUME}>Resume every project</button>}
        >
          {(close) => (
            <Button kind="primary" onClick={() => {
              close();
              onUnlock();
            }}>Resume</Button>
          )}
        </Ask>
      ) : (
        <button ref={ref} type="button" aria-disabled={busy || undefined} onClick={() => busy ? undefined : onResume()} className={RESUME}>
          {`Resume ${project ?? "project"}`}
        </button>
      )}
    </div>
  );
}
