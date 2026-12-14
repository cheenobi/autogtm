// spec/engine/index.md, "Story: Rehearse the plan offline"
import { createHash } from "node:crypto";
import { bar, brand, count, counter, escape as html, icon, money, pill, plural, prototype, split, stat, type Icon } from "./html-kit.ts";
import { actions, labStory } from "./lab-catalog.ts";
import { coverage, traces } from "./lab-coverage.ts";
import { requireThat } from "./ledger.ts";

const template = prototype("coverage").html;
const script = template.match(/<script>([\s\S]*?)<\/script>/)?.[1];
requireThat(script, "Missing coverage filter");
export const reportScript = "sha256-" + createHash("sha256").update(script).digest("base64");
const binding = `data-story="${html(labStory)}"`;
const pills = (items: readonly string[], tone = "") => `<div class="row">${items.map(item => pill(item, tone)).join("")}</div>`;
const mark = (name: string, title: string, body: string, className = "") =>
  `<span${className ? ` class="${className}"` : ""} role="img" aria-label="${html(name)}" title="${html(title)}">${body}</span>`;
const info = (title: string) => mark(title, title, icon("info"), "info");
const percentage = (rate: number | null) => rate === null ? "unknown" : (rate * 100).toFixed(1) + "%";
type Coverage = ReturnType<typeof coverage>;
type Plan = Coverage["plans"][number];
function audienceTable(row: Plan["audiences"][number], name: string, metrics: Coverage["metrics"]) {
  const titles = new Map(row.work.map(task => [task.id, task.title.replace(row.id + " · ", "")]));
  const tasks = row.work.map(task => `<tr id="task-${html(task.id)}"><th scope="row">${html(titles.get(task.id) ?? task.id)}</th>
    <td data-label="Outputs">${html(task.deliverables.join(" · "))}</td><td data-label="Measures">${html(task.metrics.join(" · "))}</td>
    <td data-label="Needs">${task.dependsOn.map(dep => `<a href="#task-${html(dep)}">${html(titles.get(dep) ?? dep)}</a>`).join(" · ")}</td></tr>`).join("");
  const goal = row.successMetric === "outcome" ? row.terminal + " invitation" : row.successMetric;
  return `<details class="audience"><summary ${binding}><b>${html(row.id ?? name)}</b>
    ${goal ? pill(goal, "ok", metrics[row.successMetric ?? ""] ?? "Success metric") : pill("No metric", "warn", "No audience success metric")}<span class="row">${counter("tasks", row.tasks, "tasks")}${counter("layers", row.outputs, "outputs")}</span></summary>
    <div class="body"><p class="row">${html(row.audience)}${row.hypothesis ? info(row.hypothesis) : ""}</p>
    ${pills(row.channels)}
    <table><thead><tr><th>Task</th><th>Outputs</th><th>Measures</th><th>Needs</th></tr></thead><tbody>${tasks}</tbody></table></div>
  </details>`;
}
function productTable(row: Plan, metrics: Coverage["metrics"]) {
  const { limits } = row;
  const total = row.audiences.reduce((sum, item) => sum + item.outputs, 0);
  const cap = limits.monthly ? "Spend cap " + [limits.perTask, limits.daily, limits.monthly].map(money).join(" / ") + " per task / day / month" : "No paid spend";
  const spend = cap + (limits.armed ? " · armed" : " · disarmed");
  const exclusions = row.exclusions ?? [];
  return `<article class="product"><div class="head"><h3>${html(row.name)}</h3>${info(row.goals.join(" · "))}
    <span class="row">${counter("tasks", row.tasks, "tasks")}${counter("layers", total, "outputs")}${counter("repeat", limits.turns, "worker turns", "", "per day")}${counter("send", limits.sends, "direct sends", "", "per day")}
    ${mark(spend, spend, icon("dollar"), "n on " + (limits.armed ? "warn" : "ok"))}
    ${limits.agentBudget ? mark("Agent budget", "Agent budget", icon("verified"), "n on ok") : mark("No agent budget", "No agent budget", icon("verified"), "n on warn")}
    ${exclusions.length ? mark(plural(exclusions.length, "exclusions"), "Excluded: " + exclusions.join("; "), icon("ban") + count(exclusions.length), "n on bad") : ""}</span></div>
    ${split("Outputs by audience", row.audiences.map(audience => ({ value: audience.outputs, title: (audience.id ?? row.name) + " · " + audience.outputs })))}
    ${row.audiences.map(audience => audienceTable(audience, row.name, metrics)).join("")}</article>`;
}

