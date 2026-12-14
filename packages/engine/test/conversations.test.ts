// spec/engine/index.md, "Story: Publish reviewed social content and reconcile delivery"
// spec/engine/index.md, "Story: Attribute responses and honor opt-outs"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";
import { beforeAll, expect, test } from "vitest";
import { registerAsset } from "../src/assets.ts";
import { startCommunityEmulator, type CommunityPost } from "../src/community.ts";
import { conversations } from "../src/conversations.ts";
import { deliver, syncSocial } from "../src/delivery.ts";
import { Workspace } from "../src/engine.ts";
import { socialExamples, startSocialEmulator } from "../src/social.ts";

const brief = {
  id: "studio", name: "Workshop", url: "https://learn.example/", description: "Independent art classes",
  audience: "Makers", markets: ["Local"], goals: ["Invite public questions"], channels: ["instagram", "youtube"],
};
const parent = { postId: "workshop" };
const copy = "Saturday at noon. The courtyard entrance opens at eleven.";
const query = { commentId: "107", authorId: "7001", text: "What time is the workshop?" };
const person = {
  id: "member", name: "Ari", company: "Gallery", role: "customer", segment: "Artists",
  profiles: { email: "ari@art.example" }, sources: ["https://art.example/team"], timeZone: "UTC", basis: "research",
  minor: false, banned: false, fit: { audience: true, market: true, stage: false, size: false },
};

let poster: Buffer;
let changedPoster: Buffer;

beforeAll(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1080, height: 1080 }, offline: true, javaScriptEnabled: false });
    await page.setContent('<main style="background:#172325;color:#ddffcc;padding:14%;height:100%;font:72px sans-serif">Community workshop<h1>Saturday</h1>Noon in the courtyard</main>');
    poster = await page.screenshot({ type: "jpeg" });
    await page.setContent("<h1>Schedule changed to Sunday</h1>");
    changedPoster = await page.screenshot({ type: "jpeg" });
  } finally { await browser.close(); }
}, 90_000);

function draft(row: { key: string; digest: string }, id = "answer") {
  return { ...parent, key: row.key, digest: row.digest, id, text: copy };
}

async function setup(channel: CommunityPost["channel"]) {
  const social = await startSocialEmulator();
  const service = await startCommunityEmulator();
  const dir = mkdtempSync(join(tmpdir(), "autogtm-discussion-"));
  const database = join(dir, "simulation.sqlite");
  const workspace = new Workspace(database);
  const close = async () => {
    workspace.close();
    await service.close();
    await social.close();
    rmSync(dir, { recursive: true, force: true });
  };
  try {
    const { product } = workspace.create({ brief });
    const run = (command: string, value: unknown = {}) => workspace.run(brief.id, command, value);
    const account = {
      id: "gallery", channel, sender: "Studio", providerId: socialExamples[channel].accountId,
      dailyCap: 10, warmupDay: 14, risk: 0, linkFree: true, suspended: false,
    };
    run("account", account);
    const api = conversations(workspace, brief.id, service);
    const path = join(dir, channel === "instagram" ? "workshop.jpg" : "workshop.mp4");
    const asset = channel === "instagram" ? "poster" : "clip";
    writeFileSync(path, channel === "instagram" ? poster : Buffer.from(socialExamples.youtube.videoBase64, "base64"));
    const { digest } = registerAsset(workspace, brief.id, { id: asset, path, description: "Workshop rehearsal" });
    if (channel === "youtube") {
      run("asset-review", { id: "clip", stage: "VideoScript", evidence: "Workshop outline" });
      run("asset-review", { id: "clip", stage: "VideoVoiceRender", evidence: "Checked recording", safetyLintPass: true });
      run("asset-review", { id: "clip", stage: "VideoQa", evidence: "Reviewed final cut", qaApproved: true });
    } else {
      run("asset-review", { id: asset, stage: "VideoQa", safetyLintPass: true, qaApproved: true, evidence: "Checked poster and schedule" });
    }
    run("draft", {
      id: parent.postId, accountId: account.id, channel, kind: "post", target: "public", campaign: "opening",
      body: socialExamples[channel].text, rights: "Original work", review: "Organizer checked", source: brief.url, provider: true,
      asset, ...(channel === "instagram" ? { imageUrl: "https://media.example.com/" + digest + ".jpg" } :
        { subject: "Workshop", privacy: "public", synthetic: false, madeForKids: false }),
    });
    const { fingerprint } = workspace.tables(brief.id).actions.get(parent.postId);
    const launch = { id: parent.postId, fingerprint };
    await expect(api.pull(parent)).rejects.toThrow("confirmed eligible provider publication");
    run("approve", { ...launch, reviewer: "Curator" });
    if (channel === "instagram") {
      const wrong = join(dir, "different.jpg");
      writeFileSync(wrong, changedPoster);
      await expect(deliver(workspace, brief.id, { ...launch, intent: "rehearse", path: wrong }, { social }))
        .rejects.toThrow(/differ|match|review|jpeg|file/i);
      expect(run("action", { id: parent.postId })).toMatchObject({ state: { phase: "Approved", attempts: 0 } });
    }
    const result = await deliver(workspace, brief.id, { ...launch, intent: "rehearse", path }, { social });
    if (channel === "youtube") {
      expect(result.action.state.phase).toBe("Uncertain");
      await expect(api.pull(parent)).rejects.toThrow("confirmed eligible provider publication");
      const response = await fetch(social.origin + "/_rehearsal/publish", {
        method: "POST", headers: { authorization: "Bearer rehearsal-youtube", "content-type": "application/json" },
        body: JSON.stringify({ receipt: result.action.pendingReceipt }),
      });
      expect(response.status).toBe(200);
      await response.json();
      await syncSocial(workspace, brief.id, { id: parent.postId }, social);
    }
    const post = api.inbox(parent).post;
    return { workspace, database, service, api, run, post, account, limits: product.limits, close };
  } catch (error) {
    await close();
    throw error;
  }
}

