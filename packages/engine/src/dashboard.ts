// spec/engine/index.md, "Story: Measure acquisition"
import { asOfMark, bar, brand, count, duration, escape as escapeHtml, icon, label, mode, money, panel as table, percent, plural, prototype,
  reportedMoney, stamp, type Icon } from "./html-kit.ts";

type Measures = {
  sent: number;
  replies: number;
  ambiguousReplies?: number;
  measuredSpendCents?: number | null;
  budgetExposureCents?: number;
};

export type Dashboard = {
  progress?: {
    total: number; open: number; achieved: number; lost: number; incompleteHistory: number;
    stages: { stage: string; current: number; reached: number; eligible: number }[];
  };
  product: string;
  motion: string;
  simulated: boolean;
  asOf: string;
  totals: Measures & {
    positive: number;
    stopped: number;
    humanReplies?: number;
    unmeasuredPlacements?: number;
    reservedCents: number;
    revenueCents: number;
    committedCents: number;
    fundedCents?: number;
    delivered?: number;
    measuredResponseBps?: number | null;
  };
  channels: (Measures & {
    channel: string;
    impressions?: number | null;
    latestVideo?: { observed: number; plays?:number; views: number | null; likes: number | null;
      comments: number | null; shares: number | null } | null;
    clicks: number | null;
    likes?: number | null;
    comments?: number | null;
    shares?: number | null;
    conversions: number;
  })[];
  tasks: { title: string; status: string; agent?: string }[];
  pipeline: { company: string; segment: string; stage: string; nextStep: string; score: number }[];
  actions: { id: string; channel: string; campaign: string; kind: string; phase: string;
    execution?: { method: string; proof: string } }[];
  videos: { label: string; channel: string; views: number; completionBps: number | null; watchSeconds: number | null }[];
  alerts: string[];
  audiences?: {
    audience: string; campaign: string; hypothesis: string; goal: string; successes: number;
    delivered: number; replies: number; positive: number; spendCents: number;
    measuredSpendCents?: number | null; budgetExposureCents?: number;
  }[];
  analytics?: { campaigns: {
    campaign: string; trackedDeliveries: number; opens: number; openBps: number | null; clicks: number;
    filteredHits: number; pageViews: number; ctaClicks: number; conversionSignals: number;
  }[] };
  operations?: {
    pending:number; safety:number; receipts:number; publishing:number;
    stop:number; hold:number; review:number; descriptive:number;
  };
  accounts: { id: string; channel: string; status: string }[];
};

const noted = (value: number | null | undefined) => value === null || value === undefined ? "—" : count(value);
const escape = (value: string) => escapeHtml(value.replace(/https?:\/\/[^\s<>"']+/giu, "[link]").replace(/[^\s<>@"']+@[^\s<>@"']+/gu, "[email]"));
const missing = '<span class="missing" title="Not reported">—</span>';
const page = prototype("campaign");

function hint(text: string): string {
  return `<span class="info" role="img" aria-label="${text}" title="${text}">${icon("info")}</span>`;
}

const networks = new Map([
  ["linkedin", "LinkedIn"], ["youtube", "YouTube"], ["tiktok", "TikTok"], ["github", "GitHub"],
  ["hackernews", "Hacker News"], ["producthunt", "Product Hunt"], ["seo", "SEO"], ["aeo", "AEO"],
]);

function channelName(name: string): string {
  return escape(name).split("-").map(part => networks.get(part) ?? label(part)).join(" ");
}

function channelLabel(name: string): string {
  const symbol = name.endsWith("-ads") ? "ads" : name === "email" ? "mail"
    : ["youtube", "tiktok", "video"].includes(name) ? "video" : "network";
  return `<div class="channel">${icon(symbol, 20, "tile-icon")}<b>${channelName(name)}</b></div>`;
}

