// spec/engine/index.md, "Story: Publish social posts"
// spec/engine/index.md, "A publication recovers only on an exact provider readback"
import "./shared.mjs";
import assert from "node:assert/strict";
import "vibelang/register";

const { publishSocial, socialExamples, socialMetrics, startSocialEmulator } =
  await import("../engine/src/social.vibe");

const { readSocialReceipt, captureSocialReceipt, startSocialReplay } = await import("./.shared/qa/gtm-social.mjs");

async function checkDecoder({ lookup, service, identity, status, accepts, rejects }) {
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

async function checkEmulator(channel, other) {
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

export async function checkSocialCompatibility(channel) {
  const args = process.argv.slice(2);
  const live = args.length === 1 && args[0] === "--public";
  if (args.length && !live) throw new Error("Usage: node packages/emulators/" + channel + "-compat.mjs [--public]");
  const bluesky = channel === "bluesky";
  let stage = live ? (bluesky ? "anonymous AppView read" : "anonymous public read") : "pinned receipt";
  try {
    const sample = live ? await captureSocialReceipt(channel) : readSocialReceipt(channel);
    stage = bluesky ? "post decoder and binding" : "status decoder and binding";
    const replay = await startSocialReplay(channel, sample);
    const checks = await checkDecoder(replay);
    stage = "synthetic emulator";
    await checkEmulator(channel, replay.other);
    const { exactMetrics, rejectedOtherOwner, rejectedOtherPost } = checks;
    process.stdout.write(JSON.stringify(live ? sample : {
      evidence: bluesky ? "offline-appview-projection" : "offline-status-projection",
      observedAt: sample.observedAt, credentialed: false, registryUpdated: false,
      ...(bluesky ? checks : { exactMetrics, rejectedOtherOwner, rejectedOtherPost }), synthetic: true,
    }) + "\n");
  } catch (error) {
    if (error instanceof Error && /^Unexpected result for [A-Za-z]+$/.test(error.message)) process.stderr.write(error.message + ".\n");
    process.stderr.write((bluesky ? "Bluesky" : "Mastodon") + " compatibility check failed during " + stage + ".\n");
    process.exitCode = 1;
  }
}
