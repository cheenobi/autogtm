// spec/engine/index.md, "Story: Test the marketing plan without provider credits"
import { readFileSync } from "node:fs";
import { Schema as S } from "effect";
import type { openRehearsal } from "./browser.ts";
import { deliver } from "./delivery.ts";
import { Workspace } from "./engine.ts";
import { launchSites, outcomeActions, type Goal } from "./lab-catalog.ts";
import type { Packet, Result } from "./lab-services.ts";
import { requireThat } from "./ledger.ts";

const fixture = (name: string): unknown =>
  JSON.parse(readFileSync(new URL("../../../examples/launch/" + name + ".json", import.meta.url), "utf8"));
const sourceRecord = S.Struct({ url: S.String, observedOn: S.String, claim: S.String });
const source = S.decodeUnknownSync(sourceRecord);
const review = S.decodeUnknownSync(S.Struct({ review: S.Struct({ ready: S.Boolean, sources: S.Array(sourceRecord) }) }));
const status = S.decodeUnknownSync(S.Struct({
  simulated: S.Boolean,
  totals: S.Struct({ revenueCents: S.Int, sent: S.Int }),
  audiences: S.Array(S.Struct({ id: S.String, successes: S.Int, successMetric: S.String })),
}));
const goals = new Map(Object.entries(outcomeActions));
export const launchCopy: Record<Goal, string> = {
  contributors: "Here is the requested first-build checklist. Let us know when the starter project builds.",
  enthusiasts: "Here is the requested trial demonstration. You can choose whether to sign up.",
  enterprise: "Here is the requested deployment plan. We can discuss a pilot at an evaluation meeting.",
  gatherings: "You asked for an invitation to a small gathering in New York. Please confirm if you would like to attend.",
  introductions: "Please confirm the invitation you requested. An introduction requires separate agreement from both people.",
  pilot: "Here is the requested venue pilot outline. We can book a first recording at your market.",
  walk: "Here is the sample walk you requested. The full fictional market walk costs five test dollars.",
};
export function goalFor(channel: string, kind: string): Goal {
  const goal = Object.keys(launchCopy).find(key => key === kind);
  requireThat(goal && goals.has(goal) && launchSites.get(channel)?.operations.some(op => op === goal), "Unknown launch goal");
  return goal as Goal;
}

function invitation(workspace: Workspace, id: string, campaign: string, observedOn: string) {
  const run = (command: string, value: unknown) => workspace.run(id, command, value);
  const attest = (evidence: unknown) => run("attest", {
    ...source(evidence), reviewer: "Fixture editor", note: "Reviewed the fictional invitation request.",
  });
  const input = {
    id: "invitation", campaign, contactId: "guest", evidence: "Fictional adult requested this invitation",
    details: { motion: "custom", target: "invitation", facts: {
      eligibility: { source: "https://example.org/terms", fact: "Adult eligibility and NYC availability confirmed", confirmed: true },
      permission: { source: "https://example.org/request", fact: "A current invitation was requested", confirmed: true },
    } },
  };
  const initial = review(run("opportunity", input));
  requireThat(!initial.review.ready && initial.review.sources.length > 0, "Unreviewed invitation");
  for (const row of initial.review.sources) attest(row);
  requireThat(review(run("opportunity", input)).review.ready, "Missing verification");
  return (stage: string) => {
    const event = { id: input.id, stage, evidence: "Fixture receipt for " + stage, source: { observedOn, url: "https://example.org/event" } };
    const receipt = source(run("stage-source", event));
    attest(receipt);
    run("stage", { ...event, source: receipt });
  };
}

