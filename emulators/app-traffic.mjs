// spec/engine/index.md, "Story: Test the marketing plan without provider credits"
// spec/engine/index.md, "Story: Coordinate parallel agents"
// spec/engine/index.md, "Story: Prepare a paced campaign from sourced agent work"
// spec/engine/index.md, "Story: Measure acquisition and guard paid distribution"
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { analyticsCommand, startCollector } from "../packages/engine/src/analytics.ts";
import { startAssistantHttp } from "../packages/engine/src/assistant-http.ts";
import { draftMail } from "../packages/engine/src/correspondence.ts";
import { Workspace } from "../packages/engine/src/engine.ts";
import { feedback, setupReview, signer } from "../packages/engine/test/chat-review-fixture.ts";

const protocolVersion = "2025-11-25";
const rpc = (id, method, params = {}) => ({ jsonrpc: "2.0", id, method, params });
const data = value => JSON.parse(value.result.content[0].text);
const scrub = text => text.replace(/\/gtm\/[\w-]{43}\//g, "/gtm/{source}/")
  .replace(/autogtm:field:review:[0-9a-f]{64}/g, "autogtm:field:review:{digest}")
  .replace(/\b[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}\b/gi, "{id}");

function client(service, origin, collect) {
  assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
  return async (scenario, method, path, status, headers = {}, json) => {
    assert.equal(new URL(path, origin).origin, origin);
    const body = json ? JSON.stringify(json) : undefined;
    const response = await fetch(origin + path, {
      method, headers, body, redirect: "manual", signal: AbortSignal.timeout(5000),
    });
    assert.equal(response.status, status, scenario);
    const bytes = Buffer.from(await response.arrayBuffer());
    const type = response.headers.get("content-type");
    const value = bytes.length && type?.startsWith("application/json") ? JSON.parse(bytes.toString()) : undefined;
    const incoming = Object.fromEntries(response.headers);
    const outgoing = Object.fromEntries(Object.entries(headers).filter(([key]) => key !== "authorization"));
    for (const packet of [incoming, outgoing]) {
      if (packet["mcp-session-id"]) packet["mcp-session-id"] = "{session}";
    }
    collect({
      service, scenario, method, path: scrub(path), authenticated: !!headers.authorization,
      headers: outgoing, input: Buffer.from(scrub(body ?? "")), responseHeaders: incoming, status,
      output: value ? Buffer.from(scrub(bytes.toString())) : bytes,
    });
    return { value, session: response.headers.get("mcp-session-id") };
  };
}

async function assistant(collect, review) {
  const workspace = new Workspace(":memory:");
  let server;
  try {
    const { issue, config } = signer();
    let scope = "autogtm:field";
    let shared;
    if (review) {
      const { run, selection } = setupReview(workspace);
      shared = run("chat-review", { ...selection, via: config });
      const { reviewId, digest } = shared;
      run("chat-review", { operation: "share", reviewId, digest, reviewer: "lab-owner", confirmPublic: true });
      scope = shared.scope;
    } else {
      workspace.create({ brief: {
        id: "field", name: "Studio", url: "https://studio.example/", description: "An audio walk.",
        markets: ["Brooklyn"], audience: "Venues", channels: ["email"], goals: ["Arrange a trial"],
      } });
      workspace.run("field", "attest", {
        url: "https://studio.example/study", observedOn: new Date(workspace.now()).toISOString().slice(0, 10),
        claim: "Venues can request a trial.", reviewer: "Lab owner", note: "Share claim with assistant",
      });
    }
    server = await startAssistantHttp(workspace, "field", { ...config, ...(shared ? { reviewId: shared.reviewId } : {}) });
    const exchange = client("assistant", server.origin, collect);
    const label = review ? "chatgpt/review/" : "chatgpt/research/";
    const discovery = await exchange(label + "resource", "GET", "/.well-known/oauth-protected-resource/mcp", 200);
    assert.deepEqual(discovery.value.scopes_supported, [scope]);
    const init = rpc(1, "initialize", { protocolVersion, clientInfo: { name: "offline-lab", version: "1" }, capabilities: {} });
    const json = { accept: "application/json, text/event-stream", "content-type": "application/json" };
    await exchange(label + "no-session", "POST", "/mcp", 401, json, init);
    const auth = { ...json, authorization: "Bearer " + issue(scope) };
    const { session } = await exchange(label + "initialize", "POST", "/mcp", 200, auth, init);
    assert.ok(session);
    const headers = { ...auth, "mcp-protocol-version": protocolVersion, "mcp-session-id": session };
    await exchange(label + "ready", "POST", "/mcp", 202, headers, { jsonrpc: "2.0", method: "notifications/initialized" });
    let id = 1;
    const post = async (action, method, params) =>
      (await exchange(label + action, "POST", "/mcp", 200, headers, rpc(++id, method, params))).value;
    const tool = (name, args = {}, action = name) => post(action, "tools/call", { name, arguments: args });
    const tools = (await post("tools", "tools/list", {})).result.tools.map(t => t.name);
    if (shared) {
      assert.deepEqual(tools, ["gtm_review_packet", "gtm_submit_review"]);
      assert.equal((await tool("deliver")).error.code, -32602);
      const { handle, packet } = data(await tool("gtm_review_packet"));
      assert.deepEqual(packet, shared.packet);
      const args = { handle, ...feedback };
      assert.equal(data(await tool("gtm_submit_review", args)).status, "awaiting-operator-review");
      assert.equal((await tool("gtm_submit_review", args, "repeat-review")).result.isError, true);
    } else {
      assert.deepEqual(tools, ["gtm_status", "gtm_claim", "gtm_report"]);
      assert.equal(data(await tool("gtm_status")).sharedEvidence, 1);
      const { claimId, deliverables } = data(await tool("gtm_claim", { taskId: "evidence" }));
      const args = { claimId, status: "ready", gaps: [], nextStep: "Review the pilot.",
        deliverables: deliverables.map(name => ({ name, content: "A pilot is possible.", sourceIds: ["s1"] })) };
      assert.equal(data(await tool("gtm_report", args)).status, "ready");
      assert.equal((await tool("gtm_report", args, "repeat-report")).result.isError, true);
    }
    await exchange(label + "end", "DELETE", "/mcp", 204, headers);
    await exchange(label + "closed", "POST", "/mcp", 404, headers, rpc(++id, "ping"));
    assert.equal(workspace.tables("field").actions.list().length, 0);
  } finally {
    await server?.close();
    workspace.close();
  }
}

async function signals(collect, sample) {
  const workspace = new Workspace(":memory:");
  const dir = mkdtempSync(join(tmpdir(), "qa-analytics-"));
  let server;
  try {
    const { product } = workspace.create(sample("product"));
    const { id, url } = product.brief;
    const origin = new URL(url).origin;
    const run = (action, args) => workspace.run(id, action, args);
    const analytics = input => analyticsCommand(workspace, id, input);
    const report = () => analytics({ operation: "report" }).totals;
    const message = sample("message");
    const issue = { operation: "issue", consent: true, campaign: message.campaign, evidence: "Fixture permission" };
    const web = analytics(issue);
    server = await startCollector(workspace, id, {});
    const send = client("analytics", server.origin, collect);
    const headers = { "user-agent": "AutoGTM fictional client" };
    const view = randomUUID();
    const hit = (label, event, status = 204, options = {}) =>
      send(label, "POST", new URL(web.endpoint).pathname + "/" + event + "/" + view, status,
        { ...headers, origin, "x-autogtm-consent": "1", ...options });
    await hit("no-consent", "page", 404, { "x-autogtm-consent": "0" });
    await hit("privacy", "page", 204, { "sec-gpc": "1" });
    assert.equal(report().rawHits, 0);
    await hit("view", "page");
    await hit("repeat-view", "page");
    await hit("cta", "cta");
    await hit("conversion", "conversion");
    const measured = report();
    assert.deepEqual([measured.pageViews, measured.duplicateHits, measured.ctaClicks, measured.conversionSignals, measured.confirmedConversions], [1, 1, 1, 1, 0]);
    analytics({ operation: "revoke", id: web.id });
    await hit("revoked", "conversion");
    assert.deepEqual(report(), measured);
    run("account", { ...sample("account"), linkFree: false, warmupDay: 10 });
    run("contact", sample("prospect"));
    const destination = origin + "/trial";
    const email = analytics({ ...issue, actionId: message.id, contactId: message.contactId, destination });
    run("draft", { ...message, tracking: email.tracking, body: destination + "\n" + message.body });
    const selection = { id: message.id, fingerprint: workspace.tables(id).actions.get(message.id).fingerprint };
    run("approve", { ...selection, reviewer: "Lab reviewer" });
    await draftMail(workspace, id, { ...selection, destination: "file", path: join(dir, "fixture.eml") });
    const mail = (scenario, event = "open.gif") =>
      send(scenario, "GET", new URL(email.endpoint).pathname + "/" + event, event === "click" ? 302 : 200, headers);
    await mail("before-delivery");
    assert.equal(report().opens, 0);
    run("reconcile", { id: message.id, outcome: "confirmed", evidence: "Synthetic Sent record", reviewer: "Lab reviewer" });
    await mail("open");
    await mail("click", "click");
    const prior = report();
    assert.deepEqual([prior.opens, prior.clicks, prior.confirmedConversions], [1, 1, 0]);
    run("stop", { contactId: message.contactId, reason: "Withdrew permission" });
    await mail("opt-out");
    assert.equal(report().rawHits, prior.rawHits);
  } finally {
    await server?.close();
    workspace.close();
    rmSync(dir, { force: true, recursive: true });
  }
}

export async function appTraffic(collect, sample) {
  await assistant(collect, false);
  await assistant(collect, true);
  await signals(collect, sample);
}
