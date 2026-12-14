import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, onTestFinished, test, vi } from "vitest";
import { draftMail, pollMail, verifyMail } from "../src/correspondence.ts";
import { reserve } from "../src/dispatch.ts";
import { Workspace } from "../src/engine.ts";
import { fingerprint } from "../src/ledger.ts";
import {
  createGmailDraft, readGmailReplies, saveMailDraft, startMailEmulator, verifyGmailSender, type MailThread,
} from "../src/mail.ts";

const sender = "pilot@studio.example";
const target = "mira+walk@market.example";
const subject = "The pilot you requested";
const body = "Mira,\n\nHere’s the outline 📝.\r\n\tPlan a walk.\n100 Example Plaza\nReply STOP to opt out.";
const product = "walk";
const route = "/gmail/v1/users/me/";
const profile = "GET " + route + "profile";
const createDraft = "POST " + route + "drafts";
const proposal = {
  id: "invite", accountId: "studio", channel: "email", kind: "message", contactId: "mira",
  source: "https://studio.example/pilot", campaign: "walks", subject, body,
};

function setup(title = subject) {
  const directory = mkdtempSync(join(tmpdir(), "autogtm-mail-"));
  const path = join(directory, "review.eml");
  const workspace = new Workspace(":memory:");
  onTestFinished(() => {
    workspace.close();
    rmSync(directory, { recursive: true, force: true });
  });
  workspace.create({ brief: {
    id: product, name: "Walk", url: "https://studio.example", description: "A pilot walk",
    audience: "Venues", markets: ["New York"], goals: ["One meeting"], channels: ["email"],
  } });
  const run = (command: string, input: unknown) => workspace.run(product, command, input);
  run("account", {
    id: proposal.accountId, channel: "email", sender, postalAddress: "100 Example Plaza",
    mail: { configured: true, enabled: true, allowlist: [target], verifiedAt: workspace.now() },
    dailyCap: 5, warmupDay: 3, risk: 0, linkFree: true, suspended: false,
  });
  run("contact", {
    id: proposal.contactId, name: "Mira", company: "Market", segment: "Venue", role: "buyer",
    profiles: { email: target, instagram: "@mira" }, sources: ["https://market.example/team"],
    timeZone: "America/New_York", basis: "consent", permission: "Requested a pilot",
    minor: false, banned: false, fit: { audience: true, market: true, stage: true, size: true },
  });
  run("draft", { ...proposal, subject: title });
  const tables = workspace.tables(product);
  function claim(id = proposal.id) {
    const { fingerprint } = tables.actions.get(id);
    run("approve", { id, fingerprint, reviewer: "Editor" });
    return workspace.store.transaction(() => reserve(tables, product, id, workspace.now(), fingerprint));
  }
  return { workspace, path, tables, run, claim };
}

async function emulator(mailbox = sender) {
  const service = await startMailEmulator(mailbox);
  onTestFinished(service.close);
  return service;
}

// spec/engine/index.md, "Story: Review one exact action before release"
test("only a reserved exact action produces private CRLF MIME and one byte-identical Gmail draft", async () => {
  const { path, claim, tables } = setup();
  expect(() => saveMailDraft(tables.actions.get("invite"), path)).toThrow("Reserve");
  const action = claim();
  const draft = saveMailDraft(action, path);
  const bytes = readFileSync(path);
  expect(statSync(path).mode & 0o777).toBe(0o600);
  expect(draft.sha256).toBe(createHash("sha256").update(bytes).digest("hex"));
  const mime = bytes.toString("utf8");
  expect(mime).not.toMatch(/(?<!\r)\n|\r(?!\n)/);
  const [head, content] = mime.split("\r\n\r\n");
  expect(head.split("\r\n")).toEqual([
    expect.stringMatching(/^Date: .+ \+0000$/), "From: " + sender, "To: " + target, "Subject: " + subject,
    expect.stringMatching(/^Message-ID: <[a-f0-9]{64}@studio\.example>$/), "X-Unsent: 1", "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64",
  ]);
  expect(head).toContain("Message-ID: " + draft.messageId);
  expect(content.split("\r\n").every(line => line.length <= 76)).toBe(true);
  expect(Buffer.from(content, "base64").toString("utf8")).toBe(body.replaceAll(/\r?\n/g, "\r\n"));
  expect(() => saveMailDraft(action, path)).toThrow(/EEXIST/);
  const service = await emulator();
  const receipt = await createGmailDraft(action, draft, service);
  expect(service.calls).toEqual([profile, createDraft]);
  expect(service.drafts).toHaveLength(1);
  const [stored] = service.drafts;
  expect(Buffer.from(stored.message.raw, "base64url")).toEqual(bytes);
  expect(receipt).toMatchObject({ draftId: stored.id, draftMessageId: stored.message.id, threadId: stored.message.threadId,
    messageId: draft.messageId, actionId: action.packet.id, fingerprint: action.fingerprint, sender, target, subject });
  expect(tables.actions.get("invite").state.phase).toBe("Reserved");
  await expect(readGmailReplies(action, receipt, service)).rejects.toThrow("Reconcile");
  expect(service.calls).toHaveLength(2);
});