// spec/engine/index.md, "Story: Review one exact action before release"
test.each(["youtube", "instagram"] as const)("replies once to a confirmed %s comment after review and persists the reservation", async channel => {
  const { workspace, database, service, api, run, close, post } = await setup(channel);
  try {
    expect(await api.seed(parent)).toMatchObject({ seeded: true, comments: 2 });
    expect(await api.seed(parent)).toMatchObject({ seeded: false });
    const page = await api.pull(parent);
    expect(page).toMatchObject({ changed: 2, state: "complete", hasMore: false });
    expect((await api.pull(parent)).changed).toBe(0);
    const [question, refusal] = page.comments;
    expect(question).toMatchObject({ eligible: true, current: true, blocked: false });
    expect(refusal).toMatchObject({ eligible: false, blocked: true });
    expect(() => api.draft(draft(refusal))).toThrow("suppressed");
    const message = draft(question);
    expect(() => api.draft({ ...message, digest: refusal.digest })).toThrow("exact comment revision");
    expect(() => api.draft({ ...message, target: "private" })).toThrow();
    for (const text of ["@visitor Welcome", "DM us for a code", "Text me on Telegram", "Visit https://test.example/", "One\nTwo"]) {
      expect(() => api.draft({ ...message, text })).toThrow();
    }
    const { action, comment, transport } = api.draft(message);
    expect(transport).toBe(service.origin);
    expect(comment.commentId).toBe(question.commentId);
    expect(action.packet).toMatchObject({
      parent: parent.postId, kind: "comment", campaign: "opening", body: copy, target: question.commentId,
      community: { key: question.key, digest: question.digest, transport },
    });
    expect(action.state.phase).toBe("Draft");
    expect(() => api.draft(draft(question, "second"))).toThrow("existing reply");
    const approved = { id: message.id, fingerprint: action.fingerprint };
    await expect(api.release(approved)).rejects.toThrow("exact approval");
    expect(() => run("approve", approved)).toThrow();
    run("approve", { ...approved, reviewer: "Gallery editor" });
    await expect(deliver(workspace, brief.id, { ...approved, intent: "rehearse" })).rejects.toThrow("dedicated");
    await expect(api.release({ ...approved, fingerprint: "other" })).rejects.toThrow("exact approval");
    expect(service.replies()).toHaveLength(0);
    const result = await api.release(approved);
    expect(result.action.state).toEqual({ phase: "Confirmed", attempts: 1 });
    expect(result.outcome.state).toBe("confirmed");
    expect(service.replies()).toEqual([{ id: result.action.receipt, channel, receipt: post.receipt, commentId: question.commentId, text: copy }]);
    await expect(api.release(approved)).rejects.toThrow("exact approval");
    const second = new Workspace(database);
    try {
      const reopened = conversations(second, brief.id, service);
      expect(reopened.inbox(parent).comments[0]).toMatchObject({ eligible: false, actionId: "answer" });
      service.seed(post, [{ commentId: question.commentId, authorId: question.authorId, text: "Location?",
        ...(channel === "youtube" ? { threadId: question.threadId } : {}) }]);
      const next = await reopened.pull(parent);
      expect(next.comments[0]).toMatchObject({ revisions: 2, eligible: false, actionId: "answer" });
      expect(() => reopened.draft(draft(next.comments[0], "repeat"))).toThrow("already answered");
      expect(service.replies()).toHaveLength(1);
    } finally { second.close(); }
  } finally { await close(); }
});

