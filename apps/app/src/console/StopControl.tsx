import { useRef, useState } from "react";
import { formatTimestamp } from "./format.ts";
import { type Hold } from "./desk.ts";
import { type LockdownState } from "./types.ts";
import { Button } from "./ui.tsx";

const REASONS = ["Precaution", "Emergency", "Credentials changing", "Safety check"] as const;

export function StopControl({ project, hold, busy, onPause, onLock }: {
  project: string | null;
  hold: Hold;
  busy: boolean;
  onPause: (reason: string) => void;
  onLock: (reason: string) => void;
}) {
  const [reason, setReason] = useState<string>(REASONS[0]);
  const dialogRef = useRef<HTMLDialogElement>(null);
  if (hold === "locked") return null;
  const stop = (act: (reason: string) => void) => {
    dialogRef.current?.close();
    act(reason);
  };
  return (
    <>
      <button
        type="button"
        onClick={() => dialogRef.current?.showModal()}
        className="inline-flex min-h-10 items-center gap-2 rounded-md px-3 text-sm font-medium text-destructive hover:bg-destructive-wash"
      >
        <span aria-hidden="true" className="size-2.5 rounded-sm bg-destructive" />
        Stop
      </button>
      <dialog
        ref={dialogRef}
        aria-label="Stop sending"
        {...{ closedby: "any" }}
        className="m-auto w-full max-w-sm rounded-panel border border-border bg-popover p-6 text-popover-foreground shadow-lg backdrop:bg-background/80"
      >
        <div className="space-y-5">
          <h2 className="text-lg font-semibold">Stop sending</h2>
          <label className="block space-y-2 text-sm">
            <span className="block">Reason</span>
            <select
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              className="block min-h-10 w-full rounded-md border border-input bg-background px-3 text-foreground"
            >
              {REASONS.map((name) => <option key={name}>{name}</option>)}
            </select>
          </label>
          <div className="grid gap-2">
            {project && hold !== "paused" ? (
              <Button disabled={busy} onClick={() => stop(onPause)}>Pause {project}</Button>
            ) : null}
            <Button kind="danger" disabled={busy} onClick={() => stop(onLock)}>Stop every project</Button>
            <Button kind="quiet" onClick={() => dialogRef.current?.close()}>Cancel</Button>
          </div>
        </div>
      </dialog>
    </>
  );
}

export function HoldBar({ project, hold, lockdown, busy, onResume, onUnlock }: {
  project: string | null;
  hold: Hold;
  lockdown: LockdownState | null;
  busy: boolean;
  onResume: () => void;
  onUnlock: () => void;
}) {
  if (hold === null) return null;
  const locked = hold === "locked";
  return (
    <div
      role="status"
      aria-label="Sending is stopped"
      className={locked
        ? "flex shrink-0 flex-wrap items-center justify-between gap-3 bg-destructive px-5 py-2 text-sm text-destructive-foreground"
        : "flex shrink-0 flex-wrap items-center justify-between gap-3 bg-warn-wash px-5 py-2 text-sm text-warn"}
    >
      <p>
        <strong className="font-semibold">{locked ? "Every project is stopped." : `${project ?? "This project"} is paused.`}</strong>
        {locked && lockdown ? ` ${lockdown.reviewer}, ${formatTimestamp(lockdown.at)}` : null}
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={locked ? onUnlock : onResume}
        className="min-h-10 rounded-md border border-current px-4 font-medium disabled:opacity-50"
      >
        {locked ? "Resume every project" : `Resume ${project ?? "project"}`}
      </button>
    </div>
  );
}