// spec/engine/index.md, "Story: Review one exact action before release"
test("encodes long Unicode subjects and literal encoded words without splitting UTF-8 characters", () => {
  const title = "=?UTF-8?B?YWJj?=  " + "Walk 🦋 café 日本語 ".repeat(12).trim();
  const { path, claim } = setup(title);
  saveMailDraft(claim(), path);
  const encoded = readFileSync(path, "utf8").split("Subject: ")[1].split("\r\nMessage-ID:")[0];
  const words = encoded.split("\r\n ");
  expect(words.length).toBeGreaterThan(1);
  const decoded = words.map(word => {
    expect(word.length).toBeLessThanOrEqual(75);
    expect(word).toMatch(/^=\?UTF-8\?B\?[a-zA-Z0-9+/]+=*\?=$/);
    return Buffer.from(word.slice(10, -2), "base64").toString("utf8");
  });
  expect(decoded.join("")).toBe(title);
});

// spec/engine/index.md, "Story: Review one exact action before release"
test("rejects injection, aliases of self, changed bytes, altered packets and unreviewed destinations before HTTP", async () => {
  const { path, claim } = setup();
  const action = claim();
  for (const patch of [
    { target: target + ",other@market.example" }, { sender: "Someone <" + sender + ">" }, { target: "two..dots@market.example" },
    { sender: "a@gmail.com", target: "a+tag@googlemail.com" }, { target: "mira@-market.example" }, { target: "a".repeat(65) + "@market.example" },
    { subject: "Hi\r\nBcc: other@market.example" }, { subject: "Hi\u2028To: another" }, { subject: "" },
    { body: "Hi\0!" }, { body: "Hi\rBcc: someone" }, { body: "Bad\ud800" }, { channel: "sms" }, { asset: "extra" },
  ]) {
    const packet = { ...action.packet, ...patch };
    expect(() => saveMailDraft({ ...action, packet, fingerprint: fingerprint(packet) }, path)).toThrow();
  }
  expect(() => saveMailDraft(action, path + ".txt")).toThrow(".eml");
  const service = await emulator();
  const draft = saveMailDraft(action, path);
  const altered = { ...action, packet: { ...action.packet, body: "changed" } };
  await expect(createGmailDraft(altered, draft, service)).rejects.toThrow("reviewed");
  await expect(createGmailDraft(action, { ...draft, target: sender }, service)).rejects.toThrow("differs");
  for (const origin of ["https://gmail.googleapis.com", "http://127.0.0.1", "http://127.0.0.1:0",
    "http://user@127.0.0.1:5444", "http://localhost:5555", "http://127.0.0.1:4500/elsewhere"]) {
    await expect(createGmailDraft(action, draft, { origin })).rejects.toThrow("loopback");
  }
  writeFileSync(path, readFileSync(path, "utf8").replace("MIME-Version: 1.0", "MIME-Version: 2.0"));
  await expect(createGmailDraft(action, draft, service)).rejects.toThrow("contents changed");
  expect(service.calls).toEqual([]);
});

