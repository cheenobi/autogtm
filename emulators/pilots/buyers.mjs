// spec/engine/index.md, "Review progress across shortlisted employers"
// spec/engine/index.md, "Honor employer-site suppression on Apollo outreach"
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { createEmulatorControlClient } from "vibestack/emulate";
import { startApolloEmulator } from "../../packages/engine/src/apollo.vibe";
import { employerSiteStopped, isSuppressed } from "../../packages/engine/src/contacts.vibe";
import { Workspace } from "../../packages/engine/src/engine.vibe";
import { marketRun, marketSources } from "../../packages/engine/src/market-run.vibe";

const execute = promisify(execFile);
const main = fileURLToPath(new URL("../../packages/engine/src/main.vibe", import.meta.url));
const register = import.meta.resolve("vibelang/register");
const home = mkdtempSync(join(tmpdir(), "buyer-rehearsal-"));
const db = join(home, "simulation.sqlite");
const file = join(home, "review.json");
const reviewer = "Research desk";
const productId = "walk";
const scope = { campaign: "walks", channel: "email" };
const companies = [
  { name: "Orbit Tools", url: "https://orbit.example/products" },
  { name: "Harbor Tools", url: "https://harbor.example/products" },
];
const fit = { audience: true, market: true, stage: true, size: true };
const firms = companies.length;
let workspace, service, step = "startup", reads = 0;
const run = (command, input) => workspace.run(productId, command, input);

async function cli(command, input, refusal) {
  step = command;
  const env = { HOME: home, TMPDIR: home, TZ: "UTC", PATH: process.env.PATH, LANG: "C.UTF-8",
    NODE_COMPILE_CACHE: join(home, "modules"), APOLLO_BASE_URL: service.origin };
  writeFileSync(file, JSON.stringify(input), { mode: 0o600, flag: "wx" });
  try {
    const args = ["--import", register, main, "--db", db, command, productId, "@" + file];
    const { stdout } = await execute(process.execPath, args, { cwd: home, env, timeout: 90000, maxBuffer: 4 << 20 });
    assert.ok(!refusal);
    const result = JSON.parse(stdout);
    assert.notEqual(result.simulated, false);
    return result;
  } catch (error) {
    if (!refusal || error.code !== 1 || error.stdout.trim()) throw error;
    const line = error.stderr.split("\n").findLast(row => row.startsWith('{"error":'));
    assert.ok(line && refusal.test(JSON.parse(line).error));
  } finally {
    rmSync(file, { force: true });
  }
}

async function shortlist() {
  step = "synthetic public evidence";
  workspace.create({ brief: { id: productId, name: "Walk", description: "An audio guide.", url: "https://walk.example/",
    audience: "Venues", channels: ["email"], goals: ["Pilot"], markets: ["London"] },
    limits: { armed: true, turns: 4, sends: 2, perTask: 0, daily: 0, monthly: 0, apolloDaily: 2, apolloMonthly: 2 } });
  run("advance", { milliseconds: 0 });
  const sources = input => marketSources(workspace, productId, input);
  const search = sources({ op: "discover", id: "pilot", productId, titles: ["Founder"], matchTerms: ["independent venues"] });
  const preview = sources({ ...search.next.input, results: companies });
  const review = sources({ ...preview.next.input, reviewer: "operator" });
  const resume = review.next.resume.input;
  for (const company of companies) {
    const html = "<main><h1>" + company.name + "</h1><p>We supply independent venues in London.</p></main>";
    for (const url of [company.url, new URL("/about", company.url).href]) {
      assert.ok(new URL(url).hostname.endsWith(".example"));
      await workspace.research(productId, { url, html });
    }
  }
  const ready = await marketRun(workspace, productId, resume);
  const saved = await marketRun(workspace, productId, { ...ready.next.save.input, reviewer: "operator" });
  const evidence = await cli("employer-evidence", resume);
  assert.equal(evidence.ready, firms);
  assert.equal(saved.shortlist.length, firms);
  return { saved, evidence, resume };
}

