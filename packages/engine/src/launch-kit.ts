// spec/engine/index.md, "Story: Plan a launch"
// spec/engine/index.md, "A launch kit proposes one unarmed pilot campaign"
import { Schema as S } from "effect";
import { kitChannel, kitMetric, kitReady } from "../gen/engine.ts";
import { fingerprint, parse, requireThat } from "./ledger.ts";
import { brief, defaults, experiment, id, label, limits, motion } from "./records.ts";
import { publicUrl } from "./research.ts";
import { channels, outreachTemplate, planLaunch } from "./strategy.ts";
import { crmSelection } from "./targets.ts";

const phrase = label.check(S.isPattern(/[\p{L}\p{N}]/u));
const readKit = S.decodeUnknownOption(S.Struct({
  id: S.optionalKey(id), motion: S.optionalKey(motion), name: phrase, url: label, offer: phrase, audience: phrase, goal: phrase,
  markets: S.NonEmptyArray(phrase).check(S.isMaxLength(5)), channels: S.optionalKey(S.NonEmptyArray(id).check(S.isMaxLength(5))),
}), { onExcessProperty: "error" });

const questions = {
  product: {
    hypothesis: "Would a demonstration of one recurring problem lead a prospective customer to discuss a pilot?",
    investigate: "Use company-scout on one supplied company page. Check who owns the problem and what they use today. Look for evidence against switching.",
  },
  job: {
    hypothesis: "Would a work sample addressing one stated requirement help secure an interview?",
    investigate: "Use job-watch on a chosen employer board, then role-review. Quote one requirement and identify a gap before preparing a private application.",
  },
  recruit: {
    hypothesis: "Would a hiring team consider a search proposal for one role it is still trying to fill?",
    investigate: "Use job-watch to verify a current opening. Check the employer's agency policy and mandate separately. A listing grants no permission to introduce candidates.",
  },
  gpu: {
    hypothesis: "Would a workload-specific comparison justify a paid capacity pilot?",
    investigate: "Use company-scout to find one documented workload. Check GPU type, region, window, capacity and pricing independently before proposing a benchmark.",
  },
  fundraise: {
    hypothesis: "Would a fund with a documented thesis match consider the proposed round?",
    investigate: "Use research on a supplied fund page, then investor-map. Check geography, stage, check size and portfolio conflicts. Verify an introduction separately.",
  },
};

export function launchKit(value: unknown) {
  const result = readKit(value);
  requireThat(result._tag === "Some",
    "Supply name, url, offer, audience, goal and one to five markets. Only id, motion and a narrower channel list are optional.");
  const { name, url, offer, audience, markets, goal, motion: mode = "product" } = result.value;
  const page = publicUrl(url);
  requireThat(page && !/[\s?#]/u.test(url), "Use a public HTTPS page without credentials, spaces, query or fragment");
  const product = result.value.id ?? "kit-" + fingerprint([mode, name, page.href]).slice(0, 12);
  requireThat(product !== "workspace", "Choose a product ID other than workspace");
  const proposed = channels.filter(channel => kitChannel(mode, channel));
  const selected = [...(result.value.channels ?? proposed)];
  const distinct = new Set(markets.map(market => market.normalize("NFKC").toLowerCase().replace(/\s+/gu, " "))).size === markets.length &&
    new Set(selected).size === selected.length;
  const budget = { turns: defaults.turns, sends: 0, perTask: 0, daily: 0, monthly: 0, armed: false,
    apolloDaily: 0, apolloMonthly: 0, communityReads: 0 };
  const exposure = budget.sends + budget.perTask + budget.daily + budget.monthly +
    budget.apolloDaily + budget.apolloMonthly + budget.communityReads;
  requireThat(kitReady(distinct, selected.every(channel => proposed.includes(channel)), budget.armed, exposure),
    "Use distinct markets and a distinct subset of these proposed channels — " + proposed.join(", "));
  const { hypothesis, investigate } = questions[mode];
  const suffix = fingerprint([product, mode, audience, markets, goal]).slice(0, 12);
  const pilot = parse(experiment, {
    id: "aud-" + suffix, campaign: "pilot-" + suffix,
    audience, channels: selected, hypothesis, successMetric: kitMetric(mode, selected.some(outreachTemplate)),
  });
  const create = parse(S.Struct({ brief, limits }), {
    brief: { id: product, motion: mode, name, url, description: offer, audience, markets, goals: [goal],
      channels: selected, audiences: [pilot] },
    limits: budget,
  });
  const queue = planLaunch(create.brief).map(({ id, title, role, channel, dependsOn, deliverables }) =>
    ({ id, title, role, channel, dependsOn, deliverables }));
  const first = queue.find(task => task.dependsOn.length === 0);
  requireThat(first, "The proposed campaign has no starting task");
  return {
    op: "preview", create, crmSelection: crmSelection(create.brief, audience, pilot.id),
    review: {
      proposedChannels: proposed,
      supplied: "Only the operator's offer and URL become the supplied claim on creation. No page was visited.",
      editable: "Check the audience, markets, channels, hypothesis and success metric before creation. A proposed question is not evidence.",
      measure: pilot.successMetric === "outcome"
        ? "Count opportunities at the campaign's terminal success stage with documented progress."
        : "Count recorded events attributed to this campaign's confirmed actions. No conversion is assumed.",
      investigate,
      contacts: "Use descriptive terms for company research. Use the reviewed audience ID as the exact CRM segment and its campaign for qualification. Verify fit and permission separately.",
    },
    queue,
    next: {
      create: "After review, pass only the create object to the create command in a simulation workspace.",
      inspect: [{ command: "plan", product, input: { audienceId: pilot.id } }, { command: "agenda", product, input: {} }],
      claim: { command: "claim", product, input: { agent: "operator", audienceId: pilot.id, taskId: first.id },
        when: "When ready to work locally, claim the first task. Keep its token private and report unsupported work as blocked." },
    },
  };
}
