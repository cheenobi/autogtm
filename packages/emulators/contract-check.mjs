// spec/engine/index.md, "Story: Rehearse the plan offline"
import "./shared.mjs";
import { fork } from "node:child_process";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import "vibelang/register";

const { checkContract, marketProbes, Mismatch, providerProbes, requireThat } = await import("./.shared/qa/gtm-contracts.mjs");
const { gtmHealthPath } = await import("./.shared/emulators/gtm/service.vibe");
const json = file => JSON.parse(readFileSync(new URL(file, import.meta.url), "utf8"));
async function managed(name, run) {
  const child = fork(new URL("./service.mjs", import.meta.url), [name], {
    env: { PORT: "0" }, execArgv: [], stdio: ["ignore", "ignore", "ignore", "ipc"],
  });
  const closed = once(child, "exit");
  try {
    const [port] = await Promise.race([
      once(child, "message", { signal: AbortSignal.timeout(20000) }), closed.then(() => []),
    ]);
    requireThat(Number.isInteger(port) && port >= 1024 && port <= 65535, "service launch failed");
    await run(port);
  } finally {
    if (child.connected) child.disconnect();
    const limit = AbortSignal.timeout(3000);
    const stop = () => child.kill("SIGKILL");
    limit.addEventListener("abort", stop, {once: true});
    try {
      const [code] = await closed;
      requireThat(code === 0, "service launch or shutdown failed");
    } finally {
      limit.removeEventListener("abort", stop);
    }
  }
}

// spec/engine/index.md, "Story: Qualify contacts"
async function apollo(call) {
  const { apolloRoute } = await import("../engine/src/apollo.vibe");
  const { page, route, personId } = await providerProbes.apollo(call);
  const rejected = (route, body) => {
    const [path, query] = route.split("?");
    try { apolloRoute(path, new URLSearchParams(query), body); }
    catch { return; }
    throw new Mismatch("AutoGTM accepted an unsafe Apollo request");
  };
  rejected(page, {person_titles: ["Founder"]});
  rejected(route.replace("reveal_personal_emails=false", "reveal_personal_emails=true"));
  rejected(route, {id: personId});
}

async function lab(call) {
  const html = {format: "html"};
  const directory = await call("/", html);
  requireThat(directory.includes('<section id="Launch">') && directory.includes("/alpha-phone/home"), "missing site catalogue");
  const page = await call("/instagram/feed", html);
  requireThat(page.includes("Use fixture account") && !page.includes("<input"), "credential entry on the lab identity page");
  const report = await call("/coverage", html);
  requireThat(report.includes("Launch coverage") && report.includes("Reel storyboard"), "missing report");
  await call("/instagram/access/allow", {...html, body: new URLSearchParams({unexpected: "fixture"}), status: 400});
}

const probes = { lab, ...providerProbes, ...marketProbes, apollo };

async function check(name, probe, entry) {
  const report = {service: name, pass: false, calls: 0, omittedFields: []};
  try {
    requireThat(entry?.kind === "http" && entry.provider === "vibestack-custom" && entry.healthPath === gtmHealthPath(name) &&
      entry.startCommand === "node packages/emulators/service.mjs " + name && Number.isInteger(entry.port) &&
      entry.port >= 1024 && entry.port <= 65535, "unexpected registry entry");
    if (name === "page-reels") requireThat(entry.baseUrlEnv === "PAGE_REELS_BASE_URL", "Page Reels routing");
    await managed(name, port => checkContract(name, port, report, probe));
    report.pass = true;
  } catch (error) {
    report.error = error instanceof Mismatch ? error.message : "service unavailable or invalid response";
  }
  return report;
}

async function main() {
  const {entries} = json("./manifest.json");
  const contracts = json("./.shared/qa/gtm-kit.json");
  const local = json("./contracts.json");
  const plan = { ...contracts.services, ...local.services };
  const services = entries.filter(entry => entry.startCommand);
  const names = Object.keys(probes).sort();
  const registered = services.map(entry => entry.service).sort();
  const declared = Object.keys(plan).sort();
  const complete = new Set(services.map(row => row.port)).size === services.length &&
    [declared, registered].every(list => JSON.stringify(list) === JSON.stringify(names)) &&
    names.every(name => name === "marketing" || plan[name]?.sources?.length > 0);
  const results = [];
  for (const [name, probe] of Object.entries(probes)) {
    const { minimum, localOnly } = plan[name] ?? {};
    results.push({...await check(name, probe, services.find(row => row.service === name)), minimum, localOnly, clientChecks: local.clientChecks[name]});
  }
  const pass = complete && results.every(row => row.pass);
  const summary = {
    pass, scope: contracts.scope, reviewed: contracts.reviewed, sources: ["packages/emulators/.shared/qa/gtm-kit.json", "packages/emulators/contracts.json"],
    transport: "IPv4 loopback", registryUpdated: false, registryMatchesPlan: complete, results,
  };
  process.stdout.write(JSON.stringify(summary, null, 2) + "\n");
  if (!pass) process.exitCode = 1;
}

if (import.meta.main) {
  if (process.argv.length === 2) {
    try { await main(); } catch {
      process.stdout.write(JSON.stringify({pass: false, error: "Unable to read the local registry or contract plan"}) + "\n");
      process.exitCode = 1;
    }
  } else throw new Error("Usage: node packages/emulators/contract-check.mjs");
}