export function launchJourneys(browser: () => ReturnType<typeof openRehearsal>) {
  const purchases = new Map<string, Workspace>();
  function close() {
    for (const workspace of purchases.values()) workspace.close();
    purchases.clear();
  }
  function refund(key: string) {
    const workspace = purchases.get(key);
    requireThat(workspace, "Missing local sale");
    workspace.run("field-notes", "attribute", {
      id: "refund", originalId: "sale", actionId: key, event: "refund", valueCents: 500, evidence: "Fixture refund receipt",
    });
    requireThat(status(workspace.run("field-notes", "status")).totals.revenueCents === 0, "Outstanding sale");
    purchases.delete(key);
    workspace.close();
  }
  async function execute(packet: Packet): Promise<Result> {
    const { channel: id, kind, body, id: actionId } = packet;
    const goal = goalFor(id, kind);
    const workspace = new Workspace(":memory:");
    try {
      const { product } = workspace.create(fixture(id === "field-notes" ? "product" : id));
      const { brief } = product;
      const audience = brief.audiences?.find(item => item.id === goal);
      requireThat(workspace.simulated && brief.id === id && (audience?.channels.includes("email") || id === "field-notes"), "Unknown campaign");
      const campaign = audience?.campaign ?? "spring-pilot";
      const run = (command: string, value: unknown = {}) => workspace.run(id, command, value);
      run("account", { id: "pilot", channel: "email", sender: "studio@" + id + ".example", postalAddress: "100 Example Plaza, Brooklyn NY 11201",
        dailyCap: 8, warmupDay: 2, risk: 0, linkFree: true, suspended: false });
      run("contact", {
        id: "guest", name: "Jules", company: "Demo", segment: goal, role: goal === "enterprise" ? "buyer" : "customer",
        timeZone: "America/New_York", profiles: { email: "guest@team.example" }, sources: ["https://team.example/directory"],
        minor: false, banned: false, basis: "consent", permission: "Requested this fictional conversation",
        fit: { audience: true, market: true, stage: true, size: true },
      });
      const advance = audience?.successMetric === "outcome"
        ? invitation(workspace, id, campaign, new Date(product.created).toISOString().slice(0, 10)) : undefined;
      advance?.("requested");
      run("draft", {
        id: actionId, kind: "message", contactId: "guest", accountId: "pilot", channel: "email", campaign,
        source: brief.evidence?.[0] ?? brief.url, subject: packet.subject, body,
        ...(advance ? { opportunityId: "invitation" } : {}),
      });
      const { fingerprint } = workspace.tables(id).actions.get(actionId);
      const selection = { id: actionId, fingerprint };
      run("approve", { ...selection, reviewer: "Fixture editor" });
      const { action } = await deliver(workspace, id, { ...selection, intent: "rehearse" }, { browser: await browser() });
      requireThat(action.state.phase === "Confirmed" && action.receipt, "Delivery not confirmed");
      advance?.("invited");
      const before = status(run("status"));
      requireThat(before.simulated && before.totals.sent === 1 && before.audiences.every(row => row.successes === 0),
        "A delivery counted as a conversion");
      const event = audience?.successMetric ?? (goal === "walk" ? "sale" : "meeting");
      if (advance) {
        advance("confirmed");
      } else {
        const row = { id: event, actionId, event, evidence: "Verified synthetic " + event + " receipt",
          ...(event === "sale" ? { valueCents: 500 } : {}) };
        run("attribute", row);
        run("attribute", row);
      }
      const totals = status(run("status"));
      const results = workspace.tables(id).results.list();
      requireThat(totals.audiences.every(row => row.successes === (row.id === goal ? 1 : 0)) &&
        (audience ? totals.audiences.some(row => row.id === goal) : results.length === 1 && results[0].event === event),
      "A fixture receipt went to the wrong audience");
      if (event === "sale") {
        requireThat(totals.totals.revenueCents === packet.amountCents && packet.amountCents === 500, "Unexpected sale");
        purchases.set(actionId, workspace);
      }
      const outcome = advance ? "requested → invited → confirmed" : event;
      return { state: "confirmed", text: "Simulated " + outcome + " · " + campaign + " · 1 recorded outcome",
        receipt: action.receipt, outcome: { event, campaign, revenueCents: totals.totals.revenueCents, audiences: totals.audiences } };
    } finally {
      if (!purchases.has(actionId)) workspace.close();
    }
  }
  return { execute, refund, close };
}
