import { useState } from "react";
import {
  type CreativeAsset,
  type GojiberryApprovalItem,
  type GojiberrySnapshot,
  type GojiberryVariantMetric,
  type GojiberryWowTracker,
  type HqPlaybooksSnapshot,
} from "./types.ts";
import { HqPostDeskSection } from "./HqPostDeskSection.tsx";
import { formatProjectLabel } from "./hq-helpers.ts";

export interface HqCampaignsViewProps {
  projectId: string;
  playbooks: HqPlaybooksSnapshot;
  variantMetrics: GojiberryVariantMetric[];
  wow: GojiberryWowTracker | null;
  assets?: readonly CreativeAsset[];
  snapshot?: GojiberrySnapshot;
  busyKey?: string | null;
  onApproveItem?: (item: GojiberryApprovalItem) => void;
  onSkipItem?: (item: GojiberryApprovalItem) => void;
}

function StatusDot({ status }: { status: string }) {
  const cls =
    status === "Active"
      ? "size-1.5 shrink-0 rounded-full bg-ok"
      : status === "Staged" || status === "Tracking"
        ? "size-1.5 shrink-0 rounded-full bg-warn"
        : "size-1.5 shrink-0 rounded-full bg-muted-foreground/50";
  return <span aria-hidden="true" className={cls} />;
}

