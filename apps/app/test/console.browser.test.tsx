import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { OperatorConsole, type OperatorConsoleProps } from "../src/console/OperatorConsole.tsx";
import { bootstrapOf, draftOf, ENTERPRISE, hash, ledgerClient, mode, NETWORK, NOW, pilot, prompts, prospectingOf, rehearsal, rowOf } from "./console-fixtures.ts";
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
  await expect.element(page.getByText("From ntwrk-youtube on YouTube, made with AI")).toBeVisible();
  expect(defaultText()).not.toMatch(/[0-9a-f]{64}/u);
  await page.getByText("Details", { exact: true }).click();
  await expect.element(page.getByText(hash("e"))).toBeVisible();

  row(/When an agent runs the intro/u).element().focus();
  await userEvent.keyboard("sarah{Control>}a{/Control}");
  expect(calls).toEqual([]);
  await bound(button("Approve"), 'spec/engine/index.md, "Story: Review an action before release"', "approve");
  await button("Approve").dblClick();
  await expect.element(page.getByRole("status").getByText("Approved: When an agent runs the intro")).toBeVisible();
  expect(calls).toEqual([`approve:${NETWORK}:shorts:${hash("e")}:nubs-operator`]);

  await title("No swipe decks");
  await button("Reject").dblClick();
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
  await button("Reject").click();
  await button("The pacing or captions are off").click();
  expect(calls).toEqual([`reject:${NETWORK}:rough:${hash("3")}:nubs-operator:Creative pacing or caption check failed`]);

  await button("Done").click();
  await expect.element(row(/Match cut/u)).not.toBeInTheDocument();
  await row(/Spare cut/u).click();
  await expect.element(page.getByText("No post uses this video yet.")).toBeVisible();
  expect(document.querySelector("video")?.getAttribute("src")).toBe(`/api/console/products/${NETWORK}/assets/spare-cut/stream`);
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

// spec/app/index.md, "Story: Browse the workspace"
// spec/engine/index.md, "Story: Review an action before release"
it("offers search for a long list and keeps it while it narrows a short one", async () => {
  const { bootstrap, details } = pilot();
  const drafts = [...details[NETWORK].drafts, draftOf("dinner", hash("4"), { subject: "Dinner on Thursday" })];
  const { client, calls } = ledgerClient({ bootstrap, details: { ...details, [NETWORK]: { ...details[NETWORK], drafts } } });
  show({ initialBootstrap: bootstrap, initialProduct: { ...details[NETWORK], drafts }, client });
  const search = page.getByRole("searchbox", { name: "Search" });
  await page.getByRole("combobox", { name: "Channel" }).selectOptions("X");
  await search.fill("dinner");
  await button("Reject").click();
  await button("A newer version replaces it").click();
  await expect.element(page.getByText("No matches.")).toBeVisible();
  await search.fill("");
  await row(/Not interested/u).click();
  await expect.element(row(/When an agent runs the intro/u)).not.toBeInTheDocument();
  await button("Reject").click();
  expect(calls).toHaveLength(1);
  await button("Wrong time or audience").click();
  expect(calls[1]).toBe(`dismiss:${NETWORK}:mention-2:${hash("8")}:nubs-operator:false:Hold pending audience and channel timing`);
  await page.getByRole("combobox", { name: "Channel" }).selectOptions("All channels");
  await expect.element(row(/When an agent runs the intro/u)).toBeVisible();
  await expect.element(search).not.toBeInTheDocument();
});

// spec/engine/index.md, "Story: Attribute replies and honor opt-outs"
it("answers a mention from the chosen account and honors a stop", async () => {
  const { calls } = openPilot();
  await row(/Is this open in Brooklyn yet/u).click();
  await expect.element(page.getByText("Yes, it is open in New York now.")).toBeVisible();
  await page.getByRole("combobox", { name: "Reply from" }).selectOptions("ntwrk-friends");
  await button("Approve").click();
  await expect.element(page.getByRole("status").getByText("Approved: Mention from New York")).toBeVisible();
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
  await expect.element(page.getByText("Contact stopped: Mention from New York")).toBeVisible();
  expect(calls[1]).toBe(`dismiss:${NETWORK}:mention-2:${hash("8")}:nubs-operator:true:Operator dismissed and added to global STOP`);

  await go("Settings");
  const list = page.getByRole("list", { name: "Do not contact", exact: true });
  await expect.poll(() => list.getByRole("listitem").elements().length).toBe(2);
  expect(defaultText()).not.toContain(hash("0"));
});

