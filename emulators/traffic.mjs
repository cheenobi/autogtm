import assert from "node:assert/strict";
import { shared } from "./shared.mjs";
import { appTraffic } from "./app-traffic.mjs";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { saveJsonAtomic } from "vibestack/emulate";
import { apolloApiKey } from "./.shared/emulators/gtm/api/apollo-query.ts";
import { apolloEnrich, apolloSearch, startApolloEmulator } from "../packages/engine/src/apollo.vibe";
import { startBoardsEmulator } from "../packages/engine/src/boards-emulator.vibe";
import { discoverJobs } from "../packages/engine/src/boards.vibe";
import { seedCommunityPost, startCommunityEmulator } from "../packages/engine/src/community-emulator.vibe";
import { pullCommunity, replyCommunity } from "../packages/engine/src/community.vibe";
import { draftMail, pollMail, verifyMail } from "../packages/engine/src/correspondence.vibe";
import { reviewedMail, reviewedPost } from "../packages/engine/src/lab-channels.vibe";
import { startProfessionalEmulator } from "../packages/engine/src/professional-emulator.vibe";
import { startPinsEmulator } from "../packages/engine/src/pins-emulator.vibe";
import { pinsExample } from "../packages/engine/src/pins.vibe";
import { startPageReelsEmulator } from "../packages/engine/src/page-reels-emulator.vibe";
import { startThreadsEmulator } from "../packages/engine/src/threads-emulator.vibe";
import { xVideoExample } from "../packages/engine/src/social.vibe";
import { Workspace } from "../packages/engine/src/engine.vibe";
import { demoSender, startMailEmulator } from "../packages/engine/src/mail-emulator.vibe";
import { fingerprint } from "../packages/engine/src/ledger.vibe";
import { publication, youtubeRequest } from "../packages/engine/src/social-metrics.vibe";
import { publishSocial, reelExample, socialExamples, startSocialEmulator } from "../packages/engine/src/social.vibe";

if (!import.meta.main || process.argv.length > 3 || ![undefined, "--write", "--examples"].includes(process.argv[2])) {
  throw new Error("Usage: pnpm qa:contracts [--write]");
}
const reference = new URL("./.shared/emulators/gtm/fixtures/traffic.json", import.meta.url);
const application = new URL("./app-traffic.json", import.meta.url);
const owned = row => row.service === "assistant" || row.service === "analytics";
const sample = name => JSON.parse(readFileSync(new URL("../examples/launch/" + name + ".json", import.meta.url), "utf8"));
const extension = new URL("./.shared/emulators/gtm/fixtures/traffic-failures.json", import.meta.url);
const probes = [];
const records = [];
const examples = [];
const exporting = process.argv[2] === "--examples";
const cleanup = [];

