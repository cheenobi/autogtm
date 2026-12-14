// spec/engine/index.md, "Story: Review one exact action before release"
// spec/engine/index.md, "Story: Attribute responses and honor opt-outs"
import { request as http, type IncomingMessage } from "node:http";
import { request as https } from "node:https";
import { Schema as S } from "effect";
import { requireThat } from "./ledger.ts";
import { emulatorConnection } from "./mail-emulator.ts";
import { checkedDraft, mailbox, providerId, reviewed, threadSchema, type MailDraft, type MailThread } from "./mail-mime.ts";
import { boundMessages, fullMessage, inboxThread, readReply } from "./mail-replies.ts";
import type { Action, replyInput } from "./records.ts";

export { startMailEmulator } from "./mail-emulator.ts";
export { saveMailDraft } from "./mail-mime.ts";
export type { MailDraft, MailThread } from "./mail-mime.ts";

export type MailTransport = "gmail" | { origin: string };
export type GmailDraft = MailThread & { draftId: string; draftMessageId: string };
export type MailReply = typeof replyInput.Type;

export class MailError extends Error {
  readonly state: "takeover" | "rejected" | "uncertain";
  constructor(state: MailError["state"], message: string) {
    super(message);
    this.state = state;
  }
}

const profile = S.Struct({ emailAddress: S.NonEmptyString });
const draftResponse = S.Struct({
  id: providerId, message: S.Struct({ id: providerId, threadId: providerId, labelIds: S.Array(S.String) }),
});

function endpoint(transport: MailTransport) {
  if (transport === "gmail") return { origin: "https://gmail.googleapis.com" };
  const origin = transport?.origin;
  const createConnection = emulatorConnection(transport);
  const url = typeof origin === "string" ? URL.parse(origin) : null;
  requireThat(url && url.origin === origin && url.protocol === "http:" && url.hostname === "127.0.0.1" &&
    (createConnection ? url.port === "0" : Number(url.port) >= 1024), "Expected a Gmail loopback origin with an explicit port");
  return { origin: url.origin, createConnection };
}

async function json<T>(response: IncomingMessage, schema: S.Decoder<T>) {
  const code = response.statusCode ?? 0;
  if (code === 401 || code === 403) throw new MailError("takeover", "Verify Gmail access and permissions");
  if ([400, 404, 405, 413, 415, 422, 429].includes(code)) throw new MailError("rejected", "Gmail refused the request (HTTP " + String(code) + ")");
  requireThat(code === 200 && /^application\/json(?:\s*;|$)/i.test(response.headers["content-type"] ?? ""), "Expected Gmail JSON");
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of response) {
    requireThat(Buffer.isBuffer(chunk) && (size += chunk.length) <= 2_097_152, "Invalid Gmail response size");
    chunks.push(chunk);
  }
  requireThat(response.complete, "Incomplete Gmail response");
  const data: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)));
  requireThat(data && typeof data === "object" && !("error" in data) && !("errors" in data), "Gmail returned an error");
  return S.decodeUnknownSync(schema)(data);
}

async function verified(sender: string, transport: MailTransport) {
  const { origin, createConnection } = endpoint(transport);
  const base = origin + "/gmail/v1/users/me/";
  requireThat(mailbox(sender), "Expected a single Gmail sender");
  const live = transport === "gmail";
  const token = live ? process.env.AUTOGTM_GMAIL_TOKEN : "rehearsal-gmail";
  if (!token || token.length > 8192 || !/^[A-Za-z0-9._~+/-]+=*$/.test(token)) {
    throw new MailError("takeover", "Configure a valid AUTOGTM_GMAIL_TOKEN access token");
  }
  const signal = AbortSignal.timeout(live ? 30_000 : 5000);
  async function request<T>(schema: S.Decoder<T>, resource: string | { raw: string; threadId?: string }) {
    const body = typeof resource === "string" ? undefined : JSON.stringify({ message: resource });
    try {
      const response = await new Promise<IncomingMessage>((resolve, reject) => {
        const options = { method: body ? "POST" : "GET", signal, rejectUnauthorized: true,
          ...(createConnection ? { createConnection } : { agent: false }) };
        const url = base + (typeof resource === "string" ? resource : "drafts");
        const req = live ? https(url, options, resolve) : http(url, options, resolve);
        req.once("error", reject);
        if (createConnection) req.setHeader("Host", "127.0.0.1:0");
        req.setHeader("Authorization", "Bearer " + token);
        req.setHeader("Accept", "application/json");
        req.setHeader("Cache-Control", "no-store");
        if (body) {
          req.setHeader("Content-Type", "application/json");
          req.setHeader("Content-Length", Buffer.byteLength(body));
        }
        req.end(body);
      });
      try { return await json(response, schema); }
      finally { response.destroy(); }
    } catch (error) {
      if (error instanceof MailError) throw error;
      if (body) throw new MailError("uncertain", "Inspect Gmail Drafts before retrying. Creation was not verified.");
      throw new MailError("rejected", "Gmail lookup failed or returned invalid data");
    }
  }
  const account = await request(profile, "profile?fields=emailAddress");
  if (account.emailAddress !== sender) throw new MailError("takeover", "Signed-in Gmail address differs from the reviewed sender");
  return request;
}

export async function verifyGmailSender(sender: string, transport: MailTransport) {
  await verified(sender, transport);
  return { sender };
}

// spec/engine/index.md, "Story: Review one exact action before release"
export async function createGmailDraft(action: Action, draft: MailDraft, transport: MailTransport): Promise<GmailDraft> {
  requireThat(transport !== "gmail" || !action.packet.scenario, "A rehearsal cannot create a live draft");
  const raw = checkedDraft(action, draft);
  const identity = reviewed(action);
  const messageId = draft.messageId;
  const threadId = draft.parent?.threadId;
  const request = await verified(identity.sender, transport);
  const result = await request(draftResponse, { raw, threadId });
  const { message } = result;
  if (message.labelIds.length !== 1 || message.labelIds[0] !== "DRAFT" || (threadId && message.threadId !== threadId)) {
    throw new MailError("uncertain", "Unexpected Gmail draft receipt. Inspect Gmail Drafts before retrying.");
  }
  return { ...identity, messageId, draftId: result.id, draftMessageId: message.id, threadId: message.threadId };
}

// spec/engine/index.md, "Story: Attribute responses and honor opt-outs"
export async function readGmailReplies(action: Action, saved: MailThread, transport: MailTransport) {
  requireThat(transport !== "gmail" || !action.packet.scenario, "A rehearsal cannot read live replies");
  requireThat(action.state.phase === "Confirmed" && action.receipt, "Reconcile the actual sent mail before reading replies");
  const identity = reviewed(action);
  const thread = S.decodeUnknownOption(threadSchema)(saved);
  requireThat(thread._tag === "Some" && thread.value.actionId === identity.actionId && thread.value.fingerprint === identity.fingerprint &&
    thread.value.sender === identity.sender && thread.value.target === identity.target && thread.value.subject === identity.subject,
  "Saved thread differs from the confirmed mail");
  const binding = thread.value;
  const request = await verified(binding.sender, transport);
  const metadata = await request(inboxThread, "threads/" + binding.threadId + "?format=metadata");
  const replies: MailReply[] = [];
  const review: string[] = [];
  for (const candidate of boundMessages(metadata, binding)) {
    const full = await request(fullMessage, "messages/" + candidate.id + "?format=full");
    const reply = readReply(binding, candidate, full);
    if (reply) replies.push(reply);
    else review.push(candidate.id);
  }
  return { replies, review };
}
