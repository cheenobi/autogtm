import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { OperatorConsole, type OperatorConsoleProps } from "../src/console/OperatorConsole.tsx";
import { bootstrapOf, hash, ledgerClient, mode, NETWORK, pilot, playbooks, prospectingOf, rehearsal } from "./console-fixtures.ts";
import "../src/main.css";

const mounted: { container: HTMLDivElement; root: Root }[] = [];

beforeEach(() => page.viewport(1440, 900));
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  for (const { container, root } of mounted.splice(0)) {
    root.unmount();
    container.remove();
  }
});

function show(props: OperatorConsoleProps) {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  mounted.push({ container, root });
  root.render(<OperatorConsole {...props} />);
}

function openPilot() {
  const { bootstrap, details } = pilot();
  const ledger = ledgerClient({ bootstrap, details });
  show({ initialBootstrap: bootstrap, initialProduct: details[NETWORK], client: ledger.client });
  return ledger;
}

const button = (name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" });
const go = (view: string) => page.getByRole("navigation", { name: "Views" }).getByRole("button", { name: new RegExp(`^${view}`, "u") }).click();
const row = (name: string | RegExp) => page.getByRole("region", { name: "Inbox", exact: true }).getByRole("listitem").getByRole("button", { name });
const title = (name: string) => expect.element(page.getByRole("heading", { level: 2, name, exact: true })).toBeVisible();
const defaultText = () => document.body.textContent;

async function bound(locator: ReturnType<typeof button>, story: string, quint: string) {
  await expect.element(locator).toHaveAttribute("data-story", story);
  await expect.element(locator).toHaveAttribute("data-quint", quint);
}

// spec/app/index.md, "Story: Browse the workspace"
// spec/engine/index.md, "Story: Review an action before release"
it("decides exact drafts one at a time and moves to the next", async () => {
  const { calls } = openPilot();
  await expect.element(page.getByText("Simulation", { exact: true })).toBeVisible();
  expect(document.querySelectorAll("main").length).toBe(1);
  await row(/When an agent runs the intro/u).click();
  await title("When an agent runs the intro");
  expect(document.querySelector("video")?.getAttribute("src")).toBe(`/api/console/products/${NETWORK}/assets/match-cut/stream`);
  await expect.element(page.getByText("Made with AI media.")).toBeVisible();
  await expect.element(page.getByText("as nubs-operator")).toBeVisible();
  expect(defaultText()).not.toMatch(/[0-9a-f]{64}/u);
  await page.getByText("Details", { exact: true }).click();
  await expect.element(page.getByText(hash("e"))).toBeVisible();

  await userEvent.keyboard("{Control>}a{/Control}");
  expect(calls).toEqual([]);
  await bound(button("Approve"), 'spec/engine/index.md, "Story: Review an action before release"', "approve");
  await button("Approve").click();
  await expect.element(page.getByRole("status").getByText("Approved")).toBeVisible();
  expect(calls).toEqual([`approve:${NETWORK}:shorts:${hash("e")}:nubs-operator`]);

  await title("No swipe decks");
  await button("Reject").click();
  const why = page.getByRole("dialog", { name: "Why reject it?" });
  await expect.element(why.getByRole("button", { name: "Rights or AI disclosure is missing" })).toBeVisible();
  await expect.element(why.getByRole("button", { name: "The pacing or captions are off" })).toBeVisible();
  await expect.element(why.getByRole("button", { name: "Wrong time or audience" })).toBeVisible();
  await expect.element(why.getByRole("button", { name: "A newer version replaces it" })).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect.element(why).not.toBeInTheDocument();
  expect(calls).toHaveLength(1);
  await button("Reject").click();
  await button("The copy needs work").click();
  expect(calls[1]).toBe(`reject:${NETWORK}:x-video:${hash("9")}:nubs-operator:Copy needs revision before release`);

  await button("Done").click();
  await row(/No swipe decks/u).click();
  await expect.element(page.getByText("Rejected. The copy needs work")).toBeVisible();
  await row(/When an agent runs the intro/u).click();
  await expect.element(page.getByText("Approved by nubs-operator")).toBeVisible();
  await button("Withdraw").click();
  await button("Wrong time or audience").click();
  expect(calls[2]).toBe(`reject:${NETWORK}:shorts:${hash("e")}:nubs-operator:Hold pending audience and channel timing`);
});

// spec/engine/index.md, "Story: Review an action before release"
it("withholds approval from a video that failed a check", async () => {
  const { calls } = openPilot();
  await row(/The unfinished film/u).click();
  await expect.element(page.getByText("Check the video first: final check.")).toBeVisible();
  await expect.element(button("Approve")).not.toBeInTheDocument();
  await userEvent.keyboard("a");
  await button("Reject").click();
  await button("The pacing or captions are off").click();
  expect(calls).toEqual([`reject:${NETWORK}:rough:${hash("3")}:nubs-operator:Creative pacing or caption check failed`]);

  await go("Results");
  const spare = page.getByRole("region", { name: "Videos without a post" });
  await expect.element(spare.getByLabelText("Play Spare cut")).toBeVisible();
  await expect.element(spare.getByText("Quality check passed")).toBeVisible();
  await expect.element(spare.getByText("Match cut")).not.toBeInTheDocument();
});

// spec/engine/index.md, "Story: Review an action before release"
it("shows the current copy after the ledger refuses a stale approval", async () => {
  const { bootstrap, details } = pilot();
  const { client } = ledgerClient({ bootstrap, details });
  const old = details[NETWORK];
  const approve = vi.fn<typeof client.approveDraft>(() => Promise.reject(new Error("Review the current draft.")));
  const drafts = old.drafts.map((draft) => draft.id === "x-video"
    ? { ...draft, fingerprint: hash("b"), packet: { ...draft.packet, body: "The rewritten post" } } : draft);
  show({ initialBootstrap: bootstrap, initialProduct: old, client: { ...client, approveDraft: approve, loadProduct: () => Promise.resolve({ ...old, drafts }) } });
  await row(/No swipe decks/u).click();
  await button("Approve").click();
  await expect.element(page.getByRole("alert")).toMatchTextContent("Review the current draft.");
  await expect.element(page.getByRole("article").getByText("The rewritten post")).toBeVisible();
  await button("Approve").click();
  await expect.poll(() => approve.mock.calls.map((call) => call[2])).toEqual([hash("9"), hash("b")]);
});

// spec/engine/index.md, "Story: Attribute replies and honor opt-outs"
it("answers a mention from the chosen account and honors a stop", async () => {
  const { calls } = openPilot();
  await row(/Is this open in Brooklyn yet/u).click();
  await expect.element(page.getByText("Yes, it is open in New York now.")).toBeVisible();
  await page.getByRole("combobox", { name: "Reply from" }).selectOptions("ntwrk-friends");
  await button("Approve").click();
  await expect.element(page.getByRole("status").getByText("Approved")).toBeVisible();
  expect(calls).toEqual([`triage:${NETWORK}:mention-1:${hash("7")}:nubs-operator:x-second`]);

  await row(/Not interested/u).click();
  const stop = button("Never contact again");
  await bound(stop, 'spec/engine/index.md, "Story: Attribute replies and honor opt-outs"', "suppress");
  await stop.click();
  const ask = page.getByRole("dialog", { name: "Never contact them again?" });
  await ask.getByRole("button", { name: "Cancel" }).click();
  expect(calls).toHaveLength(1);
  await stop.click();
  await ask.getByRole("button", { name: "Never contact again" }).click();
  await expect.element(page.getByText("Contact stopped")).toBeVisible();
  expect(calls[1]).toBe(`dismiss:${NETWORK}:mention-2:${hash("8")}:nubs-operator:true`);

  await go("Settings");
  const list = page.getByRole("list", { name: "Do not contact", exact: true });
  await expect.poll(() => list.getByRole("listitem").elements().length).toBe(2);
  expect(defaultText()).not.toContain(hash("0"));
});

// spec/app/index.md, "Story: Browse the workspace"
it("stops one project or every project and resumes", async () => {
  const { calls } = openPilot();
  await row(/When an agent runs the intro/u).click();
  await button("Stop").click();
  await page.getByRole("combobox", { name: "Reason" }).selectOptions("Safety check");
  await button("Pause The Network Nyc Pilot").click();
  const bar = page.getByRole("status", { name: "Sending is stopped" });
  await expect.element(bar).toMatchTextContent("The Network Nyc Pilot is paused.");
  await expect.element(button("Approve")).toBeDisabled();
  await userEvent.keyboard("a");
  expect(calls).toEqual([`pause:${NETWORK}:Safety check`]);
  await bar.getByRole("button", { name: "Resume The Network Nyc Pilot" }).click();
  await expect.element(button("Approve")).toBeEnabled();
  await expect.element(bar).not.toBeInTheDocument();

  await go("Results");
  await button("Stop").click();
  await button("Stop every project").click();
  await expect.element(bar).toMatchTextContent("Every project is stopped.");
  await expect.element(button("Stop")).not.toBeInTheDocument();
  await go("Inbox");
  await expect.element(button("Approve")).toBeDisabled();
  await bar.getByRole("button", { name: "Resume every project" }).click();
  await expect.element(button("Stop")).toBeVisible();
  expect(calls.slice(1)).toEqual([`resume:${NETWORK}`, "lock:nubs-operator:Safety check", "unlock:nubs-operator"]);
});

// spec/app/index.md, "Story: Browse the workspace"
it("keeps the open project when a switch fails and carries nothing into the next one", async () => {
  const { calls } = openPilot();
  await go("Results");
  // spec/engine/index.md, "Story: Measure acquisition"
  const demand = page.getByRole("region", { name: "Where demand is waiting" });
  await bound(demand, 'spec/engine/index.md, "Story: Measure acquisition"', "supplyDemandCellReportable");
  await expect.element(demand).toMatchTextContent("New York, FriendshipWaiting11Active24");
  await expect.element(demand.getByText(/San Francisco/u)).not.toBeInTheDocument();
  // spec/engine/index.md, "Story: Coordinate parallel agents"
  const parallel = 'spec/engine/index.md, "Story: Coordinate parallel agents"';
  await bound(page.getByRole("region", { name: "Plan" }), parallel, "assignable");
  await expect.element(page.getByText("Next: Film the pilot")).toBeVisible();
  const projects = page.getByRole("navigation", { name: "Projects" });
  await bound(projects, parallel, "portfolioPriority");
  expect(projects.element().querySelectorAll('[data-quint="agendaPriority"]').length).toBe(2);
  await bound(projects.getByRole("button", { name: /^The Network Nyc Pilot/u }), 'spec/app/index.md, "Story: Browse the workspace"', "open");

  await page.getByRole("combobox", { name: "Door" }).selectOptions("love");
  await page.getByRole("combobox", { name: "City" }).selectOptions("sf");
  await page.getByRole("combobox", { name: "Platform" }).selectOptions("instagram");
  const copy = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
  await button("Make link").click();
  await button("Copy web link").click();
  expect(calls).toEqual([`link:${NETWORK}:love:sf:instagram`]);
  expect(copy.mock.lastCall?.[0]).toBe("https://slop.date/join?utm_source=instagram&city=sf&door=love");
  await page.getByRole("combobox", { name: "City" }).selectOptions("nyc");
  await expect.element(button("Copy text link")).not.toBeInTheDocument();
  await button("Make link").click();

  await projects.getByRole("button", { name: /Missing Project/u }).click();
  await expect.element(page.getByRole("alert")).toMatchTextContent("No missing-project in this ledger.");
  await expect.element(demand).toBeVisible();
  await expect.element(button("Copy web link")).toBeVisible();
  await button("Dismiss").click();
  await projects.getByRole("button", { name: "Alpha Enterprise" }).click();
  await expect.element(page.getByRole("main", { name: "Alpha Enterprise" })).toBeVisible();
  await expect.element(page.getByRole("combobox", { name: "Door" })).toHaveValue("ntwrk");
  await expect.element(button("Copy web link")).not.toBeInTheDocument();
  await expect.element(page.getByText("Next: Film the pilot")).not.toBeInTheDocument();
  await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
  await go("Inbox");
  await expect.element(page.getByText("Nothing to review.")).toBeVisible();
});

// spec/app/index.md, "Story: Browse the workspace"
it("records the chosen reviewer and folds settings away", async () => {
  const { calls } = openPilot();
  await go("Settings");
  await page.getByRole("combobox", { name: "Approve as" }).selectOptions("local-console-operator");
  await expect.element(page.getByRole("list", { name: "Used by this project" })).toMatchTextContent("XConnectedYouTubeNot set up");
  await expect.element(page.getByText("Slack")).not.toBeInTheDocument();
  await page.getByText("Not used by this project").click();
  await expect.element(page.getByText("Slack")).toBeVisible();
  await expect.element(page.getByText("Asked to stop")).toBeVisible();
  await expect.element(page.getByText(hash("a"))).not.toBeInTheDocument();
  await go("Inbox");
  await row(/No swipe decks/u).click();
  await expect.element(page.getByText("as local-console-operator")).toBeVisible();
  await userEvent.keyboard("a");
  await expect.poll(() => calls).toEqual([`approve:${NETWORK}:x-video:${hash("9")}:local-console-operator`]);
});

// spec/engine/index.md, "Story: Run a local prospecting pipeline"
it("reads the pipeline again after a decision", async () => {
  const { bootstrap, details } = pilot();
  const { client } = ledgerClient({ bootstrap, details });
  let revision = 1;
  const view = () => prospectingOf(NETWORK, {
    revision: `r${String(revision)}`,
    people: [{ contactId: "ana", name: "Ana Ruiz", company: "Fleet One", segment: "fleet", role: "buyer", title: "COO" }],
  });
  const update = vi.fn<NonNullable<typeof client.updateProspecting>>(() => Promise.resolve(view()));
  show({
    initialBootstrap: bootstrap, initialProduct: details[NETWORK], initialProspects: { view: view(), social: [] },
    client: { ...client, updateProspecting: update, loadProspecting: () => Promise.resolve(view()) },
  });
  revision = 2;
  await row(/No swipe decks/u).click();
  await button("Approve").click();
  await button("New").click();
  await page.getByRole("menuitem", { name: "Follow-up" }).click();
  await page.getByLabelText("Next action").fill("Call the fleet office");
  await button("Save follow-up").click();
  await expect.poll(() => update.mock.calls[0]?.[1]).toMatchObject({ op: "followup", contactId: "ana", revision: "r2", reviewer: "nubs-operator" });
});

// spec/app/index.md, "Story: Browse the workspace"
it("reads one message at a time on a phone", async () => {
  await page.viewport(390, 844);
  const { calls } = openPilot();
  await expect.element(button("Approve")).not.toBeInTheDocument();
  await row(/No swipe decks/u).click();
  await title("No swipe decks");
  await expect.element(row(/No swipe decks/u)).not.toBeInTheDocument();
  await button("Back").click();
  await expect.element(row(/No swipe decks/u)).toBeVisible();
  await row(/No swipe decks/u).click();
  await button("Approve").click();
  await expect.poll(() => calls).toEqual([`approve:${NETWORK}:x-video:${hash("9")}:nubs-operator`]);
  for (const view of ["Inbox", "People", "Results", "Accounts", "Settings"]) {
    await go(view);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
  }
  await button(/^The Network Nyc Pilot/u).click();
  await page.getByRole("navigation", { name: "Projects" }).getByRole("button", { name: "Alpha Enterprise" }).click();
  await expect.element(page.getByRole("main", { name: "Alpha Enterprise" })).toBeVisible();
  await expect.element(page.getByRole("navigation", { name: "Projects" })).not.toBeInTheDocument();
});

// spec/app/index.md, "Story: Browse the workspace"
it("offers no rehearsal feature on a live, mismatched or empty ledger", async () => {
  const { bootstrap, details } = rehearsal();
  const alpha = details["alpha-phone"];
  if (!alpha.gojiberry) throw new Error("Missing snapshot");
  const { client } = ledgerClient({ bootstrap, details });
  const live = { ...bootstrap, mode: mode(false) };
  const cases: OperatorConsoleProps[] = [
    { initialBootstrap: live, initialProduct: { ...alpha, mode: mode(false) }, client },
    { initialBootstrap: bootstrap, initialProduct: { ...alpha, gojiberry: { ...alpha.gojiberry, productId: "other" } }, client },
    { initialBootstrap: bootstrapOf([]), initialProduct: null, client },
  ];
  for (const props of cases) {
    const { simulated } = props.initialBootstrap.mode;
    show({ ...props, initialPlaybooks: playbooks, client: { ...client, loadProspecting: (id) => Promise.resolve(prospectingOf(id, { simulated })) } });
    await expect.element(page.getByText(simulated ? "Simulation" : "Live", { exact: true })).toBeVisible();
    await button("Stop").click();
    await expect.element(button("Stop every project")).toBeEnabled();
    expect(button(/^Pause/u).elements().length).toBe(props.initialProduct ? 1 : 0);
    await button("Cancel").click();
    if (props.initialProduct) {
      await expect.element(button("Approve")).not.toBeInTheDocument();
      await go("People");
      await expect.element(page.getByRole("region", { name: "Prospecting pipeline" })).toBeVisible();
      await expect.element(button("In progress")).not.toBeInTheDocument();
      await go("Results");
      await expect.element(page.getByText("Nothing sent yet.")).toBeVisible();
      await expect.element(page.getByRole("region", { name: "Campaigns" })).not.toBeInTheDocument();
      await go("Accounts");
      await expect.element(button("Add account")).not.toBeInTheDocument();
      await expect.element(button("Check domains")).not.toBeInTheDocument();
      await go("Settings");
      await expect.element(button("Check again")).toBeVisible();
      await expect.element(button("Copy command")).not.toBeInTheDocument();
      await expect.element(button("Export all projects")).not.toBeInTheDocument();
    } else {
      await expect.element(page.getByRole("heading", { name: "No projects yet" })).toBeVisible();
      await expect.element(page.getByRole("navigation", { name: "Views" })).not.toBeInTheDocument();
    }
    for (const { container, root } of mounted.splice(0)) {
      root.unmount();
      container.remove();
    }
  }
});
