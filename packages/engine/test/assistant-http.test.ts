// spec/engine/index.md, "Story: Coordinate parallel agents"
// spec/engine/index.md, "Story: Prepare a paced campaign from sourced agent work"
import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { request, type IncomingMessage, type OutgoingHttpHeaders } from "node:http";
import { Schema as S } from "effect";
import { expect, test } from "vitest";
import { startAssistantHttp } from "../src/assistant-http.ts";
import { assistantTools } from "../src/assistant-tools.ts";
import { Workspace } from "../src/engine.ts";

const brief = {
  id: "field", name: "Private Studio", url: "https://field.example/", description: "Ask owner@field.example for a trial.",
  markets: ["West"], audience: "Venues", channels: ["email"], goals: ["Arrange a trial"],
};
const provider = {
  resource: "https://gtm.example/mcp", issuer: "https://identity.example/tenant", subject: "operator-1",
  clientId: "chatgpt-private", keyId: "test-public-key",
};
const scope = "autogtm:field";
const revision = "2025-11-25";
const discovery = "/.well-known/oauth-protected-resource";
const challenge = 'Bearer resource_metadata="https://gtm.example' + discovery + '/mcp", scope="' + scope + '"';
const rpc = (id: number, method: string, params: object = {}) => ({ jsonrpc: "2.0", id, method, params });
const initialize = (protocolVersion = revision) => rpc(1, "initialize", {
  protocolVersion, clientInfo: { name: "local-rehearsal", version: "1" }, capabilities: {},
});
const ready = { jsonrpc: "2.0", method: "notifications/initialized" };
const tool = (id: number, name: string, args: object = {}) => rpc(id, "tools/call", { name, arguments: args });
const content = S.decodeUnknownSync(S.Struct({ result: S.Struct({
  content: S.NonEmptyArray(S.Struct({ type: S.Literal("text"), text: S.String })),
}) }));
const assignment = S.decodeUnknownSync(S.Struct({ claimId: S.String, deliverables: S.Array(S.String) }));
const data = (frame: unknown): unknown => JSON.parse(content(frame).result.content[0].text);
const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

function fixture() {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const config = { ...provider, publicKey: publicKey.export({ type: "spki", format: "pem" }).toString() };
  const workspace = new Workspace(":memory:");
  workspace.create({ brief });
  function issue(claims: object = {}, header: object = {}) {
    const now = Math.floor(Date.now() / 1000);
    const payload = encode({ alg: "RS256", typ: "at+jwt", kid: provider.keyId, ...header }) + "." + encode({
      iss: provider.issuer, sub: provider.subject, client_id: provider.clientId, aud: provider.resource, jti: randomUUID(),
      iat: now - 1, exp: now + 600, scope, ...claims,
    });
    return payload + "." + sign("RSA-SHA256", Buffer.from(payload), privateKey).toString("base64url");
  }
  return { workspace, config, issue };
}

type Service = Awaited<ReturnType<typeof startAssistantHttp>>;
type Options = { headers?: OutgoingHttpHeaders; path?: string; method?: string };
async function exchange(server: Service, token?: string, frame?: unknown, options: Options = {}) {
  const body = frame === undefined ? "" : typeof frame === "string" ? frame : JSON.stringify(frame);
  const headers = {
    Accept: "application/json, text/event-stream", "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body),
    ...(token === undefined ? {} : { Authorization: "Bearer " + token }), ...options.headers,
  };
  const response = await new Promise<IncomingMessage>((resolve, reject) => {
    request(server.origin + (options.path ?? "/mcp"), { agent: false, method: options.method ?? "POST", headers }, resolve)
      .on("error", reject).end(body);
  });
  let raw = "";
  const chunks: AsyncIterable<unknown> = response.setEncoding("utf8");
  for await (const chunk of chunks) {
    if (typeof chunk !== "string") throw new Error("Invalid response");
    raw += chunk;
  }
  const value: unknown = raw ? JSON.parse(raw) : undefined;
  return { status: response.statusCode, headers: response.headers, body: value };
}

async function connect(server: Service, token: string, version = revision) {
  const result = await exchange(server, token, initialize(version), { headers: { Origin: "https://chatgpt.com" } });
  expect(result).toMatchObject({ status: 200, body: { id: 1, result: { protocolVersion: version, capabilities: { tools: {} } } } });
  const id = result.headers["mcp-session-id"];
  if (typeof id !== "string") throw new Error("Session ID required");
  expect(id).toMatch(/^[a-zA-Z0-9_-]{43}$/);
  const headers = { "MCP-Session-Id": id, "MCP-Protocol-Version": version };
  const send = (value: unknown) => exchange(server, token, value, { headers });
  expect(await send(ready)).toMatchObject({ status: 202, body: undefined });
  return { headers, send };
}