function exampleTable({ plan, capacity, illustration, retention, placements }: NonNullable<Coverage["exampleTargets"]>) {
  const { control, variant } = illustration;
  const placement = placements.ad;
  const arm = (name: string, rate: number | null, tone: string, max: number) =>
    `<span>${html(name)}</span>${bar(rate ?? 0, max, tone)}<b>${percentage(rate)}</b>`;
  const top = Math.max(control.activationRate ?? 0, variant.activationRate ?? 0);
  const optOut = Math.max(control.optOutRate ?? 0, variant.optOutRate ?? 0, plan.ceilingBps / 10000);
  return `<section id="targets" class="panel"><h2>${icon("target")}Sample check</h2>
    <div class="row">${pill(plan.startsOn + " → " + plan.through, "", count(capacity.days) + " days")}
      ${pill("+" + plan.minimumLiftBps / 100 + " pts", "", "Minimum lift in first walks")}${pill("Opt-outs ≤ " + plan.ceilingBps / 100 + "%", "", "Guardrail per arm")}${plan.budgetCents ? pill(money(plan.budgetCents), "", "Budget") : ""}</div>
    <div class="meter" title="${html(`${count(plan.minimumPerArm)} per arm · product cap ${capacity.productDaily}/day · ${capacity.minimumDays} days needed · mailbox ${capacity.accountDaily}/day, ${capacity.atCurrentWarmup} at warm-up day ${capacity.warmupDay}`)}">
      <div><span>At most ${count(capacity.maximumEmails)} sends</span><span class="quiet">${count(capacity.minimumTotal)} needed</span></div>
      ${bar(capacity.maximumEmails, capacity.minimumTotal, "bad")}</div>
    <div class="arms" role="img" aria-label="Example arms">
      ${arm("Control activation", control.activationRate, "", top)}${arm("Variant activation", variant.activationRate, "", top)}
      ${arm("Control opt-out", control.optOutRate, "warn", optOut)}${arm("Variant opt-out", variant.optOutRate, "warn", optOut)}</div>
    <div class="row">${illustration.assignmentAuditSupplied ? pill("Assignment audit", "ok") : pill("No assignment audit", "warn")}
      ${pill(`${retention.goal.rateBps / 100}% retention on day ${retention.window}`, "", `At least ${retention.goal.minimumSample} mature registrations per ${retention.period}`)}
      ${pill(`${money(placements.newswire.amountCents)} wire quote > ${money(placements.perTask)} task cap`, "bad", `Monthly cap ${money(placements.monthly)}`)}
      ${pill(`${money(placement.amountCents)} ${placement.placement} · ${placement.goal}`)}
      ${placements.armed ? pill("Spend armed", "warn") : pill("Spend disarmed", "ok")}</div>
    </section>`;
}

