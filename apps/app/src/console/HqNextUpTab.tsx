import { useRef, useState } from "react";
import {
  type GojiberryApprovalItem,
  type GojiberryCuaAction,
  type GojiberrySnapshot,
  type HqStarterCampaign,
} from "./gojiberry-types.ts";
import { approvalCopyVariant, approvalIrStatus, formatChannelName } from "./hq-helpers.ts";

export interface HqNextUpTabProps {
  snapshot: GojiberrySnapshot;
  campaigns: HqStarterCampaign[];
  busyKey: string | null;
  onApproveItem: (item: GojiberryApprovalItem) => void;
  onSkipItem: (item: GojiberryApprovalItem) => void;
}

type QueueStatusFilter = "pending" | "approved" | "skipped";

function StatusDot({ tone }: { tone: "ok" | "warn" | "danger" | "neutral" }) {
  const cls =
    tone === "ok"
      ? "size-1.5 shrink-0 rounded-full bg-ok"
      : tone === "warn"
        ? "size-1.5 shrink-0 rounded-full bg-warn"
        : tone === "danger"
          ? "size-1.5 shrink-0 rounded-full bg-destructive"
          : "size-1.5 shrink-0 rounded-full bg-muted-foreground";
  return <span aria-hidden="true" className={cls} />;
}

