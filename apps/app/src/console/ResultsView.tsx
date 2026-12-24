import { type Desk } from "./desk.ts";
import { formatMoney } from "./format.ts";
import { inboxItems, isWaiting } from "./inbox-items.ts";
import { BarRow, GrowthChart } from "./ResultsCharts.tsx";
import { ResultsDemand } from "./ResultsDemand.tsx";
import {
  copySentence,
  count,
  growthOf,
  hasJoinLinks,
  percent,
  rankAudiences,
  reachOf,
  reachSentence,
  type Reach,
  SENDS_TO_COMPARE,
  sentence,
  share,
} from "./results-helpers.ts";
import {
  type AudienceSummary,
  type GojiberryPixelTotals,
  type GojiberryVariantMetric,
  type GojiberryWowTracker,
  type ProductDetail,
} from "./types.ts";
import { Button, Details, Page, Section, Status } from "./ui.tsx";

function Outreach({ reach, onReview }: { reach: Reach; onReview: (() => void) | null }) {
  if (reach.sent === 0) {
    return (
      <section aria-label="Outreach" className="space-y-5">
        <p className="text-xl font-medium">Nothing sent yet.</p>
        {onReview ? <Button kind="primary" onClick={onReview}>Review messages</Button> : null}
      </section>
    );
  }
  const { sent, reached, replied, positive, goal, unmatched } = reach;
  const widest = Math.max(sent, reached);
  const stages = [
    { label: "Sent", value: sent, rate: null },
    { label: "Replied", value: replied, rate: unmatched > 0 ? null : replied },
    { label: "Positive", value: positive, rate: unmatched > 0 ? null : positive },
    { label: "Goal met", value: goal, rate: goal },
  ];
  return (
    <section aria-label="Outreach" className="space-y-8">
      <p className="text-xl font-medium">{reachSentence(reach)}</p>
      {replied > 0 || (goal ?? 0) > 0 ? (
        <div className="space-y-4">
          {stages.map(({ label, value, rate }) => value === null ? null : (
            <BarRow
              key={label}
              layout="wide"
              label={label}
              length={value / widest}
              value={<>{count(value)}{rate === null ? null : <span className="ml-3 inline-block w-14 text-muted-foreground">{percent(share(rate, reached))}</span>}</>}
            />
          ))}
        </div>
      ) : null}
      {unmatched > 0 ? (
        <div className="flex flex-wrap items-center gap-4">
          <Status tone="warn">{count(unmatched)} {unmatched === 1 ? "reply needs" : "replies need"} matching</Status>
          {onReview ? <Button onClick={onReview}>Review messages</Button> : null}
        </div>
      ) : null}
    </section>
  );
}

function Audiences({ audiences }: { audiences: readonly AudienceSummary[] }) {
  const ranked = rankAudiences(audiences);
  if (ranked.length === 0) return null;
  const best = Math.max(...ranked.map(({ rate, comparable }) => comparable ? rate ?? 0 : 0)) || 1;
  return (
    <Section title="Audiences">
      <div className="space-y-6">
        {ranked.map(({ audience, rate, comparable }) => {
          const reached = audience.successes > 0
            ? `${count(audience.successes)} met the ${sentence(audience.goal).toLowerCase()} goal` : "";
          return comparable ? (
            <BarRow
              key={audience.id}
              label={audience.audience}
              value={`${percent(rate ?? 0)} replied`}
              length={(rate ?? 0) / best}
              note={[`${count(audience.delivered)} contacted`, reached].filter(Boolean).join(", ")}
            />
          ) : (
            <div key={audience.id} className="flex items-baseline justify-between gap-6">
              <span className="font-medium">{audience.audience}</span>
              <span className="shrink-0 text-right text-muted-foreground tabular-nums">
                {rate === null ? reached || "In review" : `${count(audience.replies)} of ${count(audience.delivered)} replied`}
              </span>
            </div>
          );
        })}
      </div>
      <Details label="What each audience tests">
        <dl className="space-y-5 text-sm">
          {ranked.map(({ audience }) => (
            <div key={audience.id} className="space-y-1">
              <dt className="font-medium">{audience.audience}</dt>
              <dd className="max-w-prose">{audience.hypothesis}</dd>
              <dd className="text-muted-foreground">{sentence(audience.campaign)}</dd>
            </div>
          ))}
        </dl>
      </Details>
    </Section>
  );
}