export function HqCampaignsView({
  projectId,
  playbooks,
  variantMetrics,
  wow,
  assets = [],
  snapshot,
  busyKey = null,
  onApproveItem,
  onSkipItem,
}: HqCampaignsViewProps) {
  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(null);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);

  const projectPlaybook = playbooks.projectPlaybooks[projectId];
  const campaigns = projectPlaybook?.campaigns ?? [];
  const selected = campaigns.find((c) => c.id === selectedCampaignId) ?? campaigns[0] ?? null;
  const isNetwork = projectId === "the-network-vip";
  const guerrilla = playbooks.networkGuerrilla;

  const copySticker = (index: number, text: string) => {
    void navigator.clipboard?.writeText(text).catch(() => undefined);
    setCopiedIndex(index);
  };

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col lg:h-full lg:flex-row">
      <section
        aria-label="Campaign list"
        className="flex min-h-0 shrink-0 flex-col border-b border-border lg:h-full lg:w-80 lg:border-r lg:border-b-0"
      >
        <header className="flex h-12 shrink-0 items-center justify-between border-b border-border px-4">
          <h1 className="font-medium text-foreground">Campaigns</h1>
          <span className="text-xs tabular-nums text-muted-foreground">{campaigns.length}</span>
        </header>

        <div className="flex-1 divide-y divide-border overflow-y-auto">
          {campaigns.map((camp) => {
            const active = selected?.id === camp.id;
            return (
              <button
                key={camp.id}
                type="button"
                onClick={() => setSelectedCampaignId(camp.id)}
                className={
                  active
                    ? "block w-full bg-secondary px-4 py-3 text-left"
                    : "block w-full px-4 py-3 text-left transition-colors hover:bg-secondary/50"
                }
              >
                <div className="flex items-center gap-2">
                  <StatusDot status={camp.status} />
                  <span className="truncate font-medium text-foreground">{camp.name}</span>
                </div>
                <div className="mt-1 pl-3.5 text-xs text-muted-foreground">
                  {camp.status} · {camp.channel}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <section aria-label="Campaign brief" className="min-h-0 min-w-0 flex-1 overflow-y-auto bg-background px-8 py-7 lg:h-full">
        <div className="max-w-2xl space-y-7">
          {selected ? (
            <div className="border-b border-border pb-6">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <StatusDot status={selected.status} />
                <span>{selected.status}</span>
                <span>·</span>
                <span>{selected.channel}</span>
              </div>
              <h2 className="mt-2 text-lg font-semibold tracking-tight text-foreground">
                {selected.name}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-foreground">{selected.summary}</p>
            </div>
          ) : null}

          {projectPlaybook ? (
            <div className="space-y-3">
              <h3 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                {formatProjectLabel(projectId)} Playbook
              </h3>
              <p className="text-sm text-foreground">{projectPlaybook.headline}</p>
              <p className="text-xs text-muted-foreground">
                North-star: <span className="text-foreground">{projectPlaybook.northStar}</span>
              </p>
              <ul className="space-y-1.5 pt-1 text-xs leading-relaxed text-muted-foreground">
                {projectPlaybook.bullets.map((bullet) => (
                  <li key={bullet}>· {bullet}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {snapshot ? (
            <HqPostDeskSection
              assets={assets}
              snapshot={snapshot}
              busyKey={busyKey}
              onApproveItem={onApproveItem}
              onSkipItem={onSkipItem}
            />
          ) : null}

          {variantMetrics.length > 0 ? (
            <div className="space-y-2 border-t border-border pt-6">
              <h3 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Copy A / B Reply Rate
              </h3>
              <div className="divide-y divide-border text-xs">
                {variantMetrics.map((m) => (
                  <div key={m.variant} className="flex items-center justify-between py-2 tabular-nums">
                    <span className="font-medium text-foreground">Copy {m.variant}</span>
                    <span className="text-muted-foreground">
                      <strong className="font-medium text-foreground">
                        {m.replyPct !== null ? `${m.replyPct}%` : "—"}
                      </strong>{" "}
                      reply · {m.clickPct !== null ? `${m.clickPct}%` : "—"} click · {m.sent} sent
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {isNetwork ? (
            <>
              {wow ? (
                <div className="space-y-2 border-t border-border pt-6">
                  <div className="flex items-baseline justify-between text-xs tabular-nums">
                    <h3 className="font-medium uppercase tracking-wider text-muted-foreground">
                      10% WoW Cohort
                    </h3>
                    <span className="text-muted-foreground">
                      Week {wow.currentWeek}: <strong className="text-foreground">{wow.currentUsers}</strong> / {wow.targetUsers} · Luma {wow.lumaEventsCompleted}/{wow.lumaEventsPlanned}
                    </span>
                  </div>
                  <div className="h-1 w-full overflow-hidden rounded-full bg-secondary">
                    <div
                      className="h-full bg-foreground"
                      style={{
                        width: `${Math.min(100, Math.max(4, Math.round((wow.currentUsers / Math.max(1, wow.targetUsers)) * 100)))}%`,
                      }}
                    />
                  </div>
                </div>
              ) : null}

              <div className="space-y-3 border-t border-border pt-6">
                <h3 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  5 SF Guerrilla Plays
                </h3>
                <ol className="divide-y divide-border">
                  {guerrilla.plays.map((play, idx) => (
                    <li key={play.id} className="py-3 first:pt-0">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-medium text-foreground">
                          {idx + 1}. {play.title}
                        </span>
                        <span className="shrink-0 text-xs text-muted-foreground">{play.cadence}</span>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{play.summary}</p>
                    </li>
                  ))}
                </ol>
              </div>

              <div className="space-y-3 border-t border-border pt-6">
                <h3 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  4 SF Anchor Venues
                </h3>
                <div className="divide-y divide-border text-xs">
                  {guerrilla.venues.map((venue) => (
                    <div key={venue.name} className="py-2.5 first:pt-0">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-medium text-foreground">{venue.name}</span>
                        <span className="text-muted-foreground">{venue.location}</span>
                      </div>
                      <p className="mt-0.5 text-muted-foreground">{venue.angle}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-2 border-t border-border pt-6">
                <h3 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  {guerrilla.irlClubs.title}
                </h3>
                <p className="text-xs text-foreground">
                  {guerrilla.irlClubs.communities.join(" · ")}
                </p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {guerrilla.irlClubs.feedbackLoop}
                </p>
              </div>

              <div className="space-y-2 border-t border-border pt-6">
                <h3 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Stickers &amp; Pitch Lines
                </h3>
                <ul className="divide-y divide-border text-xs">
                  {guerrilla.stickers.map((line, index) => (
                    <li key={line} className="flex items-center justify-between gap-4 py-2">
                      <span className="text-foreground">&ldquo;{line}&rdquo;</span>
                      <button
                        type="button"
                        onClick={() => copySticker(index, line)}
                        className="shrink-0 text-muted-foreground hover:text-foreground"
                      >
                        {copiedIndex === index ? "Copied" : "Copy"}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </>
          ) : null}
        </div>
      </section>
    </div>
  );
}
