// spec/engine/index.md, "Story: Test the marketing plan without provider credits"
import { readFileSync } from "node:fs";
import { escapeHtml as html } from "vibestack/emulate";
import { bind, createLabPages, form, hidden, labStyles, link } from "../../../emulators/.shared/gtm/web/lab-pages.ts";
import { labCharge } from "../gen/engine.ts";
import { actions, landings, launchSites, sites, type Site } from "./lab-catalog.ts";
import { pinAlt } from "./lab-channels.ts";
import { goalFor, launchCopy } from "./lab-launch.ts";
import { requireThat } from "./ledger.ts";
import type { Entry } from "./lab-services.ts";

const template = readFileSync(new URL("../../../prototype/lab.html", import.meta.url), "utf8")
  .replace("</style>", () => labStyles + "</style>");

export function documentPage(title: string, content: string) {
  return template.replace("<title>Campaign lab", () => "<title>" + html(title) + " · Campaign lab")
    .replace(/<section class="narrow">[\s\S]*?<\/main>/, () => content + "</main>");
}

export function directory() {
  const groups = new Map<string, string[]>();
  for (const site of [...launchSites.values(), ...sites.values()]) {
    const cards = groups.get(site.section) ?? [];
    cards.push(`<a class="card" href="/${site.id}/${site.home}" ${bind("labAccess")}><strong>${html(site.label)}</strong>
      <small>${html(site.title)}</small><span class="eyebrow">${site.operations.map(name => actions[name]).join(" · ")}</span></a>`);
    groups.set(site.section, cards);
  }
  return documentPage("Sites", `<h1>Choose a test workspace</h1><p>${launchSites.size} launch pages and ${sites.size} local workspaces. Each has its own fictional account. Restart the lab to discard all activity.</p>
    <nav>${link("/coverage", "Launch coverage")}${[...groups.keys()].map(name => link("#" + name, name, "labAccess")).join("")}</nav>
    ${[...groups].map(([name, cards]) => `<section id="${name}"><h2>${name}</h2><div class="grid">${cards.join("")}</div></section>`).join("")}`);
}

export const charged = (row: Entry) => labCharge(row.packet.amountCents ?? 0, row.result.state === "confirmed", row.refunded);
export const paid = (site: Pick<Site, "id">, kind: string) => kind === "ad" || kind === "walk" || (site.id === "newswire" && kind === "submit");

export const { accessPage, workspacePage, feedPage, composePage, reviewPage, resultPage, inboxPage, composeLink } =
  createLabPages<Entry>({
    documentPage, actions, charged, paid, pinAlt,
    billing: site => site.section === "Ads" || site.id === "newswire" || site.id === "field-notes",
    outcome: entry => entry.result.outcome ? outcomeTable(entry.result.outcome) : "",
  });

function outcomeTable(outcome: NonNullable<Entry["result"]["outcome"]>) {
  const rows = outcome.audiences.map(row => `<tr><th scope="row">${html(row.id)}</th><td>${row.successes}</td></tr>`);
  return `<section aria-label="Simulated outcomes"><h3>Campaign · ${html(outcome.campaign)}</h3>
    ${rows.length ? `<table><caption>Confirmed fixture outcomes</caption><tbody>${rows.join("")}</tbody></table>` :
      "<p>Illustrative event. No audience success metric is configured.</p>"}
    <output aria-label="Net test revenue">${outcome.revenueCents} cents</output></section>`;
}

function alphaPage(site: Site, query: URLSearchParams) {
  const sections = landings.get(site.id)?.sections;
  requireThat(sections, "Missing Alpha page");
  const selected = query.get("screen");
  requireThat(!query.size || (query.size === 1 && sections.some(row => row.options.some(option => option.value === selected))), "Unknown screen");
  const header = `<nav id="navigation" aria-label="Main">${["Alpha home", "Alpha OS", "Integrations", "Security", "Hardware", "Make it yours"]
    .map((name, index) => link("#" + sections[index].id, name)).join("")}${composeLink(site, "enterprise", "", "Contact us")}</nav>`;
  const body = sections.map(row => {
    const tag = row.id === "alpha" ? "h1" : "h2";
    const selection = row.options.find(option => option.value === selected) ?? row.options.find(option => option.pressed);
    const controls = row.options.map(option =>
      `<button name="screen" value="${html(option.value)}" data-${option.key}="${html(option.value)}" aria-pressed="${option === selection}" ${bind("labCommit")}>${html(option.label)}</button>`);
    const extra = row.id === "alpha" ? link("#alpha-os", "Enterprise Edition") + composeLink(site, "contributors", "", "Open Source") :
      row.id === "project" ? composeLink(site, "enterprise", "", "Discuss your project") :
      row.id === "hardware" ? composeLink(site, "enterprise", "", "Discuss this design") : "";
    const choices = selection ? `<form class="switch row" action="/alpha-phone/home#${row.id}">${controls.join("")}
      <output aria-label="Selected preview">${html(selection.label)}</output></form>` : "";
    requireThat(!row.heading.replace(/<br>|<\/?em>/g, "").includes("<"), "Invalid heading");
    return `<section id="${html(row.id)}" class="${html(row.classes)}"><div class="kicker">${html(row.kicker)}</div>
      <${tag}>${row.heading}</${tag}><p>${html(row.text)}</p>${choices}<div class="row">${extra}</div></section>`;
  });
  return `<div class="alpha-page">${header}<div id="stage">${body.join("")}</div>
    <aside><h2>Additional test destination</h2><p>The observed homepage had no trial signup control.</p>
    ${composeLink(site, "enthusiasts", "", "Simulate trial signup")}</aside></div>`;
}

