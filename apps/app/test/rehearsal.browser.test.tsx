import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { OperatorConsole, type OperatorConsoleProps } from "../src/console/OperatorConsole.tsx";
import { approvalOf, bootstrapOf, FIRST_REPLY, hash, ledgerClient, meeting, PIN_POST, prompts, rehearsal } from "./console-fixtures.ts";
import { type GojiberryApprovalItem } from "../src/console/types.ts";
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

function open(edit = (queue: GojiberryApprovalItem[]) => queue) {
  const { bootstrap, details } = rehearsal();
  const { gojiberry } = details["alpha-phone"];
  if (gojiberry) gojiberry.approvalQueue = edit(gojiberry.approvalQueue);
  const ledger = ledgerClient({ bootstrap, details });
  show({ initialBootstrap: bootstrap, initialProduct: details["alpha-phone"], initialPrompts: prompts, client: ledger.client });
  return { ...ledger, copy: vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined) };
}

const button = (name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" });
const go = (view: string) => page.getByRole("navigation", { name: "Views" }).getByRole("button", { name: new RegExp(`^${view}`, "u") }).click();
const project = (name: string) => page.getByRole("navigation", { name: "Projects" }).getByRole("button", { name }).click();
const row = (name: string | RegExp) => page.getByRole("region", { name: "Inbox", exact: true }).getByRole("listitem").getByRole("button", { name });
const AUDIT = /[0-9a-f]{64}|copySha256|Claims: S1|\[(?:OWNER|ENG|IR CLEAR)|Route:|Needs IR/u;

// spec/app/index.md, "Story: Browse the workspace"
it("keeps every channel in one inbox and sends each decision to its own record", async () => {
  const { calls, copy } = open((queue) => [
    ...queue, ...["Hotel", "Museum", "Airport"].map((name) => approvalOf(name, "2", { kind: "outreach_draft", channel: "email", target: `${name}@example.test`, createdAt: 1 })),
  ]);
  await expect.element(page.getByText("other@example.test")).not.toBeInTheDocument();
  await expect.element(row(/stopped@example\.test/u)).not.toBeInTheDocument();
  await button("Done").click();
  await row(/stopped@example\.test/u).click();
  await expect.element(page.getByText("They asked to stop. Do not write again.")).toBeVisible();
  await button("To do").click();

  await row(/David Chen/u).click();
  await expect.element(page.getByText("Press Send in Chrome to finish.")).toBeVisible();
  await expect.element(button("Approve")).not.toBeInTheDocument();
  await button("Enlarge screenshot").click();
  await expect.element(page.getByRole("dialog", { name: "Screenshot" })).toBeVisible();
  await button("Close").click();

  await row(/Embargo|Pre-launch coverage/u).click();
  await expect.element(page.getByText("Needs sign-off: legal.")).toBeVisible();
  await expect.element(button("Approve")).not.toBeInTheDocument();
  await userEvent.keyboard("as");
  expect(calls).toEqual([]);

  await row(/bricked/iu).click();
  expect(document.querySelector("video")?.getAttribute("src")).toBe("/api/console/products/alpha-phone/assets/pin-16x9/stream");
  await button("Copy post").click();
  expect(copy.mock.lastCall?.[0]).toBe(PIN_POST);
  await button("Copy first reply").click();
  expect(copy.mock.lastCall?.[0]).toBe(FIRST_REPLY);
  await button("Approve").click();
  await expect.element(page.getByRole("status").getByText("Approved: Your $700 AI Pin Just Got Bricked")).toBeVisible();
  expect(calls).toEqual([`approve:alpha-phone:content_item:pin:${hash("d")}:nubs-operator`]);

  await page.getByRole("combobox", { name: "Channel" }).selectOptions("LinkedIn");
  await expect.element(page.getByRole("heading", { name: "A launcher for existing field fleets" })).toBeVisible();
  expect(document.body.textContent).not.toMatch(AUDIT);
  await userEvent.click(row(/Devon Brooks/u));
  await button("Reject").click();
  expect(calls).toHaveLength(1);
  await button("Wrong time or audience").click();
  await expect.poll(() => calls[1]).toBe(`skip:alpha-phone:content_item:official-launch:${hash("a")}:nubs-operator:Hold pending audience and channel timing`);

  await page.getByLabelText("Search").fill("recipient@");
  await expect.element(page.getByText("Keep this entire draft.", { exact: false }).last()).toBeVisible();
  await expect.element(page.getByText(/Subject: remains in the body/u).last()).toBeVisible();
  await button("Approve").click();
  await expect.poll(() => calls[2]).toBe(`approve:alpha-phone:outreach_draft:outreach:${hash("f")}:nubs-operator`);
});

// spec/app/index.md, "Story: Browse the workspace"
it("shows each person's next step without audit codes", async () => {
  open();
  await go("People");
  await expect.element(page.getByRole("list", { name: "In progress" })).toMatchTextContent("Agent will draft a LinkedIn follow");
  await expect.element(page.getByRole("region", { name: "Not started" })).toMatchTextContent("elizaOS");
  await expect.element(page.getByText("Needs sign-off")).toBeVisible();
  expect(document.body.textContent).not.toMatch(AUDIT);
  await button("David Chen").click();
  await expect.element(page.getByRole("img", { name: "Follow next, Email later, Reply later" })).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await button("DevRel lead").dblClick();
  const card = page.getByRole("dialog", { name: "DevRel lead" });
  await expect.element(card).toBeVisible();
  expect(document.body.textContent).not.toMatch(AUDIT);
  await userEvent.keyboard("{Escape}");
  await expect.element(card).not.toBeInTheDocument();
  await button("Stopped").click();
  await expect.element(page.getByRole("list", { name: "In progress" })).toMatchTextContent("Asked to stop, do not contact");
  await expect.element(button("David Chen")).not.toBeInTheDocument();
  await button("Replied").click();
  await expect.element(button("Devon Brooks")).toBeVisible();
});

// spec/app/index.md, "Story: Browse the workspace"
it("marks the step that is waiting", async () => {
  open((queue) => [...queue, approvalOf("first-email", "2", { kind: "outreach_draft", channel: "email", target: "david.chen@otis.com" })]);
  await go("People");
  await button("David Chen").click();
  const card = page.getByRole("dialog", { name: "David Chen" });
  await expect.element(card.getByText("Email 1 is waiting for approval")).toBeVisible();
  await expect.element(card.getByRole("img", { name: "Follow later, Email next, Reply later" })).toBeVisible();
});

// spec/app/index.md, "Story: Browse the workspace"
it("signs an account in, adds one and checks domains only when asked", async () => {
  const { calls, copy } = open();
  await go("Accounts");
  await expect.element(page.getByRole("heading", { name: "Instagram is signed out" })).toBeVisible();
  await button("I signed in").click();
  await expect.element(page.getByRole("heading", { name: "Instagram is signed out" })).not.toBeInTheDocument();
  expect(calls).toEqual(["account:alpha-phone:instagram:@cami.alphaphone:ready"]);

  await button("Add account").click();
  const form = page.getByRole("dialog", { name: "Add account" });
  await form.getByRole("combobox", { name: "Platform" }).selectOptions("youtube");
  await form.getByLabelText("Handle or email").fill("@alphaphone_yt");
  await userEvent.keyboard("{Escape}");
  const ask = page.getByRole("dialog", { name: "Discard your changes?" });
  await ask.getByRole("button", { name: "Keep editing" }).click();
  await expect.element(form.getByLabelText("Handle or email")).toHaveValue("@alphaphone_yt");
  await form.getByLabelText("Chrome profile").fill("Alpha Phone · YouTube");
  await form.getByRole("button", { name: "Save account" }).click();
  expect(calls).toHaveLength(1);
  await form.getByLabelText("1Password item").fill("Alpha YouTube");
  await form.getByRole("button", { name: "Save account" }).click();
  const added = page.getByRole("region", { name: "YouTube @alphaphone_yt" });
  await expect.element(added).toMatchTextContent("YouTube is signed out");
  await expect.element(added.getByText("Alpha YouTube", { exact: true })).toBeVisible();
  expect(calls.slice(1)).toEqual(["account:alpha-phone:youtube:@alphaphone_yt:needs_login"]);

  const missing = page.getByRole("list", { name: "Missing accounts" });
  await expect.element(missing).toMatchTextContent("X has no account. 1 item is waiting.");
  await missing.getByRole("button", { name: "Add account for X" }).click();
  await expect.element(form.getByRole("combobox", { name: "Platform" })).toHaveValue("x");
  await form.getByLabelText("Handle or email").fill("@alpha");
  await form.getByRole("button", { name: "Cancel" }).click();
  await ask.getByRole("button", { name: "Discard" }).click();
  await expect.element(form).not.toBeInTheDocument();
  expect(calls).toHaveLength(2);

  await button("Check domains").click();
  await expect.element(button("alphaphone.example Ready to send")).toBeVisible();
  await expect.element(page.getByText("other.example")).not.toBeInTheDocument();
  await page.getByLabelText("Check another domain").fill("my-startup.example");
  await button("Check").click();
  await expect.element(page.getByRole("list", { name: "Records for my-startup.example" })).toMatchTextContent("v=DMARC1; p=none");
  expect(calls.slice(2)).toEqual(["domains", "domain:my-startup.example"]);
  await page.getByText("Set up from scratch").click();
  copy.mockRejectedValueOnce(new DOMException("Permission denied", "NotAllowedError"));
  await button("Copy all records").click();
  await button("Copy failed").click();
  await expect.element(button("Copied")).toBeVisible();
  expect(copy.mock.lastCall?.[0]).toContain("send.my-startup.example.");
  await page.getByRole("combobox", { name: "Mail provider" }).selectOptions("Google Workspace");
  await expect.element(page.getByText(/smtp\.google\.com/u)).toBeVisible();

  await project("Meat Proxy");
  await expect.element(page.getByRole("alert")).toBeVisible();
  await expect.element(page.getByText("@alphaphone_yt")).toBeVisible();
  await project("The Network");
  await expect.element(page.getByText("lu.ma/thenetwork-sf")).toBeVisible();
  await expect.element(page.getByText("@alphaphone_yt")).not.toBeInTheDocument();
  await expect.element(page.getByText("my-startup.example")).not.toBeInTheDocument();
});

// spec/app/index.md, "Story: Browse the workspace"
it("reports results without naming a winner from a small sample", async () => {
  open();
  await go("Results");
  await expect.element(page.getByText("20 sent, 4 replied.")).toBeVisible();
  const copies = page.getByRole("region", { name: "Copy", exact: true });
  await expect.element(copies.getByText("Copy A 3 of 10 replied, Copy B 1 of 10. Compare after 100 each.")).toBeVisible();
  await expect.element(copies.getByText("30%")).not.toBeInTheDocument();
  expect(copies.element().querySelector("rect")).toBeNull();
  await expect.element(page.getByRole("region", { name: "Campaigns" })).not.toBeInTheDocument();
  await project("The Network");
  await expect.element(page.getByRole("img", { name: "13 users in week 2, 1 above target. The goal is 300." })).toBeVisible();
});

// spec/engine/index.md, "Story: Measure acquisition"
it("draws only the audiences with enough sends and puts money after outreach", async () => {
  const { bootstrap, details } = rehearsal();
  const audience = { campaign: "pilot", hypothesis: "One fleet", channels: ["email"], successMetric: "demo", goal: "demo", successes: 0, positive: 0, bounced: 0, ambiguousReplies: 0 };
  const alpha = {
    ...details["alpha-phone"],
    totals: { ...details["alpha-phone"].totals, sent: 300, delivered: 290, replies: 30, acquisitions: 5, revenueCents: 1_460_000, committedCents: 4550 },
    audiences: [{ ...audience, id: "small", audience: "Night markets", delivered: 10, replies: 3 }, { ...audience, id: "large", audience: "Fleet managers", delivered: 200, replies: 20 }],
  };
  show({ initialBootstrap: bootstrap, initialProduct: alpha, client: ledgerClient({ bootstrap, details: { ...details, "alpha-phone": alpha } }).client });
  await go("Results");
  const audiences = page.getByRole("region", { name: "Audiences" });
  await expect.element(audiences).toMatchTextContent("Fleet managers10% replied200 contactedNight markets3 of 10 replied");
  expect(audiences.element().querySelectorAll("rect").length).toBe(1);
  expect([...document.querySelectorAll("main section")].slice(0, 3).map((section) => section.getAttribute("aria-label"))).toEqual(["Outreach", "Money", "Audiences"]);
  await expect.element(page.getByRole("region", { name: "Money" })).toMatchTextContent("Revenue$14,600Committed$45.50");
  await expect.element(page.getByRole("region", { name: "Outreach" }).getByText("Goal met")).toBeVisible();
});

// spec/app/index.md, "Story: Browse the workspace"
it("connects an agent and backs up the ledger from Settings", async () => {
  const { client, copy } = open();
  await go("Settings");
  await button("Copy command").click();
  expect(copy.mock.lastCall?.[0]).toBe("pnpm -s gtm --db '/tmp/practice.sqlite' mcp");
  const command = page.getByText(/practice\.sqlite/u);
  await expect.element(command).toMatchTextContent("pnpm -s gtm --db '/tmp/practice.sqlite' mcp");
  expect(command.element().getBoundingClientRect().width).toBeLessThanOrEqual(1);
  await page.getByRole("combobox", { name: "Agent" }).selectOptions("Codex");
  await button("Copy prompt").click();
  expect(copy.mock.lastCall?.[0]).toBe("Codex, review alpha-phone.");
  await expect.element(page.getByText(meeting.title)).not.toBeInTheDocument();
  await button("Load call notes").click();
  await expect.element(page.getByText(meeting.title)).toBeVisible();
  await button("Copy for agent").click();
  expect(copy.mock.lastCall?.[0]).toBe(meeting.copyPrompt);

  await button("Export all projects").click();
  await expect.element(button("Download export")).toBeVisible();
  await button("Copy export").click();
  expect(JSON.parse(copy.mock.lastCall?.[0] ?? "")).toEqual(await client.exportSharedState?.());
  await expect.element(page.getByLabelText("Choose a snapshot")).not.toBeInTheDocument();
  await page.getByText("Compare a snapshot").click();
  await expect.element(page.getByLabelText("Choose a snapshot")).toBeVisible();
  await page.getByLabelText("Shared state JSON payload").fill("not a snapshot");
  await button("Compare").click();
  await expect.element(page.getByRole("alert")).toMatchTextContent("That is not a snapshot.");
  await page.getByLabelText("Shared state JSON payload").fill('{"schemaVersion":"autogtm-shared-state/v2"}');
  await button("Compare").click();
  await expect.element(page.getByText("The snapshot matches this ledger. No projects changed.")).toBeVisible();
});

// spec/app/index.md, "Story: Browse the workspace"
it("restores a backup into an empty ledger", async () => {
  const { bootstrap, details } = rehearsal();
  const { client } = ledgerClient({ bootstrap, details });
  let current = bootstrapOf([]);
  const restore = vi.fn<NonNullable<typeof client.importSharedState>>(() => {
    current = bootstrap;
    return Promise.resolve({
      ok: true, armed: false, autoSend: false, liveSends: 0, projectsTotal: 3, projectsCreated: 3, signalsImported: 0, portfolio: bootstrap.portfolio,
    });
  });
  show({ initialBootstrap: current, initialProduct: null, client: { ...client, importSharedState: restore, loadBootstrap: () => Promise.resolve(current) } });
  await expect.element(page.getByRole("heading", { name: "No projects yet" })).toBeVisible();
  await expect.element(button("Restore a backup")).toBeDisabled();
  await page.getByLabelText("Choose a snapshot").upload(new File(["not a snapshot"], "bad.json", { type: "application/json" }));
  await button("Restore a backup").click();
  await expect.element(page.getByRole("alert")).toMatchTextContent("That is not a snapshot.");
  await page.getByLabelText("Choose a snapshot").upload(new File(['{"projects":[]}'], "backup.json", { type: "application/json" }));
  await expect.poll(async () => {
    await button("Restore a backup").click();
    return restore.mock.lastCall;
  }).toEqual([{ projects: [] }]);
  await expect.element(page.getByRole("main", { name: "Alpha Phone" })).toBeVisible();
  await expect.element(page.getByText("Created 3 projects from the snapshot.")).toBeVisible();
});
