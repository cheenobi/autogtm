// spec/engine/index.md, "Story: Test the marketing plan without provider credits"
import { readFileSync } from "node:fs";
import { escapeHtml as html } from "vibestack/emulate";
import { labCharge } from "../gen/engine.ts";
import { actions, inboxFor, labStory, landings, launchSites, sites, type Article, type Operation, type Site } from "./lab-catalog.ts";
import { eventCard, mailFolder } from "./lab-listings.ts";
import { pinAlt } from "./lab-channels.ts";
import type { Attachment } from "./lab-media.ts";
import { activeVersion, detailPath, graceCard } from "./lab-feed.ts";
import { goalFor, launchCopy } from "./lab-launch.ts";
import { requireThat } from "./ledger.ts";
import type { Entry, Packet } from "./lab-services.ts";

const template = readFileSync(new URL("../../../prototype/lab.html", import.meta.url), "utf8");
const bind = (action: string) => `data-story="${html(labStory)}" data-quint="${action}"`;
const button = (text: string, action = "labCommit") => `<button type="submit" ${bind(action)}>${html(text)}</button>`;
const link = (path: string, text: string, action = "labCommit") =>
  `<a class="pill" href="${html(path)}" ${bind(action)}>${html(text)}</a>`;
const hidden = (name: string, value: string) => `<input type="hidden" name="${name}" value="${html(value)}">`;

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

function form(site: Site, route: string, label: string, action: string, fields = "") {
  return `<form method="post" action="/${site.id}/${route}">${fields}${button(label, action)}</form>`;
}

export function accessPage(site: Site, phase: string, refused = false) {
  const [title, prompt, step, label] = phase === "challenge"
    ? ["Second factor", "Simulate a second-device decision for the fixture account.", "verify", "Approve test challenge"]
    : phase === "consent"
    ? ["App authorization", "Allow this rehearsal to read and update fictional records in this workspace.", "allow", "Allow local access"]
    : ["Sign in to the lab", "Use the built-in studio persona. No password, verification code or account connection is needed.", "login", "Use fixture account"];
  return documentPage(title, `<section class="narrow sheet" data-phase="${phase}"><p class="eyebrow">${html(site.label)} · AutoGTM fixture</p>
    <h1>${title}</h1><p>${prompt}</p>${refused ? '<p role="alert">Access denied or expired. Start again.</p>' : ""}
    <div class="row">${form(site, "access/" + step, label, "labAccess")}
    ${phase === "out" ? link("/", "All sites", "labAccess") : form(site, "access/deny", "Deny", "labAccess")}</div></section>`);
}

export const charged = (row: Entry) => labCharge(row.packet.amountCents ?? 0, row.result.state === "confirmed", row.refunded);
export function workspacePage(site: Site, entries: Entry[], content: string) {
  const root = "/" + site.id + "/";
  const inbox = site.operations.includes("reply") ? link(root + inboxFor(site), "Inbox") : "";
  const amount = entries.reduce((total, entry) => total + charged(entry), 0);
  const drafts = entries.filter(entry => entry.result.state === "draft").length;
  return documentPage(site.label, `<div class="${site.id}"><p class="eyebrow">${site.section} / Studio account</p>
    <h1>${html(site.label)}</h1><nav aria-label="Workspace">
    ${link(root + site.home, "Home")}${inbox}${link(root + "activity", "Activity")}
    ${site.operations.includes("save") ? link(root + "saved", "Saved") : ""}
    ${site.section === "Mail" ? `<div class="toolbar"><a class="pill" id="compose-btn" gh="cm" role="button" href="${root}compose/draft" ${bind("labCommit")}>Compose</a>
      <div class="nav-pills">${link(root + "drafts", "Drafts (" + drafts + ")")} ${link(root + "sent", "Sent")}</div></div>` : ""}
    ${site.section === "Ads" || site.id === "newswire" || site.id === "field-notes" ? link(root + "billing", "Billing", "labCharge") : ""}
    ${form(site, "access/expire", "Sign out", "labAccess")}</nav>
    <div class="layout"><section>${content}</section>
    <aside><p class="eyebrow">Assignment</p><h2>${html(site.title)}</h2>
    <p>${html(site.deliverables.join(" · "))}</p><p class="eyebrow">Measures</p>
    <p>${html(site.metrics.join(" · ") || "Fixture records only")}</p>
    <p class="sub">${entries.length} recorded attempts</p><output aria-label="Net test spend">${amount} cents</output>
    <p><small>All results are simulated. No live delivery.</small></p></aside></div></div>`);
}

