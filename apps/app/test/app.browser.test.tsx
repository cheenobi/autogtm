import { Layer, ManagedRuntime } from "effect";
import * as KeyValueStore from "effect/persistence/KeyValueStore";
import type { CDPSession } from "@vitest/browser-playwright";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { cdp, page, userEvent } from "vitest/browser";
import { runModel } from "vibestack/testing";
import * as greeterModel from "../gen/app.ts";
import type { Machine } from "../gen/app.effect.vibe";
import { ready, useMachine } from "../gen/app.react.ts";
import { App, type AppProps } from "../src/App.tsx";
import { greeter, linked } from "../src/greeter.vibe";
import { linkTo, nameIn } from "../src/link.ts";

const opened: { container: HTMLDivElement; root: Root; runtime: ManagedRuntime.ManagedRuntime<Machine, unknown> }[] = [];
function SharedGreeting({ runtime }: Pick<(typeof opened)[number], "runtime">) {
  const { state } = useMachine(runtime);
  if (!state) throw new Error("A child lost the machine snapshot its parent already read");
  return <output aria-label="Shared greetings">{state.count}</output>;
}

function OpenedApp({ runtime, greeted }: AppProps) {
  const { state } = useMachine(runtime);
  return <><App runtime={runtime} greeted={greeted} />{state && <SharedGreeting runtime={runtime} />}</>;
}

const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
const previousActEnvironment = environment.IS_REACT_ACT_ENVIRONMENT;

async function closeOpened() {
  for (const { container, root, runtime } of opened.splice(0)) {
    await act(() => Promise.resolve(root.unmount()));
    container.remove();
    await runtime.dispose();
  }
}

/** The page opened at `search`, over the browser's own localStorage, as main.tsx opens it. */
async function open(search = "") {
  await closeOpened();
  const runtime = ManagedRuntime.make(Layer.provide(greeter, KeyValueStore.layerStorage(() => localStorage)));
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  opened.push({ container, root, runtime });
  const carried = nameIn(search);
  const greeted = carried ? await runtime.runPromiseExit(linked({ type: "greet", name: carried })) : undefined;
  await ready(runtime);
  await act(() => Promise.resolve(root.render(<OpenedApp runtime={runtime} greeted={greeted} />)));
}

async function cleanup() {
  await closeOpened();
  localStorage.clear();
}

beforeAll(() => { environment.IS_REACT_ACT_ENVIRONMENT = true; });
afterEach(cleanup);
afterAll(() => { environment.IS_REACT_ACT_ENVIRONMENT = previousActEnvironment; });

const storedGreeter = (): unknown => JSON.parse(localStorage.getItem("greeter") ?? "null");

/** Fills localStorage until it takes no more, as a browser's quota does. */
function fill() {
  for (let size = 1 << 22; size > 0; size >>= 1)
    for (let i = 0; ; i++) try { localStorage.setItem(`fill${size}.${i}`, "x".repeat(size)); } catch { break; }
}

