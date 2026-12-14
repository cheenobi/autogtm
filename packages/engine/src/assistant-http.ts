// spec/engine/index.md, "Story: Coordinate parallel agents"
// spec/engine/index.md, "Story: Prepare a paced campaign from sourced agent work"
import { createHash, createPublicKey, randomBytes, verify } from "node:crypto";
import { once } from "node:events";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { isIP } from "node:net";
import { Schema as S } from "effect";
import { assistantAllowed } from "../gen/engine.ts";
import { httpText as text, reviewIdentity, reviewScope, serverSettings } from "./assistant-settings.ts";
import { session } from "./assistant-tools.ts";
import type { Workspace } from "./engine.ts";
import { parse, requireThat } from "./ledger.ts";
import { id } from "./records.ts";

const revisions = ["2025-11-25", "2025-06-18", "2025-03-26"];
const metadata = "/.well-known/oauth-protected-resource";
const maxBody = 65536;
const headerSchema = S.Struct({ alg: S.Literal("RS256"), typ: S.Literals(["at+jwt", "application/at+jwt"]), kid: text });
const claimsSchema = S.Struct({
  iss: text, sub: text, client_id: text, aud: S.Union([text, S.NonEmptyArray(text)]), jti: text,
  iat: S.Int, exp: S.Int, nbf: S.optionalKey(S.Int), scope: S.optionalKey(S.String),
});
const record = S.Record(S.String, S.Unknown);
const requestSchema = S.Struct({
  jsonrpc: S.Literal("2.0"), method: S.NonEmptyString, id: S.optionalKey(S.Union([S.Int, id])),
  params: S.optionalKey(record),
});
const initializeSchema = S.Struct({
  protocolVersion: S.NonEmptyString, capabilities: record, _meta: S.optionalKey(record),
  clientInfo: S.Struct({
    name: S.NonEmptyString, version: S.NonEmptyString, title: S.optionalKey(S.String),
    description: S.optionalKey(S.String), websiteUrl: S.optionalKey(S.String), icons: S.optionalKey(S.Array(record)),
  }),
});
const listing = S.Struct({ tools: S.Array(S.Struct({ name: id, _meta: S.optionalKey(record) })) });
type Channel = {
  handle: ReturnType<typeof session>; revision: string; binding: string; expires: number; idle: number;
  remaining: number; used: Set<string | number>;
};

function publicUrl(value: string) {
  const url = new URL(value);
  const host = url.hostname;
  requireThat(url.protocol === "https:" && !url.port && !url.username && !url.password &&
    host.includes(".") && host.length <= 253 && !isIP(host) && !/\.(?:localhost|local|internal|home|onion|invalid|lan|arpa)$/u.test(host) &&
    host.split(".").every(part => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part)) &&
    (value === url.origin || value === url.origin + url.pathname) && /^\/[a-zA-Z0-9._~/-]*$/.test(url.pathname), "Invalid public URL");
  return url;
}

function configure(productId: string, input: unknown) {
  try {
    parse(id, productId);
    const config = parse(serverSettings, input);
    const resource = publicUrl(config.resource);
    publicUrl(config.issuer);
    const port = config.port ?? 0;
    requireThat(config.issuer !== config.resource && resource.pathname === "/mcp" &&
      (port === 0 || port >= 1024 && port <= 65535), "Invalid resource or port");
    const pem = config.publicKey.replaceAll("\r\n", "\n").trim();
    requireThat(pem.startsWith("-----BEGIN PUBLIC KEY-----\n") && pem.endsWith("\n-----END PUBLIC KEY-----"), "Expected SPKI");
    const key = createPublicKey(pem);
    const bits = key.asymmetricKeyDetails?.modulusLength ?? 0;
    requireThat(key.asymmetricKeyType === "rsa" && bits >= 2048 && bits <= 4096 && key.asymmetricKeyDetails?.publicExponent === 65537n &&
      key.export({ type: "spki", format: "pem" }).toString().trim() === pem, "Invalid signing key");
    const review = config.reviewId === undefined ? undefined : { reviewId: config.reviewId, identity: reviewIdentity(config) };
    const scope = review ? reviewScope(productId, review.reviewId) : "autogtm:" + productId;
    return { ...config, port, key, origin: resource.origin, scope, review };
  } catch {
    throw new Error("Invalid assistant HTTP settings");
  }
}

function decode(value: string) {
  const bytes = Buffer.from(value, "base64url");
  requireThat(bytes.toString("base64url") === value, "Invalid encoding");
  return bytes;
}

function document(bytes: Buffer): unknown {
  return JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes));
}

