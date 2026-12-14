// spec/engine/index.md, "Story: Test the marketing plan without provider credits"
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { escapeHtml as html } from "vibestack/emulate";
import { actions, labStory } from "./lab-catalog.ts";
import { coverage, traces } from "./lab-coverage.ts";
import { requireThat } from "./ledger.ts";

const template = readFileSync(new URL("../../../prototype/coverage.html", import.meta.url), "utf8");
const script = template.match(/<script>([\s\S]*?)<\/script>/)?.[1];
requireThat(script, "Missing coverage filter");
export const reportScript = "sha256-" + createHash("sha256").update(script).digest("base64");
const binding = `data-story="${html(labStory)}" data-quint="labCommit"`;
const badge = (text: string) => `<span class="badge">${html(text)}</span>`;
const dollars = (cents: number) => "$" + String(cents / 100);
type Coverage = ReturnType<typeof coverage>;
type Plan = Coverage["plans"][number];
const advice = new Map([
  ["contributors", "Confirm a reproducible first build with a build receipt. Use a unique contributor as the unit of measurement. An Open Source click alone is insufficient."],
  ["enthusiasts", "The public Alpha snapshot links to the enterprise and open source paths. Add a trial destination before measuring completed signups. The lab includes a proposed route."],
  ["enterprise", "Separate incoming inquiries from meetings actually booked with a qualified team. Link each deployment pilot to the calendar receipt."],
  ["gatherings", "Count a confirmed invitation once per eligible adult who requested it. Track attendance separately."],
  ["introductions", "A confirmed request is the configured outcome. An introduction still requires separate agreement from each participant."],
]);
function audienceTable(row: Plan["audiences"][number]) {
  const tasks = row.work.map(task => `<tr><th scope="row">${html(task.title)}<br><small>${html(task.id)}</small></th>
    <td>${html(task.deliverables.join(" · "))}</td><td>${html(task.metrics.join(" · "))}</td>
    <td>${html(task.dependsOn.join(" · ") || "Start")}</td></tr>`).join("");
  const goal = row.successMetric === "outcome" ? row.terminal + " invitation" : row.successMetric ?? "Metric missing";
  return `<details class="audience"><summary ${binding}><b>${html(row.id ?? "Venue pilot and paid walk")}</b>
    <span>${html(goal)}</span><span>${row.tasks} tasks · ${row.outputs} outputs</span></summary>
    <p>${html(row.audience)}</p>${row.hypothesis ? `<p class="sub">${html(row.hypothesis)}</p>` : ""}
    <p>${row.channels.map(badge).join("")}</p>
    <p>${html(advice.get(row.id ?? "") ?? "Define pilot booking and paid conversion separately. The lab models a meeting and a sale with reversal. The brief has no audience metric.")}</p>
    <table><thead><tr><th>Task</th><th>Expected outputs</th><th>Measures</th><th>Needs</th></tr></thead><tbody>${tasks}</tbody></table>
  </details>`;
}
function productTable(row: Plan) {
  const { limits } = row;
  const total = row.audiences.reduce((count, item) => count + item.outputs, 0);
  const spend = limits.monthly ? [limits.perTask, limits.daily, limits.monthly].map(dollars).join(" / ") + " per task / day / month" : "No paid spend configured";
  return `<article class="product"><div class="flex"><h3>${html(row.name)}</h3><b>${row.tasks} tasks · ${total} outputs</b></div>
    <p>${html(row.goals.join(" · "))}</p>
    <div class="rail" aria-hidden="true">${row.audiences.map(audience => `<span style="flex:${audience.outputs}"></span>`).join("")}</div>
    <div class="cols"><div><b>Limits for the product</b><p>${limits.turns} worker turns and ${limits.sends} direct sends per day<br>
    ${spend} · ${limits.armed ? "Spend enabled" : "Spend disarmed"}<br>
    ${limits.agentBudget ? "Agent budget configured" : "No agent budget in this brief"}</p></div>
    <div><b>Exclusions</b><p>${html(row.exclusions?.join(" · ") || "None supplied")}</p></div></div>
    ${row.page ? `<p class="sub">${html(row.page.provenance)} · <code>${html(row.page.path)}</code></p>` : ""}
    ${row.audiences.map(audienceTable).join("")}</article>`;
}

