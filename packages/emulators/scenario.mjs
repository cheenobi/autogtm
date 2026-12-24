// spec/engine/index.md, "Story: Rehearse the plan offline"
// spec/engine/index.md, "Story: Run a local prospecting pipeline"
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, delimiter } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { Schema as S } from "effect";
import { Workspace } from "../engine/src/engine.vibe";
import { startLabServices } from "../engine/src/lab-services.vibe";
import { openMarket } from "../engine/src/rehearsal-market.vibe";
import { fixtureAgents } from "./binaries.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const key = S.String.check(S.isPattern(/^[a-z][a-z0-9-]{0,63}$/));
const commands = [
  "create", "limits", "status", "audit", "plan", "audiences", "work", "agent-usage",
  "account", "contact", "contacts", "contact-review", "stop", "draft", "action", "approve",
  "deliver", "lookup", "reconcile", "reply", "advance", "challenge", "resolve", "lease", "pause", "resume",
  "mail-verify", "mail-draft", "mail-send", "mail-poll", "mail-review",
  "board", "apollo-search", "apollo-match", "credits", "apollo-profile", "apollo-reconcile",
  "prospecting", "apollo-companies", "prospect-social", "instantly", "prospect-sync",
  "simulate-publish", "social-metrics", "community-seed", "community-pull", "community-inbox",
  "community-link", "community-draft", "community-release", "ad-results", "paid-close", "allocation", "field-proof",
  "press-watch", "event-watch", "inbox-import", "visibility", "experiment", "opportunity", "opportunities", "agenda", "outcomes",
  "search-performance", "retention", "research-review", "organization-routes", "attribute", "analytics", "lockdown", "unlock", "stage", "stage-source", "attest", "performance",
];
const step = S.Struct({
  id: key, command: S.Literals(commands), input: S.optionalKey(S.Unknown), refusal: S.optionalKey(S.NonEmptyString),
  observer: S.optionalKey(S.Literal(true)),
  expect: S.optionalKey(S.Record(S.NonEmptyString, S.Union([S.Boolean, S.String, S.Number, S.Null]))),
});
const read = S.decodeUnknownSync(S.Struct({
  product: key, start: S.optionalKey(S.String.check(S.isPattern(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/))),
  steps: S.NonEmptyArray(step).check(S.isMaxLength(80)),
}), { onExcessProperty: "error" });
const parse = path => {
  const bytes = readFileSync(path);
  assert.ok(bytes.length <= 2_000_000, "Use small fictional QA inputs");
  return JSON.parse(bytes.toString("utf8"));
};