// spec/app/index.md, "Story: Browse the workspace"
it("stops one project or every project and resumes", async () => {
  const { calls } = openPilot();
  await row(/When an agent runs the intro/u).click();
  await button("Stop").dblClick();
  await button("Pause The Network Nyc Pilot").click();
  const bar = page.getByRole("status", { name: "Sending is stopped" });
  await expect.element(bar).toMatchTextContent("The Network Nyc Pilot is paused.");
  await expect.element(button("Approve")).toBeDisabled();
  expect(calls).toEqual([`pause:${NETWORK}:Stopped by operator`]);
  await bar.getByRole("button", { name: "Resume The Network Nyc Pilot" }).click();
  await expect.element(button("Approve")).toBeEnabled();
  await expect.element(bar).not.toBeInTheDocument();
  await expect.element(button("Stop")).toHaveFocus();

  await go("Results");
  await button("Stop").click();
  await button("Stop every project").click();
  await expect.element(bar).toMatchTextContent("Every project is stopped.");
  await expect.element(button("Stop")).not.toBeInTheDocument();
  const resume = bar.getByRole("button", { name: "Resume every project" });
  await expect.element(resume).toHaveFocus();
  await go("Inbox");
  await expect.element(button("Approve")).toBeDisabled();
  await resume.click();
  const ask = page.getByRole("dialog", { name: "Resume every project?" });
  await ask.getByRole("button", { name: "Cancel" }).click();
  await expect.element(bar).toBeVisible();
  expect(calls).toHaveLength(3);
  await resume.click();
  await ask.getByRole("button", { name: "Resume" }).click();
  await expect.element(button("Stop")).toHaveFocus();
  expect(calls.slice(1)).toEqual([`resume:${NETWORK}`, "lock:nubs-operator:Stopped by operator", "unlock:nubs-operator"]);
});

// spec/app/index.md, "Story: Browse the workspace"
it("stops every project while another request is still running", async () => {
  const { bootstrap, details } = rehearsal();
  const { client, calls } = ledgerClient({ bootstrap, details });
  const slow = Promise.withResolvers<undefined>();
  show({
    initialBootstrap: bootstrap, initialProduct: details["alpha-phone"],
    client: { ...client, loadProduct: async (id) => {
      const found = await client.loadProduct(id);
      if (id === "the-network-vip") await slow.promise;
      return found;
    } },
  });
  await page.getByRole("navigation", { name: "Projects" }).getByRole("button", { name: "The Network" }).click();
  await button("Stop").click();
  await button("Stop every project").click();
  const bar = page.getByRole("status", { name: "Sending is stopped" });
  await expect.element(bar).toMatchTextContent("Every project is stopped.");
  expect(calls).toEqual(["lock:nubs-operator:Stopped by operator"]);
  slow.resolve(undefined);
  await expect.element(page.getByRole("main", { name: "The Network" })).toBeVisible();
  await expect.element(bar).toMatchTextContent("Every project is stopped.");
});

