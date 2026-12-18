// spec/engine/index.md, "Preview a launch in ChatGPT before creating a workspace"
// spec/engine/index.md, "A launch kit proposes one unarmed pilot campaign"
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";

const motions = ["product", "job", "recruit", "gpu", "fundraise"];
const fields = ["motion", "name", "url", "offer", "audience", "markets", "goal"];
const protocol = "2025-11-25";
const tool = "gtm_launch_kit";
const privateMarkers = /withheld-contact|withheld-label|withheld-private|LaunchDesk|500000|unlisted-product/iu;
const limits = { armed: false, sends: 0, perTask: 0, daily: 0, monthly: 0, apolloDaily: 0, apolloMonthly: 0, communityReads: 0 };
const read = path => JSON.parse(readFileSync(path, "utf8"));
let stage = "checkout";

function sample(motion) {
  const source = read(resolve("packages/engine/fixtures/launch/pilots", motion + ".json"));
  assert.equal(source.motion ?? "product", motion);
  const url = new URL(source.url);
  assert.ok(url.protocol === "https:" && url.hostname.endsWith(".example") && !url.search && !url.hash && !url.username && !url.password);
  const { name, offer, audience, markets, goal } = source;
  return { motion, name, url: source.url, offer, audience, markets, goal };
}

function catalog(result) {
  assert.equal(result.tools.length, 1);
  assert.equal(result.nextCursor, undefined);
  const [entry] = result.tools;
  assert.equal(entry.name, tool);
  assert.deepEqual(entry.annotations, { readOnlyHint: true, openWorldHint: false, destructiveHint: false, idempotentHint: true });
  const schema = entry.inputSchema;
  assert.equal(schema.type, "object");
  assert.equal(schema.additionalProperties, false);
  assert.deepEqual(Object.keys(schema.properties).sort(), [...fields].sort());
  assert.deepEqual([...schema.required].sort(), [...fields].sort());
  assert.deepEqual([...schema.properties.motion.enum].sort(), [...motions].sort());
  assert.equal(schema.properties.markets.minItems, 1);
  assert.equal(schema.properties.markets.maxItems, 5);
}

async function session(command, options, offers) {
  stage = "MCP startup";
  const child = spawn(process.execPath, [...command, "plan-tools"], { ...options, stdio: ["pipe", "pipe", "pipe"] });
  const closed = once(child, "close");
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity })[Symbol.asyncIterator]();
  let diagnostics = "", sequence = 0, calls = 0;
  child.stderr.setEncoding("utf8").on("data", data => {
    diagnostics += data;
    if (diagnostics.length > 65536) child.kill("SIGKILL");
  });
  child.stdin.on("error", () => child.kill("SIGKILL"));
  const write = frame => child.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...frame }) + "\n");
  async function request(method, params = {}) {
    const id = ++sequence;
    write({ id, method, params });
    const line = await lines.next();
    assert.ok(!line.done && line.value.length < 65536 && !privateMarkers.test(line.value));
    const frame = JSON.parse(line.value);
    assert.equal(frame.jsonrpc, "2.0");
    assert.equal(frame.id, id);
    return frame;
  }
  function call(name, args) {
    calls++;
    return request("tools/call", { name, arguments: args });
  }
  async function preview(offer) {
    const { result } = await call(tool, offer);
    assert.ok(!result.isError && result.content.length === 1 && result.content[0].type === "text");
    const plan = JSON.parse(result.content[0].text);
    assert.ok(plan.op === "preview" && plan.simulated === true && plan.created === false);
    assert.deepEqual(plan.offer, offer);
    assert.doesNotMatch(result.content[0].text, /"(?:id|productId|campaign|audienceId|reviewed|start|preview|token|claimId)"\s*:/u);
    return plan;
  }
  try {
    const hello = await request("initialize", { protocolVersion: protocol, capabilities: {},
      clientInfo: { name: "autogtm-onboarding", version: "1", description: "Local preview exercise" } });
    assert.equal(hello.result.protocolVersion, protocol);
    assert.equal(hello.result.serverInfo.name, "autogtm");
    assert.deepEqual(hello.result.capabilities, { tools: {} });
    write({ method: "notifications/initialized" });
    stage = "MCP catalog";
    catalog((await request("tools/list")).result);
    const plans = [];
    for (const offer of offers) {
      stage = "MCP preview " + offer.motion;
      plans.push(await preview(offer));
    }
    const withheld = {
      route: { offer: "Message us on Telegram at LaunchDesk" },
      address: { audience: "withheld-contact@example.org" },
      amount: { goal: "Seeking USD 500000 at a USD 5 million valuation" },
      record: { evidence: ["record:withheld-label"] },
      file: { name: "@withheld-private.json" },
      authority: { productId: "unlisted-product", reviewed: true },
    };
    for (const [kind, change] of Object.entries(withheld)) {
      stage = "MCP refusal " + kind;
      const rejected = await call(tool, { ...offers[0], ...change });
      assert.equal(rejected.result.isError, true);
      assert.equal(rejected.result.content.length, 1);
      assert.match(rejected.result.content[0].text, /public fields/u);
    }
    const unavailable = { gtm_status: {}, gtm_claim: { taskId: "evidence" }, gtm_review_packet: {}, gtm_prepare_drafts: { offerId: "sample" } };
    for (const [name, args] of Object.entries(unavailable)) {
      stage = "MCP isolation " + name;
      assert.equal((await call(name, args)).error.code, -32602);
    }
    stage = "MCP repeat preview";
    assert.deepEqual(await preview(offers[0]), plans[0]);
    catalog((await request("tools/list")).result);
    child.stdin.end();
    assert.equal((await lines.next()).done, true);
    assert.deepEqual(await closed, [0, null]);
    assert.ok(!privateMarkers.test(diagnostics));
    return { plans, mcp: { transport: "stdio", protocol, tool, calls, repeatMatched: true,
      refusedInputs: Object.keys(withheld), refusedTools: Object.keys(unavailable) } };
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
    await closed.catch(() => {});
  }
}

