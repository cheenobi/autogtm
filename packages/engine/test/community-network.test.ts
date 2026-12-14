// spec/engine/index.md, "Story: Publish reviewed social content and reconcile delivery"
// spec/engine/index.md, "Story: Attribute responses and honor opt-outs"
import { createServer, type RequestListener } from "node:http";
import { expect, it } from "vitest";
import { communityReplyFingerprint, pullCommunity, replyCommunity, type CommunityPost } from "../src/community.ts";
import { socialExamples } from "../src/social-input.ts";

async function serve(listener: RequestListener) {
  const server = createServer(listener);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No loopback address");
  const close = () => new Promise<void>(resolve => {
    server.close(() => resolve());
    server.closeAllConnections();
  });
  return { origin: "http://127.0.0.1:" + address.port, close };
}

// spec/engine/index.md, "Story: Publish reviewed social content and reconcile delivery"
it("keeps lost or ambiguous Instagram acknowledgements uncertain without redirects, retries or leaked details", async () => {
  const accountId = socialExamples.instagram.accountId;
  const post: CommunityPost = { channel: "instagram", accountId, receipt: "710", state: "confirmed" };
  const media = { id: post.receipt, owner: { id: accountId }, username: "workshop", is_comment_enabled: true };
  const row = {
    id: "711", from: { id: "712", username: "visitor" }, media: { id: post.receipt },
    text: "Where?", timestamp: "2026-12-01T00:00:00+0000", hidden: false,
  };
  const requests: string[] = [];
  let code = 200;
  let response = "";
  const service = await serve((req, res) => {
    const path = req.url?.split("?")[0];
    requests.push(req.method + " " + path + " " + req.headers.authorization);
    res.setHeader("content-type", "application/json");
    if (path === "/v27.0/me") return res.end(JSON.stringify({ instagram_business_account: { id: accountId } }));
    if (path === "/v27.0/710") return res.end(JSON.stringify(media));
    if (path === "/v27.0/710/comments") return res.end(JSON.stringify({ data: [row] }));
    if (code === 0) return res.destroy();
    if (code === 307) res.setHeader("location", "/redirect");
    res.writeHead(code);
    res.end(response);
  });
  try {
    const [comment] = (await pullCommunity({ post }, service)).comments;
    const input = { comment, text: "Room 12." };
    const fingerprint = communityReplyFingerprint(input, service);
    for (const [status, body, expected] of [
      [0, "", "uncertain"], [307, "", "uncertain"], [401, "", "takeover"], [403, "", "takeover"],
      [400, "", "rejected"], [429, "", "rejected"], [503, "", "uncertain"], [408, "", "uncertain"],
      [201, "partial", "uncertain"], [200, { id: "711" }, "uncertain"], [200, { id: "710" }, "uncertain"],
      [200, { id: "713", error: "private" }, "uncertain"], [200, { id: "714", extra: "z".repeat(262144) }, "uncertain"],
      [200, { id: "715" }, "confirmed"],
    ] as const) {
      code = status;
      response = typeof body === "string" ? body || "private" : JSON.stringify(body);
      requests.length = 0;
      const outcome = await replyCommunity(input, () => ({
        state: "reserved", fingerprint, reviewedBy: "owner", suppressed: false,
      }), service);
      expect(outcome.state).toBe(expected);
      expect(outcome.receipt).toBe(expected === "confirmed" ? "715" : undefined);
      expect(JSON.stringify(outcome)).not.toContain("private");
      expect(requests).toEqual([
        "GET /v27.0/me Bearer rehearsal-instagram", "GET /v27.0/710 Bearer rehearsal-instagram",
        "GET /v27.0/710/comments Bearer rehearsal-instagram", "POST /v27.0/711/replies Bearer rehearsal-instagram",
      ]);
    }
  } finally {
    await service.close();
  }
});

// spec/engine/index.md, "Story: Attribute responses and honor opt-outs"
// spec/engine/index.md, "Story: Publish reviewed social content and reconcile delivery"
it("refuses mismatched YouTube ownership before send and checks the resulting author, parent, text and receipt", async () => {
  const accountId = socialExamples.youtube.accountId;
  const author = "UC" + "b".repeat(22);
  const post: CommunityPost = { channel: "youtube", accountId, receipt: "workshop123", state: "confirmed" };
  const video = {
    id: post.receipt, snippet: { channelId: accountId }, status: { privacyStatus: "public", uploadStatus: "processed" },
  };
  const snippet = {
    channelId: accountId, videoId: post.receipt, textDisplay: "Where?", updatedAt: "2026-01-01T00:00:00Z",
    authorChannelId: { value: author },
  };
  const thread = { id: "UgThread", snippet: {
    channelId: accountId, videoId: post.receipt, isPublic: true, canReply: true, totalReplyCount: 0,
    topLevelComment: { id: "UgParent", snippet },
  } };
  const answer = { parentId: "UgParent", textOriginal: "Room 12.", authorChannelId: { value: accountId }, channelId: accountId };
  const ack = { id: "UgParent.Reply", snippet: answer };
  let videos: object[] = [video];
  let result: object = ack;
  let writes = 0;
  const service = await serve((req, res) => {
    res.setHeader("content-type", "application/json");
    if (req.method === "POST") {
      writes++;
      return res.end(JSON.stringify(result));
    }
    const items = req.url?.startsWith("/youtube/v3/channels?") ? [{ id: accountId }] :
      req.url?.startsWith("/youtube/v3/videos?") ? videos : [thread];
    res.end(JSON.stringify({ items }));
  });
  try {
    const [comment] = (await pullCommunity({ post }, service)).comments;
    const input = { comment, text: answer.textOriginal };
    const fingerprint = communityReplyFingerprint(input, service);
    const attempt = () => replyCommunity(input, () => ({
      state: "reserved", fingerprint, reviewedBy: "owner", suppressed: false,
    }), service);
    for (videos of [[], [video, video], [{ ...video, id: "workshop124" }], [{ ...video, snippet: { channelId: author } }],
      [{ ...video, status: { ...video.status, uploadStatus: "uploaded" } }],
      [{ ...video, status: { ...video.status, privacyStatus: "private" } }]]) {
      expect((await attempt()).state).toBe("rejected");
    }
    expect(writes).toBe(0);
    videos = [video];
    for (result of [{}, { ...ack, id: "UgParent" }, { ...ack, id: "UgThread" },
      ...[{ parentId: "UgThread" }, { authorChannelId: { value: author } }, { channelId: author },
        { videoId: "workshop124" }, { textOriginal: "Changed" }, { moderationStatus: "heldForReview" }]
        .map(fields => ({ ...ack, snippet: { ...answer, ...fields } }))]) {
      const outcome = await attempt();
      expect(outcome.state).toBe("uncertain");
      expect(outcome.receipt).toBeUndefined();
    }
    expect(writes).toBe(9);
  } finally {
    await service.close();
  }
});