// spec/app/index.md, "Story: Say hello"; spec/app/tally.md, "Story: Count greetings"; spec/app/words.md, "Story: Say something"
// A link greets its name once, however often it is opened: typed after a second opening, Ada is the second greeting.
// Greeting disables the button that was clicked, and a browser then drops its focus: the page hands it to the name, so
// the next one is typed at once. The greeter is in the browser's own localStorage, at its quota in the end.
it("Say hello from a link, then one name after another, until the store is full", async () => {
  await open(linkTo("Ada"));
  const main = page.getByRole("main");
  await expect.element(main).toHaveAttribute("data-story", 'spec/app/index.md, "Story: Say hello"');
  await expect.element(main).toHaveAttribute("data-quint", "greet");
  await expect.poll(storedGreeter).toEqual({ name: "Ada", count: 1 });
  await expect.element(page.getByRole("status", { name: "Shared greetings" })).toHaveTextContent("1");
  // spec/app/index.md, "Every step says hello to the name it greeted, once"; spec/app/words.md, "A page says hello to a name"
  const announcement = page.getByRole("status", { name: "", exact: true });
  await expect.element(announcement).toHaveAttribute("data-story", 'spec/app/words.md, "Story: Say something"');
  await expect.element(announcement).toHaveAttribute("data-quint", "hello");
  await expect.element(announcement).toHaveTextContent("Hello, Ada!");
  const shown = page.getByRole("status", { name: "Greetings", exact: true });
  await expect.element(shown).toHaveAttribute("data-story", 'spec/app/tally.md, "Story: Count greetings"');
  await expect.element(shown).toHaveAttribute("data-quint", "greet");
  await expect.poll(() => shown.element().textContent).toBe("1");
  // spec/app/index.md, "Only a name that is not empty can be greeted, and a link greets only a name not greeted last"
  const link = page.getByRole("link", { name: "Link that greets Ada" });
  await expect.element(link).toHaveAttribute("data-story", 'spec/app/index.md, "Story: Say hello"');
  await expect.element(link).toHaveAttribute("data-quint", "canGreet");
  await expect.element(link).toHaveAttribute("href", "?name=Ada");
  await open(link.element().getAttribute("href") ?? "");
  await expect.poll(() => shown.element().textContent).toBe("1");

  const name = page.getByRole("textbox", { name: "Name" }), greet = page.getByRole("button", { name: "Greet" });
  await expect.element(greet).toHaveAttribute("data-story", 'spec/app/index.md, "Story: Say hello"');
  await expect.element(greet).toHaveAttribute("data-quint", "greet");
  await expect.element(greet).toBeDisabled();
  await act(() => userEvent.type(name, "Ada"));
  await expect.element(greet).toBeEnabled();
  await act(() => userEvent.click(greet));
  await expect.poll(storedGreeter).toEqual({ name: "Ada", count: 2 });
  await expect.poll(() => shown.element().textContent).toBe("2");
  await expect.poll(() => document.activeElement).toBe(name.element());
  await expect.element(greet).toBeDisabled();
  await act(() => userEvent.keyboard("Grace{Enter}"));
  await expect.poll(storedGreeter).toEqual({ name: "Grace", count: 3 });
  await expect.element(page.getByRole("status", { name: "Shared greetings" })).toHaveTextContent("3");

  await expect.element(announcement).toHaveTextContent("Hello, Grace!");
  await expect.poll(() => shown.element().textContent).toBe("3");
  localStorage.setItem("greeter", JSON.stringify({ name: "Grace", count: 4 }));
  await act(() => Promise.resolve(window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: false }))));
  await expect.element(shown).toHaveTextContent("3");
  await act(() => Promise.resolve(window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }))));
  await expect.element(shown).toHaveTextContent("4");
  localStorage.setItem("greeter", JSON.stringify({ name: "Grace", count: 5 }));
  await act(() => Promise.resolve(window.dispatchEvent(new StorageEvent("storage", { key: "greeter" }))));
  await expect.element(shown).toHaveTextContent("5");
  await expect.element(page.getByRole("status", { name: "Shared greetings" })).toHaveTextContent("5");

  fill();
  await act(() => userEvent.keyboard("Margaret{Enter}"));
  await expect.element(page.getByRole("alert")).toBeVisible();
  expect(storedGreeter()).toEqual({ name: "Grace", count: 5 });
});