async function importBuyers(control, saved, evidence) {
  const matches = [], groups = [];
  const second = { id: "000000000000000000000082", name: "Sam Reed", title: "Founder", email: "sam@harbor.example",
    email_status: "verified", match_confidence: "high", organization: { name: companies[1].name, primary_domain: "harbor.example" } };
  for (const [i, { source, binding, domain }] of evidence.rows.entries()) {
    assert.equal(domain, new URL(companies[i].url).hostname);
    const query = saved.shortlist[i].apolloSearch;
    assert.deepEqual(query.q_organization_domains_list, [domain]);
    if (i === 1) await control.armFault({ path: "/api/v1/mixed_people/api_search", status: 200, body: { people: [second] } });
    const [result] = await cli("apollo-search", query);
    const selection = { id: result.row.id, fingerprint: result.fingerprint, adultConfirmed: true, reviewer };
    if (i === 1) await control.armFault({ path: "/api/v1/people/match", status: 200, body: { person: second } });
    const match = await cli("shortlist-match", { productId, binding, selection, maximumCredits: 1 });
    assert.ok(!match.cached && match.person.verified && match.person.id === selection.id && match.person.domain === domain);
    matches.push({ id: selection.id, fingerprint: selection.fingerprint, source });
    groups.push({ binding, personIds: [selection.id] });
  }
  const batch = { productId, segment: saved.crmSelection.segment, timeZone: "UTC", adultConfirmed: true, role: "buyer", matches };
  const preview = await cli("apollo-import", batch);
  assert.ok(preview.canCommit && !preview.committed && preview.added === 0);
  await cli("apollo-import", { ...batch, preview: "0".repeat(64), reviewer }, /Import held/);
  assert.equal(workspace.tables(productId).contacts.list().length, 0);
  const receipt = preview.preview;
  const result = await cli("apollo-import", { ...batch, preview: receipt, reviewer });
  assert.ok(result.committed && result.added === firms && !result.permissionGranted && result.needsFitReview);
  assert.equal(workspace.tables(productId).permissions.list().length, 0);
  return { productId, receipt, ...scope, groups };
}

function reviewBuyer(id, { url, observedOn }) {
  step = "independent fit and consent";
  const review = data => run("contact-review", data);
  const request = { operation: "fit", id, fit, adultConfirmed: true, source: { url, observedOn } };
  run("attest", { ...review(request).required, reviewer, note: "Verified the employer, audience and market in this rehearsal." });
  assert.ok(review({ ...request, preview: review(request).preview, reviewer }).committed);
  const consent = { id, adultConfirmed: true, source: "https://walk.example/requests", basis: "consent",
    permission: "Requested a pilot in this simulation", scope };
  assert.ok(review({ ...consent, preview: review(consent).preview, reviewer }).committed);
}

