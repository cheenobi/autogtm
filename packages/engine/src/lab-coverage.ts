// spec/engine/index.md, "Story: Test the marketing plan without provider credits"
import { readFileSync } from "node:fs";
import { Schema as S } from "effect";
import { effectiveGmailDailyCap } from "../gen/engine__marketingPolicy.ts";
import { day } from "./contacts.ts";
import { distributionPlan } from "./distribution-check.ts";
import { experimentPlan, experimentSample } from "./experiment.ts";
import { interfaces } from "./interfaces.ts";
import { sites, grace, landings, launchSites, publicElements, referenceFor, type Site } from "./lab-catalog.ts";
import { conversationRoutes } from "../../../emulators/.shared/gtm/web/lab-conversations.ts";
import { graceDetails } from "./lab-grace-pages.ts";
import { sourceDetails } from "../../../emulators/.shared/gtm/web/lab-reference.ts";
import { launchFixture } from "./launch-demo.ts";
import { requireThat } from "./ledger.ts";
import { accountInput, amount, brief, limits, defaults } from "./records.ts";
import { channels, planLaunch } from "./strategy.ts";

function read<T>(path: string, schema: S.Decoder<T>) {
  return S.decodeUnknownSync(schema)(JSON.parse(readFileSync(new URL("../../../" + path + ".json", import.meta.url), "utf8")));
}
const input = S.Struct({ brief, limits: S.optionalKey(limits) });
export const readLaunch = S.decodeUnknownSync(S.Union([input, launchFixture]), { onExcessProperty: "error" });
export const launches = ["alpha-phone", "the-network", "product"].map(name => read("examples/launch/" + name, input));
const registry = read("emulators/manifest", S.Struct({ entries: S.Array(S.Struct({
  status: S.NonEmptyString, service: S.NonEmptyString, port: S.optionalKey(S.Int),
})) })).entries;
const metrics = read("resources/strategy/metrics", S.Record(S.NonEmptyString, S.NonEmptyString));
const output = read("resources/strategy/channels", S.Record(S.NonEmptyString, S.Struct({
  work: S.NonEmptyString, hold: S.NonEmptyString, role: S.NonEmptyString,
})));
const exchange = S.Struct({
  service: S.NonEmptyString, scenario: S.NonEmptyString, method: S.NonEmptyString, path: S.NonEmptyString,
  request: S.NullOr(S.String), status: S.Int, response: S.NullOr(S.String), auth: S.Boolean,
  location: S.Boolean, headers: S.Array(S.String),
  outcome: S.optionalKey(S.Literals(["rejected", "takeover", "uncertain"])),
});
const baseline = read("emulators/.shared/gtm/fixtures/traffic", S.Struct({ records: S.Array(exchange) })).records;
const failures = read("emulators/.shared/gtm/fixtures/traffic-failures", S.Struct({
  probes: S.Array(S.Struct({ service: S.NonEmptyString, scenario: S.NonEmptyString })), records: S.Array(exchange),
}));
export const traces = [...baseline, ...failures.records].map(row => {
  const probe = failures.probes.some(item => item.service === row.service && item.scenario === row.scenario);
  const application = row.service === "assistant" || row.service === "analytics";
  return { ...row, source: application ? "application" : probe ? "probe" : "client" };
});

function plan(launch: typeof input.Type) {
  const { brief } = launch;
  const bounds: typeof limits.Type = launch.limits ?? defaults;
  const tasks = planLaunch(brief);
  const cohorts = brief.audiences ?? [{ id: undefined, channels: brief.channels, audience: brief.audience,
    successMetric: undefined, campaign: undefined, hypothesis: undefined }];
  const page = landings.get(brief.id);
  const site = launchSites.get(brief.id);
  return {
    product: brief.id, name: brief.name, url: brief.url, goals: brief.goals, exclusions: brief.exclusions, limits: bounds, tasks: tasks.length,
    page: page && site && new URL(brief.url).href === page.source ? {
      path: "/" + site.id + "/" + site.home, provenance: page.provenance, title: page.title, reference: sourceDetails(site.id),
    } : undefined,
    turnsAvailable: bounds.turns, minimumDaysAtCap: bounds.turns ? Math.ceil(tasks.length / bounds.turns) : null,
    audiences: cohorts.map(cohort => {
      const scoped = tasks.filter(task => task.audienceId === cohort.id);
      return {
        ...cohort, successMetric: cohort.successMetric ?? null,
        terminal: cohort.successMetric === "outcome" ? brief.target?.stages.at(-1) : undefined,
        tasks: scoped.length, outputs: scoped.reduce((n, task) => n + task.deliverables.length, 0),
        work: scoped.map(({ id, channel, deliverables, metrics, dependsOn, title, role }) => ({ id, title, role, channel, deliverables, metrics, dependsOn })),
      };
    }),
  };
}

