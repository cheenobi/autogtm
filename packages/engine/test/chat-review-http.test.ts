// spec/engine/index.md, "Story: Coordinate parallel agents"
// spec/engine/index.md, "Story: Prepare a paced campaign from sourced agent work"
import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { Schema as S } from "effect";
import { expect, test } from "vitest";
import { startAssistantHttp } from "../src/assistant-http.ts";
import { Workspace } from "../src/engine.ts";
import { fingerprint } from "../src/ledger.ts";
import { feedback, setupReview } from "./chat-review-fixture.ts";

const protocolVersion = "2025-11-25";
const initialize = { jsonrpc: "2.0", id: 1, method: "initialize", params: {
  protocolVersion, clientInfo: { name: "review-test", version: "1" }, capabilities: {},
} };
const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
const uuid = S.String.check(S.isUUID(4));
const preview = S.decodeUnknownSync(S.Struct({ reviewId: uuid, digest: S.String, packet: S.JsonObject }));
const content = S.decodeUnknownSync(S.Struct({ result: S.Struct({
  content: S.NonEmptyArray(S.Struct({ type: S.Literal("text"), text: S.String })),
}) }));
const data = (frame: unknown): unknown => JSON.parse(content(frame).result.content[0].text);
const invalid = { error: { code: -32602 } };
const refused = { result: { isError: true } };
const empty = { result: { tools: [] } };
type Service = Awaited<ReturnType<typeof startAssistantHttp>>;

function signer() {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const config = {
    resource: "https://gtm.example/mcp", issuer: "https://identity.example/tenant", subject: "operator-1",
    clientId: "chatgpt-private", keyId: "review-key", publicKey: publicKey.export({ type: "spki", format: "pem" }).toString(),
  };
  function issue(scope: string) {
    const now = Math.floor(Date.now() / 1000);
    const payload = encode({ alg: "RS256", typ: "at+jwt", kid: config.keyId }) + "." + encode({
      iss: config.issuer, sub: config.subject, client_id: config.clientId, aud: config.resource, jti: randomUUID(),
      iat: now - 1, exp: now + 600, scope,
    });
    return payload + "." + sign("RSA-SHA256", Buffer.from(payload), privateKey).toString("base64url");
  }
  return { config, issue };
}

async function post(server: Service, token: string, frame: object, session?: string) {
  const response = await fetch(server.endpoint, {
    method: "POST", redirect: "error", body: JSON.stringify(frame), headers: {
      Accept: "application/json, text/event-stream", "Content-Type": "application/json", Authorization: "Bearer " + token,
      ...(session ? { "MCP-Session-Id": session, "MCP-Protocol-Version": protocolVersion } : {}),
    },
  });
  const raw = await response.text();
  const body: unknown = raw ? JSON.parse(raw) : undefined;
  return { status: response.status, headers: response.headers, body };
}

async function connect(server: Service, token: string) {
  const start = await post(server, token, initialize);
  expect(start.status).toBe(200);
  const session = start.headers.get("mcp-session-id");
  if (!session) throw new Error("Missing review session");
  expect((await post(server, token, { jsonrpc: "2.0", method: "notifications/initialized" }, session)).status).toBe(202);
  let id = 1;
  const request = async (method: string, params: object = {}) => {
    const response = await post(server, token, { jsonrpc: "2.0", id: ++id, method, params }, session);
    expect(response).toMatchObject({ status: 200, body: { id } });
    return response.body;
  };
  return { session, list: () => request("tools/list"),
    call: (name: string, args: object = {}) => request("tools/call", { name, arguments: args }) };
}

