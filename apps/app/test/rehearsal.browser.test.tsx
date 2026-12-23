import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { OperatorConsole } from "../src/console/OperatorConsole.tsx";
import { FIRST_REPLY, hash, ledgerClient, meeting, PIN_POST, playbooks, rehearsal } from "./console-fixtures.ts";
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

function open() {
  const { bootstrap, details } = rehearsal();
  const ledger = ledgerClient({ bootstrap, details });
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  mounted.push({ container, root });
  root.render(<OperatorConsole initialBootstrap={bootstrap} initialProduct={details["alpha-phone"]} initialPlaybooks={playbooks} client={ledger.client} />);
  return { ...ledger, copy: vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined) };
}

const button = (name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" });
const go = (view: string) => page.getByRole("navigation", { name: "Views" }).getByRole("button", { name: new RegExp(`^${view}`, "u") }).click();
const project = (name: string) => page.getByRole("navigation", { name: "Projects" }).getByRole("button", { name }).click();
const row = (name: string | RegExp) => page.getByRole("region", { name: "Inbox", exact: true }).getByRole("listitem").getByRole("button", { name });
const AUDIT = /[0-9a-f]{64}|copySha256|Claims: S1|\[(?:OWNER|ENG|IR CLEAR)|Route:|Needs IR/u;

// spec/app/index.md, "Story: Browse the workspace"
it("keeps every channel in one inbox and sends each decision to its own record", async () => {
  const { calls, copy } = open();
  await row(/stopped@example\.test/u).click();
  await expect.element(page.getByText("They asked to stop. Do not write again.")).toBeVisible();
  await expect.element(page.getByText("other@example.test")).not.toBeInTheDocument();
  await userEvent.keyboard("a");

  await row(/David Chen/u).click();
  await expect.element(page.getByText("Press Send in Chrome to finish.")).toBeVisible();
  await expect.element(button("Approve")).not.toBeInTheDocument();
  await button("Enlarge screenshot").click();
  await expect.element(page.getByRole("dialog", { name: "Screenshot" })).toBeVisible();
  await button("Close").click();

  await row(/Embargo|Pre-launch coverage/u).click();
  await expect.element(page.getByText("Needs sign-off: legal.")).toBeVisible();
  await expect.element(button("Approve")).not.toBeInTheDocument();
  await userEvent.keyboard("a");
  expect(calls).toEqual([]);

  await row(/bricked/iu).click();
  expect(document.querySelector("video")?.getAttribute("src")).toBe("/api/console/products/alpha-phone/assets/pin-16x9/stream");
  await button("Copy post").click();
  expect(copy.mock.lastCall?.[0]).toBe(PIN_POST);
  await button("Copy first reply").click();
  expect(copy.mock.lastCall?.[0]).toBe(FIRST_REPLY);
  await button("Approve").click();
  await expect.element(page.getByRole("status").getByText("Approved")).toBeVisible();
  expect(calls).toEqual([`approve:alpha-phone:content_item:pin:${hash("d")}:nubs-operator`]);

  await page.getByRole("combobox", { name: "Channel" }).selectOptions("LinkedIn");
  await expect.element(page.getByRole("heading", { name: "A launcher for existing field fleets" })).toBeVisible();
  expect(document.body.textContent).not.toMatch(AUDIT);
  await userEvent.click(row(/Devon Brooks/u));
  await userEvent.keyboard("s");
  await expect.poll(() => calls[1]).toBe(`skip:alpha-phone:content_item:official-launch:${hash("a")}:nubs-operator`);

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
  await expect.element(page.getByRole("region", { name: "Otis Worldwide" })).toMatchTextContent("Follow on LinkedIn");
  await expect.element(page.getByRole("region", { name: "Not started" })).toMatchTextContent("elizaOS");
  await expect.element(page.getByText("Needs sign-off")).toBeVisible();
  expect(document.body.textContent).not.toMatch(AUDIT);
  await button("DevRel lead").click();
  const card = page.getByRole("dialog", { name: "DevRel lead" });
  await expect.element(card).toBeVisible();
  expect(document.body.textContent).not.toMatch(AUDIT);
  await userEvent.keyboard("{Escape}");
  await expect.element(card).not.toBeInTheDocument();
  await button("Stopped").click();
  await expect.element(page.getByRole("region", { name: "DPR Construction" })).toMatchTextContent("Asked to stop, do not contact");
  await expect.element(page.getByRole("region", { name: "Otis Worldwide" })).not.toBeInTheDocument();
  await button("Replied").click();
  await expect.element(button("Devon Brooks")).toBeVisible();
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
  await form.getByLabelText("Account Label").fill("Alpha YouTube");
  await form.getByLabelText("Handle or Email").fill("@alphaphone_yt");
  await form.getByLabelText("Chrome Profile").fill("Alpha Phone · YouTube");
  await form.getByLabelText("1Password Reference").fill("1Password · GTM Vault / Alpha YouTube");
  await form.getByRole("button", { name: "Save account" }).click();
  await expect.element(page.getByText("@alphaphone_yt")).toBeVisible();
  expect(calls[1]).toContain("account:alpha-phone:youtube:@alphaphone_yt");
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
  await expect.element(page.getByText("Too few sends to compare.")).toBeVisible();
  await expect.element(page.getByRole("region", { name: "Campaigns" })).toMatchTextContent("Fleet pilot");
  await project("The Network");
  await expect.element(page.getByRole("img", { name: "13 users in week 2, 1 above target. The goal is 300." })).toBeVisible();
  await page.getByText("Playbook").click();
  await expect.element(page.getByText("Autonomous Dinner Party.")).toBeVisible();
  await expect.element(page.getByText("Fleet pilot")).not.toBeInTheDocument();
});

// spec/app/index.md, "Story: Browse the workspace"
it("connects an agent and backs up the ledger from Settings", async () => {
  const { client, copy } = open();
  await go("Settings");
  await button("Copy command").click();
  expect(copy.mock.lastCall?.[0]).toBe("pnpm -s gtm --db '/tmp/practice.sqlite' mcp");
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
  await page.getByText("Paste instead").click();
  await page.getByLabelText("Shared state JSON payload").fill("not a snapshot");
  await button("Compare a snapshot").click();
  await expect.element(page.getByRole("alert")).toMatchTextContent("That is not a snapshot.");
  await page.getByLabelText("Shared state JSON payload").fill('{"schemaVersion":"autogtm-shared-state/v2"}');
  await button("Compare a snapshot").click();
  await expect.element(page.getByText("The snapshot matches this ledger. No projects changed.")).toBeVisible();
});
