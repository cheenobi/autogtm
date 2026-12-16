import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const repo = "lalalune/vibestack-emulators";
const lockfile = join(import.meta.dirname, "shared.lock.json");
export const checkout = join(import.meta.dirname, ".shared");
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const read = file => JSON.parse(readFileSync(file, "utf8"));
const revisionId = /^[0-9a-f]{40}$/;
const sections = ["LICENSE", "package.json", "vibestack.json", "spec", "src", "qa", "emulators", "research"];
const gtm = (folder, ...names) => names.map(name => "emulators/gtm/" + folder + "/" + name);
const imported = [
  ...gtm("api", "apollo-emulator.ts", "apollo-query.ts", "boards-emulator.ts", "boards-feed.ts", "community-emulator.ts",
    "mail-address.ts", "mail-emulator.ts", "page-reels-emulator.ts", "pins-content.ts", "pins-emulator.ts", "professional-emulator.ts",
    "shared.ts", "social-emulator.ts", "social-fixtures.ts", "social-ids.ts", "threads-emulator.ts", "threads-text.ts",
    "fixtures/ashby.json", "fixtures/greenhouse.json", "fixtures/lever.json"),
  ...gtm("fixtures", "agent-fixture.mjs", "provider-responses.ts", "research.ts", "reports/search-performance-before.csv",
    "reports/search-performance-after.csv"),
  ...gtm("web", "browser-emulator.ts", "browser-surfaces.ts", "lab-catalog.ts", "lab-conversations.ts", "lab-feed.ts", "lab-icons.ts",
    "lab-listings.ts", "lab-pages.ts", "lab-reference.ts", "social-views.json"),
  "emulators/gtm/service.ts", "src/catalog.ts", "src/cli.ts", "src/server.ts", "qa/agent.mjs",
];

function tree(dir) {
  const hash = createHash("sha256");
  if (!lstatSync(dir).isDirectory()) throw new Error("Expected a local checkout");
  for (const file of readdirSync(dir, { recursive: true }).sort()) {
    const path = join(dir, file);
    const entry = lstatSync(path);
    if (entry.isDirectory()) continue;
    if (!entry.isFile()) throw new Error("Unexpected shared emulator entry " + file);
    const relative = file.replaceAll("\\", "/");
    if (relative.startsWith(".spec-cache/")) continue;
    hash.update(relative + "\0" + sha(readFileSync(path)) + "\n");
  }
  return hash.digest("hex");
}

function pinned() {
  const lock = read(lockfile);
  if (lock.version !== 2 || lock.repository !== repo || typeof lock.revision !== "string" || !revisionId.test(lock.revision) ||
    ![lock.sha256, lock.treeSha256].every(value => typeof value === "string" && /^[0-9a-f]{64}$/.test(value))) {
    throw new Error("Invalid shared emulator pin");
  }
  const { version, repository, revision, sha256, treeSha256 } = lock;
  return Object.freeze({ version, repository, revision, sha256, treeSha256 });
}

function matches(lock) {
  return existsSync(checkout) && tree(checkout) === lock.treeSha256;
}

function verifyShared() {
  const lock = pinned();
  if (!matches(lock)) throw new Error("Missing or changed shared emulators. Run pnpm qa:sync before offline QA.");
  return lock;
}

async function install(revision, expected) {
  if (!revisionId.test(revision)) throw new Error("Pin a complete commit ID");
  const response = await fetch("https://codeload.github.com/" + repo + "/tar.gz/" + revision, {
    redirect: "error", signal: AbortSignal.timeout(90000),
  });
  if (!response.ok) throw new Error("Cannot fetch " + repo + " at " + revision + " (" + response.status + ")");
  const archive = Buffer.from(await response.arrayBuffer());
  const sha256 = sha(archive);
  if (expected && sha256 !== expected.sha256) throw new Error("Shared emulator download failed integrity check");
  const cache = join(import.meta.dirname, "..", ".cache");
  mkdirSync(cache, { recursive: true });
  const scratch = mkdtempSync(join(cache, "emulator-install-"));
  const next = join(scratch, "checkout");
  const previous = join(scratch, "previous");
  try {
    mkdirSync(next);
    execFileSync("tar", ["-xzf", "-", "-C", next, "--strip-components=1",
      ...sections.map(name => "vibestack-emulators-" + revision + "/" + name)], { input: archive });
    const pkg = fileURLToPath(import.meta.resolve("vibestack/package.json"));
    execFileSync(process.execPath, [join(pkg, "..", read(pkg).bin.spec), "gen"], { cwd: next, stdio: ["ignore", 2, 2] });
    for (const file of imported) {
      if (!lstatSync(join(next, file)).isFile()) throw new Error("Missing shared file " + file);
    }
    const treeSha256 = tree(next);
    if (expected && treeSha256 !== expected.treeSha256) throw new Error("Shared emulator source or generated files changed");
    if (existsSync(checkout)) renameSync(checkout, previous);
    try {
      renameSync(next, checkout);
    } catch (error) {
      if (existsSync(previous)) renameSync(previous, checkout);
      throw error;
    }
    if (!expected) writeFileSync(lockfile, JSON.stringify({ version: 2, repository: repo, revision, sha256, treeSha256 }, null, 2) + "\n");
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  if (args.length === 2 && args[0] === "pin") await install(args[1]);
  else if (args.length === 0) {
    const lock = pinned();
    if (!matches(lock)) await install(lock.revision, lock);
  } else if (args.length !== 1 || args[0] !== "--check") throw new Error("Use pnpm qa:sync [--check | pin <commit>]");
}

export const shared = verifyShared();

if (import.meta.main) process.stdout.write(repo + " · " + shared.revision + "\n");
