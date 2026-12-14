// spec/engine/index.md, "Story: Measure acquisition"
// spec/engine/index.md, "Compare acquisition targets against paid results"
import { Schema as S } from "effect";
import { breakEvenCpa, economicsScope, paidTargetGap, paidTargetReading } from "../gen/engine.ts";
import { allocation } from "./allocation.ts";
import type { Workspace } from "./engine.ts";
import { requireThat } from "./ledger.ts";
import { amount, id } from "./records.ts";
import { campaignHealth } from "./spending.ts";
import { experimentFor } from "./targets.ts";

const scope = { productId: id, campaign: id, goal: S.Literals(["signup", "activation", "sale"]),
  currency: S.Literal("USD"), reviewed: S.Boolean };
const request = S.decodeUnknownOption(S.Union([
  S.Struct({ ...scope, targetCpaCents: amount.check(S.isGreaterThan(0)) }),
  S.Struct({ ...scope, unitContributionCents: amount, conversionBps: amount }),
]), { onExcessProperty: "error" });

export function economics(w: Workspace, productId: string, value: unknown) {
  const parsed = request(value);
  requireThat(parsed._tag === "Some", "Select one reviewed USD goal with a positive target or net unit contribution and conversion basis points");
  const input = parsed.value;
  const { campaign, goal } = input;
  const read = () => {
    const tables = w.tables(productId);
    const { brief, revision } = tables.products.get(productId);
    const motion = brief.target ? "custom" : brief.motion ?? "product";
    const audience = experimentFor(brief, campaign);
    const derived = "unitContributionCents" in input;
    requireThat(economicsScope(motion, goal, audience?.successMetric ?? "", input.reviewed, input.productId === productId, derived),
      "Review the exact product, campaign and goal. Only product and GPU sales support contribution or sale assumptions");
    const targetCpaCents = derived ? breakEvenCpa(input.unitContributionCents, input.conversionBps, goal === "sale") : input.targetCpaCents;
    requireThat(targetCpaCents >= 0, "Use at most 900719925474 net cents and 0–10000 conversion basis points, exactly 10000 for a sale");
    const trial = allocation(w, productId, { campaign });
    const { spentCents: costBasisCents, ...gate } = campaignHealth(tables, campaign);
    const minimum = trial.policy.minimumImpressions;
    const channels = trial.arms.map(arm => {
      const { channel, placements, settled, spentCents, impressions, acquired, immature, cpaCents, issues } = arm;
      const credible = !issues.includes("attribution-conflict") && !issues.includes("brief-changed") &&
        !issues.includes("zero-cost-or-delivery");
      const reading = paidTargetReading(spentCents !== null && impressions !== null && acquired !== null,
        arm.goal === goal, credible, !issues.includes("immature-placement"),
        impressions ?? 0, minimum, acquired ?? 0, cpaCents ?? 0, targetCpaCents);
      const gapCents = cpaCents !== null && (reading === "within-target" || reading === "above-target")
        ? paidTargetGap(cpaCents, targetCpaCents) : null;
      return { channel, goal: arm.goal, placements, settled, spentCents, impressions, acquired, immature, cpaCents,
        reading, gapCents, trialDecision: arm.decision, issues };
    });
    return {
      productId, campaign, motion, briefRevision: revision ?? 0, currency: input.currency, asOf: trial.asOf,
      simulated: trial.simulated, authorizesSpend: false,
      assumption: { goal, reviewed: input.reviewed, targetCpaCents, ...(derived ?
        { basis: "break-even", unitContributionCents: input.unitContributionCents, conversionBps: input.conversionBps }
        : { basis: "explicit" }) },
      blendedGate: { ...gate, costBasisCents },
      paid: { minimumImpressions: minimum, holds: trial.holds, channels },
      note: "The unchanged gate blends contacts, impressions and outcomes and may include authorized costs or attested CPA. Paid results use settled costs and mature first-party acquisitions. Positive gaps exceed the assumed target. No revenue or return is inferred.",
    };
  };
  return w.store.db.isTransaction ? read() : w.store.transaction(read);
}