// spec/engine/index.md, "Story: Review one exact action before release"
test("checks the signed-in primary address with an isolated rehearsal credential", async () => {
  const service = await emulator();
  vi.stubEnv("AUTOGTM_GMAIL_TOKEN", "unusable rehearsal value");
  onTestFinished(() => { vi.unstubAllEnvs(); });
  await expect(verifyGmailSender(sender, service)).resolves.toEqual({ sender });
  await expect(verifyGmailSender(target, service)).rejects.toMatchObject({ state: "takeover" });
  await expect(verifyGmailSender("invalid", service)).rejects.toThrow("single Gmail sender");
  expect(service.calls).toEqual([profile, profile]);
});

// spec/engine/index.md, "Story: Review one exact action before release"
test("a different signed-in sender prevents creating a draft", async () => {
  const { path, claim } = setup();
  const action = claim();
  const service = await emulator("pilot+other@studio.example");
  await expect(createGmailDraft(action, saveMailDraft(action, path), service)).rejects.toMatchObject({ state: "takeover" });
  expect(service.calls).toEqual([profile]);
  expect(service.drafts).toEqual([]);
});

// spec/engine/index.md, "Story: Review one exact action before release"
test("does not follow redirects or retry rejected, unauthorized or unacknowledged drafts", async () => {
  for (const fault of ["refused", "auth", "redirect", "lost", "malformed"] as const) {
    const { path, claim, tables } = setup();
    const service = await emulator();
    const action = claim();
    service.fault = fault;
    const state = fault === "refused" ? "rejected" : fault === "auth" ? "takeover" : "uncertain";
    await expect(createGmailDraft(action, saveMailDraft(action, path), service)).rejects.toMatchObject({ state });
    expect(service.calls).toEqual([profile, createDraft]);
    expect(service.drafts).toHaveLength(fault === "lost" || fault === "malformed" ? 1 : 0);
    expect(tables.actions.get("invite").state.phase).toBe("Reserved");
  }
});

const data = (value: string) => ({ data: Buffer.from(value).toString("base64url") });
const fields = (headers: Record<string, string>) => Object.entries(headers).map(([name, value]) => ({ name, value }));
type Message = Awaited<ReturnType<typeof startMailEmulator>>["messages"][number];

function incoming(thread: MailThread, id: string, value: string, extra: Record<string, string> = {}): Message {
  return {
    id, threadId: thread.threadId, labelIds: ["INBOX"],
    payload: { mimeType: "text/plain", body: data(value), headers: fields({
      From: '"Mira, Demo" <' + target + ">", To: sender, Subject: "Re: " + subject,
      "Message-Id": "<" + id + "@market.example>", "In-Reply-To": thread.messageId, ...extra,
    }) },
  };
}

async function inbox() {
  const fixture = setup();
  const { claim, path, run, tables } = fixture;
  const service = await emulator();
  const action = claim();
  const thread = await createGmailDraft(action, saveMailDraft(action, path), service);
  const sent: Message = {
    id: "sent1", threadId: thread.threadId, labelIds: ["SENT"],
    payload: { mimeType: "text/plain", headers: fields({ From: sender, To: target, Subject: subject, "Message-ID": thread.messageId }) },
  };
  service.messages.push(sent);
  run("reconcile", { id: "invite", outcome: "confirmed", evidence: sent.id, reviewer: "Operator" });
  const confirmed = tables.actions.get("invite");
  async function record() {
    const result = await readGmailReplies(confirmed, thread, service);
    for (const reply of result.replies) run("reply", reply);
    return result;
  }
  return { ...fixture, confirmed, service, sent, thread, record };
}