const agents = ["chatgpt", "claude", "grok", "gemini", "perplexity", "cursor", "openclaw", "hermes", "imessage"];
export function landingPage(site: Site, query: URLSearchParams) {
  const page = landings.get(site.id);
  requireThat(page && (site.id === "alpha-phone" || !query.size), "Unknown launch page");
  const nav = `<nav aria-label="Test controls">${link("/" + site.id + "/activity", "Activity")}
    ${site.id === "field-notes" ? "" : link("/" + site.id + "/reference", "Open page reference")}
    ${form(site, "access/expire", "Sign out", "labAccess")}<small>${html(page.provenance)} · Adapted for offline QA</small></nav>`;
  const story = bind("labCommit");
  const content = site.id === "alpha-phone" ? alphaPage(site, query) : site.id === "the-network" ?
    `<div class="network-page">${page.content?.replaceAll("<a ", "<a " + story + " ")}
      <p id="policy">All participants and events here are fictional. No messages leave the lab.</p></div>` :
    `<article class="walk-page"><p class="eyebrow">Field Notes · Brooklyn and Queens</p><h1>Hear the market</h1>
      <p>A self-guided audio walk that connects listeners to the people behind local markets.</p>
      <div class="row">${composeLink(site, "pilot", "", "Book a venue pilot")}${composeLink(site, "walk", "", "Try a paid walk")}</div></article>`;
  return documentPage(site.label, nav + content).replace(/<title>[^<]*<\/title>/, () =>
    `<title>${html(page.title)}</title>\n${page.head.join("\n")}`);
}

export function launchCompose(site: Site, route: string) {
  if (site.id === "the-network" && agents.some(name => route === "participate/" + name)) {
    return `<article><h2>Requested invitation</h2><p>Local handoff via ${html(route.slice(12))}. No agent or phone will be contacted.</p>
      <div class="row">${site.operations.map(operation => composeLink(site, operation)).join("")}</div></article>`;
  }
  const kind = site.operations.find(name => "compose/" + name === route);
  requireThat(kind, "Unknown launch action");
  const goal = goalFor(site.id, kind);
  const fields = goal === "enterprise" ?
    `<section id="contact" aria-labelledby="project-title"><h2 id="project-title">Discuss your project.</h2>
    <label>Company<input name="company" disabled value="Demo"></label>
    <label>Work email<input type="email" name="email" disabled value="guest@team.example"></label>
    <label>What do you want to build?<textarea disabled name="job">A deployment pilot for a fictional field team.</textarea></label>
    <label>Project focus<select disabled name="focus"><option>Alpha OS and integrations</option></select></label>
    <label>Fleet size (optional)<input disabled name="count" value="10"></label>
    <p>A test inquiry alone counts as zero meetings. Include a separate fictional appointment receipt.</p></section>` :
    site.id === "the-network" ?
    `<fieldset><legend>Review the fictional request</legend>
    <label><input type="checkbox" name="adult" value="yes" required ${bind("labCommit")}>Adult in NYC, eligible to participate</label>
    <label><input type="checkbox" name="requested" value="yes" required ${bind("labCommit")}>Current request for this invitation</label></fieldset>
    <p>Requested → invited → confirmed. Separate mutual consent is still needed for any introduction.</p>` :
    goal === "walk" ? "<p>One test walk · 500 cents · Refundable in this session</p>" :
    "<p>Check the separate test outcome receipt. A click or an email delivery alone earns no conversion.</p>";
  return `<article><h2>${actions[kind]}</h2><p>${html(launchCopy[goal])}</p>
    ${form(site, "review/" + kind, "Review fixture", "labCommit", hidden("goal", goal) + fields)}</article>`;
}
