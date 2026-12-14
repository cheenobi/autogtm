// spec/engine/index.md, "Story: Attribute responses and honor opt-outs"
// spec/engine/index.md, "Story: Publish reviewed social content and reconcile delivery"
import { readFileSync } from "node:fs";
import { Schema as S } from "effect";
import { expect, it } from "vitest";
import { pageLimit, readPull, readReceipt, readReply, reserveReply } from "../src/community-input.ts";
import { mediaPage, readMediaComments, readThreads, threadPage } from "../src/community-read.ts";
import { communityReplyFingerprint, pullCommunity, replyCommunity, type CommunityPost } from "../src/community.ts";
import { socialExamples } from "../src/social-input.ts";
import { decodeSocialResponse } from "../src/social-network.ts";

const service = { origin: "http://127.0.0.1:8200" };
const video: CommunityPost = {
  channel: "youtube", accountId: socialExamples.youtube.accountId, receipt: "workshop123", state: "confirmed",
};
const image: CommunityPost = {
  channel: "instagram", accountId: socialExamples.instagram.accountId, receipt: "710", state: "confirmed",
};
const media = { id: image.receipt, owner: { id: image.accountId }, username: "workshop", is_comment_enabled: true };
const row = {
  id: "711", from: { id: "712", username: "visitor" }, media: { id: image.receipt },
  text: "Where?", timestamp: "2026-12-01T00:00:00+0000", hidden: false,
};
const parent = {
  channelId: video.accountId, videoId: video.receipt, textDisplay: "When?", updatedAt: "2026-01-01T00:00:00Z",
  authorChannelId: { value: "UC" + "b".repeat(22) },
};
const thread = {
  channelId: video.accountId, videoId: video.receipt, isPublic: true, canReply: true, totalReplyCount: 0,
  topLevelComment: { id: "UgParent", snippet: parent },
};

function youtube(snippet: object) {
  const bytes = Buffer.from(JSON.stringify({ items: [{ id: "UgThread", snippet }] }));
  return readThreads(video, 1, decodeSocialResponse(bytes, threadPage)).comments;
}

function instagram(data: object[], limit = 25) {
  const bytes = Buffer.from(JSON.stringify({ data, paging: { next: "https://example.invalid/never-follow" } }));
  return readMediaComments(image, limit, media, decodeSocialResponse(bytes, mediaPage));
}

// spec/engine/index.md, "Story: Attribute responses and honor opt-outs"
it("requires the YouTube channel, video, parent, identifiable author and text in the same public thread", () => {
  expect(youtube(thread)).toMatchObject([{
    threadId: "UgThread", commentId: "UgParent", authorId: parent.authorChannelId.value, canReply: true,
  }]);
  for (const fields of [{ videoId: "otherpost12" }, { channelId: parent.authorChannelId.value }]) {
    expect(() => youtube({ ...thread, ...fields })).toThrow();
  }
  const top = (fields: object) => youtube({
    ...thread, topLevelComment: { id: "UgParent", snippet: { ...parent, ...fields } },
  });
  for (const fields of [
    { parentId: "UgOther" }, { videoId: "otherpost12" }, { channelId: parent.authorChannelId.value },
    { authorChannelId: undefined }, { textDisplay: " " }, { moderationStatus: "heldForReview" }, { updatedAt: "unknown" },
  ]) expect(() => top(fields)).toThrow();
  expect(top({ authorChannelId: { value: video.accountId } })).toEqual([]);
  for (const fields of [{ isPublic: false }, { canReply: false }, { totalReplyCount: 1 }]) {
    expect(youtube({ ...thread, ...fields })[0].canReply).toBe(false);
  }
  expect(top({ imageUrl: "https://example.invalid" })[0].canReply).toBe(false);
  expect(top({ textDisplay: "Please stop" })[0]).toMatchObject({ kind: "stop", suppressed: true, canReply: false });
});

// spec/engine/index.md, "Story: Attribute responses and honor opt-outs"
it("keeps Instagram identities scoped, detects conflicting revisions, and applies refusals before deduplication", () => {
  const page = instagram([row, row, { ...row, id: "740", from: { id: "731", username: "WORKSHOP" } },
    { ...row, id: "743", user: { id: image.accountId } }]);
  expect(page.hasMore).toBe(true);
  expect(page.comments).toHaveLength(1);
  expect(JSON.stringify(page)).not.toContain("example.invalid");
  const [before] = page.comments;
  expect(before).toMatchObject({ authorId: row.from.id, text: row.text, suppressed: false, canReply: true });
  expect(() => instagram([row, row], 1)).toThrow();
  expect(() => instagram([row, { ...row, text: "STOP" }])).toThrow();
  for (const fields of [{ media: { id: "798" } }, { from: undefined }, { parent_id: "799" }, { id: "../me" }]) {
    expect(() => instagram([{ ...row, ...fields }])).toThrow();
  }
  for (const fields of [{ hidden: true }, { replies: { data: [{ id: "713" }] } }]) {
    expect(instagram([{ ...row, ...fields }]).comments[0].canReply).toBe(false);
  }
  for (const text of ["STOP", "No thanks", "I am 15", "I reported you", "Please don’t reply", "Stop replying"]) {
    const after = instagram([{ ...row, text }, { ...row, id: "720" }]).comments;
    expect(after[0].key).toBe(before.key);
    expect(after[0].digest).not.toBe(before.digest);
    expect(after.map(comment => [comment.suppressed, comment.canReply])).toEqual([[true, false], [true, false]]);
    expect(() => communityReplyFingerprint({ comment: after[1], text: "Room 12" }, service)).toThrow();
  }
});