async function exercise() {
  assert.equal(process.argv.length, 2);
  service = await startApolloEmulator();
  const url = new URL(service.origin);
  assert.ok(url.protocol === "http:" && url.hostname === "127.0.0.1" && Number(url.port) >= 1024);
  const control = createEmulatorControlClient(service.origin);
  workspace = new Workspace(db, true);
  const { saved, evidence, resume } = await shortlist();
  const input = await importBuyers(control, saved, evidence);
  const afterImport = await control.state();
  const tables = workspace.tables(productId);
  const buyers = input.groups.map(group => tables.contacts.list().find(row => row.profiles.apollo === group.personIds[0]));
  assert.equal(new Set(buyers.map(row => row.id)).size, firms);
  async function queue(...expected) {
    const before = workspace.store.verify();
    const result = await cli("buyer-queue", input);
    assert.deepEqual(workspace.store.verify(), before);
    assert.ok(result.simulated && result.matchCredits === 0 && result.outreachPermission === false);
    assert.equal(result.groups.length, firms);
    const serialized = JSON.stringify(result);
    assert.doesNotMatch(serialized, /@|\.example|Avery|Sam Reed|Tools|Founder/);
    for (const [i, group] of result.groups.entries()) {
      const { binding, personIds } = input.groups[i];
      for (const secret of [input.receipt, binding.review, ...personIds]) assert.ok(!serialized.includes(secret));
      if (expected[i] === "held") {
        assert.deepEqual(group, { position: binding.position, status: "held" });
        assert.ok(!serialized.includes(buyers[i].id));
      } else {
        assert.equal(group.position, binding.position);
        assert.equal(group.status, "review");
        assert.deepEqual(group.buyers.map(row => [row.contactId, row.step]), [[buyers[i].id, expected[i]]]);
      }
    }
    reads++;
    return result.groups;
  }
  await queue("fit-review", "fit-review");
  await cli("buyer-queue", { ...input, groups: [input.groups[0], { ...input.groups[1], personIds: input.groups[0].personIds }] }, /Queue held/);
  buyers.forEach((row, i) => reviewBuyer(row.id, evidence.rows[i].source));
  run("account", { id: "pilot", channel: scope.channel, sender: "team@walk.example", postalAddress: "1 Studio Lane",
    dailyCap: 2, warmupDay: 10, risk: 0, suspended: false, linkFree: false });
  const message = i => ({ id: "review-" + i, accountId: "pilot", contactId: buyers[i].id, ...scope, kind: "message",
    subject: "Audio guide", source: evidence.rows[i].source.url, body: "Review our pilot? 1 Studio Lane. Reply STOP to opt out." });
  const stop = async (id, profiles, reason) => {
    run("contact", { id, name: "Independent record", company: companies[0].name, segment: saved.crmSelection.segment, role: "buyer",
      basis: "research", profiles, sources: [evidence.rows[0].source.url], timeZone: "UTC", minor: false, banned: false, fit });
    const result = await cli("stop", { contactId: id, reason });
    assert.equal(result.suppressed, true);
  };
  const origin = new URL(companies[0].url).origin + "/";
  const email = "another@orbit.example";
  await stop("individual", { email, website: "https://www.orbit.example/" }, "Individual withdrawal");
  assert.ok(isSuppressed(tables, { email }) && !employerSiteStopped(tables, origin));
  assert.ok(buyers.every(row => !isSuppressed(tables, row.profiles)));
  await queue("pilot-review", "pilot-review");
  const first = await cli("draft", message(0));
  assert.equal(first.state.phase, "Draft");
  await queue("draft-review", "pilot-review");
  await stop("company", { url: "www.orbit.example" }, "Explicit employer-wide website hold");
  assert.ok(employerSiteStopped(tables, origin) && !isSuppressed(tables, buyers[0].profiles));
  const updated = await cli("employer-evidence", resume);
  assert.deepEqual(updated.rows.map(row => row.status), ["withheld", "ready"]);
  const held = await queue("held", "pilot-review");
  const before = workspace.store.verify();
  const restricted = /Apollo employer site is unavailable or restricted/;
  await cli("approve", { id: first.packet.id, fingerprint: first.fingerprint, reviewer }, restricted);
  await cli("draft", { ...message(0), id: "fresh-attempt" }, restricted);
  assert.deepEqual(workspace.store.verify(), before);
  const other = await cli("draft", message(1));
  assert.equal(other.state.phase, "Draft");
  await queue("held", "draft-review");
  const actions = tables.actions.list();
  assert.ok(actions.length === 2 && actions.every(row => row.state.phase === "Draft" && row.state.attempts === 0));
  assert.deepEqual(await control.state(), afterImport);
  return { simulated: true, reviewedEmployers: firms, importedBuyers: buyers.length, permissionGrantedByImport: false,
    individualStop: { personalRouteSuppressed: true, sameEmployerBuyerStillUsable: true },
    employerHold: { hiddenGroups: held.filter(row => row.status === "held").length, approvalRefused: true, newDraftRefused: true,
      otherEmployerStillUsable: true }, readOnlyQueueChecks: reads, paidCredits: 0, messagesSent: 0 };
}

try {
  process.stdout.write(JSON.stringify(await exercise()) + "\n");
} catch {
  process.stderr.write(JSON.stringify({ simulated: true, failedAt: step }) + "\n");
  process.exitCode = 1;
} finally {
  try { workspace?.close(); } finally {
    try { await service?.close(); } finally { rmSync(home, { recursive: true, force: true }); }
  }
}
