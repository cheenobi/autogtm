// spec/app/index.md, "Story: Browse the workspace"
import { Alert } from "@autogtm/ui";
import { Exit, type ManagedRuntime } from "effect";
import { type MouseEvent, useState } from "react";
import type { View } from "../gen/app.ts";
import type { Machine } from "../gen/app.effect.vibe";
import { useMachine } from "../gen/app.react.ts";
import { followed } from "./browse.vibe";
import { eventAt, pageFor } from "./page.ts";

export interface AppProps {
  runtime: ManagedRuntime.ManagedRuntime<Machine, unknown>;
}

function Shown({ view }: { view: View }) {
  const page = pageFor(view);
  if (!page) return null;
  return (
    <>
      <style>{page.styles}</style>
      {/* eslint-disable-next-line @eslint-react/dom-no-dangerously-set-innerhtml -- the engine renders and escapes each workspace page */}
      <div id={page.id || undefined} dangerouslySetInnerHTML={{ __html: page.body }} />
    </>
  );
}

/** @model spec/app/index.md */
export function App({ runtime }: AppProps) {
  const { state, cause } = useMachine(runtime);
  const [said, setSaid] = useState("");

  if (cause) {
    return (
      <main className="m-6">
        <h1 className="sr-only">AutoGTM workspace</h1>
        <Alert variant="destructive">Cannot read the saved view</Alert>
      </main>
    );
  }
  if (!state) return null;

  const follow = async (click: MouseEvent) => {
    const link = (click.target as Element).closest("a");
    const event = link && eventAt(link.getAttribute("href") ?? "");
    if (!event) return;
    click.preventDefault();
    const exit = await runtime.runPromiseExit(followed(event));
    if (Exit.isFailure(exit)) return;
    document.title = pageFor(exit.value.state)?.title ?? document.title;
    window.scrollTo(0, 0);
    setSaid(exit.value.out.map((page) => page || "Workspace overview").join(" "));
  };

  return (
    <div data-story='spec/app/index.md, "Story: Browse the workspace"' data-quint="open" className="contents" onClick={(click) => void follow(click)}>
      <Shown view={state} />
      <p data-story='spec/app/index.md, "Story: Browse the workspace"' data-quint="home" role="status" className="sr-only">{said}</p>
    </div>
  );
}
