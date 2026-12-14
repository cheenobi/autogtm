// spec/engine/index.md, "Story: Publish reviewed social content and reconcile delivery"
import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { readPublish } from "../src/social-input.ts";
import { publication } from "../src/social-metrics.ts";
import { publishSocial, reelExample, socialExamples, socialMetrics, startSocialEmulator } from "../src/social.ts";

const lookup = (receipt: string | undefined) => ({ channel: "instagram", accountId: reelExample.accountId, receipt });
const review = () => ({ caption: reelExample.text, submittedAt: Date.now() });
const counts = { views: 83, likes: 7, comments: 0, shares: 2 };

it("publishes a single Reel from the approved URL, checks the exact media and preserves the photo workflow", async () => {
  const service = await startSocialEmulator();
  try {
    const audit = review();
    const result = await publishSocial(reelExample, service);
    expect(result).toMatchObject({ state: "confirmed", receipt: "100002" });
    const jobs = service.reels();
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ id: "100001", status: "PUBLISHED", statusReads: 1, lookups: 1, mediaId: result.receipt });
    expect(jobs[0].request).toEqual({
      media_type: "REELS", share_to_feed: false, video_url: reelExample.videoUrl, caption: reelExample.text,
    });
    const media = lookup(result.receipt);
    expect(await publication(media, service, undefined, audit)).toEqual({ receipt: result.receipt, result: counts });
    await expect(publication(media, service, undefined, { ...audit, caption: "Unrelated" })).rejects.toThrow();
    await expect(publication(media, service, undefined, { ...audit, submittedAt: audit.submittedAt - 2 * 86_400_000 })).rejects.toThrow();
    await expect(publication(media, service, undefined, { ...audit, submittedAt: audit.submittedAt + 600_000 })).rejects.toThrow();
    const photo = await publishSocial(socialExamples.instagram, service);
    expect(photo.state).toBe("confirmed");
    expect(await socialMetrics(lookup(photo.receipt), service)).toEqual(counts);
    await expect(publication(lookup(photo.receipt), service, undefined, audit)).rejects.toThrow();
    const duplicate = await fetch(service.origin + "/v27.0/103/media_publish", {
      method: "POST", headers: { authorization: "Bearer rehearsal-instagram", "content-type": "application/json" },
      body: JSON.stringify({ creation_id: jobs[0].id }),
    });
    expect(duplicate.status).toBe(400);
    await duplicate.arrayBuffer();
    expect(service.reels()).toHaveLength(1);
  } finally { await service.close(); }
});

it.each([
  ["pending", "takeover", "IN_PROGRESS"], ["ready-later", "takeover", "FINISHED"],
  ["published", "takeover", "PUBLISHED"], ["rejected", "rejected", "ERROR"], ["expired", "rejected", "EXPIRED"],
  ["unknown", "uncertain", "UNKNOWN"], ["conflict", "uncertain", "FINISHED"],
])("never publishes during a %s observation or a later container lookup", async (scenario, state, status) => {
  const service = await startSocialEmulator(0, 100000, undefined, scenario);
  try {
    const audit = review();
    const result = await publishSocial(reelExample, service);
    expect(result).toMatchObject({ state, receipt: "container:100001" });
    await expect(socialMetrics(lookup(result.receipt), service)).rejects.toThrow();
    await expect(publication(lookup(result.receipt), service, undefined, audit)).rejects.toThrow();
    expect(service.reels()).toMatchObject([{ status, statusReads: 2, lookups: 0 }]);
    expect(service.reels()[0]).not.toHaveProperty("mediaId");
  } finally { await service.close(); }
});

it.each(["ambiguous", "same-id"])("holds a %s acknowledgement without guessing the media from matching captions", async scenario => {
  const service = await startSocialEmulator(0, 100000, undefined, scenario);
  try {
    const audit = review();
    const result = await publishSocial(reelExample, service);
    expect(result).toMatchObject({ state: "uncertain", receipt: "container:100001" });
    await expect(publication(lookup(result.receipt), service, undefined, audit)).rejects.toThrow();
    expect(service.reels()).toMatchObject([{ status: "PUBLISHED", mediaId: "100002", lookups: 0 }]);
  } finally { await service.close(); }
});