function shape(value) {
  if (value === null) return "null";
  if (Array.isArray(value)) return "[" + [...new Set(value.map(shape))].sort().join(" | ") + "]";
  if (typeof value !== "object") return typeof value;
  return "{" + Object.keys(value).sort().map(key => JSON.stringify(key) + ":" + shape(value[key])).join(",") + "}";
}
function payload(data, headers) {
  const type = headers["content-type"]?.split(";")[0];
  if (!data.length) return null;
  if (type === "application/json") return shape(JSON.parse(data.toString("utf-8")));
  if (type === "application/x-www-form-urlencoded") return "form " + shape(Object.fromEntries(new URLSearchParams(data.toString("utf-8"))));
  if (type === "image/gif") {
    assert.equal(data.subarray(0, 6).toString(), "GIF89a");
    return type;
  }
  assert.ok(type === "video/mp4" || type === "application/octet-stream");
  assert.equal(data.subarray(4, 8).toString(), "ftyp");
  return "video/mp4";
}
const selected = ["content-type", "content-range", "x-upload-content-type", "x-upload-content-length", "x-local-site", "x-restli-protocol-version", "linkedin-version", "offset", "file_size"];
function fixtureValue(text) {
  return text.replace(/http:\/\/127\.0\.0\.1:\d+/g, "{service}")
    .replace(/([?&]upload_(?:id|token)=)[^&\s"\\]+/g, "$1{fixture}");
}

function exampleBody(bytes, headers) {
  if (!bytes.length) return null;
  const type = headers["content-type"]?.split(";")[0];
  if (type === "application/json") return { json: JSON.parse(fixtureValue(bytes.toString("utf8"))) };
  if (type === "application/x-www-form-urlencoded") {
    const form = new URLSearchParams(bytes.toString("utf8"));
    return { form: [...form].map(([key, value]) => [key, fixtureValue(value)]) };
  }
  assert.ok(["video/mp4", "application/octet-stream", "image/gif"].includes(type));
  return { base64: bytes.toString("base64"), bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") };
}

function exampleHeaders(headers, names) {
  return Object.fromEntries(names.filter(key => headers[key]).map(key => [key, fixtureValue(headers[key])]));
}

function describe(req, input, response, output) {
  const url = new URL(req.url, "http://127.0.0.1");
  const constants = new Set(["fields", "part", "metric", "tweet.fields", "mode", "format", "uploadType", "notifySubscribers", "content", "reveal_personal_emails", "reveal_phone_number", "run_waterfall_email", "run_waterfall_phone"]);
  const query = [...url.searchParams].map(([key, value]) => key + "=" + (constants.has(key) ? value : "<value>")).sort();
  const path = url.pathname.replace(/(urn%3Ali%3A(?:share|ugcPost)%3A)\d+/gi, "$1{id}").replace(/\/(?:\d{3,}(?:_\d+)?|[0-9a-f]{16})(?=\/|$)/g, "/{id}");
  const headers = selected.filter(key => req.headers[key]).map(key => key + "=" +
    (["content-range", "x-upload-content-length", "file_size"].includes(key) ? "<value>" : req.headers[key]));
  return {
    method: req.method, path: path + (query.length ? "?" + query.join("&") : ""),
    auth: Boolean(req.headers.authorization || req.headers["x-api-key"]), headers, request: payload(input, req.headers),
    status: response.statusCode, location: Boolean(response.headers.location), response: payload(output, response.headers),
  };
}
async function read(stream) {
  const parts = [];
  let length = 0;
  for await (const part of stream) {
    length += part.length;
    assert.ok(length <= 1048576);
    parts.push(part);
  }
  assert.ok(stream.complete);
  return Buffer.concat(parts);
}

async function observe(service, create) {
  const target = await create();
  cleanup.push(target.close);
  const url = new URL(target.origin);
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.protocol, "http:");
  assert.ok(Number(url.port) >= 1024);
  let scenario;
  let source;
  const failures = [];
  const server = createServer((req, res) => {
    async function relay() {
      const auth = req.headers.authorization;
      assert.equal("http://" + req.headers.host, origin);
      assert.ok(!req.headers.origin && !req.headers.cookie);
      assert.equal(req.headers["x-api-key"], service === "apollo" && scenario !== "match/denied" ? apolloApiKey : undefined);
      if (service === "apollo") assert.equal(auth, undefined);
      assert.ok(!auth || auth === "OAuth rehearsal-page-reels" ||
        /^Bearer rehearsal-(gmail|gmail-send|youtube|tiktok|x|bluesky|facebook|instagram|mastodon|linkedin|threads|pinterest|page-reels)$/.test(auth));
      assert.ok(/^\/[^/]/.test(req.url) && new URL(req.url, origin).origin === origin);
      assert.ok(scenario);
      const input = await read(req);
      const upstream = request({
        hostname: url.hostname, port: url.port, method: req.method, path: req.url, agent: false,
        headers: { ...req.headers, host: url.host }, signal: AbortSignal.timeout(5000),
      });
      const pending = once(upstream, "response");
      upstream.end(input);
      const [response] = await pending;
      const output = await read(response);
      records.push({ service, scenario, ...describe(req, input, response, output) });
      if (exporting) examples.push({
        service, scenario, source,
        request: { method: req.method, path: fixtureValue(req.url), authenticated: Boolean(auth || req.headers["x-api-key"]),
          headers: exampleHeaders(req.headers, selected), body: exampleBody(input, req.headers) },
        response: { status: response.statusCode,
          headers: exampleHeaders(response.headers, ["content-type", "location", "x-restli-id"]), body: exampleBody(output, response.headers) },
      });
      const rewrite = value => value.replaceAll(target.origin, origin);
      const headers = { "cache-control": "no-store" };
      for (const key of ["content-type", "x-emulator-instance", "x-restli-id"]) {
        if (response.headers[key]) headers[key] = response.headers[key];
      }
      if (response.headers.location) {
        assert.equal(new URL(response.headers.location).origin, target.origin);
        headers.location = rewrite(response.headers.location);
      }
      res.writeHead(response.statusCode, headers);
      res.end(rewrite(output.toString("utf-8")));
    }
    relay().catch(error => {
      failures.push(error);
      res.destroy();
    });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  cleanup.push(() => new Promise(resolve => server.close(resolve)));
  return {
    target, run: async (label, fn, driver = "client") => {
      const before = records.length;
      scenario = label;
      source = driver;
      try {
        const result = await fn({ origin });
        assert.ok(records.length > before, "No requests for " + label);
        return result;
      } finally {
        scenario = undefined;
        if (failures.length) throw new AggregateError(failures, "Invalid " + service + " traffic");
      }
    },
  };
}

async function refused(service, scenario, path, expected, body, channel) {
  const before = records.length;
  await service.run(scenario, async ({ origin }) => {
    const response = await fetch(origin + path, {
      method: body ? "POST" : "GET", redirect: "error", signal: AbortSignal.timeout(5000),
      headers: { ...(body ? { "content-type": "application/json" } : {}),
        ...(channel === "apollo" ? { "x-api-key": apolloApiKey } :
          channel ? { authorization: "Bearer rehearsal-" + channel } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    assert.equal(response.status, expected);
    await response.arrayBuffer();
  }, "probe");
  assert.equal(records.length, before + 1);
  probes.push({ service: records[before].service, scenario });
}

async function issue(service, channel, scenario, expected, status, operation) {
  const before = records.length;
  const label = channel + "/" + scenario;
  const outcome = await service.run(label, operation);
  assert.equal(outcome.state, expected, label);
  assert.ok(!outcome.metrics && !outcome.reel, label);
  const exchanges = records.slice(before);
  assert.ok(exchanges.some(row => row.status === status), label + " expected HTTP " + status);
  if (["wrong-owner", "account-mismatch", "read-denied"].includes(scenario)) {
    assert.ok(exchanges.every(row => row.method === "GET"), label + " must stop before publishing");
  }
  if (scenario === "read-unavailable") {
    assert.ok(outcome.receipt, label + " must preserve the uncertain receipt");
    assert.equal(exchanges.filter(row => row.method === "POST").length, 1);
  }
  for (const row of exchanges) row.outcome = outcome.state;
  for (const row of examples.slice(before)) row.outcome = outcome.state;
}

async function failures() {
  for (const [channel, name, start, cases] of [
    ["linkedin", "professional", startProfessionalEmulator, [
      ["account-mismatch", "takeover", 200], ["read-denied", "takeover", 403], ["write-denied", "takeover", 403],
      ["rate-limit", "rejected", 429], ["read-unavailable", "uncertain", 503],
    ]],
    ["threads", "threads", startThreadsEmulator, [
      ["pending", "takeover", 200], ["expired", "rejected", 200], ["rejected", "rejected", 200],
    ]],
    ["pinterest", "pinterest", startPinsEmulator, [
      ["wrong-owner", "takeover", 200], ["rate-limit", "rejected", 429], ["wrong-image", "uncertain", 200],
    ]],
    ["facebook", "page-reels", startPageReelsEmulator, [
      ["failed-start", "uncertain", 400], ["failed-upload", "uncertain", 400], ["failed-finish", "uncertain", 400],
    ]],
    ["x", "social", (port, sequence, seed, mode) => startSocialEmulator(port, sequence, seed, "success", mode), [
      ["failed", "takeover", 200], ["pending", "takeover", 200],
    ]],
  ]) {
    for (const [mode, expected, status] of cases) {
      const service = await observe(name, () => start(0, 100000, undefined, mode));
      await issue(service, channel, mode, expected, status, transport => reviewedExample(channel, transport));
    }
  }
  for (const [mode, expected] of [["pending", "takeover"], ["expired", "rejected"], ["rejected", "rejected"]]) {
    const service = await observe("social", () => startSocialEmulator(0, 100000, undefined, mode));
    await issue(service, "instagram-reel", mode, expected, 200, transport => publishSocial(reelExample, transport));
  }
}

function reviewedExample(channel, transport) {
  const video = channel === "x" || channel === "facebook";
  const kind = channel === "facebook" ? "reel" : video ? "clip" : "post";
  const body = channel === "x" ? "Rehearsal studio workshop 28." : socialExamples.x.text;
  const data = video ? xVideoExample.videoBase64 : channel === "pinterest" ? pinsExample.imageBase64 : undefined;
  const bytes = data ? Buffer.from(data, "base64") : undefined;
  const asset = bytes ? { name: "Protocol fixture", hash: video ? xVideoExample.assetHash : pinsExample.assetHash } : undefined;
  return reviewedPost({ channel, kind, body, subject: "Workshop invitation", asset }, transport, bytes);
}

async function publish() {
  const social = await observe("social", startSocialEmulator);
  const community = await observe("community", startCommunityEmulator);
  for (const [channel, name, create, path] of [
    ["linkedin", "professional", startProfessionalEmulator, "/v2/me?projection=(id)"],
    ["threads", "threads", startThreadsEmulator, "/v1.0/me?fields=id"],
    ["pinterest", "pinterest", startPinsEmulator, "/v5/user_account"],
    ["facebook", "page-reels", startPageReelsEmulator, "/v27.0/me?fields=id,category"],
    ["x", "social"],
  ]) {
    const service = create ? await observe(name, create) : social;
    if (path) await refused(service, channel + "/denied", path, 401);
    const kind = channel === "facebook" ? "reel" : channel === "x" ? "clip" : "post";
    const result = await service.run(channel + "/" + kind, transport => reviewedExample(channel, transport));
    assert.equal(result.state, "confirmed", result.text);
    assert.ok(result.receipt && (result.metrics || result.reel));
  }
  await refused(social, "x/denied", "/2/users/me", 401);
  await refused(social, "x/malformed", "/2/tweets", 400, { text: 7 }, "x");
  await refused(community, "youtube/denied", "/youtube/v3/commentThreads?part=snippet", 401);
  for (const example of [...Object.values(socialExamples), reelExample]) {
    const { channel, accountId } = example;
    const input = channel === "youtube" ? { ...example, privacyStatus: "public" } : example;
    const scenario = example === reelExample ? "instagram-reel" : channel;
    const submittedAt = Date.now();
    const upload = await social.run(scenario, transport => publishSocial(input, transport));
    const pending = ["youtube", "tiktok"].includes(channel);
    assert.equal(upload.state, pending ? "takeover" : "confirmed", scenario + " · HTTP " + records.at(-1)?.status + " · " + upload.text);
    assert.ok(upload.receipt);
    let receipt = upload.receipt;
    let verified;
    if (pending) {
      const response = await fetch(social.target.origin + "/_rehearsal/publish", {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(5000),
        headers: { authorization: "Bearer rehearsal-" + channel, "content-type": "application/json" },
        body: JSON.stringify({ receipt }),
      });
      assert.equal(response.status, 200);
      verified = (await response.json()).id;
      if (channel === "youtube") {
        assert.equal(receipt, "upload:" + verified);
        receipt = verified;
      }
    }
    const review = example === reelExample ? { submittedAt, caption: input.text } : pending ? {
      submittedAt, assetHash: createHash("sha256").update(Buffer.from(input.videoBase64, "base64")).digest("hex"),
      ...(channel === "youtube" ? { requestHash: fingerprint(youtubeRequest(input.title, input.text, "public", false, false)) } : {}),
    } : undefined;
    const observeUpload = (transport, check) => publication({ channel, accountId, receipt }, transport,
      channel === "youtube" ? "public" : undefined, check);
    const metrics = await social.run(scenario + "/metrics", transport => observeUpload(transport, review));
    if (pending) {
      assert.equal(metrics.receipt, verified);
      await social.run(scenario + "/wrong-bytes", transport =>
        assert.rejects(observeUpload(transport, { ...review, assetHash: "0".repeat(64) }), /No verified metrics|not confirmed/));
    }
    assert.ok(Object.values(metrics.result).some(Number.isSafeInteger));
    if (!["instagram", "youtube"].includes(channel) || scenario !== channel) continue;
    const post = { channel, accountId, receipt: metrics.receipt, state: "confirmed" };
    await seedCommunityPost(post, community.target);
    const { comments } = await community.run(channel + "/read", transport => pullCommunity({ post }, transport));
    assert.ok(comments.some(row => row.suppressed));
    const comment = comments.find(row => row.canReply && !row.suppressed);
    assert.ok(comment);
    const reply = await community.run(channel + "/reply", transport =>
      replyCommunity({ comment, text: "The workshop starts at noon." }, claim => ({
        state: "reserved", suppressed: false, reviewedBy: "Fixture editor", fingerprint: claim.fingerprint,
      }), transport));
    assert.equal(reply.state, "confirmed", reply.text);
  }
}

async function research() {
  const boards = await observe("boards", startBoardsEmulator);
  await refused(boards, "greenhouse/read-only", "/v1/boards/example/jobs?content=true", 405, {});
  await refused(boards, "ashby/missing", "/posting-api/job-board/unknown", 404);
  for (const provider of ["greenhouse", "lever", "ashby"]) {
    const result = await boards.run(provider, transport => discoverJobs({ provider, board: "example" }, transport));
    assert.ok(result.complete && result.mode === "emulated" && result.jobs.length);
  }
  const paged = await boards.run("lever/eu", transport => discoverJobs({
    provider: "lever", board: "paged", region: "eu", limit: 100,
  }, transport));
  assert.equal(paged.jobs.length, 53);
  assert.ok(paged.complete);
  const apollo = await observe("apollo", startApolloEmulator);
  await refused(apollo, "match/denied", "/api/v1/people/match", 401, { id: "no-such-fixture" });
  await refused(apollo, "match/invalid", "/api/v1/people/match", 422, ["invalid"], "apollo");
  const [person] = await apollo.run("search", transport => apolloSearch(sample("apollo"), transport));
  assert.ok(person && !person.email);
  const match = await apollo.run("match", transport => apolloEnrich(person.id, transport));
  assert.ok(match.email && match.id === person.id);
}

async function mail() {
  const service = await observe("mail", startMailEmulator);
  const workspace = new Workspace(":memory:");
  const directory = mkdtempSync(join(tmpdir(), "contract-mail-"));
  try {
    const id = "field-notes";
    const { id: key, subject } = sample("message");
    const target = sample("prospect").profiles.email;
    workspace.create(sample("product"));
    const run = (action, args) => workspace.run(id, action, args);
    run("account", sample("account"));
    run("contact", sample("prospect"));
    await service.run("verify", transport => verifyMail(workspace, id, { id: "pilot", allowlist: [target] }, transport));
    run("draft", sample("message"));
    const selection = { id: key, fingerprint: workspace.tables(id).actions.get(key).fingerprint };
    run("approve", { ...selection, reviewer: "Fixture editor" });
    const saved = await service.run("draft", transport => draftMail(workspace, id, {
      ...selection, destination: "rehearse", path: join(directory, "review.eml"),
    }, transport));
    assert.equal(saved.sent, false);
    const { threadId, messageId } = saved;
    assert.ok(threadId);
    const headers = fields => Object.entries(fields).map(([name, value]) => ({ name, value }));
    service.target.messages.push(
      { id: "sent1", threadId, labelIds: ["SENT"], payload: {
        mimeType: "text/plain", headers: headers({ From: demoSender, To: target, Subject: subject, "Message-ID": messageId }),
      } },
      { id: "reply1", threadId, labelIds: ["INBOX"], payload: {
        mimeType: "text/plain", headers: headers({
          From: target, To: demoSender, Subject: "Re: " + subject, "In-Reply-To": messageId, "Message-ID": "<reply1@market.example>",
        }), body: { data: Buffer.from("Yes, let's meet.").toString("base64url") },
      } },
    );
    run("reconcile", { id: key, outcome: "confirmed", evidence: "sent1", reviewer: "Fixture editor" });
    const poll = await service.run("thread", transport => pollMail(workspace, id, { id: key }, transport));
    assert.equal(poll.replies.length, 1);
    assert.deepEqual(poll.review, []);
    const sent = await service.run("send", transport =>
      reviewedMail({ ...sample("message"), id: "send", target, kind: "send", scenario: "stop",
        body: "Your requested pilot is available.\n\nField Notes\n" + sample("account").postalAddress + "\nReply STOP to opt out." }, transport, service.target));
    assert.equal(sent.state, "confirmed");
    assert.ok(sent.receipt);
    assert.equal(sent.reply, "STOP");
    await refused(service, "denied", "/gmail/v1/users/me/profile", 401);
  } finally {
    workspace.close();
    rmSync(directory, { force: true, recursive: true });
  }
}

try {
  await publish();
  await research();
  await mail();
  await appTraffic(row => {
    const { service, scenario, method, path, authenticated, headers, input, responseHeaders, status, output } = row;
    const names = ["accept", "content-type", "mcp-protocol-version", "mcp-session-id", "origin", "x-autogtm-consent", "sec-gpc", "user-agent"];
    const selected = exampleHeaders(headers, names);
    records.push({
      service, scenario, method, path, auth: authenticated,
      headers: Object.entries(selected).map(([name, value]) => name + "=" + value), request: payload(input, headers),
      status, location: Boolean(responseHeaders.location), response: payload(output, responseHeaders),
    });
    if (exporting) examples.push({
      service, scenario, source: "application",
      request: { method, path, authenticated, headers: selected, body: exampleBody(input, headers) },
      response: { status, headers: exampleHeaders(responseHeaders, ["content-type", "location", "mcp-session-id"]),
        body: exampleBody(output, responseHeaders) },
    });
  }, sample);
  const baseline = records.length;
  await failures();
  const document = {
    scope: "Synthetic loopback traces of example clients. No provider compatibility claim. Values and credentials omitted.",
    records: records.slice(0, baseline).filter(row => !owned(row)),
  };
  const endpoints = {
    scope: "Synthetic loopback traces of the AutoGTM assistant and analytics endpoints. Values and credentials omitted.",
    records: records.slice(0, baseline).filter(owned),
  };
  const additional = {
    scope: "Direct fixture probes from the baseline and additional client failure cases. Outcomes apply to the complete transaction.",
    probes, records: records.slice(baseline),
  };
  if (process.argv[2] === "--write") {
    const output = join(import.meta.dirname, "..", ".cache", "gtm");
    saveJsonAtomic(join(output, "traffic.json"), document);
    saveJsonAtomic(join(output, "app-traffic.json"), endpoints);
    saveJsonAtomic(join(output, "traffic-failures.json"), additional);
    process.stderr.write("Saved candidate HTTP examples to " + output + "\n");
  }
  const expected = [reference, application].flatMap(url => JSON.parse(readFileSync(url, "utf8")).records);
  const observed = [...document.records, ...endpoints.records];
  assert.equal(baseline, expected.length);
  for (const [index, row] of observed.entries()) assert.deepEqual(row, expected[index]);
  const extra = JSON.parse(readFileSync(extension, "utf8"));
  assert.deepEqual(extra.probes, probes);
  assert.equal(extra.records.length, additional.records.length);
  for (const [index, row] of additional.records.entries()) assert.deepEqual(row, extra.records[index]);
  const counts = Object.fromEntries(Object.entries(Object.groupBy(records, row => row.service)).map(([key, rows]) => [key, rows.length]));
  const summary = { synthetic: true, shared, exchanges: records.length, counts };
  if (exporting) {
    assert.equal(examples.length, records.length);
    const json = JSON.stringify({
      ...summary,
      sources: Object.fromEntries(Object.entries(Object.groupBy(examples, row => row.source)).map(([key, rows]) => [key, rows.length])),
      scope: "Local clients, fixture probes and application endpoints. All inputs and outputs are fictional. Only selected headers are included. Service origins and upload capabilities are placeholders.",
      examples,
    }, null, 2);
    assert.doesNotMatch(json, /(?:Bearer |OAuth rehearsal-|127\.0\.0\.1:\d+|"(?:authorization|cookie|password|x-api-key|access_token|refresh_token)"\s*:)/i);
    assert.ok(!json.includes(apolloApiKey));
    process.stdout.write(json + "\n");
  } else process.stdout.write(JSON.stringify(summary) + "\n");
} finally {
  for (const close of cleanup.reverse()) await close();
}
