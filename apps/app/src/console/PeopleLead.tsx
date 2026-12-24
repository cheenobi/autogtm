import { type ReactNode } from "react";
import { type Desk } from "./desk.ts";
import { nextStep, waitsInInbox } from "./people-helpers.ts";
import { type ProspectingView } from "./types.ts";
import { Button } from "./ui.tsx";

export interface PipelineTab {
  desk: Desk;
  view: ProspectingView;
  query: string;
}

export function PipelineLead({ desk, view, children }: { desk: Desk; view: ProspectingView; children?: ReactNode }) {
  const quiet = desk.hold !== null || view.observer;
  const next = quiet ? null : nextStep(view);
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
      {next ? <p className="max-w-prose flex-1 basis-72 text-lg text-pretty">{next}</p> : null}
      <div className="flex flex-wrap gap-2">
        {!quiet && waitsInInbox(view) ? <Button kind="primary" onClick={() => desk.go("inbox")}>Open Inbox</Button> : null}
        {children}
      </div>
    </div>
  );
}

export function LinkedText({ children }: { children: string }) {
  return /^https:\/\/\S+$/u.test(children)
    ? <a href={children} target="_blank" rel="noreferrer" className="text-primary wrap-anywhere underline-offset-4 hover:underline">{new URL(children).hostname}</a>
    : <span className="wrap-anywhere">{children}</span>;
}