// spec/app/index.md, "Story: Browse the workspace"
it("shows a stop, a resume and new work from elsewhere", async () => {
  const { bootstrap, details } = pilot();
  const ledger = ledgerClient({ bootstrap, details });
  const { client } = ledger;
  const refuse = () => Promise.reject(new Error("Inactive simulation project"));
  show({ initialBootstrap: bootstrap, initialProduct: details[NETWORK], client: { ...client, approveDraft: refuse } });
  const bar = page.getByRole("status", { name: "Sending is stopped" });
  await row(/No swipe decks/u).click();
  await button("Approve").click();
  await expect.element(page.getByRole("alert")).toMatchTextContent("Inactive simulation project");
  await client.lockdownWorkspace("Precaution", "someone-else", NETWORK);
  await button("Approve").click();
  await expect.element(bar).toMatchTextContent("Every project is stopped. someone-else");
  await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
  await expect.element(button("Approve")).toBeDisabled();

  await client.unlockWorkspace("Clear", "someone-else", NETWORK);
  await client.approveDraft(NETWORK, "x-video", hash("9"), "someone-else");
  await go("Results");
  await expect.element(bar).not.toBeInTheDocument();
  await go("Inbox");
  await expect.element(row(/unfinished/u)).toBeVisible();
  await expect.element(row(/No swipe decks/u)).not.toBeInTheDocument();

  await client.lockdownWorkspace("Precaution", "someone-else", NETWORK);
  await go("People");
  await expect.element(bar).toMatchTextContent("Every project is stopped. someone-else");
  await expect.element(button("Stop")).not.toBeInTheDocument();
});

// spec/app/index.md, "Story: Browse the workspace"
it("says when replies could not be read at startup", async () => {
  const { bootstrap, details } = pilot();
  const { client } = ledgerClient({ bootstrap, details });
  show({
    initialBootstrap: bootstrap, initialProduct: details[ENTERPRISE], initialProspectError: "Pipeline read failed",
    client: { ...client, loadProspecting: (id) => Promise.resolve(prospectingOf(id)) },
  });
  await expect.element(page.getByRole("alert")).toMatchTextContent("Pipeline read failed");
  await expect.element(page.getByText("Nothing to review.")).not.toBeInTheDocument();
  await button("Try again").click();
  await expect.element(page.getByText("Nothing to review.")).toBeVisible();
  await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
});

// spec/app/index.md, "Story: Browse the workspace"
it("reaches the last of many projects without moving the page", async () => {
  const { bootstrap, details } = rehearsal();
  const many = Array.from({ length: 25 }, (_, index) => rowOf(`project-${String(index + 1)}`, { waiting: 1, safety: index === 24 ? 1 : 0 }));
  const crowded = { ...bootstrap, portfolio: { ...bootstrap.portfolio, rows: [...bootstrap.portfolio.rows, ...many] } };
  show({ initialBootstrap: crowded, initialProduct: details["alpha-phone"], client: ledgerClient({ bootstrap: crowded, details }).client });
  await expect.element(button("Stop")).not.toHaveFocus();
  const still = () => expect(document.documentElement.scrollHeight).toBe(window.innerHeight);
  still();
  await go("Accounts");
  const accounts = [...document.querySelectorAll<HTMLElement>("main li > button[aria-expanded=false]")];
  expect(accounts.length).toBeGreaterThan(1);
  for (const account of accounts) account.click();
  await expect.poll(() => document.querySelectorAll("main li > button[aria-expanded=true]").length).toBe(accounts.length);
  still();

  await page.viewport(390, 844);
  const menu = button(/^Alpha Phone Safety check in another project/u);
  const projects = page.getByRole("navigation", { name: "Projects" });
  await menu.click();
  await userEvent.keyboard("{Escape}");
  await expect.element(projects).not.toBeInTheDocument();
  await expect.element(menu).toHaveFocus();
  await menu.click();
  const last = projects.getByRole("button", { name: /^Project 25/u });
  last.element().scrollIntoView({ block: "end" });
  const tabs = page.getByRole("navigation", { name: "Views" }).element().getBoundingClientRect();
  expect(last.element().getBoundingClientRect().bottom).toBeLessThanOrEqual(tabs.top);
  still();
  await page.getByText("Simulation", { exact: true }).click();
  await expect.element(projects).not.toBeInTheDocument();
});

