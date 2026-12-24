import { copyRegistry } from "./shared.mjs";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { computeContractHash, loadManifest, saveManifest } from "vibestack/emulate";
import "vibelang/register";

const { surfaces } = await import("../engine/src/browser-surfaces.vibe");
const { gtmHealthPath } = await import("./.shared/emulators/gtm/service.vibe");

const root = resolve(import.meta.dirname, "../..");
const registry = "packages/emulators/manifest.json";
const manifest = loadManifest(root, registry);
const upstream = loadManifest(root, "packages/emulators/.shared/emulators/manifest.json");
const providers = upstream.entries.filter(entry => entry.kind === "http" && entry.service !== "thenetwork");
const kit = JSON.parse(readFileSync(new URL("./.shared/qa/gtm-kit.json", import.meta.url), "utf8"));
const managed = new Set(["GMAIL_WEB_URL", "LAB_BASE_URL", "OPENINGS_BASE_URL", ...providers.map(row => row.baseUrlEnv)]);
const sources = "packages/engine/src/";
const all = readdirSync(resolve(root, sources)).sort();
const filesFor = prefix => all.filter(name => name.startsWith(prefix) && name.endsWith(".vibe")).map(name => sources + name);
const browser = filesFor("browser");
const social = [...filesFor("social"), sources + "mp4.vibe"];
const pageReels = [...filesFor("page-reel"), sources + "mp4.vibe", sources + "social-network.vibe",sources+"social-flight.vibe"];
const professional = [...filesFor("professional"),sources+"social-network.vibe"];
const threads = [...filesFor("threads"),sources+"social-network.vibe"];
const apollo = [...filesFor("apollo"), sources + "enrichment.vibe", sources + "prospecting-gates.vibe"];
const community = [...filesFor("community"), sources + "social-network.vibe", sources + "social-input.vibe", sources + "inbound.vibe"];
const mail = [...filesFor("mail"), sources + "inbound.vibe", sources + "correspondence.vibe",
  sources + "inbox-import.vibe", sources + "native-mail-status.vibe"];
const boards = [...filesFor("boards"), sources + "vertical.vibe", sources + "fixtures.vibe"];
const openings = [sources + "openings.vibe", sources + "applications.vibe"];
const lookups = ["lookup-providers.vibe", "enrich.vibe"].map(name => sources + name);
const outreach = [...openings, sources + "events-bridge.vibe", sources + "community-channels.vibe"];
const groups = new Map();

function entry(service, baseUrlEnv, contract, notes, port) {
  const healthPath = port && gtmHealthPath(service);
  const files =
    ["packages/emulators/service.mjs", "packages/emulators/shared.mjs", "packages/emulators/shared.lock.json", ...new Set(contract)];
  const prior = manifest.entries.find(item => item.service === service);
  if (prior && !managed.has(prior.baseUrlEnv)) throw new Error("Service already registered outside marketing");
  const contractHash = computeContractHash(root, files);
  if (prior && prior.status !== "unverified" && prior.contractHash === contractHash && prior.baseUrlEnv === baseUrlEnv &&
    prior.port === port && prior.kind === "http" && prior.provider === "vibestack-custom" &&
    prior.startCommand === (port ? "node packages/emulators/service.mjs " + service : undefined) &&
    prior.healthPath === healthPath) return { ...prior, notes };
  return {
    service, kind: "http", provider: "vibestack-custom", baseUrlEnv, files,
    status: "unverified", contractHash, notes,
    ...(port ? { startCommand: "node packages/emulators/service.mjs " + service, port, healthPath } : {}),
  };
}

