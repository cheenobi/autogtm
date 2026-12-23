import { useState } from "react";
import { type Desk } from "./desk.ts";
import { formatMoney } from "./format.ts";
import { BarRow, GrowthChart, PlanBar } from "./ResultsCharts.tsx";
import { ResultsDemand } from "./ResultsDemand.tsx";
import { ResultsVideos } from "./ResultsVideos.tsx";
import {
  campaignState,
  count,
  growthOf,
  hasJoinLinks,
  looseAssets,
  percent,
  planGroups,
  rankAudiences,
  reachOf,
  reachSentence,
  type Reach,
  SENDS_TO_COMPARE,
  sentence,
  share,
  taskTitle,
} from "./results-helpers.ts";
import {
  type AudienceSummary,
  type GojiberryPixelTotals,
  type GojiberryVariantMetric,
  type GojiberryWowTracker,
  type HqPlaybooksSnapshot,
  type PlanTask,
  type ProductDetail,
} from "./types.ts";
import { Button, Details, Page, Section, Status } from "./ui.tsx";

function Outreach({ reach, onReview }: { reach: Reach; onReview: () => void }) {
  if (reach.sent === 0) {
    return (
      <section aria-label="Outreach" className="space-y-5">
        <p className="text-xl font-medium">Nothing sent yet.</p>
        <Button kind="primary" onClick={onReview}>Review messages</Button>
      </section>
    );
  }
  const { sent, reached, replied, positive, goal, unmatched } = reach;
  const widest = Math.max(sent, reached);
  const stages = [
    { label: "Sent", value: sent, rate: null },
    { label: "Replied", value: replied, rate: unmatched > 0 ? null : replied },
    { label: "Positive", value: positive, rate: unmatched > 0 ? null : positive },
    { label: "Goal reached", value: goal, rate: goal },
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
          <Button onClick={onReview}>Review messages</Button>
        </div>
      ) : null}
    </section>
  );
}