function compare(plan, kit) {
  const { brief, limits: budget } = kit.create;
  assert.equal(kit.op, "preview");
  assert.equal(brief.motion, plan.offer.motion);
  assert.equal(brief.audiences.length, 1);
  const [pilot] = brief.audiences;
  assert.deepEqual(plan.channels, pilot.channels);
  assert.deepEqual(plan.channels, kit.review.proposedChannels);
  assert.equal(plan.hypothesis, pilot.hypothesis);
  assert.equal(plan.successMetric, pilot.successMetric);
  assert.equal(plan.tasks, kit.queue.length);
  assert.ok(plan.tasks > 0 && plan.channels.length > 0);
  assert.equal(plan.verify, kit.review.investigate);
  assert.deepEqual(plan.limits, budget);
  for (const [key, value] of Object.entries(limits)) assert.equal(budget[key], value);
  if (brief.motion === "fundraise") {
    assert.equal(kit.next.discovery, undefined);
    assert.match(kit.review.investigate, /investor-scout/u);
    assert.deepEqual(plan.discovery, { command: "investor-scout", requires: ["round"] });
  } else {
    const { command, requires } = kit.next.discovery;
    assert.deepEqual(plan.discovery, { command, requires });
  }
}

async function run(root) {
  const manifest = resolve("package.json");
  assert.equal(read(manifest).scripts.gtm, "node --import vibelang/register packages/engine/src/main.vibe");
  const register = pathToFileURL(createRequire(manifest).resolve("vibelang/register")).href;
  const command = ["--import", register, resolve("packages/engine/src/main.vibe")];
  const offers = motions.map(sample);
  const cwd = join(root, "empty"), home = join(root, "home");
  mkdirSync(cwd, { mode: 0o700 });
  mkdirSync(home, { mode: 0o700 });
  const options = { cwd, timeout: 120000, killSignal: "SIGKILL", env: {
    HOME: home, TMPDIR: home, TEMP: home, TMP: home, TZ: "UTC", LANG: "C.UTF-8", NODE_COMPILE_CACHE: join(root, "modules"),
  } };
  const stamp = () => statSync(cwd, { bigint: true }).mtimeNs;
  const initial = stamp();
  function untouched() {
    assert.deepEqual(readdirSync(cwd), []);
    assert.equal(stamp(), initial);
  }
  const { plans, mcp } = await session(command, options, offers);
  untouched();
  let processes = 1, checks = 1;
  function cli(args, input = "") {
    processes++;
    const child = spawnSync(process.execPath, [...command, ...args], { ...options, input, encoding: "utf8", maxBuffer: 2 * 1024 * 1024 });
    assert.equal(child.status, 0);
    assert.ok(!child.error && !privateMarkers.test(child.stderr));
    untouched();
    checks++;
    return JSON.parse(child.stdout);
  }
  const results = [];
  for (const plan of plans) {
    const { motion } = plan.offer;
    stage = "launch-kit " + motion;
    const payload = JSON.stringify(plan.offer);
    const kit = cli(["launch-kit", "-"], payload);
    compare(plan, kit);
    stage = "launch-run preview " + motion;
    const file = join(root, motion + ".json"), db = join(cwd, motion + ".sqlite");
    writeFileSync(file, payload, { mode: 0o600, flag: "wx" });
    assert.equal(statSync(file).mode & 0o077, 0);
    assert.ok(!existsSync(db));
    const owner = cli(["--db", db, "launch-run", "@" + file]);
    assert.ok(!existsSync(db) && owner.op === "preview" && owner.simulated === true);
    assert.deepEqual(owner.kit, kit);
    assert.equal(owner.productId, kit.create.brief.id);
    assert.ok(owner.start.op === "start" && owner.start.reviewed === false);
    assert.match(owner.start.preview, /^[a-f0-9]{64}$/u);
    assert.equal(readFileSync(file, "utf8"), payload);
    results.push({ motion, channels: plan.channels.length, tasks: plan.tasks, metric: plan.successMetric, discovery: plan.discovery });
  }
  stage = "report";
  return { ok: true, mode: "local-preview", mcp, processes, kitsMatched: results.length, ownerPreviews: results.length,
    emptyWorkspaceChecks: checks, ledgerFilesCreated: readdirSync(cwd).length, limits, results,
    next: "Review the public offer privately with launch-run. Creation requires a separate owner confirmation. Check record-plan before discovery." };
}

try {
  assert.equal(process.argv.length, 2);
  const root = mkdtempSync(join(tmpdir(), "autogtm-onboarding-"));
  let report;
  try { report = await run(root); }
  finally { rmSync(root, { recursive: true, force: true }); }
  process.stdout.write(JSON.stringify(report) + "\n");
} catch {
  process.stderr.write(JSON.stringify({ ok: false, stage }) + "\n");
  process.exitCode = 1;
}