export function composeLink(site: Site, kind: Operation, target = "", label = actions[kind]) {
  return link("/" + site.id + "/compose/" + kind + (target ? "?target=" + encodeURIComponent(target) : ""), label);
}
function card(site: Site, item: Article, detail: boolean, entries: Entry[]) {
  const base = "/" + site.id + "/";
  const href = base + detailPath(site, item);
  const controls = site.operations.includes("comment") ? composeLink(site, "comment", item.id, "Comment") : "";
  const comments = entries.toReversed().filter(entry => entry.packet.kind === "comment" && entry.packet.target === item.id && entry.result.state === "confirmed")
    .map(entry => entry.packet.body);
  const asset = detail ? entries.find(entry => entry.packet.id === item.id)?.packet.asset : undefined;
  const player = asset?.type === "video/mp4" ? showAsset(site, asset) : "";
  if (site.operations.includes("save")) return graceCard(site, item, detail, entries, comments, player);
  const heading = `<h3><a id="title-${html(item.slug)}" href="${href}" ${bind("labCommit")}>${html(item.title)}</a></h3>`;
  const thread = detail ? [...item.comments, ...comments].map(body => `<blockquote>${html(body)}</blockquote>`).join("") : "";
  if (site.operations.includes("rsvp")) return eventCard(site, item, entries, detail, heading, thread + controls);
  const listing = site.id === "craigslist" ? ` data-site="craigslist" data-listing-id="${html(item.id)}"` : "";
  return `<article data-post-id="${html(item.id)}" class="item"${listing}>
    <p class="eyebrow">${html(item.author)}</p>${player || (item.image ? `<img alt="${html(item.title)}" src="${html(item.image)}">` : "")}
    ${heading}<p class="copy">${html(item.body)}</p>${thread}
    <div class="row">${controls}${site.id === "apollo" ? composeLink(site, "match", item.id) : ""}</div></article>`;
}

function searchForm(site: Site, query: string) {
  const name = site.id === "instagram" ? "Search input" : site.id === "facebook" ? "Search Facebook" : "Search";
  const attrs = `name="q" maxlength="100" placeholder="${html(site.prompt)}" ${bind("labCommit")}`;
  const endpoint = `action="/${site.id}/${site.home}"`;
  if (site.id === "research") {
    return `<form role="search" ${endpoint}><label>Search
      <textarea role="combobox" aria-expanded="false" rows="1" ${attrs}>${html(query)}</textarea></label>
      <input role="button" type="submit" value="Search" ${bind("labCommit")}></form>`;
  }
  if (site.id === "youtube") {
    return `<ytd-masthead role="banner"><yt-searchbox role="search">
      <form ${endpoint}><label>Search<input role="combobox" aria-expanded="false" type="text" value="${html(query)}" ${attrs}></label>
      ${button("Search")}</form></yt-searchbox></ytd-masthead>`;
  }
  const kind = site.id === "craigslist" ? 'type="text" role="searchbox"' : 'type="search"';
  return `<form role="search" ${endpoint}><label>${name}
    <input ${kind} value="${html(query)}" ${attrs}></label>${button("Search")}</form>`;
}

export function feedPage(site: Site, articles: readonly Article[], entries: Entry[], search: string, detail: boolean) {
  const matching = articles.filter(row => [row.author, row.title, row.body].join(" ").toLowerCase().includes(search.toLowerCase()));
  const tools = site.operations.filter(name => !["research", "reply", "match", "comment", "like", "save", "rsvp", "edit", "archive"].includes(name));
  const cards = matching.map(item => card(site, item, detail, entries)).join("") || '<p role="status">No matching records</p>';
  const feed = site.id === "youtube" && !detail ? `<ytd-browse page-subtype="home"><ytd-rich-grid-renderer>${cards}</ytd-rich-grid-renderer></ytd-browse>` : cards;
  return `${searchForm(site, search)}
    <nav>${tools.map(name => composeLink(site, name)).join("")}</nav>
    <section role="feed" aria-label="${html(site.label)} feed">${feed}</section>`;
}

