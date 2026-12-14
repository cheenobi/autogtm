// spec/engine/index.md, "Story: Attribute responses and honor opt-outs"
// spec/engine/index.md, "Story: Publish reviewed social content and reconcile delivery"
import { expect, it } from "vitest";
import {
  communityReplyFingerprint, pullCommunity, replyCommunity, startCommunityEmulator,
  type CommunityClaim, type CommunityPost, type CommunityReserve, type CommunitySeed,
} from "../src/community.ts";
import { socialExamples } from "../src/social-input.ts";

const channels = ["youtube", "instagram"] as const;
const answer = "The workshop starts at 10 on Saturday.";

function examples(channel: CommunityPost["channel"]) {
  const youtube = channel === "youtube";
  const post: CommunityPost = {
    channel, accountId: socialExamples[channel].accountId, state: "confirmed",
    receipt: youtube ? "workshop123" : "178900000000000001",
  };
  const visitor = (n: number, text: string): CommunitySeed => ({
    commentId: youtube ? "UgComment" + n : "17900000000000000" + n,
    authorId: youtube ? "UC" + String(n).padStart(22, "a") : "17800000000000000" + n, text,
    ...(youtube ? { threadId: "UgThread" + n } : {}),
  });
  return { post, visitor, question: visitor(1, "When does it start?") };
}

function approval(fingerprint: string) {
  return { state: "reserved", fingerprint, suppressed: false, reviewedBy: "workshop owner" } as const;
}

// spec/engine/index.md, "Story: Attribute responses and honor opt-outs"
it.each(channels)("pulls one bounded %s page, deduplicates revisions and never sends on ingestion", async channel => {
  const service = await startCommunityEmulator();
  try {
    const { post, visitor, question } = examples(channel);
    const owner = { ...visitor(2, "Our schedule"), authorId: post.accountId };
    const other = visitor(3, "Which room?");
    service.seed(post, [question, question, owner, other]);
    const first = await pullCommunity({ post, limit: 3 }, service);
    expect(first.hasMore).toBe(true);
    expect(first.comments).toHaveLength(1);
    const [row] = first.comments;
    expect(row).toMatchObject({ ...question, post, canReply: true, suppressed: false });
    const seen = [row.digest];
    const second = await pullCommunity({ post, seen }, service);
    expect(second).toMatchObject({ hasMore: false, comments: [other] });
    expect(second.comments[0].key).not.toBe(row.key);
    service.seed(post, [{ ...question, text: "STOP" }]);
    const edited = await pullCommunity({ post, seen }, service);
    expect(edited.comments).toMatchObject([{ key: row.key, kind: "stop", suppressed: true, canReply: false }]);
    expect(edited.comments[0].digest).not.toBe(row.digest);
    service.seed(post, [question, { ...question, text: "untrusted" }]);
    await expect(pullCommunity({ post, seen }, service)).rejects.toThrow(/^Could not verify/);
    expect(service.replies()).toEqual([]);
  } finally {
    await service.close();
  }
});

// spec/engine/index.md, "Story: Publish reviewed social content and reconcile delivery"
it.each(channels)("releases one exact %s answer to the comment ID, including under contention", async channel => {
  const service = await startCommunityEmulator();
  try {
    const { post, visitor, question } = examples(channel);
    service.seed(post, [question, visitor(2, question.text)]);
    const { comments: [comment] } = await pullCommunity({ post }, service);
    const input = { comment, text: answer };
    const approved = communityReplyFingerprint(input, service);
    const claims = new Map<string, Readonly<CommunityClaim>>();
    const reserve: CommunityReserve = claim => {
      if (claim.fingerprint !== approved || claims.has(claim.key)) return;
      claims.set(claim.key, claim);
      return approval(approved);
    };
    const results = await Promise.all([replyCommunity(input, reserve, service), replyCommunity(input, reserve, service)]);
    expect(results.map(row => row.state).sort()).toEqual(["confirmed", "rejected"]);
    expect([...claims.values()]).toEqual([{
      ...post, key: comment.key, digest: comment.digest, authorId: question.authorId,
      commentId: question.commentId, fingerprint: approved,
    }]);
    const id = results.find(row => row.state === "confirmed")?.receipt;
    expect(id).toBeTypeOf("string");
    expect(id).not.toBe(question.commentId);
    expect(service.replies()).toEqual([{ channel, receipt: post.receipt, commentId: question.commentId, text: answer, id }]);
    const page = await pullCommunity({ post }, service);
    expect(page.comments.map(row => row.canReply)).toEqual([false, true]);
    expect((await replyCommunity(input, () => approval(approved), service)).state).toBe("rejected");
    expect(service.replies()).toHaveLength(1);
  } finally {
    await service.close();
  }
});