// spec/app/index.md, "Story: Browse the workspace"
it("keeps the open project when a switch fails and carries nothing into the next one", async () => {
  const { calls } = openPilot();
  await go("Results");
  await button("Review messages").click();
  await title("Mention from New York");
  await go("Results");
  // spec/engine/index.md, "Story: Measure acquisition"
  const demand = page.getByRole("region", { name: "Where demand is waiting" });
  await bound(demand, 'spec/engine/index.md, "Story: Measure acquisition"', "supplyDemandCellReportable");
  await expect.element(demand).toMatchTextContent("New York, FriendshipWaiting11Active24");
  await expect.element(demand.getByText(/San Francisco/u)).not.toBeInTheDocument();
  // spec/engine/index.md, "Story: Coordinate parallel agents"
  const parallel = 'spec/engine/index.md, "Story: Coordinate parallel agents"';
  await expect.element(page.getByRole("region", { name: "Plan" })).not.toBeInTheDocument();
  await go("Settings");
  const plan = page.getByRole("region", { name: "Plan" });
  await bound(plan, parallel, "assignable");
  await plan.getByText("Plan", { exact: true }).click();
  await expect.element(plan).toMatchTextContent("NextFilm the pilotWaitingCut the pilotDoneWrite the brief");
  await go("Results");
  const projects = page.getByRole("navigation", { name: "Projects" });
  await bound(projects, parallel, "portfolioPriority");
  expect(projects.element().querySelectorAll('[data-quint="agendaPriority"]').length).toBe(2);
  await bound(projects.getByRole("button", { name: /^The Network Nyc Pilot/u }), 'spec/app/index.md, "Story: Browse the workspace"', "open");

  await expect.element(button("Make link")).not.toBeInTheDocument();
  await page.getByText("Make a join link").click();
  await expect.element(page.getByRole("combobox", { name: "Door" })).toHaveValue("friendship");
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
  await page.getByText("Make a join link").click();
  await expect.element(page.getByRole("combobox", { name: "Door" })).toHaveValue("friendship");
  await expect.element(button("Copy web link")).not.toBeInTheDocument();
  await go("Settings");
  await expect.element(page.getByText("Do not contact")).toBeVisible();
  await expect.element(page.getByRole("region", { name: "Plan" })).not.toBeInTheDocument();
  await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
  await go("Inbox");
  await expect.element(page.getByText("Nothing to review.")).toBeVisible();
});

// spec/app/index.md, "Story: Browse the workspace"
it("records the chosen reviewer and folds settings away", async () => {
  const { calls } = openPilot();
  await go("Settings");
  await page.getByRole("combobox", { name: "Approve as" }).selectOptions("local-console-operator");
  await expect.element(page.getByText("Not set up")).not.toBeInTheDocument();
  await page.getByText("API keys", { exact: true }).click();
  await expect.element(page.getByRole("list", { name: "API keys" })).toMatchTextContent("XConnectedYouTubeNot set up");
  await expect.element(page.getByText("Slack")).not.toBeInTheDocument();
  await expect.element(page.getByText("Asked to stop")).toBeVisible();
  await expect.element(page.getByText(hash("a"))).not.toBeInTheDocument();
  await go("Inbox");
  await row(/No swipe decks/u).click();
  await button("Approve").click();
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
  await page.getByRole("navigation", { name: "Projects" }).getByRole("button", { name: /^The Network Nyc Pilot/u }).click();
  await expect.element(page.getByRole("dialog", { name: "Discard your changes?" })).not.toBeInTheDocument();
  await expect.element(page.getByLabelText("Next action")).toHaveValue("Call the fleet office");
  update.mockRejectedValueOnce(new Error("Stale prospecting review."));
  revision = 3;
  await button("Save follow-up").click();
  await expect.element(page.getByRole("alert")).toMatchTextContent("This changed. Read it again before deciding.");
  await expect.poll(async () => {
    await button("Save follow-up").click();
    return update.mock.lastCall?.[1];
  }).toMatchObject({ op: "followup", contactId: "ana", revision: "r3", reviewer: "nubs-operator" });
  expect(update.mock.calls[0]?.[1]).toMatchObject({ revision: "r2" });

  await button("New").click();
  await page.getByRole("menuitem", { name: "Follow-up" }).click();
  const slow = Promise.withResolvers<ReturnType<typeof view>>();
  update.mockReturnValueOnce(slow.promise);
  await page.getByLabelText("Next action").fill("Send the plan");
  await button("Save follow-up").click();
  await expect.element(page.getByLabelText("Next action")).toBeDisabled();
  await button("Cancel").click();
  await expect.element(page.getByLabelText("Next action")).not.toBeInTheDocument();
  slow.resolve(view());

  await go("People");
  await button("New audience").click();
  await button("Stop").click();
  await button("Pause The Network Nyc Pilot").click();
  await expect.element(page.getByLabelText("Their problem")).toBeDisabled();
  await expect.element(button("Save for review")).toBeDisabled();
  await button("Cancel").click();
  await expect.element(page.getByText("No audiences yet.")).toBeVisible();
  await expect.element(button("New audience")).toBeDisabled();
});

