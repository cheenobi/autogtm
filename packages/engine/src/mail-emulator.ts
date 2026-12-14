// spec/engine/index.md, "Story: Review one exact action before release"
// spec/engine/index.md, "Story: Attribute responses and honor opt-outs"
import { once } from "node:events";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { type Duplex, duplexPair } from "node:stream";
import { Schema as S } from "effect";

type Message = {
  id: string;
  threadId: string;
  labelIds: string[];
  payload: {
    headers: { name: string; value: string }[];
    mimeType: string;
    body?: { data?: string };
    parts?: unknown[];
  };
};
type MailEmulator = {
  origin: string;
  close: () => Promise<void>;
  calls: string[];
  drafts: { id: string; message: { id: string; threadId: string; raw: string } }[];
  messages: Message[];
  fault?: "refused" | "auth" | "redirect" | "lost" | "malformed";
};

const base = "/gmail/v1/users/me/";
export const demoSender = "studio@field-notes.example";
const connections = new WeakMap<object, () => Duplex>();

export function emulatorConnection(transport: object): (() => Duplex) | undefined {
  return connections.get(transport);
}

const decodeDraft = S.decodeUnknownSync(S.Struct({
  message: S.Struct({ raw: S.NonEmptyString, threadId: S.optionalKey(S.NonEmptyString) }),
}), { onExcessProperty: "error" });

function json(res: ServerResponse, data: object, code = 200) {
  res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(data));
}

async function readDraft(req: IncomingMessage) {
  const length = Number(req.headers["content-length"]);
  if (!Number.isSafeInteger(length) || length < 1 || length > 256 * 1024 ||
    req.headers["content-type"]?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new Error("Invalid draft request");
  }
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of req) {
    if (!Buffer.isBuffer(part) || size + part.length > length) throw new Error("Invalid draft size");
    size += part.length;
    parts.push(part);
  }
  if (size !== length) throw new Error("Incomplete draft");
  const { message } = decodeDraft(JSON.parse(Buffer.concat(parts).toString("utf8")));
  const bytes = Buffer.from(message.raw, "base64url");
  const mime = bytes.toString("utf8");
  const end = mime.indexOf("\r\n\r\n");
  const headers = mime.slice(0, end);
  if (bytes.toString("base64url") !== message.raw || end < 1 || !mime.slice(end + 4).trim() ||
    !/^To:[ \t]*\S/im.test(headers) || !/^Subject:[ \t]*\S/im.test(headers)) {
    throw new Error("Invalid draft MIME");
  }
  return message;
}

async function createDraft(state: MailEmulator, req: IncomingMessage, res: ServerResponse) {
  const { raw, threadId } = await readDraft(req);
  if (state.drafts.length >= 100) return json(res, {}, 429);
  const { fault } = state;
  delete state.fault;
  if (fault === "refused") return json(res, {}, 400);
  if (fault === "auth") return json(res, {}, 403);
  if (fault === "redirect") {
    res.writeHead(307, { location: state.origin + "/redirect" });
    res.end();
    return;
  }
  const sequence = 100001 + state.drafts.length;
  const id = "r-" + sequence;
  const messageId = sequence.toString(16).padStart(16, "0");
  const message = { id: messageId, threadId: threadId ?? messageId };
  state.drafts.push({ id, message: { ...message, raw } });
  if (fault === "lost") {
    res.destroy();
    return;
  }
  json(res, fault === "malformed" ? {} : { id, message: { ...message, labelIds: ["DRAFT"] } });
}

async function handle(state: MailEmulator, sender: string, req: IncomingMessage, res: ServerResponse) {
  if (req.headersDistinct.host?.length !== 1 || "http://" + req.headers.host !== state.origin ||
    "origin" in req.headers || req.headers.cookie || req.headers["transfer-encoding"] || !req.url?.startsWith("/")) {
    return json(res, {}, 400);
  }
  const url = new URL(req.url, state.origin);
  if (url.origin !== state.origin || req.url !== url.pathname + url.search) return json(res, {}, 400);
  if (req.method === "GET" && req.url === "/health") return json(res, { service: "mail" });
  const { pathname, searchParams } = url;
  if (req.headersDistinct.authorization?.length !== 1 || req.headers.authorization !== "Bearer rehearsal-gmail") return json(res, {}, 401);
  if (state.calls.length >= 1024) state.calls.shift();
  state.calls.push(req.method + " " + pathname);
  if (req.method === "POST" && req.url === base + "drafts") return createDraft(state, req, res);
  if (req.method !== "GET") return json(res, {}, 404);
  if (pathname === base + "profile") return json(res, { emailAddress: sender });
  const id = pathname.split("/").at(-1);
  const format = searchParams.get("format");
  if (id && pathname === base + "threads/" + id && format === "metadata") {
    const messages = state.messages.filter(item => item.threadId === id)
      .map(({ id, threadId, labelIds, payload }) => ({ id, threadId, labelIds, payload: { headers: payload.headers } }));
    if (messages.length) return json(res, { id, messages });
  }
  if (id && pathname === base + "messages/" + id && format === "full") {
    const message = state.messages.find(item => item.id === id);
    if (message) return json(res, message);
  }
  json(res, {}, 404);
}

export async function startMailEmulator(sender = demoSender, port = 0): Promise<MailEmulator> {
  if (port !== 0 && (!Number.isSafeInteger(port) || port < 1024 || port > 65535)) throw new Error("Invalid mail emulator port");
  const server = createServer({ requestTimeout: 10000, headersTimeout: 5000 }, (req, res) => {
    void handle(state, sender, req, res).catch(() => json(res, {}, 400));
  });
  const close = () => new Promise<void>((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
    server.closeAllConnections();
  });
  const state: MailEmulator = { origin: "", close, calls: [], drafts: [], messages: [] };
  try {
    server.listen(port, "127.0.0.1");
    await once(server, "listening");
  } catch (error) {
    if (port !== 0 || !(error instanceof Error && "code" in error && error.code === "EPERM")) throw error;
    const sessions = new Set<Duplex>();
    state.origin = "http://127.0.0.1:0";
    connections.set(state, () => {
      if (!connections.has(state)) throw new Error("Closed mail rehearsal");
      const [client, service] = duplexPair();
      sessions.add(service);
      service.once("close", () => {
        sessions.delete(service);
        client.destroy();
      });
      client.once("close", () => service.destroy());
      server.emit("connection", service);
      return client;
    });
    state.close = () => {
      connections.delete(state);
      for (const session of sessions) session.destroy();
      return Promise.resolve();
    };
    return state;
  }
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing rehearsal address");
  state.origin = "http://127.0.0.1:" + address.port;
  return state;
}
