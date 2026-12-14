// spec/engine/index.md, "Story: Test the marketing plan without provider credits"
// spec/engine/index.md, "Story: Publish reviewed social content and reconcile delivery"
// spec/engine/marketingPolicy.md, "Story: Send and review local-device Gmail outreach safely"
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Schema as S } from "effect";
import { registerAsset } from "./assets.ts";
import { draftMail, pollMail, verifyMail } from "./correspondence.ts";
import { Workspace } from "./engine.ts";
import type { Packet, Result } from "./lab-services.ts";
import { requireThat } from "./ledger.ts";
import { demoSender, type startMailEmulator } from "./mail-emulator.ts";
import { sendMail } from "./mail.ts";
import { draftPageReel } from "./page-reel-input.ts";
import { pageReelPublication, publishPageReel } from "./page-reels.ts";
import { pinPublication, pinsExample, publishPin } from "./pins.ts";
import { linkedinExample, professionalPublication, publishProfessional } from "./professional.ts";
import { draft } from "./records.ts";
import { rehearsal } from "./social-network.ts";
import { publishSocial, xVideoExample, xVideoPublication } from "./social.ts";
import { publishThreads, threadsExample, threadsPublication } from "./threads.ts";

type Local = { origin: string };
type Mailbox = Pick<Awaited<ReturnType<typeof startMailEmulator>>, "messages">;
const read = (filename: string): unknown =>
  JSON.parse(readFileSync(new URL("../../../examples/" + filename + ".json", import.meta.url), "utf8"));
const pagePost = S.decodeUnknownSync(draft, { onExcessProperty: "error" })(read("video/page-reel"));
export const pinAlt = "Daybreak, Field Notes. Hear the city wake up. A neighborhood sound walk.";
const previewFrom = S.decodeUnknownSync(S.Struct({ preview: S.NonEmptyString }));

export async function reviewedMail(packet: Packet, service: Local, mailbox: Mailbox): Promise<Result> {
  requireThat(rehearsal(service) && packet.target === "mira@market.example", "Expected the fixture mailbox");
  const workspace = new Workspace(":memory:");
  const directory = await mkdtemp(join(tmpdir(), "autogtm-lab-"));
  try {
    const product = "field-notes";
    const run = (command: string, data: unknown) => workspace.run(product, command, data);
    const { id, subject, body, scenario } = packet;
    workspace.create(read("launch/product"));
    run("account", read("launch/account"));
    run("contact", read("launch/prospect"));
    await verifyMail(workspace, product, { id: "pilot", allowlist: [packet.target] }, service);
    const source = "https://field-notes.example/pilot";
    const campaign = "spring-pilot";
    const consent = { id: "mira", source, permission: "Requested the fictional pilot outline by email", basis: "consent",
      adultConfirmed: true, scope: { channel: "email", campaign } };
    const reviewer = "Fixture editor";
    const { preview } = previewFrom(run("contact-review", consent));
    run("contact-review", { ...consent, preview, reviewer });
    run("draft", { id, campaign, accountId: "pilot", channel: "email", kind: "message", contactId: "mira", source, subject, body });
    const tables = workspace.tables(product);
    const row = tables.actions.get(id);
    requireThat(row.packet.target === packet.target && row.packet.body === body, "Mail changed before review");
    const selection = { id, fingerprint: row.fingerprint };
    const approval = { ...selection, reviewer };
    run("approve", approval);
    if (packet.kind === "draft") {
      const saved = await draftMail(workspace, product, { ...selection, path: join(directory, "review.eml"), destination: "rehearse" }, service);
      return { state: "draft", receipt: saved.draftId, text: "Unsent Gmail draft saved" };
    }
    requireThat(packet.kind === "send", "Expected a reviewed test email");
    const result = await sendMail(workspace, product, { ...approval, intent: "rehearse", expectedOperational: true, consent: preview }, service);
    requireThat("state" in result && result.state === "Confirmed" && result.simulated && !result.sent && result.receipt,
      "No verified synthetic Sent copy");
    const receipt = result.receipt;
    const sent = mailbox.messages.find(message => message.id === receipt);
    requireThat(sent?.threadId, "Unknown Sent thread");
    const response: Result = { state: "confirmed", text: "Verified the simulated Gmail Sent copy. No delivery.", receipt };
    if (scenario === "positive" || scenario === "stop") {
      const reply = scenario === "stop" ? "STOP" : "Yes, please send the pilot details.";
      const key = randomUUID().replaceAll("-", "").slice(0, 16);
      mailbox.messages.push({ id: key, threadId: sent.threadId, labelIds: ["INBOX"], payload: {
        mimeType: "text/plain", body: { data: Buffer.from(reply).toString("base64url") }, headers: [
          { name: "From", value: packet.target }, { name: "To", value: demoSender },
          { name: "Message-ID", value: "<" + key + "@market.example>" },
          { name: "In-Reply-To", value: tables.mail.get(id).messageId },
        ],
      } });
      const polled = await pollMail(workspace, product, { id }, service);
      requireThat(polled.replies.length === 1 && (scenario !== "stop" ||
        (polled.replies[0].type === "stop" && tables.suppressed.list().length > 0)), "Expected the provider reply");
      response.reply = reply;
    }
    return response;
  } finally {
    workspace.close();
    await rm(directory, { force: true, recursive: true });
  }
}

