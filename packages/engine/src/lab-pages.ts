// spec/engine/index.md, "Story: Test the marketing plan without provider credits"
import { readFileSync } from "node:fs";
import { escapeHtml as html } from "vibestack/emulate";
import { labCharge } from "../gen/engine.ts";
import { actions, inboxFor, labStory, sites, type Article, type Operation, type Site } from "./lab-catalog.ts";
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
  for (const site of sites.values()) {
    const cards = groups.get(site.section) ?? [];
    cards.push(`<a class="card" href="/${site.id}/${site.home}" ${bind("labAccess")}><strong>${html(site.label)}</strong>
      <small>${html(site.title)}</small><span class="eyebrow">${site.operations.map(name => actions[name]).join(" · ")}</span></a>`);
    groups.set(site.section, cards);
  }
  return documentPage("Sites", `<h1>Choose a test workspace</h1><p>${sites.size} local workspaces. Each has its own fictional account. Restart the lab to discard all activity.</p>
    <nav>${[...groups.keys()].map(name => link("#" + name, name, "labAccess")).join("")}</nav>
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
    ${site.section === "Mail" ? link(root + "drafts", "Drafts (" + drafts + ")") : ""}
    ${site.section === "Ads" || site.id === "newswire" ? link(root + "billing", "Billing", "labCharge") : ""}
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
  const href = base + (site.id === "instagram" ? "p/" : site.id === "youtube" ? "watch/" : "posts/") + encodeURIComponent(item.slug);
  const controls = site.operations.includes("comment") ? composeLink(site, "comment", item.id, "Comment") : "";
  const comments = entries.filter(entry => entry.packet.kind === "comment" && entry.packet.target === item.id && entry.result.state === "confirmed")
    .map(entry => entry.packet.body);
  const text = `<article data-post-id="${html(item.id)}" class="${site.id === "instagram" ? "ig-post" : site.id === "facebook" ? "fb-post" : "item"}">
    <p class="eyebrow">${html(item.author)}</p>${item.image ? `<img alt="${html(item.title)}" src="${html(item.image)}">` : ""}
    <h3><a id="title-${html(item.slug)}" href="${href}" ${bind("labCommit")}>${html(item.title)}</a></h3>
    <p class="copy">${html(item.body)}</p>${detail ? [...item.comments, ...comments].map(body => `<blockquote>${html(body)}</blockquote>`).join("") : ""}
    <div class="row">${controls}${site.id === "apollo" ? composeLink(site, "match", item.id) : ""}</div></article>`;
  return site.id === "youtube" ? "<ytd-rich-item-renderer>" + text + "</ytd-rich-item-renderer>" : text;
}

export function feedPage(site: Site, articles: readonly Article[], entries: Entry[], search: string, detail: boolean) {
  const searchLabel = site.id === "instagram" ? "Search input" : site.id === "facebook" ? "Search Facebook" : "Search";
  const matching = articles.filter(row => [row.author, row.title, row.body].join(" ").toLowerCase().includes(search.toLowerCase()));
  const tools = site.operations.filter(name => !["research", "reply", "match", "comment"].includes(name));
  return `<form role="search" action="/${site.id}/${site.home}"><label>${searchLabel}
    <input type="search" name="q" maxlength="100" value="${html(search)}" placeholder="${html(site.prompt)}"></label>${button("Search")}</form>
    <nav>${tools.map(name => composeLink(site, name)).join("")}</nav>
    <section role="feed" aria-label="${html(site.label)} feed">${matching.map(item => card(site, item, detail, entries)).join("") ||
      '<p role="status">No matching records</p>'}</section>`;
}

export const paid = (site: Site, kind: Operation) => kind === "ad" || (site.id === "newswire" && kind === "submit");
export function composePage(site: Site, kind: Operation, target: string) {
  const mail = site.section === "Mail";
  const heading = kind === "comment" ? (site.id === "instagram" ? "Add a comment…" : "Add a comment") :
    kind === "reply" ? "Reply" : kind === "message" ? "Message" : site.prompt;
  const copy = "The workshop starts at 10 on Saturday." + (mail ? "\n\nField Notes · 100 Example Plaza, Brooklyn NY 11201\nReply STOP to opt out." : "");
  const title = mail || (kind === "post" && site.id === "youtube");
  const upload = ["youtube", "tiktok", "instagram"].includes(site.id) && ["post", "reel"].includes(kind);
  const media = site.id === "instagram" && kind !== "reel" ? "Workshop JPEG" : "Workshop MP4";
  const field = kind === "match" ? "<p>One simulated credit. No personal email or phone enrichment.</p>" :
    `<label>${html(heading)}<textarea name="body" id="${site.id === "youtube" && kind === "comment" ? "comment-input" : "copy"}" maxlength="5000" required>${html(copy)}</textarea></label>`;
  const fields = `${hidden("target", target)}<p>Destination · ${html(target)}</p>
    ${title ? `<label>${mail ? "Subject" : "Title"}<input name="subject" maxlength="100" value="Market workshop" required></label>` : ""}
    ${upload ? `<p>Fixture media · ${media} · Creator review required for video uploads</p>` : ""}
    ${field}${paid(site, kind) ? '<label>Maximum USD cents<input name="amount" value="500" type="number" min="1" max="100000" required></label>' : ""}
    ${kind === "message" || paid(site, kind) ? `<label>Test response<select name="scenario">
    ${(kind === "message" ? ["positive", "stop", "negative", "bounce", "silent", "reject", "timeout"] : ["silent", "timeout"]).map(name => "<option>" + name + "</option>").join("")}</select></label>` : ""}`;
  return `<article><h2>${actions[kind]}</h2>${form(site, "review/" + kind, "Review fixture", "labCommit", fields)}</article>`;
}

export function reviewPage(site: Site, packet: Packet) {
  const amount = packet.amountCents ?? 0;
  const key = hidden("id", packet.id);
  return `<article><h2>Review · ${actions[packet.kind]}</h2><p>${html(packet.target)} · ${html(packet.subject ?? "")}</p>
    <p class="copy">${html(packet.body)}</p>
    ${amount ? `<p class="warn">Fixture wallet · ${amount} USD cents · No money will move.</p>` : ""}
    <div class="row">${form(site, "commit", amount ? "Pay with test balance" : actions[packet.kind], amount ? "labCharge" : "labCommit", key)}
    ${amount ? form(site, "decline", "Simulate decline", "labCharge", key) : ""}
    ${form(site, "cancel", "Cancel", "labCommit", key)}</div></article>`;
}

export function resultPage(site: Site, entry: Entry) {
  const { packet, result, refunded } = entry;
  const key = hidden("id", packet.id);
  const preview = result.preview ? (result.preview.startsWith("data:image/") ?
    `<img src="${html(result.preview)}" alt="Generated fixture">` : `<video controls src="${html(result.preview)}"></video>`) : "";
  return `<article data-id="${html(packet.id)}" data-state="${result.state}"><h2>${actions[packet.kind]}</h2>
    <p role="status">${refunded ? "Refunded" : result.state} · ${html(result.text)}</p><p class="copy">${html(packet.body)}</p>
    ${preview}<output aria-label="Receipt">${html(result.receipt ?? "")}</output>
    ${result.metrics || result.spend ? `<p>${html(JSON.stringify(result.metrics ?? result.spend))}</p>` : ""}
    ${result.state === "pending" ? form(site, "finish", "Confirm creator publication", "labCommit", key) : ""}
    ${result.state === "uncertain" && packet.scenario === "timeout" ? form(site, "lookup", "Look up receipt", "labCommit", key) : ""}
    ${charged(entry) ? form(site, "refund", "Refund test purchase", "labCharge", key) : ""}</article>`;
}

export function inboxPage(site: Site, entries: Entry[]) {
  const rows = entries.flatMap(entry => {
    const { packet, result } = entry;
    const messages = result.reply ? [`<article><p>${html(result.reply)}</p>
      ${packet.scenario === "positive" ? composeLink(site, "reply", packet.target, "Reply") : ""}</article>`] : [];
    for (const row of result.comments ?? []) {
      messages.push(`<article data-comment="${row.key}"><p>${html(row.text)}</p>
        ${row.canReply && !row.suppressed ? composeLink(site, "reply", row.key, "Reply to comment") : "<small>Replies closed</small>"}</article>`);
    }
    if (packet.kind === "reply" && result.state === "confirmed") messages.push(`<article class="outgoing" aria-label="${packet.comment ? "Public reply" : "Direct reply"}"><p>${html(packet.body)}</p></article>`);
    return messages;
  });
  return `<section class="chat" aria-label="Inbox"><h2>Inbox</h2>
    <article><p>Maya · Can you share the workshop time?</p>${composeLink(site, "reply", "", "Reply to Maya")}</article>${rows.join("")}</section>`;
}