function lookup(source, expression) {
  assert.match(expression, /^[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*$/);
  let value = source;
  for (const name of expression.split(".")) {
    assert.ok(value !== null && typeof value === "object" && Object.hasOwn(value, name), "Missing field " + expression);
    value = value[name];
  }
  return value;
}

function expand(input, prior) {
  if (Array.isArray(input)) return input.map(value => expand(value, prior));
  if (!input || typeof input !== "object") return input;
  if (Object.hasOwn(input, "$from")) {
    assert.equal(Object.keys(input).length, 1);
    const value = lookup(prior, input.$from);
    assert.ok(["number", "boolean", "string"].includes(typeof value), "Select one prior scalar");
    return value;
  }
  if (Object.hasOwn(input, "$field")) {
    const { $field, ...updates } = input;
    assert.ok(["create", "contact", "permission", "street", "venue"].includes($field), "Use a fictional field record");
    const file = join(root, "packages/engine/data/operations/field-proof.json");
    assert.equal(realpathSync(file), file);
    const allowed = $field === "permission" ? ["preview", "reviewer"] :
      $field === "venue" || $field === "street" ? ["observedAt", "preview"] : [];
    assert.ok(Object.keys(updates).every(key => allowed.includes(key)), "Only review fields can change");
    return { ...parse(file)[$field], ...expand(updates, prior) };
  }
  if (Object.hasOwn(input, "$fixture")) {
    assert.match(input.$fixture, /^(?:launch|motions|targets|video)\/[a-z0-9-]+\.json$/);
    const file = join(root, "packages/engine/fixtures", input.$fixture);
    assert.equal(realpathSync(file), file);
    const value = parse(file);
    if (Object.keys(input).length === 1) return value;
    assert.match(input.$fixture, /^launch\/search-performance-(before|after)\.json$/);
    assert.deepEqual(Object.keys(input).sort(), ["$fixture", "preview", "reviewer"]);
    return { ...value, preview: expand(input.preview, prior), reviewer: input.reviewer };
  }
  return Object.fromEntries(Object.entries(input).map(([key, value]) => [key, expand(value, prior)]));
}

// spec/engine/index.md, "Share progress without delegating dispatch"
function scenarioInput(command, input, prior) {
  if (command !== "prospect-sync" || input?.op !== "import") return expand(input, prior);
  const { snapshot, ...fields } = input;
  assert.deepEqual(Object.keys(snapshot), ["$from"]);
  assert.match(snapshot.$from, /^[a-z][a-z0-9-]{0,63}\.snapshot$/);
  const handoff = lookup(prior, snapshot.$from);
  assert.equal(handoff.format, "autogtm-prospect-1");
  assert.equal(handoff.simulated, true);
  return { ...expand(fields, prior), snapshot: handoff };
}

async function invoke(product, command, input, home, env, observer) {
  const program = join(root, "packages/engine/src/main.vibe");
  const register = import.meta.resolve("vibelang/register");
  const standalone = command === "create" || command === "board";
  if (observer) assert.ok(["create", "prospecting", "prospect-sync"].includes(command), "Use the observer only for progress handoffs");
  const ledger = join(home, observer ? "observer.sqlite" : "rehearsal.sqlite");
  const args = ["--import", register, program, "--db", ledger, command, ...(standalone ? [] : [product]), "-"];
  if (command === "create") assert.equal(input?.brief?.id, product);
  if (command === "instantly") {
    assert.equal(input?.simulated, true, "Use a simulated Instantly mailbox");
    assert.ok(env.INSTANTLY_BASE_URL, "Start the shared Instantly mailbox");
  }
  if (command === "prospect-social") {
    assert.notEqual(input?.op, "record", "Never record a live interaction in a rehearsal");
    assert.ok(env.ENGAGEMENT_BASE_URL, "Start the shared social engagement service");
  }
  if (command === "apollo-companies") assert.ok(env.APOLLO_BASE_URL, "Start the shared Apollo service");
  if (command === "press-watch") assert.ok(input?.op === "refresh" && Array.isArray(input.feeds), "Use inline RSS or Atom");
  if (command === "deliver") assert.equal(input?.intent, "rehearse");
  assert.ok(!Object.hasOwn(input ?? {}, "path"), "Use in-memory records and local fixtures only");
  if (command === "search-performance" && input?.op === "import") {
    assert.match(input.csvFile, /^packages\/emulators\/\.shared\/emulators\/gtm\/fixtures\/reports\/search-performance-(before|after)\.csv$/);
    const file = join(root, input.csvFile);
    assert.equal(realpathSync(file), file);
    input = { ...input, csvFile: file };
  }
  if (command === "mail-draft") {
    assert.equal(input?.destination, "rehearse");
    input = { ...input, path: join(home, "draft-" + crypto.randomUUID() + ".eml") };
  }
  if (command === "event-watch") assert.ok(typeof input?.html === "string" && !Object.hasOwn(input, "intent"), "Use a saved calendar");
  const payload = JSON.stringify(input);
  if (command === "inbox-import") {
    assert.ok(input?.op === "targets" || (input?.op === "import" && input.simulated === true), "Use a fictional owner export");
    const packet = join(home, "inbox-" + crypto.randomUUID() + ".json");
    writeFileSync(packet, payload, { flag: "wx", mode: 0o600 });
    args[args.length - 1] = "@" + packet;
  }
  const child = spawn(process.execPath, args, {
    cwd: home, env, timeout: 60000, killSignal: "SIGKILL", stdio: ["pipe", "pipe", "pipe"],
  });
  const buffers = [[], []];
  let bytes = 0;
  for (const [i, stream] of [child.stdout, child.stderr].entries()) {
    stream.on("data", block => {
      bytes += block.length;
      if (bytes > 8_000_000) child.kill("SIGKILL");
      else buffers[i].push(block);
    });
  }
  const closed = once(child, "close");
  child.stdin.on("error", () => child.kill("SIGKILL"));
  child.stdin.end(command === "inbox-import" ? undefined : payload);
  const [code, signal] = await closed;
  assert.equal(signal, null, "Unexpected command termination");
  assert.ok(code === 0 || code === 1);
  const [out, error] = buffers.map(rows => Buffer.concat(rows).toString("utf8").trim());
  if (code !== 0) {
    const refusal = JSON.parse(error);
    assert.equal(typeof refusal.error, "string");
    return { error: refusal.error };
  }
  assert.equal(error, "");
  return { output: JSON.parse(out) };
}

async function runScenario(path) {
  const { product, start, steps } = read(parse(path));
  const home = mkdtempSync(join(tmpdir(), "autogtm-scenario-"));
  let services;
  try {
    const { env } = fixtureAgents(home);
    env.NODE_COMPILE_CACHE = join(home, "modules");
    services = await startLabServices();
    const { world, ...providers } = services.endpoints;
    for (const [name, origin] of Object.entries(providers)) {
      assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
      env[name.toUpperCase() + "_BASE_URL"] = origin;
    }
    env.PLAYWRIGHT_BROWSERS_PATH = process.env.PLAYWRIGHT_BROWSERS_PATH || chromium.executablePath().split(/[/\\]chromium-\d+[/\\]/)[0];
    const began = start && Date.parse(start);
    if (began) {
      const w = new Workspace(join(home, "rehearsal.sqlite"));
      try { w.startClock(began); } finally { w.close(); }
    }
    const market = await openMarket(world, began);
    const prior = Object.create(null);
    const results = [];
    for (const { command, id, input, expect, refusal, observer } of steps) {
      assert.ok(!Object.hasOwn(prior, id), "Duplicate step " + id);
      assert.ok(!refusal || !expect, "Check either a refusal or a result");
      if (command === "event-watch") assert.deepEqual(input, { $fixture: "launch/event-watch.json" }, "Use the saved event calendar");
      const value = scenarioInput(command, input ?? {}, prior);
      const path = command === "work" ? home : [home, "/usr/local/bin", "/usr/bin", "/bin"].join(delimiter);
      const result = await invoke(product, command, value, home, { ...env, PATH: path }, observer);
      const lead = await market.lead();
      if (lead) {
        const moved = await invoke(product, "advance", { milliseconds: lead }, home, { ...env, PATH: path });
        assert.ok(!moved.error, id + " left the ledger behind the market " + (moved.error ?? ""));
      }
      const observations = {};
      if (refusal) {
        assert.ok(result.error?.includes(refusal), id + " unexpected refusal or success " + (result.error ?? ""));
      } else {
        assert.ok(!result.error, id + " failed " + (result.error ?? ""));
        if (command === "advance") await market.advance(value.milliseconds, result.output.time);
        for (const [property, expected] of Object.entries(expect ?? {})) {
          const returned = lookup(result.output, property);
          assert.equal(returned, expected, id + " shape or value changed at " + property);
          observations[property] = returned;
        }
      }
      prior[id] = result.output;
      results.push({ id, command, ...(observer ? { observer } : {}), state: refusal ? "refused" : "accepted", observations });
    }
    const violations = await market.violations();
    assert.deepEqual(violations, [], "The outreach broke a market rule");
    return { synthetic: true, product, steps: results.length, violations: violations.length, results };
  } finally {
    try { await services?.close(); }
    finally { rmSync(home, { force: true, recursive: true }); }
  }
}

if (import.meta.main) {
  if (process.argv.length !== 3) throw new Error("Supply one local QA scenario");
  process.stdout.write(JSON.stringify(await runScenario(process.argv[2]), null, 2) + "\n");
}