function CuaStagedSection({
  actions,
  onPreview,
}: {
  actions: GojiberryCuaAction[];
  onPreview: (action: GojiberryCuaAction) => void;
}) {
  if (actions.length === 0) return null;

  return (
    <section aria-label="Agent CUA staged drafts" className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
          Agent CUA Staged ({actions.length})
        </h2>
        <span className="text-xs text-muted-foreground">Paused before final click</span>
      </div>

      <div className="space-y-2.5">
        {actions.map((action) => (
          <article
            key={action.actionId}
            className="rounded-lg border border-border bg-card p-4 transition-colors hover:border-input"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-warn/30 bg-warn-wash px-2.5 py-0.5 font-medium text-warn">
                    <StatusDot tone="warn" />
                    Stop before: {action.stopBeforeButton}
                  </span>
                  <span className="rounded-md border border-border bg-secondary px-2 py-0.5 font-medium text-secondary-foreground">
                    {formatChannelName(action.platform)}
                  </span>
                  {action.copyVariant ? (
                    <span className="rounded-md border border-border bg-muted px-2 py-0.5 font-mono text-muted-foreground">
                      Copy {action.copyVariant}
                    </span>
                  ) : null}
                  {action.waveNumber ? (
                    <span className="text-muted-foreground">Wave {action.waveNumber}</span>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-baseline gap-2">
                  <h3 className="text-sm font-medium text-foreground">
                    {action.subject ?? `${formatChannelName(action.platform)} draft`}
                  </h3>
                  <span className="font-mono text-xs text-muted-foreground">{action.target}</span>
                </div>

                <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                  {action.exactCopy}
                </p>

                {action.notes ? (
                  <p className="text-xs text-muted-foreground">{action.notes}</p>
                ) : null}
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {action.screenshotUrl ? (
                  <button
                    type="button"
                    onClick={() => onPreview(action)}
                    className="rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-secondary"
                  >
                    Preview Screenshot
                  </button>
                ) : (
                  <span className="rounded-md border border-border bg-muted px-2.5 py-1 text-xs text-muted-foreground">
                    No screenshot yet
                  </span>
                )}
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

export function HqNextUpTab({
  snapshot,
  campaigns,
  busyKey,
  onApproveItem,
  onSkipItem,
}: HqNextUpTabProps) {
  const [filter, setFilter] = useState<QueueStatusFilter>("pending");
  const [previewAction, setPreviewAction] = useState<GojiberryCuaAction | null>(null);
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  const pendingItems = snapshot.approvalQueue.filter((item) => item.status === "pending");
  const approvedItems = snapshot.approvalQueue.filter((item) => item.status === "approved");
  const skippedItems = snapshot.approvalQueue.filter((item) => item.status === "skipped");
  const visibleItems =
    filter === "pending" ? pendingItems : filter === "approved" ? approvedItems : skippedItems;

  const openPreview = (action: GojiberryCuaAction) => {
    setPreviewAction(action);
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  };

  const closePreview = () => {
    const dialog = dialogRef.current;
    if (dialog?.open) dialog.close();
    setPreviewAction(null);
  };

  return (
    <div className="space-y-8">
      {campaigns.length > 0 ? (
        <section aria-label="Active starter campaigns" className="space-y-3">
          <h2 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Starter Campaigns
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {campaigns.map((camp) => (
              <div
                key={camp.id}
                className="rounded-lg border border-border bg-card p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                    <StatusDot tone={camp.status === "Active" ? "ok" : camp.status === "Staged" ? "warn" : "neutral"} />
                    {camp.status}
                  </span>
                  <span className="text-xs text-muted-foreground">{camp.channel}</span>
                </div>
                <h3 className="mt-1.5 text-sm font-medium text-foreground">{camp.name}</h3>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{camp.summary}</p>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <CuaStagedSection actions={snapshot.cuaActions} onPreview={openPreview} />

      <section aria-label="Pending drafts queue" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Drafts &amp; Content Review
          </h2>
          <div className="flex items-center gap-1 rounded-lg border border-border bg-muted p-0.5 text-xs">
            {(
              [
                { key: "pending", label: "Pending", count: pendingItems.length },
                { key: "approved", label: "Approved", count: approvedItems.length },
                { key: "skipped", label: "Skipped", count: skippedItems.length },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setFilter(opt.key)}
                className={
                  filter === opt.key
                    ? "rounded-md bg-card px-2.5 py-1 font-medium text-foreground shadow-sm"
                    : "rounded-md px-2.5 py-1 text-muted-foreground hover:text-foreground"
                }
              >
                {opt.label}{" "}
                <span className="tabular-nums text-muted-foreground">{opt.count}</span>
              </button>
            ))}
          </div>
        </div>

        {visibleItems.length === 0 ? (
          <div className="rounded-lg border border-border bg-card px-5 py-8 text-center text-xs text-muted-foreground">
            No {filter} items right now.
          </div>
        ) : (
          <div className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
            {visibleItems.map((item) => {
              const copyVariant = approvalCopyVariant(item);
              const irStatus = approvalIrStatus(item);
              const rowBusy =
                busyKey === `gojiberry-approve:${item.id}` || busyKey === `gojiberry-skip:${item.id}`;
              return (
                <article
                  key={`${item.kind}-${item.id}`}
                  className="flex flex-col justify-between gap-4 p-4 sm:flex-row sm:items-start"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-medium text-foreground">{item.target}</span>
                      <span className="text-muted-foreground">·</span>
                      <span className="rounded-md border border-border bg-secondary px-2 py-0.5 font-medium text-secondary-foreground">
                        {formatChannelName(item.channel)}
                      </span>
                      {copyVariant ? (
                        <span className="rounded-md border border-border bg-muted px-2 py-0.5 font-mono text-muted-foreground">
                          Copy {copyVariant}
                        </span>
                      ) : null}
                      {irStatus === "review" ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-warn/30 bg-warn-wash px-2 py-0.5 font-medium text-warn">
                          <StatusDot tone="warn" />
                          Needs IR
                        </span>
                      ) : irStatus === "clear" ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-ok/30 bg-ok-wash px-2 py-0.5 font-medium text-ok">
                          <StatusDot tone="ok" />
                          IR Clear
                        </span>
                      ) : null}
                    </div>

                    <h3 className="text-sm font-medium text-foreground">
                      {item.title.replace(/\s*\[(?:IR CLEAR|NEEDS IR REVIEW|Copy [A-C])\]\s*/giu, " ").replace(/\s+/gu, " ").trim()}
                    </h3>
                    <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                      {item.preview}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2 self-end sm:self-center">
                    {item.status === "pending" ? (
                      <>
                        <button
                          type="button"
                          disabled={busyKey !== null}
                          onClick={() => onApproveItem(item)}
                          className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-45"
                        >
                          {rowBusy && busyKey?.includes("approve") ? "Saving..." : "Approve"}
                        </button>
                        <button
                          type="button"
                          disabled={busyKey !== null}
                          onClick={() => onSkipItem(item)}
                          className="rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground disabled:opacity-45"
                        >
                          Skip
                        </button>
                      </>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                        <StatusDot tone={item.status === "approved" ? "ok" : "neutral"} />
                        {item.status === "approved" ? "Approved" : "Skipped"}
                      </span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <dialog
        ref={dialogRef}
        data-hq-dialog=""
        aria-labelledby="cua-screenshot-title"
        onClose={() => setPreviewAction(null)}
        {...({ closedby: "any" } as Record<string, string>)}
        className="m-auto w-full max-w-4xl rounded-xl border border-border bg-card p-0 text-foreground shadow-lg"
      >
        {previewAction ? (
          <div className="flex flex-col">
            <div className="flex items-center justify-between gap-4 border-b border-border px-5 py-3.5">
              <div className="min-w-0">
                <h1 id="cua-screenshot-title" className="truncate text-sm font-semibold text-foreground">
                  {previewAction.subject ?? `${formatChannelName(previewAction.platform)} staged preview`}
                </h1>
                <p className="text-xs text-muted-foreground">
                  {previewAction.target} · Stop before: {previewAction.stopBeforeButton} · 0 live sends
                </p>
              </div>
              <form method="dialog">
                <button
                  type="submit"
                  onClick={closePreview}
                  className="rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-secondary"
                >
                  Close
                </button>
              </form>
            </div>
            <div className="max-h-[75vh] overflow-auto bg-background p-4">
              {previewAction.screenshotUrl ? (
                <img
                  src={previewAction.screenshotUrl}
                  alt={`Staged ${previewAction.platform} draft for ${previewAction.target} paused before ${previewAction.stopBeforeButton}`}
                  className="w-full rounded-lg border border-border"
                />
              ) : null}
            </div>
          </div>
        ) : null}
      </dialog>
    </div>
  );
}
