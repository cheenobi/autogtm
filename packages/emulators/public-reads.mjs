// spec/engine/index.md, "Story: Rehearse the plan offline"
// spec/engine/index.md, "Story: Find openings"
// spec/engine/index.md, "Story: Publish social posts"
import { copyRegistry } from "./shared.mjs";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { loadManifest, resolveManifestStatus } from "vibestack/emulate";
import "vibelang/register";

const root = resolve(import.meta.dirname, "../..");
const registry = "packages/emulators/manifest.json";
const { boardParity, boardCapturePath } = await import("./board-parity.mjs");
const { openingsParity, openingCapturePath } = await import("./.shared/qa/openings-parity.mjs");
const { postsParity } = await import("./.shared/qa/posts-parity.mjs");
const { anonymousReads } = await import("./.shared/qa/anonymous-reads.mjs");
const { startGtmService } = await import("./.shared/emulators/gtm/service.vibe");

async function publicReads() {
  const results = [];
  for (const [runner, replay, expected] of [["boards", boardParity, 3], ["outreach", openingsParity, 7], ["social", postsParity, 4]]) {
    const report = await replay();
    assert.equal(report.credentialed, false);
    assert.equal(report.registryUpdated, false);
    assert.equal(report.results.length, expected);
    for (const row of report.results) {
      assert.ok(row.match && row.evidence === "offline-shape-replay", "Public read failed for " + row.service);
      const capture = runner === "boards" ? boardCapturePath(row.service) :
        "packages/emulators/.shared/" + (runner === "social" ? row.capture : openingCapturePath(row.service));
      results.push({ ...row, runner, capture });
    }
  }
  return results;
}

function checkRegistry(file, reads, evidence) {
  const { entries } = resolveManifestStatus(root, loadManifest(root, file), file);
  const audit = JSON.parse(readFileSync(new URL("./provider-review.json", import.meta.url), "utf8"));
  assert.deepEqual(Object.keys(audit.services).sort(), entries.map(row => row.service).sort());
  const groups = {};
  for (const entry of entries) {
    const { service, effectiveStatus, verifiedEndpoints } = entry;
    const { basis, finding, observations = [], diagnostics = [] } = audit.services[service];
    assert.ok(entry.files.length && !entry.missingFiles.length && entry.contractHash === entry.currentContractHash, service + " needs registration");
    assert.ok(["public-read", "access-refusal", "reference", "browser", "local", "rate-limit"].includes(basis));
    const routes = reads.filter(row => row.service === service);
    assert.deepEqual(observations.map(({ url, observedAt, status }) => [url, observedAt, status]),
      routes.map(row => [row.request, row.capturedAt, 200]), service);
    assert.deepEqual(diagnostics, evidence.filter(row => row.service === service)
      .map(({ url, status, observedAt }) => ({ url, status, observedAt })), service);
    for (const row of routes) {
      const managed = entries.find(item => item.service === row.runner);
      assert.equal(entry.baseUrlEnv, managed?.baseUrlEnv, service);
      assert.equal(entry.capturesDir, row.capture.slice(0, row.capture.lastIndexOf("/")), service);
    }
    const endpoints = routes.map(row => "GET " + row.local.split("?")[0]).sort();
    assert.ok(finding && basis);
    assert.equal(basis === "public-read", endpoints.length > 0, service);
    if (basis === "access-refusal") assert.ok(evidence.some(row => row.service === service && row.status >= 400), service);
    assert.equal(effectiveStatus, endpoints.length ? "verified" : "unverified", service);
    assert.deepEqual(verifiedEndpoints ?? [], endpoints, service);
    (groups[basis] ??= []).push(service);
  }
  return groups;
}

async function verify(reads, evidence) {
  const candidate = "packages/emulators/.public-" + process.pid + ".json";
  const file = resolve(root, candidate);
  const manifest = resolve(root, registry);
  const original = readFileSync(manifest);
  writeFileSync(file, original, { flag: "wx" });
  try {
    for (const runner of new Set(reads.map(row => row.runner))) {
      const server = await startGtmService(runner);
      try {
        for (const { service, local, capture } of reads.filter(row => row.runner === runner)) {
          const { stdout } = await promisify(execFile)("pnpm", [
            "exec", "vibestack", "emulate", "verify", "--manifest", candidate,
            "--service", service, "--capture", capture, "--emulator-url", server.origin, "--path", local, "--json",
          ], { cwd: root, encoding: "utf8" });
          const result = JSON.parse(stdout);
          assert.ok(result.ok && result.manifestEntry?.service === service);
        }
      } finally {
        await server.close();
      }
    }
    checkRegistry(candidate, reads, evidence);
    assert.deepEqual(readFileSync(manifest), original);
    renameSync(file, manifest);
    copyRegistry();
  } finally {
    rmSync(file, { force: true });
  }
}

if (import.meta.main) {
  const update = process.argv.length === 3 && process.argv[2] === "--verify";
  if (!update && process.argv.length !== 2) throw new Error("Usage: node packages/emulators/public-reads.mjs [--verify]");
  const reads = await publicReads();
  const evidence = await anonymousReads();
  if (update) await verify(reads, evidence);
  const groups = checkRegistry(registry, reads, evidence);
  process.stdout.write(JSON.stringify({ credentialed: false, registryUpdated: update, groups, reads, evidence }, null, 2) + "\n");
}
