// spec/engine/index.md, "Story: Rehearse the plan offline"
import { createHash } from "node:crypto";
import { escapeHtml as html } from "vibestack/emulate";
import { bar, brand, icon, prototype, split, type Icon } from "./html-kit.ts";
import { actions, labStory } from "./lab-catalog.ts";
import { coverage, traces } from "./lab-coverage.ts";
import { requireThat } from "./ledger.ts";

const template = prototype("coverage").html;
const script = template.match(/<script>([\s\S]*?)<\/script>/)?.[1];
requireThat(script, "Missing coverage filter");
export const reportScript = "sha256-" + createHash("sha256").update(script).digest("base64");
const binding = `data-story="${html(labStory)}" data-quint="labCommit"`;
const pill = (text: string, tone = "", title = "") => `<span class="pill${tone ? " " + tone : ""}"${title ? ` title="${html(title)}"` : ""}>${html(text)}</span>`;
const pills = (items: readonly string[], tone = "") => `<div class="row">${items.map(item => pill(item, tone)).join("")}</div>`;
const label = (name: string, title: string, body: string, className = "") =>
  `<span${className ? ` class="${className}"` : ""} role="img" aria-label="${html(name)}" title="${html(title)}">${body}</span>`;
const counter = (symbol: Icon, value: number, name: string, tone = "", title = name) =>
  label(value + " " + name, value + " " + title, icon(symbol) + value, "n on" + (tone ? " " + tone : ""));
const info = (title: string) => label(title, title, icon("info"), "info");
const stat = (symbol: Icon, name: string, value: string | number, title = "", tone = "", extra = "") =>
  `<section class="panel stat${tone ? " " + tone : ""}" aria-label="${html(name)}"${title ? ` title="${html(title)}"` : ""}><h2>${icon(symbol)}${html(name)}</h2><strong>${html(String(value))}</strong>${extra}</section>`;
const dollars = (cents: number) => "$" + String(cents / 100);
const percentage = (rate: number | null) => rate === null ? "unknown" : (rate * 100).toFixed(1) + "%";
type Coverage = ReturnType<typeof coverage>;
type Plan = Coverage["plans"][number];
const measure = new Map([
  ["contributors", "Unique contributors with a build receipt"],
  ["enthusiasts", "Completed signups at a trial destination"],
  ["enterprise", "Booked meetings with a qualified team"],
  ["gatherings", "One confirmed invitation per eligible adult"],
  ["introductions", "Confirmed requests, agreed by each participant"],
]);
function audienceTable(row: Plan["audiences"][number]) {
  const tasks = row.work.map(task => `<tr title="${html(task.id)}"><th scope="row">${html(task.title.replace(row.id + " · ", ""))}</th>
    <td>${html(task.deliverables.join(" · "))}</td><td>${html(task.metrics.join(" · "))}</td>
    <td>${html(task.dependsOn.join(" · ") || "Start")}</td></tr>`).join("");
  const goal = row.successMetric === "outcome" ? row.terminal + " invitation" : row.successMetric;
  return `<details class="audience"><summary ${binding}><b>${html(row.id ?? "Venue pilot and paid walk")}</b>
    ${goal ? pill(goal, "ok", "Success metric") : pill("No metric", "warn", "No audience success metric")}<span class="row">${counter("tasks", row.tasks, "tasks")}${counter("layers", row.outputs, "outputs")}</span></summary>
    <div class="body"><p class="row">${html(row.audience)}${row.hypothesis ? info(row.hypothesis) : ""}</p>
    ${pills(row.channels)}
    <p class="goal" title="Measure">${icon("target", 16)}<span>${html(measure.get(row.id ?? "") ?? "Pilot bookings and paid conversions, counted separately")}</span></p>
    <table><thead><tr><th>Task</th><th>Outputs</th><th>Measures</th><th>Needs</th></tr></thead><tbody>${tasks}</tbody></table></div>
  </details>`;
}
function productTable(row: Plan) {
  const { limits } = row;
  const total = row.audiences.reduce((count, item) => count + item.outputs, 0);
  const cap = limits.monthly ? "Spend cap " + [limits.perTask, limits.daily, limits.monthly].map(dollars).join(" / ") + " per task / day / month" : "No paid spend";
  const spend = cap + (limits.armed ? " · armed" : " · disarmed");
  const exclusions = row.exclusions ?? [];
  return `<article class="product"><div class="head"><h3>${html(row.name)}</h3>${info(row.goals.join(" · "))}
    <span class="row">${counter("tasks", row.tasks, "tasks")}${counter("layers", total, "outputs")}${counter("repeat", limits.turns, "turns", "", "worker turns per day")}${counter("send", limits.sends, "sends", "", "direct sends per day")}
    ${label(spend, spend, icon("dollar"), "n on " + (limits.armed ? "warn" : "ok"))}
    ${limits.agentBudget ? label("Agent budget", "Agent budget", icon("verified"), "n on ok") : label("No agent budget", "No agent budget", icon("verified"), "n on warn")}
    ${exclusions.length ? label(exclusions.length + " exclusions", "Excluded: " + exclusions.join("; "), icon("ban") + exclusions.length, "n on bad") : ""}</span></div>
    ${split("Outputs by audience", row.audiences.map(audience => ({ value: audience.outputs, title: (audience.id ?? row.name) + " · " + audience.outputs })))}
    ${row.audiences.map(audienceTable).join("")}</article>`;
}