function status(value: string): string {
  const key = value.toLowerCase();
  const tone = ["ready", "confirmed", "won", "committed", "hired"].includes(key) ? " ok"
    : ["blocked", "suspended", "lost"].includes(key) ? " bad"
    : ["stale", "uncertain", "takeover", "paused", "reserved"].includes(key) ? " warn"
    : ["waiting", "draft", "cancelled"].includes(key) ? " muted" : "";
  return `<span class="pill${tone}">${escape(label(value))}</span>`;
}

// spec/engine/index.md, "Story: Produce videos"
function engagement(channel: string, values: readonly (number | null | undefined)[]): string {
  if (values.every(value => value === null || value === undefined)) return "—";
  const names = channel === "x" ? ["Likes", "Replies", "Reposts"] : ["Likes", "Comments", "Shares"];
  const symbols = ["heart", "chat", "repeat"] as const;
  return `<span class="engagement">${values.map((value, i) =>
    `<span class="n" role="img" aria-label="${noted(value)} ${names[i]}" title="${names[i]}">${icon(symbols[i], 16)}${noted(value)}</span>`).join("")}</span>`;
}

// spec/engine/index.md, "Story: Plan a launch"
// spec/engine/index.md, "Story: Measure acquisition"
// spec/engine/index.md, "Story: Produce videos"
// spec/engine/index.md, "Story: Qualify companies and introductions"
// spec/engine/index.md, "Story: Coordinate parallel agents"
// spec/engine/index.md, "Story: Lease a healthy account"
// spec/engine/index.md, "Story: Review an action before release"
const panels = {
  audiences: ["users", `data-story='spec/engine/index.md, "Story: Plan a launch"' data-quint="audienceMatch"`],
  analytics: ["pulse", `data-story='spec/engine/index.md, "Story: Measure acquisition"' data-quint="countSignal"`],
  channels: ["chart", `data-story='spec/engine/index.md, "Story: Measure acquisition"' data-quint="attributable"`],
  video: ["video", `data-story='spec/engine/index.md, "Story: Produce videos"' data-quint="videoSample"`],
  pipeline: ["pipeline", `data-story='spec/engine/index.md, "Story: Qualify companies and introductions"' data-quint="fitPoints"`],
  tasks: ["tasks", `data-story='spec/engine/index.md, "Story: Coordinate parallel agents"' data-quint="assignable"`],
  accounts: ["accounts", `data-story='spec/engine/index.md, "Story: Lease a healthy account"' data-quint="sessionReady"`],
  actions: ["bolt", `data-story='spec/engine/index.md, "Story: Review an action before release"' data-quint="evidenceLabel"`],
} as const satisfies Record<string, readonly [Icon, string]>;

function panel(key: keyof typeof panels, title: string, columns: string[], rows: string[][], options: Parameters<typeof table>[6]): string {
  const [symbol, binding] = panels[key];
  return table(key, symbol, binding, title, columns, rows, options);
}

// spec/engine/index.md, "Story: Qualify a deal"
function stages(progress: Dashboard["progress"]) {
  if (!progress?.total) return "";
  const items = progress.stages.map(row => {
    const tone = ["won", "committed", "hired"].includes(row.stage) ? "ok" : row.stage === "lost" ? "bad" : "";
    const reach = row.eligible ? count(row.reached) + " of " + count(row.eligible) + " reached" : "No complete history";
    return `<li><h3>${escape(label(row.stage))}</h3><strong>${count(row.reached)}</strong><span title="${reach}">${bar(row.reached, row.eligible, tone)}</span></li>`;
  });
  return `<ol class="stages" aria-label="Opportunity progress" data-story='spec/engine/index.md, "Story: Qualify a deal"' data-quint="pipelineHistory">${items.join("")}</ol>`;
}

type Tone = "ok" | "warn" | "bad" | "active";

function metrics(entries: ([string, string] | [string, string, Tone] | [string, string, Tone, string])[]): string {
  return `<dl>${entries.map(([name, value, tone, title]) =>
    `<div><dt>${tone ? `<i class="dot ${tone}"${title ? ` role="img" aria-label="${title}" title="${title}"` : ""}></i>` : ""}${name}</dt><dd>${value}</dd></div>`).join("")}</dl>`;
}

