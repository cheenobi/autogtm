import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const repo = "lalalune/vibestack-emulators";
const lockfile = join(import.meta.dirname, "shared.lock.json");
export const checkout = join(import.meta.dirname, ".shared");
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const read = file => JSON.parse(readFileSync(file, "utf8"));
const revisionId = /^[0-9a-f]{40}$/;
const sections = ["LICENSE", "package.json", "vibestack.json", "spec", "src", "qa", "emulators", "research"];
const sharedTsconfig = JSON.stringify({
  compilerOptions: {
    target: "ES2024",
    module: "NodeNext",
    strict: true,
    noEmit: true,
    allowImportingTsExtensions: true,
    types: ["node"],
    lib: ["ES2024", "DOM", "DOM.Iterable"],
    skipLibCheck: true,
    verbatimModuleSyntax: true,
    erasableSyntaxOnly: true,
    rootDirs: [".", ".vibe/declarations"],
  },
  include: [
    "src",
    "gen",
    "emulators/environment.vibe",
    "emulators/gtm",
    "emulators/data/fixture-server.vibe",
    "emulators/data/fixture-server.host.ts",
    "emulators/services/x-api.vibe",
    "emulators/services/x-fixtures.vibe",
    "emulators/services/x-media.vibe",
    "emulators/services/x-media.host.ts",
    "emulators/services/api-error.host.ts",
  ],
  vibe: { sidecarDir: ".vibe/declarations" },
}, null, 2) + "\n";
const gtm = (folder, ...names) => names.map(name => "emulators/gtm/" + folder + "/" + name);
const imported = [
  ...gtm("api", "apollo-emulator.vibe", "apollo-query.vibe", "boards-emulator.vibe", "boards-feed.vibe", "community-emulator.vibe",
    "mail-address.vibe", "mail-emulator.vibe", "page-reels-emulator.vibe", "pins-content.vibe", "pins-emulator.vibe", "professional-emulator.vibe",
    "shared.vibe", "social-emulator.vibe", "social-fixtures.vibe", "social-ids.vibe", "threads-emulator.vibe", "threads-text.vibe",
    "fixtures/ashby.json", "fixtures/greenhouse.json", "fixtures/lever.json"),
  ...gtm("fixtures", "agent-fixture.mjs", "bluesky-receipt.json", "mastodon-receipt.json", "provider-http.host.ts", "provider-http.vibe",
    "provider-responses.vibe", "research.vibe", "traffic.json", "traffic-failures.json",
    "reports/search-performance-before.csv", "reports/search-performance-after.csv"),
  ...gtm("web", "browser-emulator.vibe", "browser-surfaces.vibe", "lab-catalog.vibe", "lab-conversations.vibe", "lab-feed.vibe", "lab-icons.vibe",
    "lab-listings.vibe", "lab-pages.vibe", "lab-reference.vibe", "social-views.json"),
  "emulators/data/fixture-server.host.ts", "emulators/data/fixture-server.vibe",
  "emulators/gtm/service.vibe", "src/catalog.vibe", "src/cli.vibe", "src/server.vibe", "qa/agent.mjs", "qa/board-parity.mjs", "qa/gtm-contracts.mjs",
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
    if (relative.startsWith(".spec-cache/") || relative.startsWith(".vibe/")) continue;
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
  const cache = join(import.meta.dirname, "../../.cache");
  mkdirSync(cache, { recursive: true });
  const scratch = mkdtempSync(join(cache, "emulator-install-"));
  const next = join(scratch, "checkout");
  const previous = join(scratch, "previous");
  try {
    mkdirSync(next);
    execFileSync("tar", ["-xzf", "-", "-C", next, "--strip-components=1",
      ...sections.map(name => "vibestack-emulators-" + revision + "/" + name)], { input: archive });
    writeFileSync(join(next, "tsconfig.json"), sharedTsconfig);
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
    const registry = join(import.meta.dirname, "../../emulators/manifest.json");
    mkdirSync(join(registry, ".."), { recursive: true });
    if (!existsSync(registry)) symlinkSync("../packages/emulators/manifest.json", registry);
    if (realpathSync(registry) !== join(import.meta.dirname, "manifest.json")) {
      throw new Error("The default Vibestack QA manifest must point to packages/emulators/manifest.json");
    }
  } else if (args.length !== 1 || args[0] !== "--check") throw new Error("Use pnpm qa:sync [--check | pin <commit>]");
}

export const shared = verifyShared();

if (import.meta.main) process.stdout.write(repo + " · " + shared.revision + "\n");