export async function reviewedPost(packet: Packet, service: Local, bytes?: Buffer): Promise<Result> {
  requireThat(rehearsal(service), "This journey needs a local publisher");
  const { channel, body: text, asset, subject } = packet;
  const review = { text, submittedAt: Date.now() };
  if (channel === "linkedin" || channel === "threads") {
    const member = channel === "linkedin";
    const { accountId } = member ? linkedinExample : threadsExample;
    const publish = member ? publishProfessional : publishThreads;
    const readback = member ? professionalPublication : threadsPublication;
    const result = await publish({ channel, accountId, text }, service);
    if (result.state !== "confirmed" || !result.receipt) return result;
    const verified = await readback({ channel, accountId, receipt: result.receipt }, service, review);
    return { ...result, receipt: verified.receipt, metrics: verified.result };
  }
  requireThat(asset && bytes && createHash("sha256").update(bytes).digest("hex") === asset.hash, "Missing reviewed media");
  const assetHash = asset.hash;
  if (channel === "pinterest") {
    const { accountId, boardId, link } = pinsExample;
    const content = { boardId, link, title: subject, altText: pinAlt, text, assetHash };
    const result = await publishPin({ channel, accountId, original: true, ...content, imageBase64: bytes.toString("base64") }, service);
    if (result.state !== "confirmed" || !result.receipt) return result;
    const verified = await pinPublication({ channel, accountId, receipt: result.receipt }, service,
      { ...content, submittedAt: review.submittedAt });
    return { ...result, receipt: verified.receipt, metrics: verified.result };
  }
  if (channel === "x") {
    const { accountId } = xVideoExample;
    const result = await publishSocial({ ...xVideoExample, text, assetHash, videoBase64: bytes.toString("base64") }, service);
    if (result.state !== "confirmed" || !result.receipt) return result;
    const verified = await xVideoPublication({ channel, accountId, receipt: result.receipt }, service, { ...review, assetHash });
    return { ...result, receipt: verified.receipt, metrics: verified.result };
  }
  requireThat(channel === "facebook" && packet.kind === "reel", "Unknown reviewed publication");
  const directory = await mkdtemp(join(tmpdir(), "autogtm-page-"));
  const workspace = new Workspace(":memory:");
  try {
    const path = join(directory, "review.mp4");
    const product = "field-notes";
    const run = (command: string, data: unknown) => workspace.run(product, command, data);
    workspace.create({ brief: { id: product, name: "Field Notes Studio", description: "Audio walk video rehearsal",
      url: "https://field-notes.example/", audience: "Venue operators", markets: ["Brooklyn"], goals: ["Rehearse an original Reel"],
      channels: ["facebook"] } });
    const { accountId, id } = pagePost;
    run("account", { id: accountId, channel, sender: "Studio", providerId: "102", dailyCap: 4, warmupDay: 3,
      suspended: false, risk: 0, linkFree: false });
    await writeFile(path, bytes, { flag: "wx" });
    const evidence = { id: pagePost.asset, evidence: "Lab rendering of the original Field Notes launch brief" };
    registerAsset(workspace, product, { id: pagePost.asset, path, description: asset.name });
    run("asset-review", { ...evidence, stage: "VideoScript" });
    run("asset-review", { ...evidence, stage: "VideoVoiceRender", safetyLintPass: true });
    run("asset-review", { ...evidence, stage: "VideoQa", qaApproved: true });
    draftPageReel(workspace, product, { ...pagePost, body: text });
    const selection = { id, fingerprint: workspace.tables(product).actions.get(id).fingerprint };
    run("approve", { ...selection, reviewer: "Fixture editor" });
    const result = await publishPageReel(workspace, product, { ...selection, path, intent: "rehearse" }, service);
    if (result.state !== "confirmed") return { state: result.state, text: result.text };
    const checked = await pageReelPublication(workspace, product, selection, service);
    return { state: checked.state, text: checked.text, receipt: checked.action.receipt, reel: checked.metrics };
  } finally {
    workspace.close();
    await rm(directory, { recursive: true, force: true });
  }
}
