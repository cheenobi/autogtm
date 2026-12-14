// spec/engine/index.md, "Story: Coordinate parallel agents"
// spec/engine/index.md, "Story: Prepare a paced campaign from sourced agent work"
import { createInterface } from "node:readline";
import { PassThrough } from "node:stream";
import { Schema as S } from "effect";
import { expect, test } from "vitest";
import { assistantTools, serveAssistant } from "../src/assistant-tools.ts";
import { Workspace } from "../src/engine.ts";

const brief = {
  id: "field", name: "Private Studio", url: "https://field.example/", description: "Ask owner@field.example for a trial.",
  markets: ["West"], audience: "Venues", channels: ["email"], goals: ["Arrange a trial"],
};
const setup = { protocolVersion: "2025-06-18", clientInfo: { name: "test", version: "1" }, capabilities: {} };
const refused = { result: { isError: true } };
const invalid = { error: { code: -32602 } };
const claim = { taskId: "evidence" };
const decode = S.decodeUnknownSync(S.Struct({ result: S.Struct({
  content: S.NonEmptyArray(S.Struct({ type: S.Literal("text"), text: S.String })),
}) }));
const assignment = S.decodeUnknownSync(S.Struct({ claimId: S.String, deliverables: S.Array(S.String) }));
const data = (response: unknown): unknown => JSON.parse(decode(response).result.content[0].text);

function connect(workspace: Workspace) {
  const input = new PassThrough();
  const output = new PassThrough();
  const lines = createInterface({ input: output });
  const replies = lines[Symbol.asyncIterator]();
  const serving = serveAssistant(workspace, brief.id, input, output);
  let id = 0;
  async function send(line: string): Promise<unknown> {
    input.write(line + "\n");
    const reply = await replies.next();
    if (reply.done) throw new Error("Missing reply");
    return JSON.parse(reply.value);
  }
  const notify = (method: string, params: object = {}) => input.write(JSON.stringify({ jsonrpc: "2.0", method, params }) + "\n");
  async function request(method: string, params: unknown = {}) {
    const response = await send(JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }));
    expect(response).toMatchObject({ jsonrpc: "2.0", id });
    return response;
  }
  return {
    input, notify, request, send,
    async start() {
      expect(await request("initialize", setup)).toMatchObject({ result: { protocolVersion: setup.protocolVersion, capabilities: { tools: {} } } });
      notify("notifications/initialized", { _meta: {} });
    },
    call: (name: string, args: object = {}) => request("tools/call", { name, arguments: args }),
    async close() {
      input.end();
      await serving;
      lines.close();
      output.end();
    },
  };
}

test("frames strict RPC, ignores notifications and lists only the local ChatGPT functions", async () => {
  const workspace = new Workspace(":memory:");
  workspace.create({ brief });
  const client = connect(workspace);
  try {
    const before = workspace.store.verify();
    expect(await client.send("{")).toMatchObject({ id: null, error: { code: -32700 } });
    expect(await client.send("[]")).toMatchObject({ id: null, error: { code: -32600 } });
    client.input.write(" ".repeat(65536));
    expect(await client.send("{}")).toMatchObject({ id: null, error: { code: -32700 } });
    expect(await client.send('{"jsonrpc":"2.0","id":null,"method":"tools/list"}')).toMatchObject({ error: { code: -32600 } });
    expect(await client.send('{"jsonrpc":"2.0","id":"sk-private","method":"ping"}')).toMatchObject({ id: null, error: { code: -32600 } });
    expect(await client.request("initialize", {})).toMatchObject(invalid);
    expect(await client.call("gtm_claim", claim)).toMatchObject({ error: { code: -32002 } });
    await client.start();
    client.notify("tools/call", { name: "gtm_claim", arguments: claim });
    client.notify("notifications/cancelled", { requestId: 1 });
    client.input.write('{"jsonrpc":"2.0","id":"split",');
    expect(await client.send('"method":"ping"}')).toEqual({ jsonrpc: "2.0", id: "split", result: {} });
    expect(assistantTools.map(tool => tool.name)).toEqual(["gtm_status", "gtm_claim", "gtm_report"]);
    expect(await client.request("tools/list")).toMatchObject({ result: {
      tools: assistantTools.map(({ name, description, parameters }) => ({ name, description, inputSchema: parameters })),
    } });
    expect(await client.request("initialize", setup)).toMatchObject({ error: { code: -32600 } });
    expect(await client.request("approve")).toMatchObject({ error: { code: -32601 } });
    for (const name of ["work", "research", "attest", "approve", "deliver", "account", "contacts", "draft", "credits"]) {
      expect(await client.call(name)).toMatchObject(invalid);
    }
    expect(await client.call("gtm_status", { productId: "other" })).toMatchObject(invalid);
    for (const extra of [{ taskId: "accounts" }, { agent: "operator" }, { file: "/etc/file" }, { url: brief.url },
      { command: "approve" }, { productId: "other" }, { token: "private" }, { ["__proto__"]: {} }]) {
      expect(await client.call("gtm_claim", { ...claim, ...extra })).toMatchObject(invalid);
    }
    expect(workspace.store.verify()).toEqual(before);
  } finally {
    await client.close();
    workspace.close();
  }
});