// spec/engine/index.md, "Story: Attribute responses and honor opt-outs"
// spec/engine/index.md, "Story: Review one exact action before release"
test("reads a direct reply once, skips attachments and quoted copy, and binds the next draft to the reviewed conversation", async () => {
  const { service, thread, record, tables, claim, path, run } = await inbox();
  const reply = incoming(thread, "reply1", "");
  reply.payload = { mimeType: "multipart/mixed", headers: reply.payload.headers, parts: [
    { mimeType: "text/plain", filename: "stop.txt", body: data("STOP") },
    { mimeType: "message/rfc822", parts: [{ mimeType: "text/plain", body: data("STOP") }] },
    { mimeType: "multipart/alternative", parts: [
      { mimeType: "text/plain", body: data("Yes, let's meet.\r\n\r\nOn Mon, Studio wrote:\r\n> Reply STOP to opt out.") },
      { mimeType: "text/html", body: data("<strong>STOP</strong>") },
    ] },
  ] };
  service.messages.push(reply);
  const { replies, review } = await record();
  expect(review).toEqual([]);
  expect(replies).toMatchObject([{ from: target, actionId: "invite", body: "Yes, let's meet.\n\nOn Mon, Studio wrote:\n> Reply STOP to opt out." }]);
  expect(await record()).toEqual({ replies, review });
  expect(tables.replies.list()).toMatchObject([{ type: "positive", human: true }]);
  expect(tables.suppressed.list()).toHaveLength(0);
  run("draft", { ...proposal, kind: "reply", id: "answer", subject: "Re: " + subject, parent: "invite" });
  const followup = claim("answer");
  const file = path + ".reply.eml";
  expect(() => saveMailDraft(followup, file)).toThrow("matching saved");
  expect(() => saveMailDraft(followup, file, { ...thread, target: sender })).toThrow("matching saved");
  const draft = saveMailDraft(followup, file, thread);
  expect(readFileSync(file, "utf8")).toContain("In-Reply-To: " + thread.messageId + "\r\nReferences: " + thread.messageId + "\r\n");
  expect(await createGmailDraft(followup, draft, service)).toMatchObject({ threadId: thread.threadId, actionId: "answer" });
  expect(service.drafts).toHaveLength(2);
});

// spec/engine/index.md, "Story: Attribute responses and honor opt-outs"
test("honors References-only STOP across linked routes while away messages stay nonhuman", async () => {
  const { service, thread, record, tables, run } = await inbox();
  service.messages.push(
    incoming(thread, "away1", "Yes, please unsubscribe.", { "Auto-Submitted": "auto-replied" }),
    incoming(thread, "away2", "STOP", { Subject: "Automatic reply: On leave" }),
    incoming(thread, "away3", "Yes", { Subject: "=?UTF-8?Q?Automatic_reply=3A?= =?UTF-8?B?IE9uIGxlYXZl?=" }),
  );
  await record();
  expect(tables.replies.list()).toMatchObject(Array.from({ length: 3 }, () => ({ type: "away", human: false })));
  expect(tables.suppressed.list()).toHaveLength(0);
  const stop = incoming(thread, "stop", "STOP", { References: "<earlier@market.example>\r\n\t" + thread.messageId });
  stop.payload.headers = stop.payload.headers.filter(field => field.name !== "In-Reply-To");
  service.messages.push(stop);
  await record();
  expect(tables.replies.list().at(-1)).toMatchObject({ actionId: "invite", type: "stop", human: true });
  expect(tables.suppressed.list()).toMatchObject([{ reason: "stop" }, { reason: "stop" }]);
  expect(run("contacts", {})).toMatchObject([{ id: "mira", suppressed: true }]);
});