// spec/engine/index.md, "Story: Run a local prospecting pipeline"
it("answers, delays and reopens a reply, and asks before dropping typed text", async () => {
  const { bootstrap, details } = pilot();
  const { client } = ledgerClient({ bootstrap, details });
  let view = prospectingOf(NETWORK, {
    people: [{ contactId: "sora", name: "Sora Takahashi", company: "Tide", segment: "hosts", role: "buyer", title: "Head of Ops" }],
    inbox: { unanswered: 1, uncertain: 0, review: 0, receipts: [], threads: [
      { actionId: "hello", contactId: "sora", channel: "email", type: "positive", at: NOW - 1000, next: "Reply with two times" },
    ] },
  });
  const update = vi.fn<NonNullable<typeof client.updateProspecting>>((_productId, input) => {
    if (input.op !== "followup") throw new Error("Expected a follow-up");
    const { contactId, owner, due, next, status } = input;
    view = { ...view, revision: `${view.revision}+`, followups: [{ contactId, owner, due, next, status, at: view.asOf }] };
    return Promise.resolve(view);
  });
  show({
    initialBootstrap: bootstrap, initialProduct: details[NETWORK], initialProspects: { view, social: [] },
    client: { ...client, updateProspecting: update, loadProspecting: () => Promise.resolve(view) },
  });
  const story = 'spec/engine/index.md, "Story: Run a local prospecting pipeline"';
  const inbox = page.getByRole("navigation", { name: "Views" }).getByRole("button", { name: /^Inbox/u });
  const sent = () => update.mock.calls.map(([, input]) => input.op === "followup" ? [input.revision, input.status, input.due] : []);
  await expect.element(inbox).toMatchTextContent("Inbox6 waiting");
  await row(/Sora Takahashi.*Sounds interested/u).click();
  await bound(button("Later"), story, "prospectDecision");
  await button("Later").click();
  await button("In 3 days").click();
  await expect.element(page.getByText("Back on Jan 4")).toBeVisible();
  await expect.element(page.getByRole("region", { name: "Later" }).getByRole("button", { name: /Sora Takahashi.*Due Jan 4/u })).toBeVisible();
  await expect.element(inbox).toMatchTextContent("Inbox5 waiting");
  await expect.element(page.getByRole("article", { name: "Sora Takahashi, Email" })).not.toBeInTheDocument();

  await row(/Sora Takahashi/u).click();
  await button("Later").click();
  await button("Pick a date").click();
  const field = page.getByLabelText("Next action");
  await expect.element(field).toHaveFocus();
  await field.fill("Send two times");
  const ask = page.getByRole("dialog", { name: "Discard your changes?" });
  await row(/No swipe decks/u).click();
  await ask.getByRole("button", { name: "Keep editing" }).click();
  await expect.element(field).toHaveValue("Send two times");
  await go("Results");
  await ask.getByRole("button", { name: "Keep editing" }).click();
  await row(/No swipe decks/u).click();
  await ask.getByRole("button", { name: "Discard" }).click();
  await title("No swipe decks");
  await row(/Sora Takahashi/u).click();
  await bound(button("Answered"), story, "prospectDecision");
  await button("Answered").click();
  await expect.element(page.getByText("Answered: Sora Takahashi")).toBeVisible();
  await expect.element(row(/Sora Takahashi/u)).not.toBeInTheDocument();
  expect(sent()).toEqual([["r1", "open", "2027-01-04"], ["r1+", "done", "2027-01-04"]]);

  view = { ...view, inbox: { ...view.inbox, threads: view.inbox.threads.map((thread) => ({ ...thread, at: view.asOf + 1 })) }, asOf: view.asOf + 2 };
  await go("Results");
  await go("Inbox");
  await row(/Sora Takahashi.*Sounds interested/u).click();
  await button("Answered").click();
  await expect.poll(() => sent().slice(2)).toEqual([["r1++", "open", "2027-01-01"], ["r1+++", "done", "2027-01-01"]]);
  await button("Done").click();
  await row(/Sora Takahashi/u).click();
  await button("Reopen").click();
  await button("Tomorrow").click();
  await expect.element(page.getByText("Back on Jan 2")).toBeVisible();
});