const percentage = (rate: number | null) => rate === null ? "unknown" : (rate * 100).toFixed(1) + "%";
function exampleTable({ plan, capacity, illustration, retention, placements }: NonNullable<Coverage["exampleTargets"]>) {
  const { control, variant } = illustration;
  const placement = placements.ad;
  return `<section id="targets"><p class="eyebrow">Field Notes · Separate examples</p><h2>Can the planned test reach its sample?</h2>
    <article class="product">
    <h3>${capacity.minimumTotal.toLocaleString("en-US")} eligible accounts · ${capacity.days} days</h3>
    <p>${html(plan.startsOn)} through ${html(plan.through)} · ${plan.minimumPerArm} accounts per arm. Test the route preview against the title alone. Aim for at least ${plan.minimumLiftBps / 100} percentage points more first walks with opt-outs at or below ${plan.ceilingBps / 100}% in each arm. Budget ${dollars(plan.budgetCents)}.</p>
    <div class="note"><b>At most ${capacity.maximumEmails} sends in the window</b><br>
      With one email per account, enrollment would require an average of about ${capacity.requiredDaily} per day. The product cap of ${capacity.productDaily} means at least ${capacity.minimumDays} days.
      The sample mailbox caps sends at ${capacity.accountDaily} per day and allows ${capacity.atCurrentWarmup} at warm-up day ${capacity.warmupDay}. Suppression and other campaigns can reduce capacity.</div>
    <p>Choose a longer enrollment window or collect assignments inside the product with appropriate consent. Keep small email tests focused on delivery and review until the sample is feasible.</p>
    <div class="cols"><div><h3>What the example numbers mean</h3>
    <p>The fictional groups show ${percentage(control.activationRate)} and ${percentage(variant.activationRate)} activation, with ${percentage(control.optOutRate)} and ${percentage(variant.optOutRate)} opt-outs. ${illustration.assignmentAuditSupplied ? "Review the assignment evidence separately." : "The sample omits an assignment audit."} Treat these as arithmetic examples only.</p>
    <p>The separate retention query asks for ${retention.goal.rateBps / 100}% retention on day ${retention.window} for at least ${retention.goal.minimumSample} mature registrations per ${html(retention.period)}. Missing observation coverage leaves the rate unknown.</p></div>
    <div><h3>Placement limits</h3>
    <p>The ${dollars(placements.newswire.amountCents)} fictional wire quote exceeds the ${dollars(placements.perTask)} task cap and the ${dollars(placements.monthly)} monthly cap. The ${dollars(placement.amountCents)} ${html(placement.placement)} test has a ${html(placement.goal)} objective. Spend is ${placements.armed ? "armed" : "disarmed"}.</p>
    <p>Track ad clicks, first-party visits, first walks and paid conversions separately. The trial experiment does not measure venue bookings or net sales.</p></div></div>
    </article></section>`;
}