function authenticate(auth: string, config: ReturnType<typeof configure>) {
  try {
    const parts = auth.length <= 8192 && /^Bearer ([a-z0-9_-]+)\.([a-z0-9_-]+)\.([a-z0-9_-]+)$/i.exec(auth);
    if (!parts) return;
    const [, head, payload, signature] = parts;
    const header = parse(headerSchema, document(decode(head)));
    if (header.kid !== config.keyId || !verify("RSA-SHA256", Buffer.from(head + "." + payload), config.key, decode(signature))) return;
    const claims = document(decode(payload));
    if (!S.is(claimsSchema)(claims) || "cnf" in claims || "act" in claims) return;
    const now = Math.floor(Date.now() / 1000);
    const authenticated = claims.iss === config.issuer && claims.sub === config.subject;
    const client = claims.client_id === config.clientId;
    const audience = typeof claims.aud === "string" ? claims.aud === config.resource :
      claims.aud.length === 1 && claims.aud[0] === config.resource;
    const scoped = claims.scope === config.scope;
    const currentToken = claims.iat <= now && (claims.nbf ?? 0) <= now && claims.exp > now && claims.exp - claims.iat <= 900;
    if (!assistantAllowed(authenticated, client, audience, scoped, currentToken)) {
      if (authenticated && client && audience && currentToken && !scoped) return "insufficient_scope";
      return;
    }
    return { binding: createHash("sha256").update(auth.slice(7)).digest("hex"), expires: claims.exp * 1000 };
  } catch {
    return;
  }
}

function finish(res: ServerResponse, status: number, value?: unknown) {
  res.statusCode = status;
  if (value === undefined) res.end();
  else {
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(value));
  }
}

function accepts(header: string, target: string) {
  return header.toLowerCase().split(",").some(entry => {
    const [type, ...params] = entry.split(";").map(s => s.trim());
    return type === target && params.every(param => !/^q\s*=/.test(param) || /^q\s*=\s*(?:1(?:\.0{0,3})?|0\.\d{1,3})$/.test(param) &&
      Number(param.split("=")[1]) > 0);
  });
}

async function read(req: IncomingMessage, length: number) {
  const bytes = Buffer.alloc(length);
  let offset = 0;
  const chunks: AsyncIterable<unknown> = req;
  for await (const part of chunks) {
    requireThat(Buffer.isBuffer(part) && offset + part.length <= length, "Invalid body");
    offset += part.copy(bytes, offset);
  }
  requireThat(req.complete && offset === length, "Incomplete body");
  return document(bytes);
}

function dispatch(channel: Channel, rpc: typeof requestSchema.Type, res: ServerResponse, scope: string) {
  if (rpc.id !== undefined) {
    if (channel.used.has(rpc.id)) return finish(res, 400);
    channel.used.add(rpc.id);
  }
  const result = channel.handle(rpc);
  if (!result) return finish(res, 202);
  if (rpc.method !== "tools/list" || !("result" in result)) return finish(res, 200, result);
  const catalog = result.result;
  requireThat(S.is(listing)(catalog), "Invalid tool catalog");
  const securitySchemes = [{ type: "oauth2", scopes: [scope] }];
  const tools = catalog.tools.map(tool => ({
    ...tool, securitySchemes, _meta: { ...tool._meta, securitySchemes },
    ...(tool.name === "gtm_status" ? { annotations: { readOnlyHint: true, openWorldHint: false } } : {}),
  }));
  finish(res, 200, { ...result, result: { ...catalog, tools } });
}