// spec/engine/index.md, "Story: Attribute responses and honor opt-outs"
test("rejects unbound addresses, duplicate recipients, foreign threads, weak references and bulk mail before reading bodies", async () => {
  const { service, thread, record, tables, confirmed } = await inbox();
  const foreign = "other@market.example";
  const cases: Record<string, string>[] = [
    { From: foreign }, { From: "mira@market.example" }, { From: sender }, { From: foreign + ", Mira <" + target + ">" },
    { To: foreign }, { To: sender + ", " + foreign }, { Cc: foreign }, { Bcc: foreign }, { TO: sender },
    { "Reply-To": foreign }, { "Resent-To": foreign }, { "Delivered-To": foreign }, { "List-Id": "News" },
    { Precedence: "bulk" }, { "Message-Id": thread.messageId }, { "In-Reply-To": "<wrong@example.org>" },
    { "In-Reply-To": "prefix" + thread.messageId }, { References: thread.messageId + " <other@market.example>" },
    { "In-Reply-To": "<wrong@example.org>", References: thread.messageId },
    { From: "mailer-daemon@market.example", "X-Failed-Recipients": foreign, Action: "failed", Status: "5.1.1" },
    { From: "mailer-daemon@market.example" },
  ];
  for (const [i, patch] of cases.entries()) service.messages.push(incoming(thread, "bad" + i, "STOP", patch));
  const noReference = incoming(thread, "unbound", "STOP");
  noReference.payload.headers = noReference.payload.headers.filter(field => field.name !== "In-Reply-To");
  service.messages.push(noReference, { ...incoming(thread, "other", "STOP"), threadId: "anotherThread" },
    { ...incoming(thread, "unsent", "STOP"), labelIds: ["DRAFT"] });
  expect(await record()).toEqual({ replies: [], review: [] });
  expect(service.calls).toEqual([profile, createDraft, profile, "GET " + route + "threads/" + thread.threadId]);
  for (const change of [{ target: foreign }, { sender: foreign }, { actionId: "another" }, { threadId: "../messages" }]) {
    await expect(readGmailReplies(confirmed, { ...thread, ...change }, service)).rejects.toThrow("Saved thread");
  }
  expect(service.calls).toHaveLength(4);
  const wrong = await emulator(foreign);
  await expect(readGmailReplies(confirmed, thread, wrong)).rejects.toMatchObject({ state: "takeover" });
  expect(wrong.calls).toEqual([profile]);
  expect(tables.replies.list()).toHaveLength(0);
  expect(tables.suppressed.list()).toHaveLength(0);
});

// spec/engine/index.md, "Story: Attribute responses and honor opt-outs"
test("requires a unique sent anchor with the exact recipient and RFC Message-ID even for a confirmed action", async () => {
  const { service, sent, thread, record, confirmed } = await inbox();
  service.messages.push(incoming(thread, "reply1", "Yes"));
  await expect(readGmailReplies(confirmed, { ...thread, messageId: "<wrong@studio.example>" }, service)).rejects.toThrow("unique sent");
  service.messages.push({ ...sent, id: "sent2" });
  await expect(record()).rejects.toThrow("unique sent");
  service.messages.pop();
  sent.labelIds = ["DRAFT"];
  await expect(record()).rejects.toThrow("unique sent");
  sent.labelIds = ["SENT"];
  sent.payload.headers = fields({ From: sender, To: "other@market.example", "Message-ID": thread.messageId });
  await expect(record()).rejects.toThrow("unique sent");
  expect(service.calls.some(call => call.includes("/messages/"))).toBe(false);
});

// spec/engine/index.md, "Story: Attribute responses and honor opt-outs"
test("only a matched permanent failure suppresses, with the delivery service retained in reply metadata", async () => {
  const { service, thread, record, tables } = await inbox();
  function report(id: string, targetAddress: string, status: string, action: string) {
    const failure = incoming(thread, id, "", {
      From: "Mail Delivery Subsystem <mailer-daemon@studio.example>", "Auto-Submitted": "auto-generated",
      "Content-Type": "multipart/report; report-type=delivery-status", Subject: "Delivery Status Notification",
    });
    failure.payload = { headers: failure.payload.headers, mimeType: "multipart/report", parts: [
      { mimeType: "text/plain", body: data("Message not delivered to " + target + ".") },
      { mimeType: "message/delivery-status", body: data("Reporting-MTA: dns; mx.studio.example\r\n\r\nFinal-Recipient: rfc822; " +
        targetAddress + "\r\nAction: " + action + "\r\nStatus: " + status + "\r\n") },
      { mimeType: "message/rfc822", body: data("STOP") },
    ] };
    return failure;
  }
  service.messages.push(report("delay", target, "4.2.2", "delayed"), report("foreign", sender, "5.1.1", "failed"),
    report("conflict", target, "4.2.2", "failed"), report("multiple", target + "\r\nFinal-Recipient: rfc822; " + sender, "5.1.1", "failed"));
  expect((await record()).review).toEqual(["foreign", "conflict", "multiple"]);
  expect(tables.replies.list()).toMatchObject([{ type: "delay", human: false }]);
  expect(tables.suppressed.list()).toHaveLength(0);
  service.messages.push(report("failure", target, "5.1.1", "failed"));
  const result = await record();
  expect(result.replies.at(-1)).toMatchObject({ from: target, headers: { from: "Mail Delivery Subsystem <mailer-daemon@studio.example>", status: "5.1.1" } });
  expect(tables.replies.list()).toMatchObject([{ type: "delay", human: false }, { type: "bounce", human: false }]);
  expect(tables.suppressed.list()).toMatchObject([{ reason: "bounce" }, { reason: "bounce" }]);
});