function exampleTable({ plan, capacity, illustration, retention, placements }: NonNullable<Coverage["exampleTargets"]>) {
  const { control, variant } = illustration;
  const placement = placements.ad;
  const arm = (name: string, rate: number | null, tone: string, max: number) =>
    `<span>${html(name)}</span>${bar(rate ?? 0, max, tone)}<b>${percentage(rate)}</b>`;
  const top = Math.max(control.activationRate ?? 0, variant.activationRate ?? 0);
  const optOut = Math.max(control.optOutRate ?? 0, variant.optOutRate ?? 0, plan.ceilingBps / 10000);
  return `<section id="targets" class="panel"><h2>${icon("target")}Sample check</h2>
    <h3>${capacity.minimumTotal.toLocaleString("en-US")} eligible accounts · ${capacity.days} days</h3>
    <div class="row">${pill(plan.startsOn + " → " + plan.through)}${pill(plan.minimumPerArm.toLocaleString("en-US") + " per arm")}
      ${pill("+" + plan.minimumLiftBps / 100 + " pts", "", "Minimum lift in first walks")}${pill("Opt-outs ≤ " + plan.ceilingBps / 100 + "%", "", "Guardrail per arm")}${pill(dollars(plan.budgetCents), "", "Budget")}</div>
    <div class="meter" title="${html(`Product cap ${capacity.productDaily}/day · ${capacity.minimumDays} days needed · mailbox ${capacity.accountDaily}/day, ${capacity.atCurrentWarmup} at warm-up day ${capacity.warmupDay}`)}">
      <div><span>At most ${capacity.maximumEmails} sends</span><span class="quiet">${capacity.requiredDaily}/day needed</span></div>
      ${bar(capacity.maximumEmails, capacity.minimumTotal, "bad")}</div>
    <div class="arms" role="img" aria-label="Example arms">
      ${arm("Control activation", control.activationRate, "", top)}${arm("Variant activation", variant.activationRate, "", top)}
      ${arm("Control opt-out", control.optOutRate, "warn", optOut)}${arm("Variant opt-out", variant.optOutRate, "warn", optOut)}</div>
    <div class="row">${illustration.assignmentAuditSupplied ? pill("Assignment audit", "ok") : pill("No assignment audit", "warn")}
      ${pill(`${retention.goal.rateBps / 100}% retention on day ${retention.window}`, "", `At least ${retention.goal.minimumSample} mature registrations per ${retention.period}`)}
      ${pill(`${dollars(placements.newswire.amountCents)} wire quote > ${dollars(placements.perTask)} task cap`, "bad", `Monthly cap ${dollars(placements.monthly)}`)}
      ${pill(`${dollars(placement.amountCents)} ${placement.placement} · ${placement.goal}`)}
      ${placements.armed ? pill("Spend armed", "warn") : pill("Spend disarmed", "ok")}</div>
    </section>`;
}

