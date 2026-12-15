// spec/engine/index.md, "Story: Publish social posts"
// spec/engine/index.md, "A publication recovers only on an exact provider readback"
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { publicJSON, checkDecoder, checkEmulator } from "./public-status.mjs";

const accountId = "did:plc:z72i7hdynmk6r22z27h6tvur";
const receipt = "at://" + accountId + "/app.bsky.feed.post/3n4nsllwo622v";
const status = "/xrpc/app.bsky.feed.getPosts?uris=" + encodeURIComponent(receipt);
const endpoint = "https://public.api.bsky.app" + status;
const lookup = { channel: "bluesky", accountId, receipt };
const other = "did:plc:aaaaaaaaaaaaaaaaaaaaaaaa";

function measure(data, observedAt) {
  assert.equal(new Date(observedAt).toISOString(), observedAt);
  assert(Date.parse(observedAt) <= Date.now());
  assert(Array.isArray(data.posts) && data.posts.length === 1);
  const [post] = data.posts;
  assert.equal(post.uri, receipt);
  assert.equal(post.author.did, accountId);
  const { likeCount, replyCount, repostCount } = post;
  const counts = [likeCount, replyCount, repostCount];
  assert(counts.some(n => n !== undefined));
  for (const n of counts) assert(n === undefined || (Number.isSafeInteger(n) && n >= 0));
  return {
    version: 1, evidence: "anonymous-appview-post-metrics", endpoint, observedAt,
    projection: { posts: [{ uri: receipt, author: { did: accountId }, likeCount, replyCount, repostCount }] },
  };
}

function replay() {
  const raw = readFileSync(new URL("./bluesky-receipt.json", import.meta.url), "utf8");
  const saved = JSON.parse(raw);
  const sample = measure(saved.projection, saved.observedAt);
  assert.equal(raw, JSON.stringify(sample) + "\n");
  return sample;
}

async function verify(sample) {
  const [post] = sample.projection.posts;
  const binding = { uri: receipt, author: post.author };
  const payload = row => ({ posts: [row] });
  return checkDecoder({
    lookup, identity: "/xrpc/com.atproto.server.getSession", profile: { did: accountId, handle: "bsky.app" }, status,
    accepts: {
      exactMetrics: [sample.projection, { views: null, likes: post.likeCount ?? null, comments: post.replyCount ?? null, shares: post.repostCount ?? null }],
      missingCountersAreNull: [payload({ ...binding, replyCount: 0 }), { views: null, comments: 0, likes: null, shares: null }],
      zeroLikes: [payload({ ...binding, likeCount: 0 }), { views: null, comments: null, likes: 0, shares: null }],
      zeroReposts: [payload({ ...binding, repostCount: 0 }), { views: null, comments: null, likes: null, shares: 0 }],
    },
    rejects: {
      rejectedOtherOwner: payload({ ...post, author: { did: other } }),
      rejectedOtherPost: payload({ ...post, uri: receipt.slice(0, -1) + "w" }),
      rejectedNegative: payload({ ...post, repostCount: -1 }),
      rejectedText: payload({ ...post, likeCount: "843" }),
      rejectedNoCounts: payload(binding),
      rejectedMissingPost: { posts: [] },
      rejectedAmbiguousPost: { posts: [post, post] },
    },
  });
}

const args = process.argv.slice(2);
const live = args.length === 1 && args[0] === "--public";
if (args.length && !live) throw new Error("Usage: node emulators/bluesky-compat.mjs [--public]");
let stage = live ? "anonymous AppView read" : "pinned receipt";
try {
  const sample = live ? measure(await publicJSON(endpoint), new Date().toISOString()) : replay();
  stage = "post decoder and binding";
  const checks = await verify(sample);
  stage = "synthetic emulator";
  await checkEmulator("bluesky", other);
  process.stdout.write(JSON.stringify(live ? sample : {
    evidence: "offline-appview-projection", observedAt: sample.observedAt, credentialed: false,
    registryUpdated: false, ...checks, synthetic: true,
  }) + "\n");
} catch (error) {
  if (error instanceof Error && /^Unexpected result for [A-Za-z]+$/.test(error.message)) process.stderr.write(error.message + ".\n");
  process.stderr.write("Bluesky compatibility check failed during " + stage + ".\n");
  process.exitCode = 1;
}