test("binds one review to the selected signing key, scope and session without granting research or drafts", async () => {
  const workspace = new Workspace(":memory:");
  const services: Service[] = [];
  try {
    const { run, selection } = setupReview(workspace);
    const { config, issue } = signer();
    const local = run("chat-review", { ...selection, via: config });
    const { reviewId, digest, packet } = preview(local);
    run("chat-review", { operation: "share", reviewId, digest, reviewer: "owner", confirmPublic: true });
    const product = "autogtm:field";
    const scope = product + ":review:" + fingerprint(reviewId);
    expect(local).toMatchObject({ scope, status: "private", via: "http" });
    expect(JSON.stringify(local)).not.toContain(config.subject);
    expect(JSON.stringify(local)).not.toContain("PUBLIC KEY");
    const server = await startAssistantHttp(workspace, "field", { ...config, reviewId });
    services.push(server);
    const normal = await startAssistantHttp(workspace, "field", config);
    services.push(normal);
    const rotated = signer();
    const drift = await startAssistantHttp(workspace, "field", { ...rotated.config, reviewId });
    services.push(drift);
    const before = workspace.store.verify();
    const discovery = await fetch(server.origin + "/.well-known/oauth-protected-resource/mcp", { redirect: "error" });
    expect(await discovery.json()).toMatchObject({ scopes_supported: [scope] });
    for (const other of [product, scope + " " + product, product + ":review:" + fingerprint(randomUUID())]) {
      const denied = await post(server, issue(other), initialize);
      expect(denied.status).toBe(403);
      expect(denied.headers.get("www-authenticate")).toContain("insufficient_scope");
    }
    const token = issue(scope);
    expect((await post(normal, token, initialize)).status).toBe(403);
    expect((await post(server, rotated.issue(scope), initialize)).status).toBe(401);
    await expect(startAssistantHttp(workspace, "field", { ...config, reviewId: "invalid" })).rejects.toThrow("Invalid assistant HTTP settings");
    const wrongKey = await connect(drift, rotated.issue(scope));
    expect(await wrongKey.list()).toMatchObject(empty);
    expect(await wrongKey.call("gtm_review_packet")).toMatchObject(refused);
    const research = await connect(normal, issue(product));
    expect(await research.list()).toMatchObject({ result: { tools: ["gtm_status", "gtm_claim", "gtm_report"].map(name => ({ name })) } });
    expect(await research.call("gtm_review_packet")).toMatchObject(invalid);
    const owner = await connect(server, token);
    const peer = await connect(server, token);
    const securitySchemes = [{ type: "oauth2", scopes: [scope] }];
    expect(await owner.list()).toMatchObject({ result: { tools: ["gtm_review_packet", "gtm_submit_review"].map(name => ({
      name, securitySchemes, _meta: { securitySchemes },
    })) } });
    for (const name of ["gtm_status", "gtm_campaigns", "approve", "deliver"]) {
      expect(await owner.call(name)).toMatchObject(invalid);
    }
    expect(await owner.call("gtm_claim", { taskId: "evidence" })).toMatchObject(invalid);
    expect(await owner.call("gtm_report", { claimId: randomUUID(), status: "blocked", deliverables: [],
      gaps: ["Missing sources."], nextStep: "Check evidence." })).toMatchObject(invalid);
    expect(await owner.call("gtm_prepare_drafts", { offerId: randomUUID() })).toMatchObject(invalid);
    expect(workspace.store.verify()).toEqual(before);
    const received = data(await owner.call("gtm_review_packet"));
    const { handle } = S.decodeUnknownSync(S.Struct({ handle: uuid }))(received);
    expect(received).toEqual({ handle, packet });
    expect(handle).not.toBe(reviewId);
    const args = { handle, ...feedback };
    const pending = workspace.store.verify();
    expect(await peer.list()).toMatchObject(empty);
    expect(await peer.call("gtm_review_packet")).toMatchObject(refused);
    expect(await peer.call("gtm_submit_review", args)).toMatchObject(refused);
    expect(await research.call("gtm_submit_review", args)).toMatchObject(invalid);
    const stolen = { jsonrpc: "2.0", id: 99, method: "tools/call", params: { name: "gtm_submit_review", arguments: args } };
    expect((await post(server, issue(scope), stolen, owner.session)).status).toBe(404);
    expect(workspace.store.verify()).toEqual(pending);
    expect(data(await owner.call("gtm_submit_review", args))).toEqual({ status: "awaiting-operator-review" });
    const submitted = workspace.store.verify();
    expect(submitted).not.toEqual(pending);
    expect(await owner.list()).toMatchObject(empty);
    expect(await owner.call("gtm_submit_review", args)).toMatchObject(refused);
    expect(workspace.store.verify()).toEqual(submitted);
    expect(workspace.tables("field").actions.list()).toEqual([]);
  } finally {
    await Promise.all(services.map(server => server.close()));
    workspace.close();
  }
});