function Copies({ variants, pixels }: { variants: readonly GojiberryVariantMetric[]; pixels: GojiberryPixelTotals | null }) {
  const sent = variants.filter((item) => item.sent > 0);
  if (sent.length === 0) return null;
  const comparable = sent.length > 1 && sent.every((item) => item.sent >= SENDS_TO_COMPARE);
  const widest = Math.max(...sent.map((item) => item.replies / item.sent)) || 1;
  const automatic = pixels ? pixels.filteredInstantScanners + pixels.filteredBotAgents + pixels.filteredOther : 0;
  return (
    <Section title="Copy">
      {comparable ? (
        <div className="space-y-6">
          {sent.map((item) => (
            <BarRow
              key={item.variant}
              label={`Copy ${item.variant}`}
              value={`${percent(share(item.replies, item.sent))} replied`}
              length={item.replies / item.sent / widest}
              note={`${count(item.sent)} sent`}
            />
          ))}
        </div>
      ) : <p>{copySentence(sent)}</p>}
      {pixels && pixels.rawHits > 0 ? (
        <Details label="Opens and clicks">
          <ul className="space-y-2 text-sm">
            {sent.map((item) => (
              <li key={item.variant}>Copy {item.variant}: {count(item.genuineOpens)} opened, {count(item.genuineClicks)} clicked</li>
            ))}
            {automatic > 0 ? <li className="text-muted-foreground">{count(automatic)} automatic opens ignored</li> : null}
          </ul>
        </Details>
      ) : null}
    </Section>
  );
}

function WeeklyGrowth({ wow }: { wow: GojiberryWowTracker }) {
  const growth = growthOf(wow);
  return (
    <Section title="Weekly growth">
      <p>{growth.sentence}</p>
      <GrowthChart growth={growth} />
      <Details label="Weekly targets">
        <ul className="space-y-2 text-sm tabular-nums">
          {growth.target.map(({ week, users }) => (
            <li key={week} className="flex max-w-xs justify-between gap-4"><span>Week {week}</span><span>{count(users)}</span></li>
          ))}
        </ul>
        {wow.lumaEventsPlanned > 0 ? (
          <p className="pt-4 text-sm text-muted-foreground">{count(wow.lumaEventsCompleted)} of {count(wow.lumaEventsPlanned)} events held</p>
        ) : null}
      </Details>
    </Section>
  );
}

function Money({ totals }: { totals: ProductDetail["totals"] }) {
  const rows = [
    { label: "Revenue", cents: totals.revenueCents },
    { label: "Committed", cents: totals.committedCents },
    { label: "Funded", cents: totals.fundedCents },
  ].filter(({ cents }) => cents !== 0);
  if (rows.length === 0) return null;
  return (
    <Section title="Money">
      <dl className="flex flex-wrap gap-x-16 gap-y-6">
        {rows.map(({ label, cents }) => (
          <div key={label}>
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="text-2xl font-semibold tracking-tight">{formatMoney(cents)}</dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}

export function ResultsView({ desk }: { desk: Desk }) {
  const { detail, snapshot, bootstrap } = desk;
  const row = bootstrap.portfolio.rows.find(({ product }) => product === detail.productId);
  const variants = snapshot?.variantMetrics ?? [];
  return (
    <Page title="Results">
      <div className="space-y-14">
        <Outreach reach={reachOf(detail, row, variants)} onReview={inboxItems(desk).some(isWaiting) ? () => desk.go("inbox") : null} />
        <Money totals={detail.totals} />
        <Audiences audiences={detail.audiences} />
        <Copies variants={variants} pixels={snapshot?.pixelTotals ?? null} />
        {snapshot?.wow ? <WeeklyGrowth wow={snapshot.wow} /> : null}
        {hasJoinLinks(detail.metaCua) ? <ResultsDemand desk={desk} meta={detail.metaCua} /> : null}
      </div>
    </Page>
  );
}
