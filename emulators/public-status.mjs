// spec/engine/index.md, "Story: Publish social posts"
// spec/engine/index.md, "A publication recovers only on an exact provider readback"
import "./shared.mjs";
import assert from "node:assert/strict";
import { get } from "node:https";
import "vibelang/register";

const { publishSocial, socialExamples, socialMetrics, startSocialEmulator } =
  await import("../packages/engine/src/social.vibe");

export async function publicJSON(endpoint) {
  const url = new URL(endpoint);
  assert(url.protocol === "https:" && !url.username && !url.password && !url.port);
  assert(["mastodon.social", "public.api.bsky.app"].includes(url.hostname));
  const response = await new Promise((resolve, reject) => {
    get(url, {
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
    assert(data && typeof data === "object" && !Array.isArray(data));
    assert(!("error" in data || "errors" in data || data.success === false));
    return data;
  } finally {
    response.destroy();
  }
}

export async function checkDecoder({ lookup, service, identity, status, accepts, rejects }) {
  try {
    const verified = {};
    for (const [name, [scenario, metrics]] of Object.entries(accepts)) {
      service.select(scenario);
      try {
        assert.deepEqual(await socialMetrics(lookup, service), metrics);
        assert.deepEqual(service.routes, [identity, status]);
        assert.equal(service.attempts, 2);
      } catch {
        throw new Error("Unexpected result for " + name);
      }
      verified[name] = true;
    }
    for (const [name, scenario] of Object.entries(rejects)) {
      service.select(scenario);
      try {
        await assert.rejects(socialMetrics(lookup, service), { message: "No verified metrics for this social account and receipt." });
        assert.deepEqual(service.routes, [identity, status]);
        assert.equal(service.attempts, 2);
      } catch {
        throw new Error("Unexpected result for " + name);
      }
      verified[name] = true;
    }
    return verified;
  } finally {
    await service.close();
  }
}

export async function checkEmulator(channel, other) {
  const service = await startSocialEmulator();
  try {
    assert.match(service.origin, /^http:\/\/127\.0\.0\.1:\d+$/);
    const example = socialExamples[channel];
    const result = await publishSocial(example, service);
    assert.equal(result.state, "confirmed");
    const local = { channel, accountId: example.accountId, receipt: result.receipt };
    assert.deepEqual(await socialMetrics(local, service), { views: null, likes: 7, comments: 0, shares: 2 });
    const absent = channel === "bluesky" ? local.receipt.slice(0, -1) + "z" : String(BigInt(local.receipt) + 1n);
    assert.notEqual(local.receipt, absent);
    await assert.rejects(socialMetrics({ ...local, receipt: absent }, service));
    const mismatched = { ...local, accountId: other };
    if (channel === "bluesky") {
      await assert.rejects(socialMetrics(mismatched, service), { message: "No verified metrics for this social account and receipt." });
      mismatched.receipt = local.receipt.replace(example.accountId, other);
    }
    await assert.rejects(socialMetrics(mismatched, service), /Authenticated account differs/);
  } finally {
    await service.close();
  }
}