export async function startAssistantHttp(workspace: Workspace, productId: string, settings: unknown) {
  const config = configure(productId, settings);
  workspace.tables(productId);
  const channels = new Map<string, Channel>();
  const discovery = {
    resource: config.resource, authorization_servers: [config.issuer],
    scopes_supported: [config.scope], bearer_methods_supported: ["header"],
  };
  const challenge = 'Bearer resource_metadata="' + config.origin + metadata + '/mcp", scope="' + config.scope + '"';
  let origin = "";
  let closed = false;
  function deny(res: ServerResponse, reason?: "invalid_token" | "insufficient_scope") {
    res.setHeader("WWW-Authenticate", challenge + (reason ? ', error="' + reason + '"' : ""));
    finish(res, reason === "insufficient_scope" ? 403 : 401);
  }
  async function route(req: IncomingMessage, res: ServerResponse) {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Connection", "close");
    const headers = req.headers;
    if ("origin" in headers && (req.headersDistinct.origin?.length !== 1 ||
      headers.origin !== config.origin && headers.origin !== "https://chatgpt.com")) return finish(res, 403);
    if (closed || req.socket.remoteAddress !== "127.0.0.1" || "http://" + headers.host !== origin ||
      Object.values(req.headersDistinct).some(values => values && values.length !== 1) ||
      ["cookie", "proxy-authorization", "transfer-encoding", "content-encoding", "trailer", "upgrade"].some(name => name in headers)) {
      return finish(res, 400);
    }
    const length = Number(headers["content-length"] ?? 0);
    if (req.method !== "POST" && length !== 0) return finish(res, 400);
    if (req.url === metadata || req.url === metadata + "/mcp") {
      if (req.method === "GET") return finish(res, 200, discovery);
      res.setHeader("Allow", "GET");
      return finish(res, 405);
    }
    if (req.url !== "/mcp") return finish(res, 404);
    const grant = authenticate(headers.authorization ?? "", config);
    if (!grant) return deny(res, headers.authorization === undefined ? undefined : "invalid_token");
    if (grant === "insufficient_scope") return deny(res, grant);
    const revision = headers["mcp-protocol-version"];
    if (revision !== undefined && (typeof revision !== "string" || !revisions.includes(revision))) return finish(res, 400);
    const sid = headers["mcp-session-id"];
    if (sid !== undefined && (typeof sid !== "string" || !/^[a-zA-Z0-9_-]{43}$/.test(sid))) return finish(res, 404);
    let rpc: typeof requestSchema.Type | undefined;
    if (req.method === "POST") {
      if (!accepts(headers.accept ?? "", "application/json") || !accepts(headers.accept ?? "", "text/event-stream")) return finish(res, 406);
      if (!/^application\/json(?:\s*;\s*charset=(?:utf-8|"utf-8"))?$/i.test(headers["content-type"] ?? "")) return finish(res, 415);
      if (!headers["content-length"]) return finish(res, 411);
      if (!Number.isSafeInteger(length) || length < 0 || length > maxBody) return finish(res, 413);
      try { rpc = parse(requestSchema, await read(req, length)); }
      catch { return finish(res, 400); }
    }
    const now = Date.now();
    if (closed || res.destroyed) return;
    for (const [key, channel] of channels) if (Math.min(channel.idle, channel.expires) <= now) channels.delete(key);
    if (grant.expires <= now) return deny(res, "invalid_token");
    const channel = sid === undefined ? undefined : channels.get(sid);
    if (sid !== undefined && channel?.binding !== grant.binding) return finish(res, 404);
    if (channel && revision !== undefined && revision !== channel.revision) return finish(res, 400);
    if (req.method === "DELETE") {
      if (!sid || !channel) return finish(res, 400);
      channels.delete(sid);
      return finish(res, 204);
    }
    if (!rpc) {
      res.setHeader("Allow", "POST, DELETE");
      return finish(res, 405);
    }
    if (rpc.method === "initialize") {
      if (sid !== undefined || rpc.id === undefined) return finish(res, 400);
      if (channels.size >= 32) return finish(res, 429);
      const setup = S.decodeUnknownOption(initializeSchema, { onExcessProperty: "error" })(rpc.params);
      if (setup._tag === "None") return finish(res, 400);
      const { clientInfo, protocolVersion } = setup.value;
      if (revision && protocolVersion !== revision) return finish(res, 400);
      const negotiated = revisions.includes(protocolVersion) ? protocolVersion : revisions[0];
      const handle = session(workspace, productId, config.review);
      const result = handle({ ...rpc, params: {
        protocolVersion: negotiated, capabilities: {}, clientInfo: { name: clientInfo.name, version: clientInfo.version },
      } });
      if (!result || !("result" in result)) return finish(res, 400);
      const key = randomBytes(32).toString("base64url");
      channels.set(key, {
        handle, revision: negotiated, ...grant, idle: now + 300000, remaining: 256, used: new Set([rpc.id]),
      });
      res.setHeader("MCP-Session-Id", key);
      return finish(res, 200, result);
    }
    if (!channel || !sid) return finish(res, 400);
    channel.idle = now + 300000;
    if (--channel.remaining === 0) channels.delete(sid);
    dispatch(channel, rpc, res, config.scope);
  }
  const server = createServer({
    requestTimeout: 10000, headersTimeout: 5000, connectionsCheckingInterval: 1000, maxHeaderSize: 16384, keepAliveTimeout: 1000,
  }, (req, res) => {
    void route(req, res).catch(() => {
      if (res.headersSent) res.destroy();
      else finish(res, 500);
    });
  });
  server.maxConnections = 32;
  server.maxRequestsPerSocket = 1;
  server.on("checkContinue", (_req, res) => finish(res, 417));
  server.listen(config.port, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  requireThat(address && typeof address !== "string", "No loopback address");
  origin = "http://127.0.0.1:" + String(address.port);
  const close = async () => {
    if (closed) return;
    closed = true;
    channels.clear();
    await new Promise<void>((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve());
      server.closeAllConnections();
    });
  };
  return { origin, endpoint: origin + "/mcp", close };
}