// spec/engine/index.md, "Story: Produce videos"
function videoStrip(channels: Dashboard["channels"]) {
  const day = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });
  const items = channels.flatMap(({ channel, latestVideo }) => {
    if (!latestVideo) return [];
    const { observed, views, likes, comments, shares } = latestVideo;
    const basis = latestVideo.plays !== undefined ? "Reel plays excluding replays" : channel === "x" ? "Media views across posts" : channel === "instagram" ? "Reel views" :
      channel === "youtube" || channel === "tiktok" ? "Video views" : "Reported video views";
    const value = noted(latestVideo.plays ?? views);
    return [`<li>
<div><h3>${channelName(channel)}</h3><time datetime="${new Date(observed).toISOString()}" title="${stamp.format(observed)}">${day.format(observed)}</time></div>
<strong title="${basis}" aria-label="${value} ${basis}">${value}</strong>
${engagement(channel, [likes, comments, shares])}
</li>`];
  });
  return items.length ? `<ul class="highlights" aria-label="Latest video by channel" data-story='spec/engine/index.md, "Story: Produce videos"' data-quint="videoHighlight">${items.join("\n")}</ul>` : "";
}

// spec/engine/index.md, "Story: Measure acquisition"
function growth(totals: Dashboard["totals"]) {
  const rate = totals.measuredResponseBps ?? null;
  const withheld = totals.ambiguousReplies ? "Pending review" : totals.delivered === 0 ? "No recipients" : "Unknown";
  return `<section class="panel growth" aria-label="Growth" data-story='spec/engine/index.md, "Story: Measure acquisition"' data-quint="shownRate">
<h2>${icon("growth")}Growth</h2>
<div class="outreach">
<div class="rate">
<svg aria-hidden="true" viewBox="0 0 108 108" fill="none" stroke-width="7">
<circle cx="54" cy="54" r="49" stroke="currentColor" opacity=".2"/>
${rate === null ? "" : `<circle cx="54" cy="54" r="49" stroke="currentColor" transform="rotate(-90 54 54)" pathLength="10000" stroke-dasharray="${Math.max(0, Math.min(10000, rate))} 10000"/>`}
</svg>${rate === null ? `<strong title="${withheld}">—</strong>` : `<strong>${percent(rate)}</strong>`}<span>Response rate</span></div>
${metrics([["Recipients", noted(totals.delivered)], ["Responders", count(totals.replies)],
    ["Positive responders", count(totals.positive)], ["Stopped", count(totals.stopped)],
    ["Human replies", noted(totals.humanReplies)], ["Replies in review", noted(totals.ambiguousReplies)]])}
</div>
</section>`;
}

// spec/engine/index.md, "Story: Measure acquisition"
function finance(motion: string, totals: Dashboard["totals"]) {
  const unmeasured = totals.unmeasuredPlacements ?? 0;
  const spend: [string, string] | [string, string, Tone, string] = unmeasured
    ? ["Measured spend", reportedMoney(totals.measuredSpendCents), "warn", plural(unmeasured, "missing spend reports")]
    : ["Measured spend", reportedMoney(totals.measuredSpendCents)];
  return `<section class="panel finance" aria-label="Spend and revenue" data-story='spec/engine/index.md, "Story: Measure acquisition"' data-quint="capCharge">
<div class="head"><h2>${icon("wallet")}Spend &amp; revenue</h2>${hint("Each confirmed placement counts at the higher of its authorized and measured costs")}</div>
${metrics([spend, ["Budget exposure", reportedMoney(totals.budgetExposureCents)],
    ["Revenue", money(totals.revenueCents)], ["Committed", money(totals.committedCents)],
    ...totals.reservedCents ? [["Reserved", money(totals.reservedCents)] as [string, string]] : [],
    ...motion === "fundraise" || totals.fundedCents ? [["Received", money(totals.fundedCents ?? 0)] as [string, string]] : []])}
</section>`;
}