// spec/engine/index.md, "Story: Publish reviewed social content and reconcile delivery"
it("requires a distinct provider receipt and refuses an inconsistent acknowledgement", () => {
  const input = { comment: youtube(thread)[0], text: "Room 12" };
  const snippet = {
    parentId: input.comment.commentId, channelId: video.accountId, authorChannelId: { value: video.accountId },
    textOriginal: input.text,
  };
  const id = "UgParent.Reply";
  expect(readReceipt(input, { id, snippet })).toBe(id);
  for (const fields of [
    { parentId: "UgThread" }, { channelId: parent.authorChannelId.value }, { authorChannelId: parent.authorChannelId },
    { textOriginal: "Edited" }, { videoId: "otherpost12" }, { moderationStatus: "heldForReview" },
  ]) expect(() => readReceipt(input, { id, snippet: { ...snippet, ...fields } })).toThrow();
  const ig = { comment: instagram([row]).comments[0], text: input.text };
  expect(readReceipt(ig, { id: "740" })).toBe("740");
  for (const invalid of [{}, { id: row.id }, { id: image.receipt }, { id: "740", parent_id: "739" }]) {
    expect(() => readReceipt(ig, invalid)).toThrow();
  }
});

// spec/engine/index.md, "Story: Publish reviewed social content and reconcile delivery"
it("documents the selected channels, bounds and official references", () => {
  const path = new URL("../../../resources/social/community.json", import.meta.url);
  const source = S.Struct({
    channels: S.Record(S.String, S.Struct({ tokenEnv: S.String, docs: S.NonEmptyArray(S.String) })),
    limits: S.Struct({ maximumPageSize: S.Int }),
  });
  const data = S.decodeUnknownSync(source)(JSON.parse(readFileSync(path, "utf8")));
  expect(data.limits.maximumPageSize).toBe(pageLimit);
  expect(Object.keys(data.channels).sort()).toEqual(["instagram", "youtube"]);
  for (const [channel, entry] of Object.entries(data.channels)) {
    expect(entry.tokenEnv).toBe("AUTOGTM_SOCIAL_" + channel.toUpperCase() + "_TOKEN");
    const origin = channel === "youtube" ? "https://developers.google.com" : "https://developers.facebook.com";
    for (const raw of entry.docs) expect(new URL(raw).origin).toBe(origin);
  }
});

// spec/engine/index.md, "Story: Publish reviewed social content and reconcile delivery"
it("binds review to the exact destination, comment and answer, and requires a matching clearance", () => {
  for (const comment of [youtube(thread)[0], instagram([row]).comments[0]]) {
    const input = { comment, text: "Room 12" };
    const fingerprint = communityReplyFingerprint(input, service);
    const prepared = readReply(input, service);
    expect(prepared.digest).toBe(fingerprint);
    expect(communityReplyFingerprint(input, { origin: "http://127.0.0.1:8300" })).not.toBe(fingerprint);
    input.text = "Other answer";
    expect(communityReplyFingerprint(input, service)).not.toBe(fingerprint);
    expect(prepared.data.text).toBe("Room 12");
    const { post, authorId, commentId, digest, key } = comment;
    const claim = { ...post, key, digest, commentId, authorId, fingerprint };
    const review = { state: "reserved", reviewedBy: "owner", fingerprint, suppressed: false } as const;
    expect(() => reserveReply(() => review, claim)).not.toThrow();
    for (const invalid of [
      { suppressed: true }, { state: "approved" }, { fingerprint: "a".repeat(64) }, { reviewedBy: "" }, { extra: true },
    ]) expect(() => reserveReply(() => Object.assign({ ...review }, invalid), claim)).toThrow(/approval/);
    expect(() => reserveReply(() => undefined, claim)).toThrow(/approval/);
    expect(readPull({ post, seen: [digest] }, service).seen.has(digest)).toBe(true);
  }
});

// spec/engine/index.md, "Story: Publish reviewed social content and reconcile delivery"
it("refuses invalid receipts, examples for live use, unreviewable text and input extensions before connection", async () => {
  for (const post of [image, video]) {
    for (const limit of [0, 26, 1.5]) await expect(pullCommunity({ post, limit }, service)).rejects.toThrow();
    for (const receipt of ["../me", "upload:" + post.receipt, "container:" + post.receipt]) {
      await expect(pullCommunity({ post: { ...post, receipt } }, service)).rejects.toThrow();
    }
    await expect(pullCommunity({ post }, "live")).rejects.toThrow(/rehearsal only/);
    await expect(pullCommunity({ post }, { origin: service.origin + "/x" })).rejects.toThrow();
    await expect(pullCommunity({ post, seen: ["unknown"] }, service)).rejects.toThrow();
  }
  const comment = instagram([row]).comments[0];
  const input = { comment, text: "Room 12" };
  for (const change of [
    { targets: [comment] }, { token: "private" }, { comment: { ...comment, suppressed: true } },
    { comment: { ...comment, post: { ...image, state: "uncertain" } } }, { comment: { ...comment, authorId: image.accountId } },
    ...["", " ", "x".repeat(501), "@someone", "＠someone", "https://example.com", "a\nb"].map(text => ({ text })),
  ]) {
    const value = Object.assign({ ...input }, change);
    expect(() => communityReplyFingerprint(value, service)).toThrow(/Invalid comment/);
    expect((await replyCommunity(value, () => undefined, service)).state).toBe("rejected");
  }
});