function planSummary({ summary, plans, separateDemo, exampleTargets, metrics }: Coverage) {
  const gaps = summary.missingSuccessMetrics;
  return `<section id="plan">
    <div class="stats">
      ${stat("layers", "Deliverables", summary.outputs)}${stat("tasks", "Tasks", summary.tasks, gaps.length ? "warn" : "", "", gaps.length ? "No numeric goal: " + gaps.join(", ") : "")}
      ${stat("network", "Channels", summary.assignedChannels + " / " + summary.channels, "", bar(summary.assignedChannels, summary.channels), "Channels assigned")}
      ${stat("swap", "Exchanges", summary.exchanges)}${stat("globe", "Workspaces", summary.websiteWorkspaces)}${stat("outgoing", "Handoffs", summary.destinations)}
      ${stat("video", "Views", summary.graceViews, "", "", "Signed-in fixture layouts")}
      ${stat("search", "References", summary.publicReferenceSites, "", "", summary.sitesWithPublicElements + " with page elements")}
    </div>
    <section class="panel" aria-labelledby="audiences-title"><h2 id="audiences-title">${icon("users")}Audiences</h2>
    ${plans.map(plan => productTable(plan, metrics)).join("")}</section>
    ${separateDemo ? `<aside class="panel demo" aria-label="Separate demo" title="Excluded from launch totals"><div class="head"><h2>${icon("flask")}${html(separateDemo.name)}</h2>
      <span class="row">${counter("tasks", separateDemo.tasks, "tasks")}${counter("layers", separateDemo.outputs, "outputs")}${counter("search", separateDemo.dailyCredits ?? 0, "Apollo credits")}${counter("mail", separateDemo.sends, "emails")}
      ${mark(money(separateDemo.pilotCents) + " test pilot", money(separateDemo.pilotCents) + " test pilot", icon("dollar") + money(separateDemo.pilotCents), "n on")}</span></div></aside>` : ""}
    ${exampleTargets ? exampleTable(exampleTargets) : ""}
    </section>`;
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
      ["Measures", row.metrics.length ? `<div class="row">${row.metrics.map(key => pill(key, "", metrics[key])).join("")}</div>` : ""],
      ["Route", row.operator ? `<div class="row" title="${html(row.operator.publication ?? row.operator.checks)}">${pill(row.operator.mode, "", row.operator.review)}</div>
        <code>${html(row.operator.commands.join(" · "))}</code>` : ""],
      ["API", row.api.length ? `<div class="row">${pill(row.api.join(" + "))}${counter("swap", row.exchanges, "exchanges")}</div>` : ""],
      ["Local", served ? `<a href="${html(row.local)}" ${binding}>${local}</a>` : local],
      ["Handoff", row.destination ? `<code>${html(row.destination)}</code>` : ""],
      ["Reference", row.publicReference ? `<div class="row" title="${html(row.publicReference.scope)}">${pill("HTTP " + row.publicReference.status, row.publicReference.status < 400 ? "ok" : "bad")}<code>${html(row.publicReference.url)}</code>${row.publicReference.elements.map(item => pill(item)).join("")}</div>` : ""],
      ["Conversation", row.conversation ? `<code title="${html(row.conversation.source)}">${html([row.conversation.entry, row.conversation.directory, row.conversation.messages].join("\n"))}</code>` : ""],
    ].filter(([, value]) => value).map(([name, value]) => `<dt>${name}</dt><dd>${value}</dd>`).join("");
    return `<details class="workspace" data-groups="${groups.join(" ")}">
      <summary ${binding}><b>${html(row.site)}</b><span>${html(row.assignment)}</span><span class="row">${row.hold ? mark("Held", row.hold, icon("pause", 16), "n on warn") : ""}${evidence}</span></summary>
      <div class="body">${assigned.length ? `<div class="row">${assigned.map(item => `<span class="pill ok"><i class="dot"></i>${html(item)}</span>`).join("")}</div>` : ""}
      <div class="row">${row.operations.map(op => pill(actions[op])).join("")}</div>
      <dl>${facts}</dl></div></details>`;
  }).join("");
}
const tone = (status: number) => status >= 400 ? "bad" : status >= 300 ? "warn" : "ok";
const origin = { application: ["App endpoint", "bolt"], probe: ["Fixture probe", "target"], client: ["AutoGTM client", "send"] } as const satisfies Record<string, readonly [string, Icon]>;
function exchanges({ summary, contracts }: Coverage, sample = traces) {
  const names = new Map(contracts.map(row => [row.channel, row.site]));
  const groups = [...new Set(sample.map(row => row.service))].map(name => {
    const rows = sample.filter(row => row.service === name);
    const failed = rows.filter(row => row.status >= 400).length;
    return `<details class="exchange"><summary ${binding}><b title="${html(name)}">${html(names.get(name) ?? name)}</b>
      ${mark(`${rows.length - failed} accepted, ${failed} refused`, `${rows.length - failed} accepted · ${failed} refused`, bar(rows.length - failed, rows.length))}${counter("swap", rows.length, "exchanges")}</summary>
      <table><thead><tr><th>Scenario</th><th>Request</th><th>Response</th></tr></thead>
      <tbody>${rows.map(row => {
        const [source, symbol] = origin[row.source as keyof typeof origin];
        return `<tr><td><span class="row">${mark(source, source, icon(symbol, 16), "info")}${html(row.scenario)}${row.outcome ? pill(row.outcome, "bad", "Transaction outcome") : ""}</span></td>
      <td data-label="Request"><code>${html(row.method + " " + row.path)}</code><span class="quiet row">${row.auth ? mark("Fixture authorization", "Fixture authorization", icon("lock", 14)) : ""}${html(row.headers.join(" · "))}</span><code>${html(row.request ?? "Empty body")}</code></td>
      <td data-label="Response">${pill("HTTP " + row.status, tone(row.status))}${row.location ? " " + pill("Location") : ""}<code>${html(row.response ?? "Empty body")}</code></td></tr>`;
      }).join("")}</tbody></table></details>`;
  });
  return `<section id="http" class="panel"><div class="head"><h2>${icon("swap")}API contracts</h2>
    <span class="row">${counter("send", summary.clientExchanges, "client requests", "", "to provider fixtures")}${counter("target", summary.directProbes, "fixture probes")}
      ${counter("warn", summary.failureScenarios, "failure scenarios", "warn")}${counter("bolt", summary.applicationExchanges, "app requests")}
      ${counter("rows", summary.registeredContracts, "services")}</span></div>
    <div class="list">${groups.join("")}</div>
  </section>`;
}
function fill(page: string, data: Coverage, served: boolean, sample = traces) {
  return page.replace(/<section id="plan">[\s\S]*?<\/section>\n<section id="sites"/, () => planSummary(data) + `\n<section id="sites"`)
    .replace(/(<div id="sites-list" class="list">)[\s\S]*?(<\/div>\n<\/section>)/, (_, open: string, close: string) => open + siteRows(data, served) + close)
    .replace(/<section id="http"[\s\S]*?<\/section>/, () => exchanges(data, sample));
}
export function reportPage(served = false) {
  return fill(template.replace(/<a class="brand" href="\/"[^>]*>[\s\S]*?<\/a>/, link => served ? link : brand()), coverage(), served);
}
export function coveragePrototype(page: string) {
  const data = coverage();
  const [plan] = data.plans;
  const [audience] = plan.audiences;
  const sample = { ...data, plans: [{ ...plan, audiences: [{ ...audience, work: audience.work.slice(0, 2) }] }],
    contracts: data.contracts.filter(row => row.channel === "instagram" || row.channel === "discord") };
  return fill(page, sample, true, traces.filter(row => row.service === "mail").slice(0, 2));
}