for (const [id, { url }] of surfaces) {
  const host = new URL(url).hostname.split(".").at(-2);
  const group = groups.get(host) ?? { channels: [] };
  group.channels.push(id);
  groups.set(host, group);
}
for (const host of ["x", "t", "facebook", "instagram", "google", "youtube", "tiktok", "tiktokapis", "bsky", "mastodon"]) {
  const group = groups.get(host) ?? { channels: [] };
  group.api = true;
  groups.set(host, group);
}
function rehearsed(service, { channels, api }) {
  const member = service === "linkedin";
  const comments = ["instagram", "youtube", "google", "facebook"].includes(service);
  const gmail = service === "google";
  const contract = [...(service === "facebook" ? pageReels : []), ...(member ? professional : []), ...(channels.length ? browser : []), ...(api ? social : []), ...(comments ? community : []), ...(gmail ? mail : [])];
  const surface = channels.length ? "Rehearse " + channels.join(", ") + " via marketing at /action/{channel}/{kind}. " : "";
  const notes = [surface.trim(), ["bsky", "mastodon"].includes(service) &&
    "Only public profile and post GET structures are covered. No signed-in session, browser interaction, posting or delivery is verified.", member && "Use professional for a local member-initiated text share.", api && "Use social for API simulations.", comments && "Use community for Instagram and YouTube comments.",
    service === "facebook" && "Use page-reels for Page video uploads.",
    service === "t" && "The X emulator attaches a synthetic t.co media link to video post text. No link resolution or redirect is requested.",
    gmail && "Use mail for Gmail draft and thread rehearsal."].filter(Boolean).join(" ");
  return { contract, notes };
}

const entries = [
  entry("lab", "LAB_BASE_URL", [...filesFor("lab"), ...filesFor("effectcraft"), ...pageReels, ...threads, ...professional, ...filesFor("pins"), ...browser, ...social, ...apollo, ...community, ...mail, ...boards,
    ...["demo-launch", "experiment", "distribution", "retention"].map(name => "packages/engine/fixtures/launch/" + name + ".json"),
    "packages/engine/data/acquisition/experiment.json", sources + "interfaces.vibe", sources + "launch-demo.vibe", "packages/engine/data/strategy/metrics.json", "packages/engine/fixtures/video/launch.json", "packages/engine/fixtures/video/page-reel.json", "prototype/lab.html", "prototype/coverage.html", "packages/engine/data/strategy/channels.json", "packages/engine/data/lab/launch-pages.json", "packages/engine/data/lab/reference-pages.json",
    ...["alpha-phone", "supper-club", "product", "prospect", "account", "apollo"].map(name => "packages/engine/fixtures/launch/" + name + ".json")],
    "Synthetic browser journeys and in-process local services. No provider credentials. Local fixtures cannot establish current upstream parity.", 47850),
];
const clients = new Map([
  ["marketing", browser], ["apollo", apollo], ["boards", boards], ["professional", professional],
  ["pinterest", [...filesFor("pins"), sources + "social-network.vibe", ...browser]],
  ["threads", [...threads, ...browser]], ["community", community], ["page-reels", pageReels],
  ["mail", mail], ["social", social],
  ["instantly", filesFor("instantly")], ["engagement", filesFor("prospect-social")], ["outreach", outreach],
  ["verifier", lookups], ["enrichment", lookups],
  ["discord", [sources + "community-channels.vibe"]], ["telegram", [sources + "community-channels.vibe"]],
  ["reddit", [sources + "reddit.vibe"]], ["google", mail], ["discovery", [sources + "events-bridge.vibe"]],
  ["world", ["packages/emulators/scenario.mjs", ...browser]],
  ["smartlead", []], ["booking", []], ["discovery-pages", []], ["blooio", []], ["google-dns", []], ["mail-server", []], ["microsoft-graph", []],
]);
const limits = new Map([
  ["verifier", "AutoGTM checks addresses with Hunter and ZeroBounce through lookup-providers.vibe. Its practice mode reads LOOKUP_BASE_URL with its own key, so no AutoGTM journey reaches this service yet."],
  ["enrichment", "AutoGTM finds people with People Data Labs through lookup-providers.vibe. Its practice mode reads LOOKUP_BASE_URL with its own key, so no AutoGTM journey reaches this service yet. No Clay client."],
  ["discord", "AutoGTM posts to Discord through community-channels.vibe, which rehearses against outreach. No AutoGTM journey reaches this service yet."],
  ["telegram", "AutoGTM posts to Telegram through community-channels.vibe, which rehearses against outreach. No AutoGTM journey reaches this service yet."],
  ["reddit", "AutoGTM reads and posts to Reddit through reddit.vibe with its own simulated answers. No AutoGTM journey reaches this service yet."],
  ["google", "AutoGTM's Gmail client rehearses against mail. It has no Calendar, Drive, People or Meet client, and no AutoGTM journey reaches this service yet."],
  ["discovery", "AutoGTM reads Luma and Eventbrite through events-bridge.vibe, which rehearses against outreach. No AutoGTM journey reaches this service yet."],
  ["world", "The rehearsal browser and scenario.mjs move this market's clock. Never give its address to a product command, because it reveals hidden personas."],
  ["smartlead", "AutoGTM has no Smartlead client."], ["booking", "AutoGTM has no Calendly client."],
  ["discovery-pages", "AutoGTM has no Crunchbase, Kickstarter or Product Hunt reader."], ["blooio", "AutoGTM has no Blooio client."],
  ["google-dns", "AutoGTM has no DNS over HTTPS client. Its deliverability check asks the system resolver."],
  ["mail-server", "AutoGTM has no IMAP or SMTP client."], ["microsoft-graph", "AutoGTM has no Outlook client."],
]);
for (const { service, baseUrlEnv, port } of providers) {
  const files = clients.get(service);
  if (!files || !kit.services[service]) throw new Error("Missing client contract for " + service);
  const { minimum, localOnly } = kit.services[service];
  const site = groups.has(service) ? rehearsed(service, groups.get(service)) : { contract: [], notes: "" };
  entries.push(entry(service, baseUrlEnv, [...files, ...site.contract], [minimum, localOnly, limits.get(service), site.notes].filter(Boolean).join(" "),
    service === "page-reels" ? 47843 : port));
  clients.delete(service);
  groups.delete(service);
}
if (clients.size) throw new Error("Missing shared services " + [...clients.keys()].join(", "));
entries.push(entry("gmail-web", "GMAIL_WEB_URL", [...mail, sources + "gmail-web-emulator.vibe"],
  "The shared Gmail website keeps accounts, drafts and Sent mail on loopback for browser mail. It does not establish that Gmail's live pages match."));
