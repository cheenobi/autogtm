import { Layer, ManagedRuntime } from "effect";
import * as KeyValueStore from "effect/persistence/KeyValueStore";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it } from "vitest";
import { page } from "vitest/browser";
import { runModel } from "vibestack/testing";
import * as viewModel from "../gen/app.ts";
import type { Machine } from "../gen/app.effect.vibe";
import { ready } from "../gen/app.react.ts";
import { App } from "../src/App.tsx";
import { view } from "../src/browse.vibe";
import { restore } from "../src/page.ts";

const opened: { container: HTMLDivElement; root: Root; runtime: ManagedRuntime.ManagedRuntime<Machine, unknown> }[] = [];

async function closeOpened() {
  for (const { container, root, runtime } of opened.splice(0)) {
    root.unmount();
    container.remove();
    await runtime.dispose();
  }
}

async function open() {
  await closeOpened();
  const runtime = ManagedRuntime.make(Layer.provide(view, KeyValueStore.layerStorage(() => localStorage)));
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  opened.push({ container, root, runtime });
  await restore(runtime);
  await ready(runtime);
  root.render(<App runtime={runtime} />);
}

async function cleanup() {
  await closeOpened();
  localStorage.clear();
}

afterEach(cleanup);

const storedView = (): unknown => JSON.parse(localStorage.getItem("view") ?? "null");
const shown = (selector: string) => () => document.querySelector(selector) !== null;
const heading = () => document.querySelector("h1")?.textContent;
const announced = () => page.getByRole("status").element().textContent;
const focused = () => document.activeElement?.tagName === "H1" ? document.activeElement.textContent : document.activeElement?.tagName;

async function follow(selector: string) {
  await expect.poll(shown(selector)).toBe(true);
  document.querySelector<HTMLAnchorElement>(selector)?.click();
}

// spec/app/index.md, "Story: Browse the workspace"
it("Open a product from the overview, reload, then return home", async () => {
  await open();
  await expect.element(page.getByRole("main", { name: "Workspace overview" })).toBeVisible();
  expect(document.querySelector('[data-quint="open"]')?.getAttribute("data-story")).toBe('spec/app/index.md, "Story: Browse the workspace"');
  expect(storedView()).toBeNull();

  await follow('.queue a[href="field-notes.html"]');
  await expect.poll(storedView).toEqual({ open: "field-notes" });
  await expect.poll(heading).toBe("Field Notes");
  // spec/app/index.md, "Every step announces the page it shows, once"
  await expect.poll(announced).toBe("Field Notes");
  await expect.poll(focused).toBe("Field Notes");
  expect(document.title).toBe("Field Notes · AutoGTM");

  await open();
  await expect.poll(heading).toBe("Field Notes");
  await follow("header a.brand");
  await expect.poll(storedView).toEqual({ open: "" });
  await expect.poll(announced).toBe("Workspace overview");
  await expect.poll(focused).toBe("Workspace overview");
  expect(document.title).toBe("Workspace overview · AutoGTM");
  const status = page.getByRole("status");
  await expect.element(status).toHaveAttribute("data-quint", "home");
});

// spec/app/index.md, "The app shows the overview or one product's dashboard"
it("A product the workspace no longer has returns to the overview", async () => {
  localStorage.setItem("view", JSON.stringify({ open: "gone" }));
  await open();
  await expect.poll(storedView).toEqual({ open: "" });
  await expect.element(page.getByRole("main", { name: "Workspace overview" })).toBeVisible();
  expect(document.title).toBe("Workspace overview · AutoGTM");
});

// spec/app/index.md, "Story: Browse the workspace"; spec/app/index.md, "A product opens only when it is named and not already shown"; spec/app/index.md, "The overview returns only from a product"; spec/app/index.md, "The app can show a product"
it("Model-based traversal covers pages opened, returned from and loaded again", async () => {
  const go = (href: string) => {
    const link = document.body.appendChild(document.createElement("a"));
    link.setAttribute("href", href);
    document.querySelector('[data-quint="open"]')?.appendChild(link).click();
    link.remove();
  };
  const report = await runModel(viewModel, {
    setup: async () => {
      await cleanup();
      await open();
      await expect.poll(shown("main")).toBe(true);
      return undefined;
    },
    teardown: cleanup,
    events: {
      open: (event) => { go(event.product + ".html"); return Promise.resolve(); },
      home: () => { go("index.html"); return Promise.resolve(); },
    },
    assertState: async (state) => {
      await expect.poll(storedView).toEqual(state.open === "" && localStorage.getItem("view") === null ? null : state);
    },
  }, {
    events: [
      { type: "open", product: "field-notes" },
      { type: "home" },
    ],
    strategy: "transitions",
    predicates: { productShown: viewModel.sometimesProductShown },
    assertCoverage: true,
  });

  expect(report.paths).toBeGreaterThan(0);
  expect(report.coverage.transitions).toEqual({ total: 2, accepted: ["home", "open"], refused: ["home", "open"], uncovered: [] });
});
