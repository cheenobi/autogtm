import { readFileSync } from "node:fs";
import { Schema as S } from "effect";
import { sites, grace } from "../packages/engine/src/lab-catalog.ts";
import { surfaces } from "../packages/engine/src/browser-surfaces.ts";
import { socialExamples } from "../packages/engine/src/social-input.ts";
import { brief, limits, defaults } from "../packages/engine/src/records.ts";
import { channels, planLaunch } from "../packages/engine/src/strategy.ts";

const read = path => JSON.parse(readFileSync(new URL("../" + path + ".json", import.meta.url), "utf8"));
const decode = S.decodeUnknownSync(S.Struct({ brief, limits: S.optionalKey(limits) }), { onExcessProperty: "error" });
export const launches = ["alpha-phone", "the-network", "product"].map(name => decode(read("examples/launch/" + name)));
const registry = read("emulators/manifest").entries;
const metrics = read("resources/strategy/metrics");
const output = read("resources/strategy/channels");

function plan(input) {
  const { brief, limits = defaults } = input;
  const tasks = planLaunch(brief);
  const cohorts = brief.audiences ?? [{ channels: brief.channels, audience: brief.audience }];
  return {
    product: brief.id, goals: brief.goals, exclusions: brief.exclusions, limits, tasks: tasks.length,
    turnsAvailable: limits.turns, minimumDaysAtCap: limits.turns ? Math.ceil(tasks.length / limits.turns) : null,
    audiences: cohorts.map(cohort => {
      const scoped = tasks.filter(task => task.audienceId === cohort.id);
      return {
        ...cohort, successMetric: cohort.successMetric ?? null,
        terminal: cohort.successMetric === "outcome" ? brief.target?.stages.at(-1) : undefined,
        tasks: scoped.length, outputs: scoped.reduce((n, task) => n + task.deliverables.length, 0),
        work: scoped.map(({ id, channel, deliverables, metrics, dependsOn }) => ({ id, channel, deliverables, metrics, dependsOn })),
      };
    }),
  };
}

export function coverage(products = launches) {
  const plans = products.map(plan);
  const contracts = [...sites.values()].map(site => {
    const official = Object.hasOwn(socialExamples, site.id);
    const comments = ["instagram", "youtube"].includes(site.id);
    const api = official ? ["social", ...(comments ? ["community"] : [])] : site.section === "Mail" ? ["mail"] :
      site.id === "apollo" ? ["apollo"] : ["greenhouse", "lever", "ashby"].includes(site.id) ? ["boards"] : [];
    return {
      channel: site.id, site: site.label, destination: surfaces.get(site.id)?.url ?? null,
      local: "/" + site.id + "/" + site.home, operations: site.operations,
      assignment: site.title, deliverables: site.deliverables, metrics: site.metrics,
      hold: output[site.id]?.hold, api, graceArticles: grace.get(site.id)?.length ?? 0,
      responseEvidence: api.includes("boards") ? "anonymous GET shape" : "synthetic",
      liveWebsiteVerified: false,
    };
  });
  const outputs = Object.values(output).flatMap(row => row.deliverables);
  if (contracts.some(row => row.metrics.some(name => !Object.hasOwn(metrics, name)))) throw new Error("Undefined channel metric");
  return {
    summary: {
      channels: channels.length, websiteWorkspaces: contracts.length,
      destinations: new Set(contracts.map(row => row.destination).filter(Boolean)).size,
      channelOutputs: outputs.length, uniqueChannelOutputNames: new Set(outputs).size,
      assignedChannels: new Set(products.flatMap(product => product.brief.channels)).size,
      tasks: plans.reduce((count, item) => count + item.tasks, 0),
      outputs: plans.flatMap(item => item.audiences).reduce((sum, audience) => sum + audience.outputs, 0),
      officialSocialAdapters: Object.keys(socialExamples).length, registeredContracts: registry.length,
      registryByStatus: Object.fromEntries(Object.entries(Object.groupBy(registry, row => row.status)).map(([key, rows]) => [key, rows.length])),
    },
    plans, contracts, metrics,
    interpretation: "Tasks and deliverables are planned work. Spend, sends and turns are limits. A fixture result never proves a real business outcome or a current website match.",
  };
}

if (import.meta.main) {
  if (process.argv.length > 3) throw new Error("Usage: pnpm qa:plan [launch.json]");
  const input = process.argv[2];
  const selected = input ? [decode(JSON.parse(readFileSync(input, "utf8")))] : launches;
  process.stdout.write(JSON.stringify(coverage(selected), null, 2) + "\n");
}