function planSummary({ summary, plans, separateDemo, exampleTargets }: Coverage) {
  return `<div id="plan"><p class="sub">These are work assignments and test paths. No real sends, charges or business results appear here.</p>
    <div class="numbers">
      <div><strong>${summary.outputs}</strong><span>Deliverable slots</span></div>
      <div><strong>${summary.tasks}</strong><span>Planned tasks</span></div>
      <div><strong>${summary.assignedChannels} / ${summary.channels}</strong><span>Channels assigned</span></div>
      <div><strong>${summary.exchanges}</strong><span>Local HTTP examples</span></div>
    </div>
    <div class="note"><b>Before a live pilot</b><br>The sample briefs do not set a numeric goal, denominator and observation window for each outcome.
      Choose those and a stop condition before launch. A daily cap only limits activity.</div>
    <section><p class="eyebrow">Audience hypotheses</p><h2>What counts as a win</h2>
    <p class="sub">Open each audience for its tasks, dependencies and outputs. Colors show how outputs are split across audiences in the order listed.</p>
    ${plans.map(productTable).join("")}</section>
    ${exampleTargets ? exampleTable(exampleTargets) : ""}
    ${separateDemo ? `<aside class="note" aria-label="Separate demo"><b>${html(separateDemo.name)} · separate fictional exercise</b>
      <p>${separateDemo.tasks} tasks and ${separateDemo.outputs} outputs are excluded from the launch totals. The example allows ${separateDemo.dailyCredits} simulated Apollo credit and ${separateDemo.sends} reviewed email. The ${dollars(separateDemo.pilotCents)} pilot is a test receipt.</p></aside>` : ""}
    <section><p class="eyebrow">Evidence quality</p><h2>How far the fixtures reach</h2>
    <div class="cols"><div><h3>${summary.websiteWorkspaces} test workspaces</h3>
    <p>${summary.channels} channel briefs lead to ${summary.destinations} distinct handoff URLs. The lab also includes Apollo and three job boards. Several pitches use the same Gmail destination.</p>
    <p>${summary.renderedPageStates} rendered reference views preserve the structure and styling of two launch pages. Use <b>Open page reference</b> in Alpha Phone or The Network. The former uses an anonymous public visit and the latter a local prerender. Forms cannot submit to either site.</p>
    <p>Grace supplies ${summary.graceViews} signed-in fixture layouts and fictional posts for Instagram, Facebook and YouTube. Use <b>Open Grace layout</b> to navigate them. Comments and reactions use local review. Unsupported controls are disabled. Other workspaces model the steps defined by each brief.</p></div>
    <div><h3>${summary.websitesVerified} exact live-site matches verified</h3>
    <p>${summary.publicReferenceSites} public references include ${summary.sitesWithPublicElements} pages with selected element types checked locally. These are signed-out observations. Search controls on YouTube are separate from the Studio upload flow.</p>
    <p>Only the three job boards have saved anonymous GET shapes. Local contract samples check request and response structure against fixtures.</p>
    <p>Authentication, second-factor approval, inbox replies, creator approvals, checkout and refunds stay synthetic. A local receipt does not prove external delivery.</p></div></div>
    <p>Across the full library, ${summary.channelOutputs} channel outputs use ${summary.uniqueChannelOutputNames} distinct names. The launch total also includes evidence, planning, review and measurement tasks repeated for each audience.</p>
    </section></div>`;
}
function siteRows({ contracts, metrics }: Coverage) {
  return contracts.map(row => {
    const boards = row.api.includes("boards");
    const groups = [row.assignments.length ? "assigned" : "", row.api.length ? "api" : "browser", row.graceArticles ? "grace" : "", boards ? "shape" : ""];
    const evidence = boards ? "Public GET shape" : row.api.includes("assistant") ? "AutoGTM API" : row.graceArticles ? "Grace + local API" : row.api.length ? "Local API" : "Browser workflow";
    const assigned = row.assignments.map(item => item.product + (item.audience ? " / " + item.audience : "")).join(" · ") || "Library only";
    const measures = row.metrics.map(key => `<p><b>${html(key)}</b> · ${html(metrics[key])}</p>`).join("");
    const api = row.api.length ? row.api.join(" + ") + " · " + row.exchanges + " example exchanges" : "No specific provider client for this workspace";
    return `<details class="workspace" data-groups="${groups.join(" ")}">
      <summary ${binding}><b>${html(row.site)}</b><span>${html(row.assignment)}</span><span>${evidence}</span></summary>
      <p>${html(assigned)}</p><p>${row.operations.map(op => badge(actions[op])).join("")}</p>
      <p>${html(row.work ?? "Inspect fictional records and verify the selected item.")}</p>
      ${row.deliverables.length ? `<p><b>Outputs</b> · ${html(row.deliverables.join(" · "))}</p>` : ""}
      ${row.conversation ? `<p><b>Conversation pages</b> · ${html(row.conversation.source)}
        <br>${html(row.conversation.label)} · <code>${html(row.conversation.entry)}</code>
        <br><code>${html(row.conversation.directory)}</code><br><code>${html(row.conversation.messages)}</code></p>` : ""}
      ${row.publicReference ? `<p><b>Public reference</b> · ${html(row.publicReference.scope)} HTTP ${row.publicReference.status}
        <br><small>${html(row.publicReference.url)}</small><br>${row.publicReference.elements.map(badge).join("") || "No page elements reused."}</p>` : ""}
      ${row.operator ? `<p><b>Application route</b> · ${html(row.operator.mode)} · ${html(row.operator.review)}</p>
        <p>${html(row.operator.publication ?? row.operator.checks)}</p>
        <p class="sub">Commands · ${html(row.operator.commands.join(" · "))}</p>` : ""}
      <p><b>Boundary</b> · ${html(api)}. ${row.api.includes("mail") ? row.channel === "email" ? "Test email checks the simulated Sent copy and inbox. Send message uses the browser." : "Drafts use Gmail. Conversations use the local browser." : ""}</p>
      <p><code>${html(row.local)}</code>${row.destination ? `<br><small>Handoff · ${html(row.destination)}</small>` : ""}</p>
      ${row.hold ? `<p class="note">${html(row.hold)}</p>` : ""}${measures}</details>`;
  }).join("");
}
function exchanges(data: Coverage) {
  const groups = [...new Set(traces.map(row => row.service))].map(name => {
    const rows = traces.filter(row => row.service === name);
    return `<details class="exchange"><summary ${binding}><b>${html(name)}</b><span>${rows.length} exchanges</span></summary>
      <table><thead><tr><th>Scenario and route</th><th>Request shape</th><th>Response shape</th></tr></thead>
      <tbody>${rows.map(row => `<tr><td>${html(row.scenario)}<br><small>${row.source === "application" ? "App endpoint" : row.source === "probe" ? "Fixture probe" : "AutoGTM client"}${row.outcome ? " · transaction " + html(row.outcome) : ""}</small><br><code>${html(row.method + " " + row.path)}</code></td>
      <td>${row.auth ? "Fixture authorization" : "No authorization"}<br>${html(row.headers.join(" · "))}<br><code>${html(row.request ?? "Empty body")}</code></td>
      <td>HTTP ${row.status}${row.location ? " · Location" : ""}<br><code>${html(row.response ?? "Empty body")}</code></td></tr>`).join("")}</tbody></table></details>`;
  });
  return `<section id="http"><p class="eyebrow">API contracts</p><h2>Local traffic by service</h2>
    <p>Each example records the request method, route, selected headers, payload types and response. Repeated requests include ownership checks and page reads.</p>
    <p>AutoGTM clients made ${data.summary.clientExchanges} requests to provider fixtures. Another ${data.summary.directProbes} direct probes test their refusal paths. The ${data.summary.failureScenarios} client failure cases include rate limits, ownership changes and incomplete receipts.</p>
    <p>${data.summary.applicationExchanges} exchanges reach AutoGTM’s own assistant and analytics servers. The assistant tests use a temporary key and no model. A conversion signal is counted separately from a confirmed outcome.</p>
    <p class="sub">${data.summary.registeredContracts} registered service entries. Independent provider verification is tracked separately in the registry.</p>
    <div class="block">${groups.join("")}</div>
    <p>Test workers run through the Codex and Claude command interfaces using local fixtures. Both must return the assigned deliverables with supported evidence. Invalid output is rejected.</p>
  </section>`;
}
export function reportPage() {
  const data = coverage();
  return template.replace(/<div id="plan">[\s\S]*?<\/div>/, () => planSummary(data))
    .replace(/<div id="sites-list" class="block">[\s\S]*?<\/div>/, () => `<div id="sites-list" class="block">${siteRows(data)}</div>`)
    .replace(/<section id="http">[\s\S]*?<\/section>/, () => exchanges(data));
}