// spec/engine/index.md, "Story: Attribute responses and honor opt-outs"
test("rechecks body identity and flags unreadable mail for manual review without guessing from snippets", async () => {
  const { service, thread, record, tables } = await inbox();
  const other = incoming(thread, "swapped", "STOP");
  const html = incoming(thread, "html", "<p>STOP</p>");
  html.payload.mimeType = "text/html";
  const broken = incoming(thread, "broken", "Yes");
  broken.payload.body = { data: "!!!" };
  service.messages.push({ ...other, threadId: "foreign" }, other, html, broken, incoming(thread, "real", "Please stop contacting me."));
  const result = await record();
  expect(result.review).toEqual(["swapped", "html", "broken"]);
  expect(tables.replies.list()).toMatchObject([{ type: "stop", human: true }]);
});

// spec/engine/index.md, "Story: Review one exact action before release"
// spec/engine/index.md, "Story: Attribute responses and honor opt-outs"
// spec/engine/marketingPolicy.md, "Story: Send and review local-device Gmail outreach safely"
test("refreshes the same identity, saves one unsent draft, confirms a distinct send, then suppresses its matched reply", async () => {
  const { workspace, path, tables, run } = setup();
  const service = await emulator();
  const { fingerprint: hash } = tables.actions.get(proposal.id);
  const request = {id:proposal.id, fingerprint:hash, path, destination:"rehearse"};
  run("approve",{id:proposal.id,fingerprint:hash,reviewer:"Editor"});
  await verifyMail(workspace,product,{id:proposal.accountId,allowlist:[target]},service);
  await expect(draftMail(workspace,product,{...request,destination:"gmail"},service)).rejects.toThrow("matching");
  const saved = await draftMail(workspace,product,request,service);
  expect(saved).toMatchObject({sent:false,state:"Reserved"});
  expect(service.drafts).toHaveLength(1);
  await expect(draftMail(workspace,product,request,service)).rejects.toThrow();
  const claim = {id:proposal.id,outcome:"confirmed",reviewer:"Operator"};
  expect(() => run("reconcile",{...claim,evidence:saved.draftMessageId})).toThrow("separately");
  if (!saved.threadId) throw new Error("No thread ID");
  const thread = { ...saved, threadId:saved.threadId, subject, sender, target };
  service.messages.push({id:"sent",threadId:saved.threadId,labelIds:["SENT"],
    payload:{mimeType:"text/plain",headers:fields({From:sender,To:target,Subject:subject,"Message-ID":saved.messageId})}},
    incoming(thread,"answer","Please unsubscribe me."));
  run("reconcile",{...claim,evidence:"sent"});
  const first = await pollMail(workspace,product,{id:proposal.id},service);
  expect(first.replies).toMatchObject([{type:"stop"}]);
  expect(await pollMail(workspace,product,{id:proposal.id},service)).toEqual(first);
  expect(tables.replies.list()).toHaveLength(1);
  expect(run("contacts",{})).toMatchObject([{suppressed:true}]);
  run("forget",{id:proposal.contactId});
  expect(tables.mail.list()).toEqual([]);
  expect(service.calls.every(route => !route.includes("send"))).toBe(true);
});