test("keeps evidence and leases local and resolves only consented citations on the owning stream", async () => {
  const workspace = new Workspace(":memory:");
  workspace.create({ brief });
  workspace.create({ brief: { ...brief, id: "other" } });
  const source = { url: "https://field.example/study", observedOn: "2025-01-01", claim: "Venues can request a trial." };
  const entry = { ...source, reviewer: "Private Reviewer", note: "Share claim with assistant" };
  workspace.run(brief.id, "attest", entry);
  workspace.run(brief.id, "attest", { ...entry, claim: "Internal only", note: "Do not share" });
  for (const claim of ["Email me@field.example", "Call 555 867 5309", "Bearer confidential", "Visit https://field.example"]) {
    workspace.run(brief.id, "attest", { ...entry, claim });
  }
  workspace.run("other", "attest", { ...entry, claim: "Other product" });
  workspace.run(brief.id, "contact", {
    id: "buyer", name: "Private Buyer", company: "Hall", segment: "Venue", role: "buyer", profiles: { email: "buyer@hall.example" },
    sources: [brief.url], timeZone: "UTC", basis: "research", minor: false, banned: false,
    fit: { audience: true, market: true, stage: true, size: true },
  });
  const client = connect(workspace);
  const peer = connect(workspace);
  try {
    await client.start();
    await peer.start();
    const tables = workspace.tables(brief.id);
    const summary = data(await client.call("gtm_status"));
    expect(summary).toMatchObject({ simulated: true, paused: false, sharedEvidence: 1 });
    expect(JSON.stringify(summary)).not.toMatch(/Private|@|Reviewer|Buyer|https|trial|token|prompt/);
    expect(await client.call("gtm_claim", { taskId: "market" })).toMatchObject(refused);
    const response = data(await client.call("gtm_claim", claim));
    const { claimId, deliverables } = assignment(response);
    const row = tables.tasks.get("evidence");
    expect(response).toEqual({
      claimId, taskId: "evidence", expires: row.expires, title: "Establish a defensible product brief",
      deliverables: ["product-facts", "assumptions"], evidence: [{ id: "s1", observedOn: source.observedOn, claim: source.claim }],
    });
    expect(claimId).not.toBe(row.token);
    const ready = {
      claimId, status: "ready", gaps: [], nextStep: "Review the pilot.",
      deliverables: deliverables.map(name => ({ name, content: "A pilot is possible.", sourceIds: ["s1"] })),
    };
    const before = workspace.store.verify();
    expect(await peer.call("gtm_report", ready)).toMatchObject(refused);
    expect(await peer.call("gtm_claim", claim)).toMatchObject(refused);
    expect(await client.call("gtm_report", { ...ready, sources: [source] })).toMatchObject(invalid);
    expect(await client.call("gtm_report", { ...ready, token: row.token })).toMatchObject(invalid);
    for (const content of ["sk-live-example", "private@field.example", "/tmp/input", "run $(command)", source.url]) {
      const result = await client.call("gtm_report", { ...ready, deliverables: [{ ...ready.deliverables[0], content }] });
      expect(result).toMatchObject(invalid);
      expect(JSON.stringify(result)).not.toContain(content);
    }
    expect(await client.call("gtm_report", { ...ready, deliverables: [{ ...ready.deliverables[0], sourceIds: ["s2"] }] })).toMatchObject(refused);
    expect(workspace.store.verify()).toEqual(before);
    expect(data(await client.call("gtm_report", ready))).toEqual({ taskId: "evidence", status: "ready" });
    expect(tables.tasks.get("evidence")).toMatchObject({ status: "ready", report: { sources: [{ id: "s1", ...source }] } });
    expect(await client.call("gtm_report", ready)).toMatchObject(refused);
    const market = assignment(data(await client.call("gtm_claim", { taskId: "market" })));
    workspace.run(brief.id, "attest", { ...entry, note: "Withdraw sharing" });
    const withdrawn = {
      ...ready, claimId: market.claimId, deliverables: market.deliverables.map(name => ({ name, content: "Focus on venues.", sourceIds: ["s1"] })),
    };
    expect(await client.call("gtm_report", withdrawn)).toMatchObject(refused);
    expect(tables.tasks.get("market").status).toBe("leased");
    expect(data(await peer.call("gtm_status"))).toMatchObject({ sharedEvidence: 0 });
    expect(workspace.tables("other").tasks.list()).toEqual([]);
    expect(tables.actions.list()).toEqual([]);
  } finally {
    await client.close();
    await peer.close();
    workspace.close();
  }
});

test("withholds the brief by default and rejects expired or replaced claims and locked work", async () => {
  const workspace = new Workspace(":memory:");
  workspace.create({ brief });
  const client = connect(workspace);
  try {
    await client.start();
    const first = data(await client.call("gtm_claim", claim));
    expect(first).toMatchObject({ evidence: [] });
    const blocked = { claimId: assignment(first).claimId, status: "blocked", deliverables: [], gaps: ["Missing evidence."], nextStep: "Ask for evidence." };
    workspace.run(brief.id, "advance", { milliseconds: 1800001 });
    expect(await client.call("gtm_report", blocked)).toMatchObject(refused);
    const current = assignment(data(await client.call("gtm_claim", claim)));
    expect(await client.call("gtm_report", blocked)).toMatchObject(refused);
    expect(data(await client.call("gtm_report", { ...blocked, claimId: current.claimId }))).toEqual({ taskId: "evidence", status: "blocked" });
    workspace.run(brief.id, "lockdown", { reason: "Stop work", reviewer: "Local owner" });
    expect(data(await client.call("gtm_status"))).toMatchObject({ paused: true });
    expect(await client.call("gtm_claim", claim)).toMatchObject(refused);
    expect(workspace.tables(brief.id).tasks.get("evidence")).toMatchObject({ status: "blocked", report: { gaps: blocked.gaps } });
  } finally {
    await client.close();
    workspace.close();
  }
});