test("a new stop observed at release suppresses linked CRM routes even after the public refusal disappears", async () => {
  const { api, run, workspace, service, post, close } = await setup("instagram");
  try {
    service.seed(post, [query]);
    const [row] = (await api.pull(parent)).comments;
    run("contact", person);
    const link = { ...parent, key: row.key, contactId: person.id, reviewer: "Curator", evidence: "Verified in the owner's membership record" };
    expect(api.link(link).suppressed).toBe(false);
    run("contact", { ...person, id: "someone", profiles: { email: "other@art.example" } });
    expect(() => api.link({ ...link, contactId: "someone" })).toThrow("Conflicting author");
    const { action } = api.draft(draft(row));
    const approved = { id: action.packet.id, fingerprint: action.fingerprint };
    run("approve", { ...approved, reviewer: "Curator" });
    service.seed(post, [query, { ...query, commentId: "108", text: "Don't reply to me." }]);
    const result = await api.release(approved);
    expect(result.outcome.state).toBe("rejected");
    expect(result.action.state).toEqual({ phase: "Approved", attempts: 0 });
    expect(service.replies()).toHaveLength(0);
    service.seed(post, [query]);
    const refreshed = await api.pull(parent);
    expect(refreshed.comments[0]).toMatchObject({ blocked: true, eligible: false });
    await expect(api.release(approved)).rejects.toThrow("suppressed");
    expect(run("contacts")).toMatchObject([{ id: "member", suppressed: true }, { id: "someone", suppressed: false }]);
    workspace.create({ brief: { ...brief, id: "other" } });
    workspace.run("other", "contact", person);
    expect(workspace.run("other", "contacts")).toMatchObject([{ suppressed: true }]);
  } finally { await close(); }
});

test("a changed comment, a missing page, identity conflicts and incomplete pages prevent posting", async () => {
  const { api, run, service, post, close } = await setup("instagram");
  try {
    service.seed(post, [query]);
    const [original] = (await api.pull(parent)).comments;
    const { action } = api.draft(draft(original));
    const release = { id: action.packet.id, fingerprint: action.fingerprint };
    run("approve", { ...release, reviewer: "Curator" });
    service.seed(post, [{ ...query, text: "Updated question" }]);
    expect((await api.release(release)).outcome.state).toBe("rejected");
    expect(api.inbox(parent).comments[0]).toMatchObject({ revisions: 2, text: "Updated question" });
    await expect(api.release(release)).rejects.toThrow("exact comment revision");
    service.seed(post, []);
    expect((await api.pull(parent)).comments[0]).toMatchObject({ current: false, eligible: false });
    service.seed(post, Array.from({ length: 26 }, (_, i) => ({ ...query, commentId: String(300 + i) })));
    const partial = await api.pull(parent);
    expect(partial).toMatchObject({ state: "partial", hasMore: true });
    expect(partial.comments.every(item => !item.eligible)).toBe(true);
    service.seed(post, [{ ...query, authorId: "888" }]);
    expect((await api.pull(parent)).state).toBe("conflict");
    service.seed(post, [query]);
    expect((await api.pull(parent)).comments[0]).toMatchObject({ conflict: true, eligible: false });
    service.seed(post, [query, { ...query, text: "Conflicting duplicate" }]);
    await expect(api.pull(parent)).rejects.toThrow();
    expect(api.inbox(parent).state).toBe("failed");
    expect(service.replies()).toHaveLength(0);
  } finally { await close(); }
});

