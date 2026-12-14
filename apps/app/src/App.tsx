// spec/app/index.md, "Story: Say hello"; spec/app/tally.md, "Story: Count greetings"; spec/app/words.md, "Story: Say something"
import { Alert, Button, Card, Input } from "@autogtm/ui";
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
  const hint = echo ? "No reply yet" : "Only the hello number is sent";
  return (
    <div className="flex items-center gap-2">
      {echo
        ? <Button data-story='spec/app/echo.md, "Story: Hear back"' data-quint="resend" variant="outline" disabled={sending} onClick={() => void ask()}>Try again</Button>
        : <Button data-story='spec/app/echo.md, "Story: Hear back"' data-quint="ask" variant="outline" disabled={sending} onClick={() => void ask()}>Ask for a reply</Button>}
      <span role="img" aria-label={hint} title={hint} className={echo ? "text-warn" : "text-muted-foreground"}>
        <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="size-5">
          <path d={echo ? "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 8v5M12 16h.01" : "M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3"} />
        </svg>
      </span>
    </div>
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
    <>
    <header className="border-b border-border bg-card">
      <div className="mx-auto flex min-h-18 w-[min(73rem,92%)] items-center gap-2 text-xl font-[760] tracking-[-.055em]">
        <svg aria-hidden viewBox="0 0 36 32" width="36" height="32" fill="currentColor" className="text-primary">
          <path d="M0 29 15 3h7L7 29zm11 0 13-22 4 7-9 15zm12 0 7-12 6 12z" />
        </svg>
        AutoGTM
      </div>
    </header>
    <Card asChild className="mx-auto my-6 w-11/12 max-w-md">
      <main data-story='spec/app/index.md, "Story: Say hello"' data-quint="greet">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-2xl font-semibold">{greeting(state)}</h1>
          {state.count > 0 && (
            <Button asChild variant="ghost" size="icon">
              <a data-story='spec/app/index.md, "Story: Say hello"' data-quint="canGreet" aria-label={`Link that greets ${state.name}`} title={`Link that greets ${state.name}`} href={linkTo(state.name)}>
                <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="size-5">
                  <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
                </svg>
              </a>
            </Button>
          )}
        </div>
        <output data-story='spec/app/tally.md, "Story: Count greetings"' data-quint="greet" aria-label="Greetings" title="Greetings" className="text-5xl font-semibold tabular-nums">{state.count}</output>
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
    </Card>
    </>
  );
}
