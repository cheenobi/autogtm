// spec/engine/index.md, "Story: Publish reviewed social content and reconcile delivery"
import { expect, it } from "vitest";
import { publication } from "../src/social-metrics.ts";
import { publishSocial, reelExample, socialExamples, socialMetrics, startSocialEmulator } from "../src/social.ts";

type Snapshot = ReturnType<Awaited<ReturnType<typeof startSocialEmulator>>["snapshot"]>;

async function exercise() {
  const service = await startSocialEmulator(0, 100000, undefined, "delayed");
  try {
    const receipts = [];
    const audit = { submittedAt: Date.now(), caption: reelExample.text };
    for (const input of [...Object.values(socialExamples), reelExample]) {
      const result = await publishSocial(input, service);
      if (!result.receipt) throw new Error("Missing rehearsal receipt");
      receipts.push({ channel: input.channel, accountId: input.accountId, receipt: result.receipt });
    }
    return { receipts, snapshot: service.snapshot(), audit };
  } finally { await service.close(); }
}

function encode(snapshot: Snapshot): unknown {
  const text = JSON.stringify(snapshot);
  for (const value of [
    reelExample.text, reelExample.videoUrl, reelExample.videoBase64, socialExamples.instagram.imageUrl,
    socialExamples.youtube.title, "127.0.0.1", "https://", "Bearer", "upload_token", "upload_id", '"key"',
  ]) expect(text).not.toContain(value);
  return JSON.parse(text);
}

it("restores all local providers across restarts and reconciles a delayed Reel and both creator uploads", async () => {
  const { receipts, snapshot, audit } = await exercise();
  const service = await startSocialEmulator(0, 30, encode(snapshot));
  let restored: Snapshot;
  try {
    expect(service.snapshot()).toEqual(snapshot);
    for (const request of receipts) {
      const { channel, receipt } = request;
      if (channel === "youtube" || channel === "tiktok") {
        await expect(socialMetrics(request, service)).rejects.toThrow();
        const response = await fetch(service.origin + "/_rehearsal/publish", {
          method: "POST", headers: { authorization: "Bearer rehearsal-" + channel, "content-type": "application/json" },
          body: JSON.stringify({ receipt }),
        });
        expect(response.status).toBe(200);
        await response.arrayBuffer();
      }
      if (receipt.startsWith("container:")) {
        await expect(publication(request, service, undefined, { ...audit, caption: "Different" })).rejects.toThrow();
        const result = await publication(request, service, undefined, audit);
        expect(result.receipt).toBe("100010");
        expect(result.result.likes).toBe(7);
      } else {
        expect((await socialMetrics(request, service)).likes).toBe(7);
      }
    }
    restored = service.snapshot();
    expect(restored.sequence).toBe(snapshot.sequence);
    expect(restored.posts.length).toBe(receipts.length);
  } finally { await service.close(); }
  const next = await startSocialEmulator(0, 100000, encode(restored));
  try {
    expect(next.snapshot()).toEqual(restored);
    for (const request of receipts) {
      if (request.channel === "youtube" || request.channel === "tiktok") {
        expect((await socialMetrics(request, next)).views).toBe(83);
      }
    }
    expect((await publishSocial(socialExamples.x, next)).receipt).toBe("100011");
  } finally { await next.close(); }
});

it("rejects tampered state, duplicate IDs, credential fields and nonlocal URLs before listening", async () => {
  const { snapshot } = await exercise();
  const job = snapshot.reels.jobs[0];
  const upload = snapshot.uploads[0];
  for (const patch of [
    { version: 99 }, { sequence: -1 }, { sequence: 100000 }, { origin: "https://example.invalid" },
    { posts: [...snapshot.posts, snapshot.posts[0]] }, { posts: [["https://example.invalid", "instagram"]] },
    { containers: [job.id] }, { containers: ["500", "500"] },
    { uploads: [{ ...upload, key: "session" }] }, { uploads: [{ ...upload, size: 16_777_217 }] },
    { uploads: [{ ...upload, receipt: "upload:other" }] }, { uploads: [...snapshot.uploads, upload] },
    { reels: { ...snapshot.reels, mode: "unknown-mode" } },
    ...[
      { video_url: "https://example.invalid" }, { caption: "Raw" }, { timestamp: "2025-02-31T15:12:04.000Z" },
      { status: "IN_PROGRESS" }, { mediaId: "100001" }, { mediaId: job.id }, { captionDigest: "abc" },
    ].map(change => ({ reels: { ...snapshot.reels, jobs: [{ ...job, ...change }] } })),
  ]) {
    await expect(startSocialEmulator(0, 100000, { ...snapshot, ...patch })).rejects.toThrow("Invalid social rehearsal state");
  }
});