test("publishes one protected resource and rejects invalid pins, authorities and tokens before accessing the tools", async () => {
  const { workspace, config, issue } = fixture();
  const server = await startAssistantHttp(workspace, brief.id, config);
  try {
    expect(server.origin).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    expect(server.endpoint).toBe(server.origin + "/mcp");
    for (const bad of [
      { resource: "http://gtm.example/mcp" }, { resource: "https://gtm.example/mcp?token=value" }, { resource: "https://gtm.example/" },
      { issuer: "https://identity@issuer.example/" }, { issuer: "https://127.0.0.1" }, { port: -1 }, { host: "0.0.0.0" },
      { publicKey: "private" }, { publicKey: config.publicKey + config.publicKey }, { sharedSecret: "static" },
    ]) await expect(startAssistantHttp(workspace, brief.id, { ...config, ...bad })).rejects.toThrow("Invalid assistant HTTP settings");
    const before = workspace.store.verify();
    for (const path of [discovery, discovery + "/mcp"]) {
      const response = await exchange(server, undefined, undefined, { method: "GET", path });
      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        resource: provider.resource, authorization_servers: [provider.issuer], scopes_supported: [scope], bearer_methods_supported: ["header"],
      });
    }
    expect(await exchange(server, undefined, initialize())).toMatchObject({
      status: 401, headers: { "www-authenticate": challenge, "cache-control": "no-store" }, body: undefined,
    });
    const token = issue();
    const now = Math.floor(Date.now() / 1000);
    const invalid = [
      "static", token + "A", issue({}, { alg: "none" }), issue({}, { alg: "HS256" }), issue({}, { typ: "JWT" }),
      issue({}, { kid: "other-key" }), issue({}, { jku: "https://untrusted.example" }),
      issue({ sub: "other" }), issue({ client_id: "unknown" }), issue({ iss: provider.issuer + "/" }),
      issue({ aud: "https://other.example/mcp" }), issue({ aud: [provider.resource, "https://other.example/mcp"] }),
      issue({ exp: now - 1, iat: now - 400 }), issue({ nbf: now + 60 }), issue({ iat: now + 60 }),
      issue({ exp: now + 1800 }), issue({ jti: undefined }), issue({ cnf: { jkt: "proof" } }), issue({ act: { sub: provider.subject } }),
    ];
    for (const value of invalid) {
      expect(await exchange(server, value, initialize())).toMatchObject({
        status: 401, headers: { "www-authenticate": challenge + ', error="invalid_token"' }, body: undefined,
      });
    }
    for (const scope of [undefined, "autogtm:other", "autogtm:field autogtm:other"]) {
      expect(await exchange(server, issue({ scope }), initialize())).toMatchObject({
        status: 403, headers: { "www-authenticate": challenge + ', error="insufficient_scope"' }, body: undefined,
      });
    }
    expect((await exchange(server, token, initialize(), { path: "/mcp?access_token=forbidden" })).status).toBe(404);
    for (const Origin of ["null", "https://chatgpt.com.attacker.example", "http://gtm.example", "https://gtm.example:8443"]) {
      expect((await exchange(server, token, initialize(), { headers: { Origin } })).status).toBe(403);
      expect((await exchange(server, undefined, undefined, { method: "GET", path: discovery, headers: { Origin } })).status).toBe(403);
    }
    expect((await exchange(server, token, initialize(), { headers: { Host: "gtm.example" } })).status).toBe(400);
    expect((await exchange(server, token, initialize(), { headers: { Cookie: "id=ignored" } })).status).toBe(400);
    expect((await exchange(server, token, initialize(), { headers: { Origin: "https://gtm.example" } })).status).toBe(200);
    expect(workspace.store.verify()).toEqual(before);
  } finally {
    await server.close();
    workspace.close();
  }
});