// spec/engine/index.md, "Story: Review an action before release"
it("names the cost, closes a message that was never sent and offers the next project", async () => {
  const { bootstrap, details } = pilot();
  const network = details[NETWORK];
  const drafts = [
    draftOf("boost", hash("6"), { subject: "Boosted post", amountCents: 4500, imageUrl: "x", rights: null, dueAt: NOW + 86_400_000 }, { created: NOW + 1 }),
    draftOf("lost", hash("4"), { subject: "Dinner on Thursday" }, { phase: "Uncertain", result: "Interrupted before receipt.", verifiedAt: NOW }),
  ];
  const busy = { ...details, [NETWORK]: { ...network, drafts, assets: [], metaCua: details[ENTERPRISE].metaCua } };
  const rows = [rowOf(NETWORK, { waiting: 2 }), rowOf("paused-project", { waiting: 3, paused: true }), rowOf(ENTERPRISE, { waiting: 1 })];
  const crowded = { ...bootstrap, portfolio: { ...bootstrap.portfolio, rows } };
  const { client, calls } = ledgerClient({ bootstrap: crowded, details: busy });
  show({ initialBootstrap: crowded, initialProduct: busy[NETWORK], client });
  await title("Dinner on Thursday");
  await expect.element(page.getByText(/^Interrupted before receipt\. (?:Dec 31, 2026|Jan 1, 2027), /u)).toBeVisible();
  await expect.element(button("Approve")).not.toBeInTheDocument();
  await button("It was not sent").click();
  const ask = page.getByRole("dialog", { name: "Close it as not sent?" });
  await ask.getByRole("button", { name: "Cancel" }).click();
  expect(calls).toEqual([]);
  await button("It was not sent").click();
  await ask.getByRole("button", { name: "Close it" }).click();
  await expect.element(page.getByText(/^Not sent: /u)).toBeVisible();
  expect(calls).toEqual([`reject:${NETWORK}:lost:${hash("4")}:nubs-operator:It was not sent`]);
  await expect.element(page.getByText(/^From ntwrk-x on X, goes out Jan \d, 2027, /u)).toBeVisible();
  await expect.element(page.getByText("No usage rights on record.")).toBeVisible();
  await page.viewport(390, 844);
  await row(/Boosted post/u).click();
  await button("Approve and spend $45").click();
  await expect.element(page.getByText("Nothing to review.")).toBeVisible();
  await page.viewport(1440, 900);
  await button("Review Alpha Enterprise next").click();
  await expect.element(page.getByRole("main", { name: "Alpha Enterprise" })).toBeVisible();
  await expect.element(page.getByText("Nothing to review.")).toBeVisible();
});