function exampleTargets() {
  const { plan } = read("examples/launch/experiment", S.Struct({ plan: experimentPlan }));
  const { exampleSample } = read("resources/experiment", S.Struct({ exampleSample: experimentSample }));
  const retention = read("examples/launch/retention", S.Struct({
    period: S.NonEmptyString, window: amount,
    goal: S.Struct({ metric: S.NonEmptyString, minimumSample: amount, rateBps: amount }),
  }));
  const account = read("examples/launch/account", accountInput);
  const product = read("examples/launch/product", S.Struct({ brief, limits }));
  const owner = product.limits;
  const placement = S.Struct({ plan: distributionPlan });
  const distribution = read("examples/launch/distribution", S.Struct({ ad: placement, wire: placement }));
  const wire = distribution.wire.plan;
  const ad = distribution.ad.plan;
  requireThat(wire.channel === "newswire" && ad.channel === "meta-ads" && product.brief.id === "field-notes" &&
    plan.channel === account.channel && plan.channel === "email" && plan.variantShareBps === 5000 &&
    plan.primary === "activation" && plan.guardrail === "opt-out", "Review experiment or placement assumptions");
  const days = 1 + (Date.parse(plan.through) - Date.parse(plan.startsOn)) / day;
  requireThat(Number.isInteger(days) && days > 0, "Invalid experiment window");
  const count = plan.minimumPerArm * 2;
  const warmup = Math.min(owner.sends, account.dailyCap, effectiveGmailDailyCap(account.warmupDay, account.dailyCap));
  const rate = (count: number | null | undefined, total: number | null) => count != null && total ? count / total : null;
  function arm(sample: typeof exampleSample.control) {
    return {
      ...sample, activationRate: rate(sample.activated, sample.eligible),
      customerRate: rate(sample.customers, sample.eligible), optOutRate: rate(sample.harmed, sample.eligible),
    };
  }
  return {
    synthetic: true, product: product.brief.id, plan,
    capacity: {
      assumption: "One separate email per eligible account. All daily capacity available to this one experiment.",
      minimumTotal: count, days, requiredDaily: Math.ceil(count / days), productDaily: owner.sends,
      maximumEmails: days * owner.sends, minimumDays: owner.sends > 0 ? Math.ceil(count / owner.sends) : null,
      accountDaily: account.dailyCap, atCurrentWarmup: warmup, warmupDay: account.warmupDay,
      accountCeiling: days * Math.min(owner.sends, account.dailyCap), linkFree: account.linkFree,
    },
    illustration: {
      control: arm(exampleSample.control), variant: arm(exampleSample.variant),
      assignmentAuditSupplied: Boolean(exampleSample.assignmentAudit),
    },
    retention,
    placements: {
      armed: owner.armed, perTask: owner.perTask, daily: owner.daily, monthly: owner.monthly,
      newswire: { amountCents: wire.amountCents, authorizedCents: wire.authorizedCents,
        expiresAt: new Date(wire.quote.expiresAt).toISOString(), publishAt: new Date(wire.publishAt).toISOString() },
      ad: { amountCents: ad.amountCents, authorizedCents: ad.authorizedCents, goal: ad.goal, placement: ad.placement },
    },
  };
}

function exampleSummary() {
  const example = read("examples/launch/demo-launch", launchFixture);
  const demo = plan(example);
  const deliverables = demo.audiences.flatMap(group => group.work.flatMap(task => task.deliverables));
  requireThat(deliverables.every(name => Object.hasOwn(example.work, name)), "Incomplete demo assignments");
  return {
    synthetic: true, name: demo.name, product: demo.product, tasks: demo.tasks, outputs: deliverables.length,
    pilotCents: example.pilot.cents, sends: example.limits.sends, dailyCredits: example.limits.apolloDaily,
  };
}