// spec/engine/index.md, "Story: Freeze operations and separate product accounts"
test("checks read and send limits, transport, account and workspace status before each public reply", async () => {
  const { api, run, workspace, service, post, account, limits, close } = await setup("instagram");
  try {
    const raw = {
      id: "manual", accountId: account.id, channel: "instagram", kind: "comment", target: query.commentId,
      parent: parent.postId, campaign: "opening", body: copy, source: post.receipt,
    };
    expect(() => run("draft", raw)).toThrow("matched community");
    expect(() => run("draft", { ...raw, community: { key: "injected" } })).toThrow();
    expect(() => conversations(workspace, brief.id, "live")).toThrow("transport");
    expect(() => conversations(workspace, brief.id, { origin: "https://test.example" })).toThrow();
    await expect(api.pull({ ...parent, post })).rejects.toThrow();
    service.seed(post, [query]);
    run("limits", { ...limits, communityReads: 1 });
    const [question] = (await api.pull(parent)).comments;
    const { action } = api.draft(draft(question));
    const args = { id: action.packet.id, fingerprint: action.fingerprint };
    run("approve", { ...args, reviewer: "Curator" });
    await expect(api.release(args)).rejects.toThrow("read allowance");
    const elsewhere = conversations(workspace, brief.id, { origin: "http://127.0.0.1:12345" });
    await expect(elsewhere.release(args)).rejects.toThrow("exact approval");
    run("limits", { ...limits, sends: 0 });
    await expect(api.release(args)).rejects.toThrow("quota");
    run("limits", limits);
    run("account", { ...account, dailyCap: 1 });
    await expect(api.release(args)).rejects.toThrow("quota");
    run("account", account);
    run("lockdown", { reviewer: "Curator", reason: "Audit" });
    await expect(api.pull(parent)).rejects.toThrow("paused");
    await expect(api.release(args)).rejects.toThrow("paused");
    run("unlock", { reviewer: "Curator", reason: "Done" });
    run("challenge", { id: account.id, evidence: "Session interruption" });
    await expect(api.release(args)).rejects.toThrow("paused");
    run("resolve", { id: account.id, evidence: "Manual account check" });
    run("contact", person);
    api.link({ ...parent, key: question.key, contactId: person.id, reviewer: "Curator", evidence: "Owner confirmed the account" });
    run("stop", { contactId: person.id, reason: "Stop on all channels" });
    await expect(api.release(args)).rejects.toThrow("suppressed");
    expect(service.replies()).toHaveLength(0);
  } finally { await close(); }
});

// spec/engine/index.md, "Story: Review one exact action before release"
test("racing agents cannot repeat a reply and a reused provider receipt stays uncertain until reconciliation", async () => {
  const { workspace, api, run, service, post, close } = await setup("instagram");
  const restarted = await startCommunityEmulator();
  try {
    service.seed(post, [query]);
    const question = (await api.pull(parent)).comments[0];
    const { action } = api.draft(draft(question));
    const launch = { id: action.packet.id, fingerprint: action.fingerprint };
    run("approve", { ...launch, reviewer: "Curator" });
    expect(api.inbox(parent).comments[0]).toMatchObject({ phase: "Approved", eligible: false });
    const attempts = await Promise.allSettled([api.release(launch), api.release(launch)]);
    expect(attempts.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect(service.replies()).toHaveLength(1);
    const next = conversations(workspace, brief.id, restarted);
    restarted.seed(post, [{ ...query, authorId: "7002", commentId: "108" }]);
    const other = (await next.pull(parent)).comments[0];
    const second = next.draft(draft(other, "other")).action;
    const args = { id: second.packet.id, fingerprint: second.fingerprint };
    run("approve", { ...args, reviewer: "Editor" });
    expect(await next.release(args)).toMatchObject({
      action: { state: { phase: "Uncertain", attempts: 1 } }, outcome: { state: "uncertain" },
    });
    expect(restarted.replies()[0].id).toBe(service.replies()[0].id);
    await expect(next.release(args)).rejects.toThrow("exact approval");
    expect(() => next.draft(draft(other, "retry"))).toThrow("already answered");
    expect(run("reconcile", { id: args.id, outcome: "confirmed", evidence: "Distinct confirmation from operator", reviewer: "Editor" }))
      .toMatchObject({ state: { phase: "Confirmed", attempts: 1 } });
    expect(restarted.replies()).toHaveLength(1);
  } finally {
    await restarted.close();
    await close();
  }
});
