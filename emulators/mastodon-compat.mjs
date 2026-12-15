// spec/engine/index.md, "Story: Publish social posts"
// spec/engine/index.md, "A publication recovers only on an exact provider readback"
import { startMastodonReplay } from "./.shared/emulators/gtm/api/mastodon-replay.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { publicJSON, checkDecoder, checkEmulator } from "./public-status.mjs";

const { socialMetrics } = await import("../packages/engine/src/social.vibe");
const accountId = "13179";
const receipt = "117762358651459689";
const status = "/api/v1/statuses/" + receipt;
const endpoint = "https://mastodon.social" + status;
const lookup = { channel: "mastodon", accountId, receipt };

function measurement(post, observedAt) {
  assert.equal(new Date(observedAt).toISOString(), observedAt);
  assert(Date.parse(observedAt) <= Date.now());
  assert.equal(post.id, receipt);
  assert.equal(post.account.id, accountId);
  const { favourites_count, replies_count, reblogs_count } = post;
  for (const n of [favourites_count, replies_count, reblogs_count]) assert(Number.isSafeInteger(n) && n >= 0);
  return {
    version: 1, evidence: "anonymous-public-status-metrics", endpoint, observedAt,
    projection: { id: receipt, account: { id: accountId }, favourites_count, replies_count, reblogs_count },
  };
}

async function capture() {
  const data = await publicJSON(endpoint);
  assert.equal(data.visibility, "public");
  return measurement(data, new Date().toISOString());
}

function replay() {
  const raw = readFileSync(new URL("./.shared/emulators/gtm/fixtures/mastodon-receipt.json", import.meta.url), "utf8");
  const saved = JSON.parse(raw);
  const sample = measurement(saved.projection, saved.observedAt);
  assert.equal(raw, JSON.stringify(sample) + "\n");
  return sample;
}

async function checkSharedReplay(post) {
  const identity = "/api/v1/accounts/verify_credentials";
  const service = await startMastodonReplay(post);
  try {
    assert.deepEqual(await socialMetrics(lookup, service), {
      views: null, likes: post.favourites_count, comments: post.replies_count, shares: post.reblogs_count,
    });
    assert.deepEqual(service.routes, [identity, status]);
    for (const scenario of ["owner", "receipt", "count"]) {
      service.select(scenario);
      await assert.rejects(socialMetrics(lookup, service), { message: "No verified metrics for this social account and receipt." });
      assert.deepEqual(service.routes, [identity, status]);
    }
  } finally {
    await service.close();
  }
}

async function verify(post) {
  return checkDecoder({
    lookup, identity: "/api/v1/accounts/verify_credentials", profile: { id: accountId }, status,
    accepts: {
      exactMetrics: [post, { views: null, likes: post.favourites_count, comments: post.replies_count, shares: post.reblogs_count }],
      zeroCounters: [{ ...post, favourites_count: 0, replies_count: 0, reblogs_count: 0 }, { views: null, likes: 0, comments: 0, shares: 0 }],
    },
    rejects: {
      rejectedOtherOwner: { ...post, account: { id: "13178" } },
      rejectedOtherPost: { ...post, id: "117762358651459688" },
      rejectedNegative: { ...post, replies_count: -1 },
      rejectedMissing: { ...post, favourites_count: undefined },
      rejectedText: { ...post, favourites_count: "843" },
    },
  });
}

const args = process.argv.slice(2);
const live = args.length === 1 && args[0] === "--public";
if (args.length && !live) throw new Error("Usage: node emulators/mastodon-compat.mjs [--public]");
let stage = live ? "anonymous public read" : "pinned receipt";
try {
  const sample = live ? await capture() : replay();
  stage = "status decoder and binding";
  await checkSharedReplay(sample.projection);
  const checks = await verify(sample.projection);
  stage = "synthetic emulator";
  await checkEmulator("mastodon", "987");
  process.stdout.write(JSON.stringify(live ? sample : {
    evidence: "offline-status-projection", observedAt: sample.observedAt, credentialed: false,
    registryUpdated: false, exactMetrics: checks.exactMetrics, rejectedOtherOwner: checks.rejectedOtherOwner,
    rejectedOtherPost: checks.rejectedOtherPost, synthetic: true,
  }) + "\n");
} catch (error) {
  if (error instanceof Error && /^Unexpected result for [A-Za-z]+$/.test(error.message)) process.stderr.write(error.message + ".\n");
  process.stderr.write("Mastodon compatibility check failed during " + stage + ".\n");
  process.exitCode = 1;
}