function Audiences({ audiences }: { audiences: readonly AudienceSummary[] }) {
  const ranked = rankAudiences(audiences);
  if (ranked.length === 0) return null;
  const best = Math.max(...ranked.map(({ rate }) => rate ?? 0)) || 1;
  return (
    <Section title="Audiences">
      <div className="space-y-6">
        {ranked.map(({ audience, rate, comparable }) => (
          <BarRow
            key={audience.id}
            label={audience.audience}
            value={rate === null ? "In review" : `${percent(rate)} replied`}
            length={(rate ?? 0) / best}
            tone={comparable ? "primary" : "muted"}
            note={[
              `${count(audience.delivered)} contacted`,
              audience.successes > 0 ? `${count(audience.successes)} met the ${sentence(audience.goal).toLowerCase()} goal` : "",
              comparable ? "" : "too few to compare",
            ].filter(Boolean).join(", ")}
          />
        ))}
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
  const widest = comparable ? Math.max(...sent.map((item) => item.replies / item.sent)) || 1 : 1;
  const automatic = pixels ? pixels.filteredInstantScanners + pixels.filteredBotAgents + pixels.filteredOther : 0;
  return (
    <Section title="Copy">
      {comparable || sent.length < 2 ? null : <p>Too few sends to compare.</p>}
      <div className="space-y-6">
        {sent.map((item) => (
          <BarRow
            key={item.variant}
            label={`Copy ${item.variant}`}
            value={`${percent(share(item.replies, item.sent))} replied`}
            length={item.replies / item.sent / widest}
            tone={comparable ? "primary" : "muted"}
            note={`${count(item.sent)} sent`}
          />
        ))}
      </div>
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

function TaskList({ tasks, audiences }: { tasks: readonly PlanTask[]; audiences: readonly AudienceSummary[] }) {
  const [audienceId, setAudienceId] = useState("");
  const shown = audienceId ? tasks.filter((task) => task.audienceId === audienceId) : tasks;
  return (
    <div className="space-y-6">
      {audiences.length > 1 ? (
        <select
          aria-label="Audience"
          value={audienceId}
          onChange={(event) => setAudienceId(event.target.value)}
          className="block min-h-10 w-full max-w-sm rounded-md border border-input bg-background px-3 text-sm"
        >
          <option value="">All audiences</option>
          {audiences.map((item) => <option key={item.id} value={item.id}>{item.audience}</option>)}
        </select>
      ) : null}
      {planGroups(shown).map(({ state, word, tasks: group }) => (
        <div key={state} className="space-y-2 text-sm">
          <h3 className="font-semibold">{word}</h3>
          <ul className="space-y-2">
            {group.map((task) => (
              <li key={task.id}>
                {taskTitle(task)}
                {task.agent ? <span className="text-muted-foreground">, {task.agent}</span> : null}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

// spec/engine/index.md, "Story: Coordinate parallel agents"
function Plan({ detail: { tasks, audiences } }: { detail: ProductDetail }) {
  if (tasks.length === 0) return null;
  const groups = planGroups(tasks);
  const first = (state: string) => groups.find((group) => group.state === state)?.tasks[0];
  const blocked = first("blocked");
  const next = first("next") ?? first("doing");
  return (
    <Section title="Plan" data-story='spec/engine/index.md, "Story: Coordinate parallel agents"' data-quint="assignable">
      {next ? <p>{first("next") ? "Next" : "In progress"}: {taskTitle(next)}</p> : null}
      {blocked ? <p className="flex items-baseline gap-2"><span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-destructive" />Blocked: {taskTitle(blocked)}</p> : null}
      {groups.length === 1 && groups[0]?.state === "done" ? <p>Every task is done.</p> : null}
      <PlanBar groups={groups} />
      <Details label="All tasks"><TaskList tasks={tasks} audiences={audiences} /></Details>
    </Section>
  );
}

function Campaigns({ productId, playbooks }: { productId: string; playbooks: HqPlaybooksSnapshot }) {
  const playbook = playbooks.projectPlaybooks[productId];
  if (!playbook || playbook.campaigns.length === 0) return null;
  const plays = productId === "the-network-vip" ? playbooks.networkGuerrilla.plays : [];
  return (
    <Section title="Campaigns">
      <ul className="space-y-6">
        {playbook.campaigns.map((campaign) => {
          const { tone, word } = campaignState(campaign.status);
          return (
            <li key={campaign.id} className="flex flex-col gap-x-10 gap-y-1 sm:flex-row sm:justify-between">
              <div className="min-w-0 space-y-1">
                <h3 className="font-medium">{campaign.name}</h3>
                <p className="max-w-prose text-sm text-muted-foreground">{campaign.summary}</p>
              </div>
              <span className="shrink-0 text-sm"><Status tone={tone}>{word}</Status></span>
            </li>
          );
        })}
      </ul>
      <Details label="Playbook">
        <div className="max-w-prose space-y-3 text-sm">
          <p className="font-medium">{playbook.northStar}</p>
          {playbook.bullets.map((bullet) => <p key={bullet}>{bullet}</p>)}
          {plays.map((play) => <p key={play.id}><span className="font-medium">{play.title}.</span> {play.summary}</p>)}
        </div>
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
  const { detail, snapshot, playbooks, bootstrap } = desk;
  const row = bootstrap.portfolio.rows.find(({ product }) => product === detail.productId);
  const variants = snapshot?.variantMetrics ?? [];
  const loose = looseAssets(detail.assets, snapshot);
  return (
    <Page title="Results">
      <div className="space-y-14">
        <Outreach reach={reachOf(detail, row, variants)} onReview={() => desk.go("inbox")} />
        <Audiences audiences={detail.audiences} />
        <Copies variants={variants} pixels={snapshot?.pixelTotals ?? null} />
        {snapshot?.wow ? <WeeklyGrowth wow={snapshot.wow} /> : null}
        {hasJoinLinks(detail.metaCua) ? <ResultsDemand desk={desk} meta={detail.metaCua} /> : null}
        <Plan detail={detail} />
        {playbooks ? <Campaigns productId={detail.productId} playbooks={playbooks} /> : null}
        <Money totals={detail.totals} />
        {loose.length > 0 ? <ResultsVideos assets={loose} /> : null}
      </div>
    </Page>
  );
}