function planSummary({ summary, plans, separateDemo, exampleTargets }: Coverage) {
  return `<section id="plan">
    <div class="stats">
      ${stat("layers", "Deliverables", summary.outputs)}${stat("tasks", "Tasks", summary.tasks)}
      ${stat("network", "Channels", summary.assignedChannels + " / " + summary.channels, "Channels assigned", "", bar(summary.assignedChannels, summary.channels))}
      ${stat("swap", "HTTP examples", summary.exchanges)}
    </div>
    ${summary.missingSuccessMetrics.length ? `<p class="alert" title="Set a numeric goal, denominator, window and stop condition for each outcome">${icon("warn")}Numeric goals missing</p>` : ""}
    <section class="panel" aria-labelledby="audiences-title"><h2 id="audiences-title">${icon("users")}Audiences</h2>
    ${plans.map(productTable).join("")}</section>
    ${separateDemo ? `<aside class="panel demo" aria-label="Separate demo" title="Excluded from launch totals"><div class="head"><h2>${icon("flask")}${html(separateDemo.name)}</h2>
      <span class="row">${counter("tasks", separateDemo.tasks, "tasks")}${counter("layers", separateDemo.outputs, "outputs")}${counter("search", separateDemo.dailyCredits ?? 0, "Apollo credits")}${counter("mail", separateDemo.sends, "emails")}
      ${label(dollars(separateDemo.pilotCents) + " test pilot", dollars(separateDemo.pilotCents) + " test pilot", icon("dollar") + dollars(separateDemo.pilotCents), "n on")}</span></div></aside>` : ""}
    ${exampleTargets ? exampleTable(exampleTargets) : ""}
    <section class="reach" aria-labelledby="reach-title"><h2 id="reach-title">${icon("verified")}Fixture reach</h2>
    <div class="stats">
      ${stat("globe", "Workspaces", summary.websiteWorkspaces)}${stat("outgoing", "Handoff URLs", summary.destinations)}
      ${stat("doc", "Reference views", summary.renderedPageStates, "Rendered launch page states")}${stat("video", "Grace views", summary.graceViews, "Signed-in fixture layouts")}
      ${stat("search", "Public references", summary.publicReferenceSites, summary.sitesWithPublicElements + " with page elements")}
      ${stat("receipt", "Saved GET shapes", summary.sitesWithSavedResponseShapes)}
      ${stat("check", "Live matches", summary.websitesVerified, "Exact live-site matches", summary.websitesVerified ? "" : "bad")}
    </div></section></section>`;
}
function siteRows({ contracts, metrics }: Coverage, served: boolean) {
  return contracts.map(row => {
    const boards = row.api.includes("boards");
    const groups = [row.assignments.length ? "assigned" : "", row.api.length ? "api" : "browser", row.graceArticles ? "grace" : "", boards ? "shape" : ""];
    const evidence = boards ? pill("Public GET shape", "ok") : row.api.includes("assistant") ? pill("AutoGTM API") : row.graceArticles ? pill("Grace + local API") : row.api.length ? pill("Local API") : pill("Browser", "warn");
    const assigned = row.assignments.map(item => item.product + (item.audience ? " / " + item.audience : ""));
    const local = `<code>${html(row.local)}</code>`;
    const facts = [
      ["Outputs", row.deliverables.length ? pills(row.deliverables) : ""],
      ["Measures", `<div class="row">${row.metrics.map(key => pill(key, "", metrics[key])).join("")}</div>`],
      ["Route", row.operator ? `<div class="row" title="${html(row.operator.publication ?? row.operator.checks)}">${pill(row.operator.mode)}<span class="quiet">${html(row.operator.review)}</span></div>
        <code>${html(row.operator.commands.join(" · "))}</code>` : ""],
      ["API", row.api.length ? `<div class="row">${pill(row.api.join(" + "))}${counter("swap", row.exchanges, "exchanges")}</div>` : ""],
      ["Local", served ? `<a href="${html(row.local)}" ${binding}>${local}</a>` : local],
      ["Handoff", row.destination ? `<code>${html(row.destination)}</code>` : ""],
      ["Reference", row.publicReference ? `<div class="row" title="${html(row.publicReference.scope)}">${pill("HTTP " + row.publicReference.status, row.publicReference.status < 400 ? "ok" : "bad")}<code>${html(row.publicReference.url)}</code>${row.publicReference.elements.map(item => pill(item)).join("")}</div>` : ""],
      ["Conversation", row.conversation ? `<code title="${html(row.conversation.source)}">${html([row.conversation.entry, row.conversation.directory, row.conversation.messages].join("\n"))}</code>` : ""],
    ].filter(([, value]) => value).map(([name, value]) => `<dt>${name}</dt><dd>${value}</dd>`).join("");
    return `<details class="workspace" data-groups="${groups.join(" ")}">
      <summary ${binding}><b>${html(row.site)}</b><span>${html(row.assignment)}</span>${evidence}</summary>
      <div class="body">${assigned.length ? `<div class="row">${assigned.map(item => `<span class="pill ok"><i class="dot"></i>${html(item)}</span>`).join("")}</div>` : pill("Library only")}
      <div class="row">${row.operations.map(op => pill(actions[op])).join("")}</div>
      ${row.work ? `<p class="row">${html(row.work)}</p>` : ""}
      <dl>${facts}</dl>
      ${row.hold ? `<p class="hold">${icon("pause", 16)}${html(row.hold)}</p>` : ""}</div></details>`;
  }).join("");
}
const tone = (status: number) => status >= 400 ? "bad" : status >= 300 ? "warn" : "ok";
const origin = { application: "App endpoint", probe: "Fixture probe", client: "AutoGTM client" };
function exchanges({ summary }: Coverage) {
  const groups = [...new Set(traces.map(row => row.service))].map(name => {
    const rows = traces.filter(row => row.service === name);
    const failed = rows.filter(row => row.status >= 400).length;
    return `<details class="exchange"><summary ${binding}><b>${html(name)}</b>
      ${label(`${rows.length - failed} accepted, ${failed} refused`, `${rows.length - failed} accepted · ${failed} refused`, bar(rows.length - failed, rows.length))}${counter("swap", rows.length, "exchanges")}</summary>
      <table><thead><tr><th>Scenario</th><th>Request</th><th>Response</th></tr></thead>
      <tbody>${rows.map(row => `<tr><td>${html(row.scenario)} ${pill(origin[row.source as keyof typeof origin])}${row.outcome ? " " + pill(row.outcome, "bad", "Transaction outcome") : ""}<code>${html(row.method + " " + row.path)}</code></td>
      <td><span class="quiet row">${row.auth ? label("Fixture authorization", "Fixture authorization", icon("lock", 14)) : ""}${html(row.headers.join(" · "))}</span><code>${html(row.request ?? "Empty body")}</code></td>
      <td>${pill("HTTP " + row.status, tone(row.status))}${row.location ? " " + pill("Location") : ""}<code>${html(row.response ?? "Empty body")}</code></td></tr>`).join("")}</tbody></table></details>`;
  });
  return `<section id="http" class="panel"><div class="head"><h2>${icon("swap")}API contracts</h2>
    <span class="row">${counter("send", summary.clientExchanges, "client requests", "", "AutoGTM client requests to provider fixtures")}${counter("target", summary.directProbes, "probes", "", "direct fixture probes")}
      ${counter("warn", summary.failureScenarios, "failure scenarios", "warn")}${counter("bolt", summary.applicationExchanges, "app requests", "", "AutoGTM assistant and analytics requests")}
      ${counter("rows", summary.registeredContracts, "services", "", "registered service entries")}</span></div>
    <div class="list">${groups.join("")}</div>
  </section>`;
}
export function reportPage(served = false) {
  const data = coverage();
  return template.replace(/<a class="brand" href="\/"[^>]*>[\s\S]*?<\/a>/, link => served ? link : brand())
    .replace(/<section id="plan">[\s\S]*?<\/section>\n<section id="sites"/, () => planSummary(data) + `\n<section id="sites"`)
    .replace(/(<div id="sites-list" class="list">)[\s\S]*?(<\/div>\n<\/section>)/, (_, open: string, close: string) => open + siteRows(data, served) + close)
    .replace(/<section id="http"[\s\S]*?<\/section>/, () => exchanges(data));
}
