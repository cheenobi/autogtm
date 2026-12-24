import { type ManagedRuntime } from "effect";
import { useState } from "react";
import { type Machine } from "../../gen/app.effect.vibe";
import { App } from "../App.tsx";
import { type Prospects } from "./desk.ts";
import { OperatorConsole } from "./OperatorConsole.tsx";
import {
  type ConsoleBootstrap,
  type ConsoleClient,
  type HqAgentPrompt,
  type ProductDetail,
} from "./types.ts";
import { Button } from "./ui.tsx";

export interface ConsoleRootProps {
  runtime: ManagedRuntime.ManagedRuntime<Machine, unknown>;
  client: ConsoleClient;
  initialBootstrap: ConsoleBootstrap | null;
  initialProduct: ProductDetail | null;
  initialPrompts?: HqAgentPrompt[];
  initialProspects?: Prospects | null;
  prospectError?: string;
  bootError: string | null;
}

export function ConsoleRoot({ runtime, client, initialBootstrap, initialProduct, initialPrompts, initialProspects, prospectError, bootError }: ConsoleRootProps) {
  const [sample, setSample] = useState(false);
  if (initialBootstrap) {
    return (
      <OperatorConsole
        initialBootstrap={initialBootstrap}
        initialProduct={initialProduct}
        initialPrompts={initialPrompts}
        initialProspects={initialProspects}
        initialProspectError={prospectError}
        initialError={bootError}
        client={client}
      />
    );
  }
  if (sample) return <App runtime={runtime} />;
  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col items-start justify-center gap-6 p-8">
      <div className="space-y-3">
        <h1 className="text-2xl font-semibold tracking-tight">Cannot read the ledger</h1>
        <p role="alert" className="text-muted-foreground wrap-anywhere">{bootError ?? "The local console did not answer."}</p>
      </div>
      <div className="flex flex-wrap gap-3">
        <Button kind="primary" onClick={() => window.location.reload()}>Try again</Button>
        <Button kind="quiet" onClick={() => setSample(true)}>See sample data</Button>
      </div>
    </main>
  );
}