const guide = interfaces();
const routes = new Map(guide.channels.map(route => [route.channel, route]));
function transport(site: Site) {
  if (site.section === "Mail") return ["mail"];
  if (site.id === "apollo") return ["apollo"];
  if (site.id === "chatgpt") return ["assistant"];
  if (["greenhouse", "lever", "ashby"].includes(site.id)) return ["boards"];
  return routes.get(site.id)?.localServices.filter(service => service !== "marketing") ?? [];
}

export function coverage(products: readonly (typeof input.Type)[] = launches) {
  const plans = products.map(plan);
  const contracts = [...sites.values()].map(site => {
    const api = transport(site);
    const route = routes.get(site.id);
    const assignments = plans.flatMap(product => product.audiences.filter(group => group.channels.includes(site.id))
      .map(group => ({ product: product.product, audience: group.id, campaign: group.campaign })));
    const exchanges = traces.filter(row => api.includes(row.service) &&
      ((row.service === "mail" && (site.id === "email" || row.scenario !== "send")) || row.service === "apollo" || row.scenario.split("/")[0].split("-")[0] === site.id));
    requireThat(!api.length || exchanges.length, "No example traffic for " + site.id);
    return {
      channel: site.id, site: site.label, section: site.section, destination: route?.interface ?? null,
      operator: route && {
        mode: route.mode, review: route.review, commands: route.commands, checks: route.checks,
        handoffs: route.privateHandoffKinds, publication: route.publish,
      },
      local: "/" + site.id + "/" + site.home, operations: site.operations, assignments,
      assignment: site.title, deliverables: site.deliverables, metrics: site.metrics,
      role: output[site.id]?.role, work: output[site.id]?.work, hold: output[site.id]?.hold, api,
      publicReference: referenceFor(site), conversation: conversationRoutes(site),
      graceArticles: grace.get(site.id)?.length ?? 0, graceLayout: graceDetails(site.id), exchanges: exchanges.length,
      responseEvidence: api.includes("boards") ? "anonymous GET shape" : "synthetic",
      liveWebsiteVerified: false,
    };
  });
  const outputs = [...sites.values()].flatMap(row => row.deliverables);
  requireThat(contracts.every(row => row.metrics.every(name => Object.hasOwn(metrics, name))), "Undefined channel metric");
  const plansWithGaps = plans.filter(row => row.audiences.some(audience => !audience.successMetric));
  return {
    summary: {
      channels: channels.length, websiteWorkspaces: contracts.length,
      destinations: new Set(contracts.map(row => row.destination).filter(Boolean)).size,
      channelOutputs: outputs.length, uniqueChannelOutputNames: new Set(outputs).size,
      assignedChannels: contracts.filter(site => site.assignments.length).length,
      tasks: plans.reduce((count, item) => count + item.tasks, 0),
      outputs: plans.flatMap(item => item.audiences).reduce((sum, audience) => sum + audience.outputs, 0),
      officialSocialAdapters: guide.channels.filter(route => route.publish).length, registeredContracts: registry.length,
      registryByStatus: Object.fromEntries([...new Set(registry.map(row => row.status))].map(key => [key, registry.filter(row => row.status === key).length])),
      launchPages: plans.filter(row => row.page).length, exchanges: traces.length,
      renderedPageStates: plans.reduce((n, row) => n + (row.page?.reference?.pages.length ?? 0), 0),
      applicationExchanges: traces.filter(row => row.source === "application").length,
      clientExchanges: traces.filter(row => row.source === "client").length,
      directProbes: traces.filter(row => row.source === "probe").length,
      failureScenarios: new Set(failures.records.map(row => row.service + "/" + row.scenario)).size,
      missingSuccessMetrics: plansWithGaps.map(row => row.product),
      graceViews: contracts.reduce((total, row) => total + (row.graceLayout?.pages.length ?? 0), 0),
      sitesWithSavedResponseShapes: contracts.filter(row => row.api.includes("boards")).length,
      publicReferenceSites: publicElements.sites.length,
      sitesWithPublicElements: publicElements.sites.filter(row => row.elements.length).length,
      websitesVerified: contracts.filter(row => row.liveWebsiteVerified).length,
    },
    exampleTargets: products === launches ? exampleTargets() : undefined,
    separateDemo: products === launches ? exampleSummary() : undefined,
    operatorRoutes: guide.operations, plans, contracts, metrics, services: registry.filter(row => row.port),
    interpretation: "Tasks and deliverables are planned work. Spend, sends and turns are limits. A fixture result never proves a real business outcome or a current website match.",
  };
}