for (const provider of ["greenhouse", "lever", "ashbyhq"]) {
  entries.push(entry(provider, "BOARDS_BASE_URL", boards, "One anonymous jobs GET only. Refer to packages/emulators/.shared/emulators/gtm/fixtures/board-evidence.json for the observed route and known gaps."));
}
for (const service of ["openings", "smartrecruiters", "workable", "remoteok", "remotive", "himalayas", "jobicy", "weworkremotely"]) {
  entries.push(entry(service, "OUTREACH_BASE_URL", openings,
    service === "openings" ? "Local feed router. See individual job providers for the observed routes." :
      "One anonymous first-page GET only. See provider-review.json for source, fields and limits. No coverage of applications or further pages."));
}
for (const [service, group] of groups) {
  const { contract, notes } = rehearsed(service, group);
  entries.push(entry(service, group.channels.length && service !== "bsky" ? "MARKETING_BASE_URL" : "SOCIAL_BASE_URL", contract, notes));
}
for (const [service, extraFiles, notes] of [
  ["autogtm-social-slack", [sources + "community-channels.vibe"], "Slack Bot API broadcast adapter. Simulation uses the shared loopback outreach service."],
  ["autogtm-social-discord", [sources + "community-channels.vibe"], "Discord Bot API / webhook broadcast adapter. Simulation uses the shared loopback outreach service."],
  ["autogtm-social-telegram", [sources + "community-channels.vibe"], "Telegram Bot API sendMessage adapter. Simulation uses the shared loopback outreach service."],
  ["eventbriteapi", [sources + "events-bridge.vibe"], "Eventbrite v3 discovery API adapter. Simulation uses snapshots or the shared loopback outreach service."],
  ["lu", [sources + "events-bridge.vibe", sources + "cua-handoff.vibe"], "Luma public calendar (lu.ma) discovery and CUA handoff URL validation. Simulation uses snapshots or the shared loopback outreach service."],
  ["luma", [sources + "events-bridge.vibe", sources + "cua-handoff.vibe"], "Luma API (public-api.luma.com) IRL events discovery adapter. Simulation uses snapshots or the shared loopback outreach service."],
  ["partiful", [sources + "events-bridge.vibe", sources + "cua-handoff.vibe"], "Partiful strict supervised handoff (no public write API). Read-only URL validation and human-in-the-loop checklist only."],
]) {
  entries.push(entry(service, service === "partiful" ? "MARKETING_BASE_URL" : "OUTREACH_BASE_URL", [...browser, ...extraFiles], notes));
}
const others = manifest.entries.filter(item => !managed.has(item.baseUrlEnv) || (item.status !== "unverified" && !entries.some(entry => entry.service === item.service)));
saveManifest(root, { ...manifest, entries: [...others, ...entries] }, registry);
copyRegistry();