// spec/engine/index.md, "Story: Measure acquisition"
function overview({ motion, product, simulated, asOf, tasks, alerts, totals, operations: progressData }: Dashboard): string {
  const ready = tasks.filter(task => task.status === "ready").length;
  const progress = tasks.length ? `${count(ready)} of ${count(tasks.length)} tasks ready` : "No tasks yet";
  return `<div class="intro">
<div class="name"><h1>${escape(product)}</h1>${mode(simulated)}${asOfMark(asOf)}</div>
<div class="motion" title="${progress}">${icon("tasks")}${bar(ready, tasks.length)}<b>${tasks.length ? count(ready) + "/" + count(tasks.length) : "—"}</b></div>
</div>
${alerts.length ? `<section class="alert" aria-label="Alerts">${icon("warn")}
<ul>${alerts.map(alert => `<li>${escape(alert)}</li>`).join("")}</ul></section>` : ""}
<div class="overview">
${growth(totals)}
${finance(motion, totals)}
${operations(progressData)}
</div>`;
}

// spec/engine/index.md, "Story: Work the operator agenda"
// spec/engine/index.md, "Story: Measure acquisition"
function operations(data:Dashboard["operations"]) {
  if (!data) return "";
  return `<section class="panel" aria-label="Work queue" data-story='spec/engine/index.md, "Story: Work the operator agenda"' data-quint="agendaPriority">
<h2>${icon("tasks")}Work queue</h2>
${metrics([["Queue items", count(data.pending)],
    ["Safety checks", count(data.safety), "bad"],
    ["Check receipts", count(data.receipts), "warn"],
    ["Publishing", count(data.publishing), "active"]])}
</section>
<section class="panel" aria-label="Growth experiments" data-story='spec/engine/index.md, "Story: Measure acquisition"' data-quint="experimentDecision">
<h2>${icon("flask")}Growth experiments</h2>
${metrics([["Stop", count(data.stop), "bad"],
    ["On hold", count(data.hold), "warn"],
    ["Review results", count(data.review), "active"],
    ["Descriptive", count(data.descriptive)]])}
</section>`;
}

