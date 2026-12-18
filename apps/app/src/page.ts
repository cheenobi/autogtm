// spec/app/index.md, "The app shows the overview or one of a product's pages"
import { Exit, type ManagedRuntime } from "effect";
import workspace, { type Page } from "virtual:workspace";
import { Machine } from "../gen/app.effect.vibe";
import type { Event, View } from "../gen/app.ts";

export const pageFor = (view: View): Page | undefined =>
  view.open ? (Object.hasOwn(workspace.products, view.open) ? workspace.products[view.open] : undefined) : workspace.overview;

export function eventAt(href: string): Event | undefined {
  if (href === "index.html") return { type: "home" };
  const name = /^([a-zA-Z0-9][a-zA-Z0-9._-]*)\.html$/u.exec(href)?.[1];
  return name !== undefined && Object.hasOwn(workspace.products, name) ? { type: "open", product: name } : undefined;
}

export async function restore(runtime: ManagedRuntime.ManagedRuntime<Machine, unknown>): Promise<void> {
  const exit = await runtime.runPromiseExit(Machine.use((machine) => machine.get()));
  if (Exit.isFailure(exit)) {
    document.title = workspace.overview.title;
    return;
  }
  const shown = exit.value;
  if (!pageFor(shown)) await runtime.runPromiseExit(Machine.use((machine) => machine.receive({ type: "home" })));
  document.title = (pageFor(shown) ?? workspace.overview).title;
}
