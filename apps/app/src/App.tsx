// spec/app/index.md, "Story: Say hello"; spec/app/tally.md, "Story: Count greetings"; spec/app/words.md, "Story: Say something"
import { Alert, Button, Input } from "@autogtm/ui";
import { Cause, Effect, Exit, type ManagedRuntime } from "effect";
import { useRef, useState } from "react";
import type { Greeted, Machine } from "../gen/app.effect.vibe";
import { useMachine } from "../gen/app.react.ts";
import { type Echo, canResend } from "../gen/app__echo.effect.vibe";
import { hearBack } from "./echo.vibe";
import { typed } from "./greeter.vibe";
import { greeting } from "./greeting.ts";
import { linkTo } from "./link.ts";

// spec/app/echo.md, "Story: Hear back"
function Reply({ name }: { name: string }) {
  const [echo, setEcho] = useState<Echo>();
  const [sending, setSending] = useState(false);
  const ask = async () => {
    setSending(true);
    try {
      setEcho(await Effect.runPromise(hearBack(name, echo)));
    } finally {
      setSending(false);
    }
  };
  if (echo && !canResend(echo)) return <output data-story='spec/app/echo.md, "Story: Hear back"' data-quint="deliver" aria-label="Reply">{echo.heard}</output>;
  return (
    <section className="flex flex-col gap-2">
      <p className="text-sm text-muted-foreground">{echo ? "No reply yet." : "Only the hello number is sent. Your name stays here."}</p>
      {echo
        ? <Button data-story='spec/app/echo.md, "Story: Hear back"' data-quint="resend" disabled={sending} onClick={() => void ask()}>Try again</Button>
        : <Button data-story='spec/app/echo.md, "Story: Hear back"' data-quint="ask" disabled={sending} onClick={() => void ask()}>Ask for a reply</Button>}
    </section>
  );
}

export interface AppProps {
  /** Provides the greeter: `greeter` of greeter.vibe over a store. */
  runtime: ManagedRuntime.ManagedRuntime<Machine, unknown>;
  /** What greeting the name that the page's link carries did (link.ts), sent once when the page opened; none without one. */
  greeted?: Exit.Exit<Greeted, unknown>;
}

/**
 * The greeter: Greet is offered exactly when the rules allow greeting the name typed, and each greeting, the one a
 * link gave included, is said to a screen reader as the spec's `out` says it.
 * @model spec/app/index.md
 */
export function App({ runtime, greeted }: AppProps) {
  const { state, cause, can } = useMachine(runtime);
  const [name, setName] = useState("");
  /** What the last event did: what the rules had the page say, or why it failed. */
  const [last, setLast] = useState(greeted);
  const [announcementId, setAnnouncementId] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const nameRef = useRef<HTMLInputElement>(null);

  if (cause) return <Alert variant="destructive" className="m-6">Cannot read the saved greeter</Alert>;
  if (!state) return null;

  const submit = async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const exit = await runtime.runPromiseExit(typed({ type: "greet", name }));
      setLast(exit);
      setAnnouncementId((id) => id + 1);
      if (Exit.isFailure(exit)) return;
      setName("");
      nameRef.current?.focus();
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <main data-story='spec/app/index.md, "Story: Say hello"' data-quint="greet" className="mx-auto flex max-w-md flex-col gap-6 p-6">
      <h1 className="text-2xl font-semibold">{greeting(state)}</h1>
      {state.count > 0 && <a data-story='spec/app/index.md, "Story: Say hello"' data-quint="canGreet" className="text-sm text-muted-foreground underline" href={linkTo(state.name)}>Link that greets {state.name}</a>}
      <output data-story='spec/app/tally.md, "Story: Count greetings"' data-quint="greet" aria-label="Greetings" className="text-5xl font-semibold tabular-nums">{state.count}</output>
      <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
        <Input ref={nameRef} aria-label="Name" value={name} onChange={(event) => setName(event.target.value)} />
        <Button data-story='spec/app/index.md, "Story: Say hello"' data-quint="greet" type="submit" disabled={submitting || !can({ type: "greet", name }, "Typed")}>Greet</Button>
      </form>
      {state.count > 0 && <Reply key={JSON.stringify([state.count, state.name])} name={state.name} />}
      <p data-story='spec/app/words.md, "Story: Say something"' data-quint="hello" role="status" className="sr-only">
        {last && Exit.isSuccess(last) && <span key={announcementId}>{last.value.out.map((hello) => `Hello, ${hello.to}!`).join(" ")}</span>}
      </p>
      {last && Exit.isFailure(last) && Cause.hasDies(last.cause) && <Alert variant="destructive">Not saved</Alert>}
    </main>
  );
}