export const paid = (site: Site, kind: Operation) => kind === "ad" || kind === "walk" || (site.id === "newswire" && kind === "submit");
function showAsset(site: Site, file?: Attachment) {
  if (!file) return "";
  const root = "/" + site.id + "/media/";
  const media = file.type === "image/jpeg"
    ? `<img alt="${html(pinAlt)}" src="${root + file.hash}">`
    : `<video aria-label="Field Notes preview" preload="metadata" controls muted playsinline poster="${root + file.poster}" src="${root + file.hash}"></video>`;
  return `<figure class="attachment" data-digest="${file.hash}">${media}<figcaption>${html(file.name)} · ${file.bytes} bytes<br>
    <small>SHA-256 ${file.hash}</small></figcaption></figure>`;
}

export function composePage(site: Site, kind: Operation, target: string, asset?: Attachment, prior?: ReturnType<typeof activeVersion>) {
  if (prior) {
    const fields = hidden("target", target) + hidden("version", prior.id) +
      `<label>${kind === "edit" ? "Replacement" : "Reason for archive"}<textarea name="body" required maxlength="5000" ${bind("labCommit")}>${kind === "edit" ? html(prior.body) : ""}</textarea></label>`;
    return `<article><h2>${kind === "edit" ? "Edit item" : "Archive item"}</h2><p>Current version</p>
      <blockquote>${html(prior.body)}</blockquote>${form(site, "review/" + kind, "Review fixture", "labCommit", fields)}</article>`;
  }
  const mail = site.section === "Mail";
  const heading = kind === "comment" ? (site.id === "instagram" ? "Add a comment…" : "Add a comment") :
    kind === "reply" ? "Reply" : kind === "message" || kind === "send" ? "Message" : site.prompt;
  const copy = "The workshop starts at 10 on Saturday." + (mail ? "\n\nField Notes\n100 Example Plaza, Brooklyn NY 11201\nReply STOP to opt out." : "");
  const title = mail || (kind === "post" && ["youtube", "pinterest"].includes(site.id));
  const options = kind === "message" ? ["positive", "stop", "negative", "bounce", "silent", "reject", "timeout"] :
    kind === "send" ? ["silent", "positive", "stop"] : ["silent", "timeout"];
  const field = kind === "match" ? "<p>One simulated credit. No personal email or phone enrichment.</p>" :
    `<label>${html(heading)}<textarea name="body" ${mail ? 'aria-label="Message Body" role="textbox"' : ""} id="${site.id === "youtube" && kind === "comment" ? "comment-input" : "copy"}" maxlength="5000" required>${html(copy)}</textarea></label>`;
  const destination = mail ? `<label>To<input type="text" name="target" readonly value="${html(target)}" aria-label="To recipients"></label>`
    : hidden("target", target) + `<p>Destination · ${html(target)}</p>`;
  const fields = `${destination}
    ${title ? `<label>${mail ? "Subject" : "Title"}<input name="${mail ? "subjectbox" : "subject"}" maxlength="100" value="Market workshop" required></label>` : ""}
    ${asset ? hidden("asset", asset.hash) + showAsset(site, asset) : ""}
    ${asset && site.id === "pinterest" ? `<p>Board 501 · Field Notes · ${pinAlt}</p>` : ""}
    ${asset && site.id === "tiktok" ? "<p>Only the video goes to the simulated creator inbox. Add the caption during creator review.</p>" : ""}
    ${kind === "send" ? "<p>One requested pilot email to a fictional, opted-in adult. Uses the local Gmail service only.</p>" : ""}
    ${field}${paid(site, kind) ? '<label>Maximum USD cents<input name="amount" value="500" type="number" min="1" max="100000" required></label>' : ""}
    ${kind === "message" || kind === "send" || paid(site, kind) ? `<label>Test response<select name="scenario">
    ${options.map(name => "<option>" + name + "</option>").join("")}</select></label>` : ""}`;
  return `<article ${mail ? 'role="dialog" aria-label="New Message" id="compose-host"' : ""}><h2>${actions[kind]}</h2>${form(site, "review/" + kind, "Review fixture", "labCommit", fields)}</article>`;
}

