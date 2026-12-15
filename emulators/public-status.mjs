// spec/engine/index.md, "Story: Publish social posts"
// spec/engine/index.md, "A publication recovers only on an exact provider readback"
import "./shared.mjs";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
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

export async function checkDecoder({ lookup, identity, profile, status, accepts, rejects }) {
  const routes = [];
  let body;
  const server = createServer((req, res) => {
    routes.push(req.url);
    if (req.method !== "GET" || req.headers.authorization !== "Bearer rehearsal-" + lookup.channel ||
        ![identity, status].includes(req.url)) return res.writeHead(404).end();
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(req.url === identity ? profile : body));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const service = { origin: "http://127.0.0.1:" + server.address().port };
    const verified = {};
    for (const [name, [payload, metrics]] of Object.entries(accepts)) {
      routes.length = 0;
      body = payload;
      try {
        assert.deepEqual(await socialMetrics(lookup, service), metrics);
        assert.deepEqual(routes, [identity, status]);
      } catch {
        throw new Error("Unexpected result for " + name);
      }
      verified[name] = true;
    }
    for (const [name, payload] of Object.entries(rejects)) {
      routes.length = 0;
      body = payload;
      try {
        await assert.rejects(socialMetrics(lookup, service), { message: "No verified metrics for this social account and receipt." });
        assert.deepEqual(routes, [identity, status]);
      } catch {
        throw new Error("Unexpected result for " + name);
      }
      verified[name] = true;
    }
    return verified;
  } finally {
    await new Promise(resolve => server.close(resolve));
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