test("isolates a real research lease to its product, session and signed token through the complete HTTP journey", async () => {
  const { workspace, config, issue } = fixture();
  workspace.create({ brief: { ...brief, id: "other" } });
  const entry = {
    url: "https://field.example/study", observedOn: "2025-01-01", claim: "Venues can request a trial.",
    reviewer: "Private Reviewer", note: "Share claim with assistant",
  };
  workspace.run(brief.id, "attest", entry);
  workspace.run("other", "attest", { ...entry, claim: "Other product" });
  const token = issue({ aud: [provider.resource] }, { typ: "application/at+jwt" });
  const server = await startAssistantHttp(workspace, brief.id, config);
  try {
    const client = await connect(server, token);
    const peer = await connect(server, token, "2025-06-18");
    expect(client.headers["MCP-Session-Id"]).not.toBe(peer.headers["MCP-Session-Id"]);
    expect((await exchange(server, undefined, rpc(2, "tools/list"), { headers: client.headers })).status).toBe(401);
    expect((await exchange(server, issue(), rpc(2, "tools/list"), { headers: client.headers })).status).toBe(404);
    expect((await exchange(server, token, rpc(2, "tools/list"))).status).toBe(400);
    expect((await client.send(initialize())).status).toBe(400);
    const listed = await client.send(rpc(2, "tools/list"));
    const securitySchemes = [{ type: "oauth2", scopes: [scope] }];
    expect(listed.body).toMatchObject({ result: { tools: assistantTools.map(({ name, parameters }) => ({
      name, inputSchema: parameters, securitySchemes, _meta: { securitySchemes },
    })) } });
    expect((await client.send(rpc(2, "tools/list"))).status).toBe(400);
    expect(data((await client.send(tool(3, "gtm_status"))).body)).toMatchObject({ simulated: true, sharedEvidence: 1 });
    expect((await client.send(tool(4, "approve"))).body).toMatchObject({ error: { code: -32602 } });
    expect((await client.send(tool(5, "gtm_status", { productId: "other" }))).body).toMatchObject({ error: { code: -32602 } });
    const before = workspace.store.verify();
    expect((await client.send({ jsonrpc: "2.0", method: "tools/call", params: { name: "gtm_claim", arguments: { taskId: "evidence" } } })).status).toBe(202);
    expect(workspace.store.verify()).toEqual(before);
    const claim = data((await client.send(tool(6, "gtm_claim", { taskId: "evidence" }))).body);
    const { claimId, deliverables } = assignment(claim);
    const row = workspace.tables(brief.id).tasks.get("evidence");
    expect(claim).toMatchObject({ taskId: "evidence", evidence: [{ id: "s1", claim: entry.claim }] });
    const wire = JSON.stringify(claim);
    expect(wire).not.toMatch(/Private|Other product|https|@|token/);
    expect(wire).not.toContain(row.token);
    expect(wire).not.toContain(token);
    const report = {
      claimId, status: "ready", gaps: [], nextStep: "Review the pilot.",
      deliverables: deliverables.map(name => ({ name, content: "A pilot is possible.", sourceIds: ["s1"] })),
    };
    const pending = workspace.store.verify();
    expect((await peer.send(tool(2, "gtm_report", report))).body).toMatchObject({ result: { isError: true } });
    expect((await exchange(server, issue(), tool(7, "gtm_report", report), { headers: client.headers })).status).toBe(404);
    expect(workspace.store.verify()).toEqual(pending);
    expect(data((await client.send(tool(7, "gtm_report", report))).body)).toEqual({ taskId: "evidence", status: "ready" });
    expect(workspace.tables(brief.id).tasks.get("evidence").status).toBe("ready");
    expect(workspace.tables("other").tasks.list()).toEqual([]);
    expect(workspace.tables(brief.id).actions.list()).toEqual([]);
    expect((await client.send(tool(8, "gtm_report", report))).body).toMatchObject({ result: { isError: true } });
    expect((await exchange(server, token, undefined, { method: "DELETE", headers: client.headers })).status).toBe(204);
    expect((await client.send(rpc(9, "ping"))).status).toBe(404);
    expect((await peer.send(rpc(3, "ping"))).status).toBe(200);
  } finally {
    await server.close();
    workspace.close();
  }
});

test("bounds framing and session allocation and never processes a malformed request as a tool call", async () => {
  const { workspace, config, issue } = fixture();
  const server = await startAssistantHttp(workspace, brief.id, config);
  const token = issue();
  try {
    const before = workspace.store.verify();
    expect(await exchange(server, token, undefined, { method: "GET" })).toMatchObject({ status: 405, headers: { allow: "POST, DELETE" } });
    const legacy = await connect(server, token, "2025-03-26");
    const frame = tool(2, "gtm_claim", { taskId: "evidence" });
    const post = (headers: OutgoingHttpHeaders) => exchange(server, token, frame, { headers: { ...legacy.headers, ...headers } });
    expect((await post({ Accept: "application/json" })).status).toBe(406);
    expect((await post({ Accept: "application/json;q=0, text/event-stream" })).status).toBe(406);
    expect((await post({ "Content-Type": "text/plain" })).status).toBe(415);
    expect((await post({ "MCP-Protocol-Version": revision })).status).toBe(400);
    expect((await post({ "MCP-Protocol-Version": "2026-07-28" })).status).toBe(400);
    expect((await legacy.send(" ".repeat(65537))).status).toBe(413);
    for (const invalid of ["{", [frame], { ...frame, id: null }, { ...frame, jsonrpc: "1.0" }]) {
      expect((await legacy.send(invalid)).status).toBe(400);
    }
    for (let n = 1; n < 32; n++) expect((await exchange(server, token, initialize())).status).toBe(200);
    expect((await exchange(server, token, initialize())).status).toBe(429);
    expect((await exchange(server, token, undefined, { method: "DELETE", headers: legacy.headers })).status).toBe(204);
    expect((await exchange(server, token, initialize())).status).toBe(200);
    expect(workspace.store.verify()).toEqual(before);
  } finally {
    await server.close();
    workspace.close();
  }
});
