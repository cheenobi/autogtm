// spec/app/index.md, "The app shows the overview or one product's dashboard"
import type { ManagedRuntime } from "effect";
import workspace, { type Page } from "virtual:workspace";
import { Machine } from "../gen/app.effect.vibe";
import type { Event, View } from "../gen/app.ts";
import { followed } from "./browse.vibe";

export const pageFor = (view: View): Page | undefined => view.open ? workspace.products[view.open] : workspace.overview;

export function eventAt(href: string): Event | undefined {
  if (href === "index.html") return { type: "home" };
  const name = /^([a-z0-9][a-z0-9-]*)\.html$/u.exec(href)?.[1];
  return name === undefined ? undefined : { type: "open", product: name };
}

export async function restore(runtime: ManagedRuntime.ManagedRuntime<Machine, unknown>): Promise<void> {
  const shown = await runtime.runPromise(Machine.use((machine) => machine.get()));
  if (!pageFor(shown)) await runtime.runPromiseExit(followed({ type: "home" }));
  document.title = (pageFor(shown) ?? workspace.overview).title;
}