it.each(["wrong-caption", "wrong-account", "wrong-media", "wrong-surface", "wrong-type", "unexpected-feed", "stale", "partial"])(
  "keeps a %s publication unverified even with an acknowledged media ID", async scenario => {
    const service = await startSocialEmulator(0, 100000, undefined, scenario);
    try {
      const audit = review();
      const result = await publishSocial(reelExample, service);
      expect(result).toMatchObject({ state: "uncertain", receipt: "container:100001:media:100002" });
      await expect(publication(lookup(result.receipt), service, undefined, audit)).rejects.toThrow();
      expect(service.reels()).toMatchObject([{ status: "PUBLISHED", mediaId: "100002", lookups: scenario === "partial" ? 1 : 2 }]);
    } finally { await service.close(); }
  },
);

it("recovers a delayed readback with the same acknowledged ID and no repeated write", async () => {
  const service = await startSocialEmulator(0, 100000, undefined, "delayed");
  try {
    const audit = review();
    const result = await publishSocial(reelExample, service);
    expect(result).toMatchObject({ state: "uncertain", receipt: "container:100001:media:100002" });
    await expect(socialMetrics(lookup(result.receipt), service)).rejects.toThrow();
    for (const receipt of ["container:100001:media:100001", "container:../me:media:100002", "container:100001:media:100002?x"]) {
      await expect(publication(lookup(receipt), service, undefined, audit)).rejects.toThrow();
    }
    expect(await publication(lookup(result.receipt), service, undefined, audit)).toEqual({ receipt: "100002", result: counts });
    expect(service.reels()).toMatchObject([{ id: "100001", mediaId: "100002", statusReads: 2, lookups: 2 }]);
  } finally { await service.close(); }
});

it("rejects ambiguous formats, unsafe URLs, mismatched bytes and operator-supplied scenarios before upload", async () => {
  const service = await startSocialEmulator();
  try {
    const { videoUrl, videoBase64 } = reelExample;
    for (const patch of [
      { imageUrl: socialExamples.instagram.imageUrl }, { scenario: "success" }, { share_to_feed: true },
      { videoBase64: videoBase64 + "\n" }, { videoBase64: "" }, { videoBase64: "not-video" },
      { videoUrl: videoUrl + "?token=sensitive" }, { videoUrl: videoUrl + "#tag" },
      { videoUrl: videoUrl.replace("https:", "http:") }, { videoUrl: videoUrl.replace("media.", "other.") },
      { videoUrl: videoUrl.replace("media.", "user@media.") }, { videoUrl: videoUrl.replace(".mp4", ".mov") },
      { videoUrl: videoUrl.replace(".com/", ".com/other/../") }, { videoUrl: "https://media.example.com/movie.mp4" },
      { videoUrl: "https://media.example.com/" + "f".repeat(64) + ".mp4" }, { text: "x".repeat(2201) }, { text: "@another" },
    ]) {
      const outcome = await publishSocial({ ...reelExample, ...patch }, service);
      expect(outcome.state).toBe("rejected");
      expect(outcome.text).not.toContain("sensitive");
    }
    const bytes = Buffer.alloc(16 * 1024 * 1024 + 1);
    Buffer.from(videoBase64, "base64").copy(bytes);
    const digest = createHash("sha256").update(bytes).digest("hex");
    expect(() => readPublish({ ...reelExample, videoBase64: bytes.toString("base64"),
      videoUrl: "https://media.example.com/" + digest + ".mp4" }, service.origin)).toThrow("16 MiB");
    expect(service.reels()).toEqual([]);
    await expect(startSocialEmulator(0, 100000, undefined, "unsupported")).rejects.toThrow();
  } finally { await service.close(); }
});
