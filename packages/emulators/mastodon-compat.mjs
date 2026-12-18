// spec/engine/index.md, "Story: Publish social posts"
// spec/engine/index.md, "A publication recovers only on an exact provider readback"
import "./shared.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { publicJSON, checkDecoder, checkEmulator } from "./public-status.mjs";

const { startMastodonReplay } = await import("./.shared/emulators/gtm/fixtures/provider-http.vibe");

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

async function verify(post) {
  return checkDecoder({
    lookup, service: await startMastodonReplay(post), identity: "/api/v1/accounts/verify_credentials", status,
    accepts: {
      exactMetrics: ["exact", { views: null, likes: post.favourites_count, comments: post.replies_count, shares: post.reblogs_count }],
      zeroCounters: ["zero", { views: null, likes: 0, comments: 0, shares: 0 }],
    },
    rejects: {
      rejectedOtherOwner: "owner", rejectedOtherPost: "receipt", rejectedNegative: "count",
      rejectedMissing: "missing", rejectedText: "text",
    },
  });
}

const args = process.argv.slice(2);
const live = args.length === 1 && args[0] === "--public";
if (args.length && !live) throw new Error("Usage: node packages/emulators/mastodon-compat.mjs [--public]");
let stage = live ? "anonymous public read" : "pinned receipt";
try {
  const sample = live ? await capture() : replay();
  stage = "status decoder and binding";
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
