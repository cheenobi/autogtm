// spec/engine/index.md, "Story: Publish social posts"
// spec/engine/index.md, "A publication recovers only on an exact provider readback"
import assert from "node:assert/strict";
import "./shared.mjs";
import { readFileSync } from "node:fs";
import { startMastodonReplay } from "./.shared/emulators/gtm/api/mastodon-replay.ts";
import { get } from "node:https";
import "vibelang/register";

const { publishSocial, socialExamples, socialMetrics, startSocialEmulator } =
  await import("../packages/engine/src/social.vibe");

const accountId = "13179";
const receipt = "117762358651459689";
const status = "/api/v1/statuses/" + receipt;
const endpoint = "https://mastodon.social" + status;
const lookup = { channel: "mastodon", accountId, receipt };

function measurement(post, observedAt) {
  assert.equal(new Date(observedAt).toISOString(), observedAt);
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
  const response = await new Promise((resolve, reject) => {
    get(endpoint, {
      agent: false, rejectUnauthorized: true, signal: AbortSignal.timeout(12000),
      headers: { accept: "application/json", "accept-encoding": "identity" },
    }, resolve).once("error", reject);
  });
  try {
    assert.equal(response.statusCode, 200);
    assert.match(response.headers["content-type"] ?? "", /^application\/json(?:\s*;|$)/i);
    assert.equal(response.headers["content-encoding"] ?? "identity", "identity");
    let size = 0;
    const parts = [];
    for await (const part of response) {
      size += part.length;
      assert(size <= 262144);
      parts.push(part);
    }
    assert(response.complete);
    const data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(parts)));
    assert(data.visibility === "public" && !("error" in data || "errors" in data || data.success === false));
    return measurement(data, new Date().toISOString());
  } finally {
    response.destroy();
  }
}

function replay() {
  const raw = readFileSync(new URL("./.shared/emulators/gtm/fixtures/mastodon-receipt.json", import.meta.url), "utf8");
  const saved = JSON.parse(raw);
  const sample = measurement(saved.projection, saved.observedAt);
  assert.equal(raw, JSON.stringify(sample) + "\n");
  return sample;
}

async function checkDecoder(post) {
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

async function checkEmulator() {
  const service = await startSocialEmulator();
  try {
    assert.match(service.origin, /^http:\/\/127\.0\.0\.1:\d+$/);
    const example = socialExamples.mastodon;
    const result = await publishSocial(example, service);
    assert.equal(result.state, "confirmed");
    const local = { channel: "mastodon", accountId: example.accountId, receipt: result.receipt };
    assert.deepEqual(await socialMetrics(local, service), { views: null, likes: 7, comments: 0, shares: 2 });
    await assert.rejects(socialMetrics({ ...local, accountId: "987" }, service), /Authenticated account differs/);
  } finally {
    await service.close();
  }
}

const args = process.argv.slice(2);
const live = args.length === 1 && args[0] === "--public";
if (args.length && !live) throw new Error("Usage: node emulators/mastodon-compat.mjs [--public]");
let stage = live ? "anonymous public read" : "pinned receipt";
try {
  const sample = live ? await capture() : replay();
  stage = "status decoder and binding";
  await checkDecoder(sample.projection);
  stage = "synthetic emulator";
  await checkEmulator();
  process.stdout.write(JSON.stringify(live ? sample : {
    evidence: "offline-status-projection", observedAt: sample.observedAt, credentialed: false,
    registryUpdated: false, exactMetrics: true, rejectedOtherOwner: true, rejectedOtherPost: true, synthetic: true,
  }) + "\n");
} catch {
  process.stderr.write("Mastodon compatibility check failed during " + stage + ".\n");
  process.exitCode = 1;
}