export function reviewPage(site: Site, packet: Packet) {
  const amount = packet.amountCents ?? 0;
  const key = hidden("id", packet.id);
  const name = packet.kind === "rsvp" || packet.kind === "like" || packet.kind === "save" ? packet.body : actions[packet.kind];
  return `<article><h2>Review · ${html(name)}</h2><p>${html(packet.target)} · ${html(packet.subject ?? "")}</p>
    ${showAsset(site, packet.asset)}<p class="copy">${html(packet.body)}</p>
    ${amount ? `<p class="warn">Fixture wallet · ${amount} USD cents · No money will move.</p>` : ""}
    <div class="row">${form(site, "commit", amount ? "Pay with test balance" : name, amount ? "labCharge" : "labCommit", key)}
    ${amount ? form(site, "decline", "Simulate decline", "labCharge", key) : ""}
    ${form(site, "cancel", "Cancel", "labCommit", key)}</div></article>`;
}

export function resultPage(site: Site, entry: Entry, entries: Entry[]) {
  const { packet, result, refunded } = entry;
  const key = hidden("id", packet.id);
  const preview = result.preview ? (result.preview.startsWith("data:image/") ?
    `<img src="${html(result.preview)}" alt="Generated fixture">` : `<video controls src="${html(result.preview)}"></video>`) : "";
  const changeable = site.operations.includes("archive") && ["ad", "post", "record"].includes(packet.kind) && result.state === "confirmed";
  const current = changeable ? activeVersion(entries, packet.id) : undefined;
  const changes = current ? `<nav aria-label="Manage item">
    ${site.operations.includes("edit") ? composeLink(site, "edit", packet.id, "Edit item") : ""}
    ${composeLink(site, "archive", packet.id)}</nav>` : changeable ? "<p>Archived · history retained</p>" : "";
  return `<article data-id="${html(packet.id)}" data-state="${result.state}"><h2>${actions[packet.kind]}</h2>
    <p role="status">${refunded ? "Refunded" : result.state} · ${html(result.text)}</p><p class="copy">${html(packet.body)}</p>
    ${site.section === "Mail" ? `<p>${html(packet.subject ?? "")} · ${html(packet.target)}</p>${result.reply ? `<blockquote>${html(result.reply)}</blockquote>` : ""}` : ""}
    ${result.outcome ? outcomeTable(result.outcome) : ""}
    ${showAsset(site, packet.asset)}${preview}<output aria-label="Receipt">${html(result.receipt ?? "")}</output>
    ${result.metrics || result.spend || result.reel ? `<p>${html(JSON.stringify(result.metrics ?? result.spend ?? result.reel))}</p>` : ""}
    ${result.state === "pending" ? form(site, "finish", "Confirm creator publication", "labCommit", key) : ""}
    ${result.state === "uncertain" && packet.scenario === "timeout" ? form(site, "lookup", "Look up receipt", "labCommit", key) : ""}
    ${changes}
    ${charged(entry) ? form(site, "refund", "Refund test purchase", "labCharge", key) : ""}</article>`;
}

export function inboxPage(site: Site, entries: Entry[], stopped: boolean) {
  const rows = entries.flatMap(entry => {
    const { packet, result } = entry;
    const messages = result.reply ? [`<article><p>${html(result.reply)}</p>
      ${packet.scenario === "positive" && !stopped ? composeLink(site, "reply", packet.target, "Reply") : ""}</article>`] : [];
    for (const row of result.comments ?? []) {
      messages.push(`<article data-comment="${row.key}"><p>${html(row.text)}</p>
        ${row.canReply && !row.suppressed ? composeLink(site, "reply", row.key, "Reply to comment") : "<small>Replies closed</small>"}</article>`);
    }
    if (packet.kind === "reply" && result.state === "confirmed") messages.push(`<article class="outgoing" aria-label="${packet.comment ? "Public reply" : "Direct reply"}"><p>${html(packet.body)}</p></article>`);
    return messages;
  });
  return `<section class="chat" aria-label="Inbox"><h2>Inbox</h2>
    ${site.section === "Mail" ? mailFolder(site, "inbox", entries) : ""}
    <article><p>Maya · Can you share the workshop time?</p>${stopped ? "<small>Replies closed</small>" : composeLink(site, "reply", "", "Reply to Maya")}</article>${rows.join("")}</section>`;
}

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