// spec/engine/index.md, "Story: Attribute responses and honor opt-outs"
it.each(channels)("detects %s opt-outs even on a different comment by that author and rechecks before release", async channel => {
  const service = await startCommunityEmulator();
  try {
    const { post, visitor, question } = examples(channel);
    service.seed(post, [question]);
    const [comment] = (await pullCommunity({ post }, service)).comments;
    const input = { comment, text: answer };
    const approved = communityReplyFingerprint(input, service);
    let calls = 0;
    const reserve = () => {
      calls++;
      return approval(approved);
    };
    for (const text of ["STOP", "No thanks", "I am 15", "I reported you"]) {
      service.seed(post, [question, { ...visitor(2, text), authorId: question.authorId }]);
      const page = await pullCommunity({ post }, service);
      expect(page.comments).toHaveLength(2);
      for (const row of page.comments) {
        expect(row).toMatchObject({ suppressed: true, canReply: false });
        expect(() => communityReplyFingerprint({ comment: row, text: answer }, service)).toThrow();
      }
      expect((await replyCommunity(input, reserve, service)).state).toBe("rejected");
    }
    for (const rows of [[], [{ ...question, text: "Changed" }], [{ ...question, hidden: true }],
      [{ ...question, authorId: visitor(2, "").authorId }], [{ ...question, updatedAt: "2026-09-03T11:00:00Z" }],
      Array.from({ length: 25 }, (_, i) => visitor(i + 2, "Other comment")).concat(question)]) {
      service.seed(post, rows);
      expect((await replyCommunity(input, reserve, service)).state).toBe("rejected");
    }
    expect(calls).toBe(0);
    expect(service.replies()).toEqual([]);
  } finally {
    await service.close();
  }
});

// spec/engine/index.md, "Story: Publish reviewed social content and reconcile delivery"
it.each(channels)("rejects unverified %s accounts, receipts, endpoints and out-of-bounds pulls", async channel => {
  const service = await startCommunityEmulator();
  try {
    const { post, question } = examples(channel);
    service.seed(post, [question]);
    for (const limit of [0, -1, 1.5, 26]) await expect(pullCommunity({ post, limit }, service)).rejects.toThrow();
    const accountId = channel === "youtube" ? "UC" + "b".repeat(22) : "999";
    await expect(pullCommunity({ post: { ...post, accountId } }, service)).rejects.toMatchObject({ state: "takeover" });
    for (const receipt of ["", "../me", "upload:" + post.receipt, "container:" + post.receipt, "12345678901"]) {
      await expect(pullCommunity({ post: { ...post, receipt } }, service)).rejects.toThrow();
    }
    for (const changes of [{ state: "uncertain" }, { state: "reserved" }, { token: "not-allowed" }, { origin: service.origin }]) {
      await expect(pullCommunity({ post: Object.assign({ ...post }, changes) }, service)).rejects.toThrow();
    }
    for (const origin of ["", service.origin + "/", "http://localhost:8989", "https://example.invalid"]) {
      await expect(pullCommunity({ post }, { origin })).rejects.toThrow();
    }
    expect(service.replies()).toEqual([]);
  } finally {
    await service.close();
  }
});

// spec/engine/index.md, "Story: Publish reviewed social content and reconcile delivery"
// spec/engine/index.md, "Story: Attribute responses and honor opt-outs"
it.each(channels)("requires exact %s review and fresh workspace clearance for a single public reply", async channel => {
  const service = await startCommunityEmulator();
  try {
    const { post, visitor, question } = examples(channel);
    service.seed(post, [question, visitor(2, "When?")]);
    const [comment, other] = (await pullCommunity({ post }, service)).comments;
    const input = { comment, text: answer };
    const approved = communityReplyFingerprint(input, service);
    const exact = () => approval(approved);
    for (const data of [
      { ...input, text: "Another answer" }, { ...input, comment: other },
      { ...input, comment: { ...comment, text: "Other question" } }, { ...input, token: "not-allowed" },
      { ...input, comment: { ...comment, commentId: "../me" } }, { ...input, targets: [comment, other] },
      ...["", " ", "x".repeat(501), "@someone", "＠someone", "https://example.com", "a\nb"].map(text => ({ ...input, text })),
    ]) expect((await replyCommunity(data, exact, service)).state).toBe("rejected");
    for (const refuse of [
      () => undefined, () => Object.assign(approval(approved), { suppressed: true }),
      () => Object.assign(approval(approved), { reviewedBy: " " }), () => { throw new Error("private"); },
    ]) {
      const outcome = await replyCommunity(input, refuse, service);
      expect(outcome.state).toBe("rejected");
      expect(outcome.text).not.toContain("private");
    }
    expect(service.replies()).toEqual([]);
    expect((await replyCommunity(input, () => {
      input.text = "Mutated";
      comment.commentId = other.commentId;
      return approval(approved);
    }, service)).state).toBe("confirmed");
    expect(service.replies()).toMatchObject([{ commentId: question.commentId, text: answer }]);
  } finally {
    await service.close();
  }
});