// spec/app/index.md, "Story: Browse the workspace"
it("reads one message at a time on a phone", async () => {
  await page.viewport(390, 844);
  const { calls } = openPilot();
  await expect.element(button("Approve")).not.toBeInTheDocument();
  await row(/No swipe decks/u).click();
  await title("No swipe decks");
  const top = (element: Element) => element.getBoundingClientRect().top;
  expect(top(page.getByRole("article").getByText("Body of x-video").element())).toBeLessThan(top(page.getByLabelText("Video").element()));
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
it("keeps Stop in reach on a narrow phone with large text", async () => {
  await page.viewport(320, 640);
  document.documentElement.style.fontSize = "200%";
  try {
    const { calls } = openPilot();
    const stop = button("Stop");
    await expect.element(stop).toBeVisible();
    const { left, right } = stop.element().getBoundingClientRect();
    expect(left).toBeGreaterThanOrEqual(0);
    expect(right).toBeLessThanOrEqual(320);
    const tabs = [...page.getByRole("navigation", { name: "Views" }).element().querySelectorAll("button")];
    for (const tab of tabs) expect(tab.scrollWidth).toBeLessThanOrEqual(tab.clientWidth);
    await stop.click();
    await button("Stop every project").click();
    await expect.poll(() => calls).toEqual(["lock:nubs-operator:Stopped by operator"]);
  } finally {
    document.documentElement.style.fontSize = "";
  }
});

// spec/app/index.md, "Story: Browse the workspace"
it("offers no rehearsal feature on a live, mismatched or empty ledger", async () => {
  const { bootstrap, details } = rehearsal();
  const alpha = details["alpha-phone"];
  if (!alpha.gojiberry) throw new Error("Missing snapshot");
  const live = { ...bootstrap, mode: mode(false) };
  const cases: Omit<OperatorConsoleProps, "client">[] = [
    { initialBootstrap: live, initialProduct: { ...alpha, mode: mode(false) } },
    { initialBootstrap: bootstrap, initialProduct: { ...alpha, gojiberry: { ...alpha.gojiberry, productId: "other" } } },
    { initialBootstrap: bootstrapOf([]), initialProduct: null },
  ];
  for (const props of cases) {
    const { simulated } = props.initialBootstrap.mode;
    const { client } = ledgerClient({ bootstrap: props.initialBootstrap, details: props.initialProduct ? { "alpha-phone": props.initialProduct } : {} });
    show({ ...props, initialPrompts: prompts, client: { ...client, loadProspecting: (id) => Promise.resolve(prospectingOf(id, { simulated })) } });
    await expect.element(page.getByText(simulated ? "Simulation" : "Live", { exact: true })).toBeVisible();
    if (props.initialProduct) {
      await button("Stop").click();
      await expect.element(button("Stop every project")).toBeEnabled();
      await expect.element(button(/^Pause/u)).toBeEnabled();
      await button("Cancel").click();
      await expect.element(button("Approve")).not.toBeInTheDocument();
      await go("People");
      await expect.element(page.getByRole("region", { name: "Prospecting pipeline" })).toBeVisible();
      await expect.element(button("In progress")).not.toBeInTheDocument();
      await go("Results");
      await expect.element(page.getByText("Nothing sent yet.")).toBeVisible();
      await expect.element(button("Review messages")).not.toBeInTheDocument();
      await expect.element(page.getByRole("region", { name: "Campaigns" })).not.toBeInTheDocument();
      await go("Accounts");
      await expect.element(button("Add account")).not.toBeInTheDocument();
      await expect.element(button("Check domains")).not.toBeInTheDocument();
      await go("Settings");
      await page.getByText("API keys", { exact: true }).click();
      await expect.element(button("Check again")).toBeVisible();
      await expect.element(button("Copy command")).not.toBeInTheDocument();
      await expect.element(button("Export all projects")).not.toBeInTheDocument();
    } else {
      await expect.element(page.getByRole("heading", { name: "No projects yet" })).toBeVisible();
      await expect.element(page.getByRole("navigation", { name: "Views" })).not.toBeInTheDocument();
      await expect.element(button("Stop")).not.toBeInTheDocument();
    }
    for (const { container, root } of mounted.splice(0)) {
      root.unmount();
      container.remove();
    }
  }
});