// spec/app/echo.md, "Story: Hear back"
it("Hear back without changing the greeting, then start a fresh hello", async () => {
  await open(linkTo("Ada"));
  const ask = page.getByRole("button", { name: "Ask for a reply" });
  await expect.element(ask).toHaveAttribute("data-story", 'spec/app/echo.md, "Story: Hear back"');
  await expect.element(ask).toHaveAttribute("data-quint", "ask");
  const endpoint = new URL("/echo/0.json", location.origin).href;
  const attempts = () => performance.getEntriesByName(endpoint).length;
  const send = async (button: typeof ask, requests: number) => {
    const before = attempts();
    await act(async () => {
      await userEvent.click(button);
      await expect.poll(attempts).toBe(before + requests);
    });
  };
  await send(ask, 1);
  const reply = page.getByRole("status", { name: "Reply" });
  await expect.element(reply).toHaveTextContent("Hello back!");
  await expect.element(reply).toHaveAttribute("data-story", 'spec/app/echo.md, "Story: Hear back"');
  await expect.element(reply).toHaveAttribute("data-quint", "deliver");
  await expect.element(ask).not.toBeInTheDocument();
  expect(storedGreeter()).toEqual({ name: "Ada", count: 1 });
  await act(() => userEvent.type(page.getByRole("textbox", { name: "Name" }), "Grace{Enter}"));
  await expect.element(ask).toBeEnabled();
  await expect.element(reply).not.toBeInTheDocument();

  // spec/app/echo.md, "The page says hello once a name is typed, and again while nothing is in flight and nothing was heard"
  const retry = page.getByRole("button", { name: "Try again" });
  const network: CDPSession = cdp();
  await network.send("Network.enable");
  try {
    await network.send("Network.setBlockedURLs", { urls: [endpoint] });
    await send(ask, 2);
    await expect.element(retry).toBeEnabled();
    await expect.element(retry).toHaveAttribute("data-story", 'spec/app/echo.md, "Story: Hear back"');
    await expect.element(retry).toHaveAttribute("data-quint", "resend");
    await expect.element(reply).not.toBeInTheDocument();
    await expect.element(ask).not.toBeInTheDocument();
  } finally {
    await network.send("Network.setBlockedURLs", { urls: [] });
    await network.send("Network.disable");
  }
  await send(retry, 1);
  await expect.element(reply).toHaveTextContent("Hello back!");
  await expect.element(retry).not.toBeInTheDocument();
  expect(storedGreeter()).toEqual({ name: "Grace", count: 2 });
});

// spec/app/index.md, "Story: Say hello"; spec/app/index.md, "Only a name that is not empty can be greeted, and a link greets only a name not greeted last"; spec/app/index.md, "The greeter can give a second greeting"
it("Model-based traversal covers typed, linked, and refused greetings", async () => {
  const report = await runModel(greeterModel, {
    setup: async () => {
      await cleanup();
      await open("");
      return undefined;
    },
    teardown: cleanup,
    events: {
      greet: async (event, _ctx, { allowed, by }) => {
        if (by === "Linked") {
          await open(linkTo(event.name));
          return;
        }
        const name = page.getByRole("textbox", { name: "Name" });
        const greet = page.getByRole("button", { name: "Greet" });
        await act(() => userEvent.clear(name));
        if (event.name) await act(() => userEvent.type(name, event.name));
        if (!allowed) {
          await expect.element(greet).toBeDisabled();
          return;
        }
        await act(() => userEvent.click(greet));
      },
    },
    assertState: async (state) => {
      await expect.poll(storedGreeter).toEqual(state.count === 0 ? null : state);
      await expect.element(page.getByRole("status", { name: "Shared greetings" })).toHaveTextContent(String(state.count));
      await expect.element(page.getByRole("button", { name: "Greet" })).toBeDisabled();
    },
  }, {
    events: [
      { type: "greet", name: "", by: "Typed" },
      { type: "greet", name: "Ada", by: "Linked" },
      { type: "greet", name: "Ada", by: "Typed" },
      { type: "greet", name: "Grace", by: "Linked" },
    ],
    strategy: "transitions",
    predicates: { greetedTwice: greeterModel.sometimesGreetedTwice },
    assertCoverage: true,
  });

  expect(report.paths).toBeGreaterThan(0);
  expect(report.coverage.transitions).toEqual({ total: 1, accepted: ["greet"], refused: ["greet"], uncovered: [] });
});
