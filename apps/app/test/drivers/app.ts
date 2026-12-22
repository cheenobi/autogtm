// spec/app/index.md, "Story: Browse the workspace"
import { Context, Effect, Layer, Ref } from "effect";
import * as KeyValueStore from "effect/persistence/KeyValueStore";
import { effectDriver } from "vibestack/testing";
import type { Options } from "../../gen/app.conformance.ts";
import type { Machine } from "../../gen/app.effect.vibe";
import type { Event, Moved, View } from "../../gen/app.ts";
import { followed, view } from "../../src/browse.vibe";

class Said extends Context.Service<Said, Ref.Ref<Moved["out"]>>()("Said") {}
const saidLayer = Layer.effect(Said, Ref.make<Moved["out"]>([]));

const refused = () => Said.use((said) => Ref.set(said, [])).pipe(Effect.as("refused" as const));
const receive = (_key: string, input: unknown) =>
  followed(input).pipe(
    Effect.flatMap(({ out }) => Said.use((said) => Ref.set(said, out)).pipe(Effect.as("accepted" as const))),
    Effect.catchTags({ Rejected: refused, NotAnEvent: refused }),
  );

const observe = () => Effect.map(KeyValueStore.KeyValueStore.use((store) => store.get("view")), (found): View => found === undefined ? { open: "" } : JSON.parse(found) as View);

export const driver = effectDriver<Event, View, Machine | KeyValueStore.KeyValueStore | Said, unknown>(
  Layer.merge(Layer.provideMerge(view, KeyValueStore.layerMemory), saidLayer),
  { dispatch: receive, receive, observe, observeOutput: () => Said.use((said) => Ref.get(said)) },
);

export const options: Options = { keys: ["view"], effects: "required" };