export function renderDashboard(snapshot: Dashboard, home = ""): string {
  const { channels, videos, pipeline, tasks, accounts, actions, progress } = snapshot;
  const peak = channels.reduce((max, row) => Math.max(row.conversions, max), 0);
  const agents = tasks.some(row => row.agent);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'none'; style-src ${page.policy}; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer">
<meta name="format-detection" content="telephone=no,email=no,address=no">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Campaign dashboard · AutoGTM</title>
${page.styles}
</head>
<body id="top">
<header><div class="wrap">
${brand(home)}
<nav aria-label="Dashboard sections"><a href="#audiences">Audiences</a><a href="#analytics">Analytics</a><a href="#channels">Channels</a><a href="#video">Video</a><a href="#pipeline">Pipeline</a><a href="#tasks">Tasks</a><a href="#accounts">Accounts</a><a href="#actions">Actions</a></nav>
</div></header>
<main aria-label="Campaign dashboard" data-story='spec/engine/index.md, "Story: Measure acquisition"' data-quint="responseBps" class="wrap">
${overview(snapshot)}
${panel("audiences", "Audience experiments", ["Audience", "Campaign", "Recipients", "Replies", "Positive", "Measured spend", "Budget exposure", "Goal", "Results"],
    (snapshot.audiences ?? []).map(row => [`<b title="${escape(row.hypothesis)}">${escape(row.audience)}</b>`, escape(row.campaign),
      count(row.delivered), count(row.replies), count(row.positive), reportedMoney(row.measuredSpendCents),
      reportedMoney(row.budgetExposureCents), escape(row.goal), count(row.successes)]),
    { empty: "No audience experiments." })}
${panel("analytics", "Email and web analytics", ["Campaign", "Tracked recipients", "Estimated opens", "Email clicks", "Filtered", "Page views", "CTA clicks", "Conversion signals"],
    (snapshot.analytics?.campaigns ?? []).map(row => [`<b>${escape(row.campaign)}</b>`, count(row.trackedDeliveries),
      row.openBps === null ? "—" : count(row.opens) + " · " + percent(row.openBps), count(row.clicks), count(row.filteredHits),
      count(row.pageViews), count(row.ctaClicks), count(row.conversionSignals)]), { empty: "No tracking data.",
    head: hint("Open estimates exclude recognized automated and proxy loads. Web signals are observations. Only recorded outcomes count toward audience goals") })}
${panel("channels", "Channel performance", ["Channel", "Confirmed", "Responders", "Impressions", "Engagement", "Clicks", "Conversions", "Measured spend"],
    channels.map(row => [channelLabel(row.channel), count(row.sent), count(row.replies), noted(row.impressions),
      engagement(row.channel, [row.likes, row.comments, row.shares]), noted(row.clicks),
      `<div class="measure">${row.conversions ? bar(row.conversions, peak) : ""}<b>${count(row.conversions)}</b></div>`,
      `<div class="measure" title="Budget exposure ${money(row.budgetExposureCents ?? 0)}">${typeof row.measuredSpendCents === "number" ? bar(row.measuredSpendCents, row.budgetExposureCents ?? 0) : ""}<b>${reportedMoney(row.measuredSpendCents)}</b></div>`]),
    { empty: "No channels selected." })}
${panel("video", "Video performance", ["Video", "Channel", "Views", "Completion", "Watch time"],
    videos.map(row => [`<b>${escape(row.label)}</b>`, channelName(row.channel), count(row.views),
      row.completionBps === null ? missing : `<div class="measure">${bar(row.completionBps, 10000)}<b>${percent(row.completionBps)}</b></div>`,
      row.watchSeconds === null ? missing : duration(row.watchSeconds)]),
    { empty: channels.some(row => row.latestVideo) ? "No video view counts reported yet." : "No video measurements yet.", lead: videoStrip(channels) })}
${panel("pipeline", "Pipeline", ["Company", "Segment", "Score", "Stage", "Next step"],
    pipeline.map(row => [`<b>${escape(row.company)}</b>`, escape(row.segment), count(row.score), status(row.stage), escape(row.nextStep)]),
    { empty: "No opportunities yet.", lead: stages(progress), head: progress?.incompleteHistory
      ? `<i class="dot warn" role="img" aria-label="${plural(progress.incompleteHistory, "incomplete histories")}" title="${plural(progress.incompleteHistory, "incomplete histories")}"></i>` : "" })}
<div class="work">
${panel("tasks", "Motion tasks", agents ? ["Task", "Agent", "Status"] : ["Task", "Status"],
    tasks.map(row => [`<b>${escape(row.title)}</b>`, ...agents ? [row.agent ? escape(row.agent) : "Unassigned"] : [], status(row.status)]),
    { empty: "No tasks planned." })}
${panel("accounts", "Accounts", ["Account", "Channel", "Status"],
    accounts.map(row => [`<b>${escape(row.id)}</b>`, channelName(row.channel), status(row.status)]), { empty: "No accounts linked." })}
</div>
${panel("actions", "Campaign actions", ["Action", "Campaign", "Channel", "Kind", "Phase", "Route and evidence"],
    actions.map(row => [`<b>${escape(row.id)}</b>`, escape(row.campaign), channelName(row.channel), escape(label(row.kind)), status(row.phase),
      row.execution ? `<b>${escape(row.execution.method)}</b><span class="quiet">${escape(row.execution.proof)}</span>` : "Source unrecorded"]),
    { empty: "No campaign actions yet." })}
</main>
<footer class="wrap"><a href="#top" aria-label="Back to top" title="Back to top">${icon("up")}</a></footer>
</body>
</html>
`;
}
