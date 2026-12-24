import { useState } from "react";
import { formatBytes } from "./format.ts";
import { buildPostDeskCuts, type PostDeskCut } from "./post-desk-helpers.ts";
import {
  type CreativeAsset,
  type GojiberryApprovalItem,
  type GojiberrySnapshot,
} from "./types.ts";

export interface HqPostDeskSectionProps {
  assets: readonly CreativeAsset[];
  snapshot: GojiberrySnapshot;
  busyKey: string | null;
  onApproveItem?: (item: GojiberryApprovalItem) => void;
  onSkipItem?: (item: GojiberryApprovalItem) => void;
}

function CutStatusDot({ status }: { status: PostDeskCut["status"] }) {
  const cls =
    status === "approved"
      ? "size-1.5 shrink-0 rounded-full bg-ok"
      : status === "pending" || status === "staged" || status === "held"
        ? "size-1.5 shrink-0 rounded-full bg-warn"
        : "size-1.5 shrink-0 rounded-full bg-muted-foreground/50";
  return <span aria-hidden="true" className={cls} />;
}

// spec/app/index.md, "Story: Browse the workspace"
export function HqPostDeskSection({
  assets,
  snapshot,
  busyKey,
  onApproveItem,
  onSkipItem,
}: HqPostDeskSectionProps) {
  const [selectedCutId, setSelectedCutId] = useState<string | null>(null);
  const [soundOff, setSoundOff] = useState(false);
  const [clipboard, setClipboard] = useState<{ key: string; result: "Copied" | "Copy failed" } | null>(null);

  const cuts = buildPostDeskCuts(assets, snapshot);
  const activeCut = cuts.find((cut) => cut.id === selectedCutId) ?? cuts[0] ?? null;

  const canCopy = activeCut?.status === "pending" || activeCut?.status === "approved";
  const mainKey = JSON.stringify([snapshot.productId, activeCut?.id, "main", activeCut?.mainPost]);
  const replyKey = JSON.stringify([snapshot.productId, activeCut?.id, "reply", activeCut?.firstReply]);
  const copyText = async (key: string, value: string) => {
    setClipboard(null);
    try {
      await navigator.clipboard.writeText(value);
      setClipboard({ key, result: "Copied" });
    } catch {
      setClipboard({ key, result: "Copy failed" });
    }
  };

  const pendingApproval = activeCut?.approvalItem;
  const approving = pendingApproval && busyKey === `gojiberry-approve:${pendingApproval.id}`;
  const skipping = pendingApproval && busyKey === `gojiberry-skip:${pendingApproval.id}`;

  return (
    <section aria-label="Post Desk (Viral Cuts)" className="space-y-4 border-t border-border pt-6">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
          Post Desk (Viral Cuts)
        </h3>
        <span className="text-xs tabular-nums text-muted-foreground">
          {cuts.length} {cuts.length === 1 ? "cut" : "cuts"}
        </span>
      </div>

      {cuts.length === 0 || !activeCut ? (
        <p className="text-xs leading-relaxed text-muted-foreground">
          No staged viral cuts yet. Render a cut via HyperFrames or launch-videos Remotion, or queue a video draft to review Main Post and First Reply here.
        </p>
      ) : (
        <div className="space-y-4">
          {cuts.length > 1 ? (
            <div role="tablist" aria-label="Viral cuts" className="divide-y divide-border rounded-md border border-border bg-card">
              {cuts.map((cut) => {
                const selected = cut.id === activeCut.id;
                return (
                  <button
                    key={cut.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setSelectedCutId(cut.id)}
                    className={
                      selected
                        ? "flex w-full items-center justify-between gap-3 bg-secondary px-3.5 py-2.5 text-left text-xs"
                        : "flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left text-xs transition-colors hover:bg-secondary/50"
                    }
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <CutStatusDot status={cut.status} />
                      <span className="truncate font-medium text-foreground">{cut.title}</span>
                    </span>
                    <span className="shrink-0 text-muted-foreground">
                      {[cut.channelLabel, cut.aspect].filter(Boolean).join(" · ")}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : null}

          <article className="space-y-4 rounded-md border border-border bg-card p-4">
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border pb-3">
              <div className="min-w-0 space-y-1">
                <h4 className="text-sm font-medium text-foreground">{activeCut.title}</h4>
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span>{activeCut.channelLabel}</span>
                  {activeCut.aspect ? <span>· {activeCut.aspect}</span> : null}
                  {activeCut.studio ? <span>· {activeCut.studio}</span> : null}
                  {activeCut.fileBytes !== null ? (
                    <span className="tabular-nums">· {formatBytes(activeCut.fileBytes)}</span>
                  ) : null}
                </div>
              </div>
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <CutStatusDot status={activeCut.status} />
                <span>{activeCut.statusLabel}</span>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-muted-foreground">
                  {activeCut.streamAvailable ? "Local MP4 preview" : "Video preview"}
                </span>
                <button
                  type="button"
                  aria-pressed={soundOff}
                  onClick={() => setSoundOff((prev) => !prev)}
                  className={
                    soundOff
                      ? "rounded border border-foreground bg-foreground px-2 py-0.5 text-xs font-medium text-background"
                      : "rounded border border-border bg-background px-2 py-0.5 text-xs text-muted-foreground hover:text-foreground"
                  }
                >
                  Muted copy preview: {soundOff ? "On" : "Off"}
                </button>
              </div>

              <div className="overflow-hidden rounded border border-border bg-background">
                {activeCut.streamAvailable && activeCut.streamUrl ? (
                  <video
                    controls
                    playsInline
                    muted={soundOff}
                    preload="metadata"
                    src={activeCut.streamUrl}
                    aria-label={`Post Desk playback for ${activeCut.title}`}
                    className="mx-auto max-h-72 w-full bg-background object-contain"
                  />
                ) : (
                  <div className="flex min-h-32 flex-col items-center justify-center gap-1 px-4 py-6 text-center text-xs text-muted-foreground">
                    <span>No local MP4 asset attached yet.</span>
                    <span>Render via HyperFrames or launch-videos Remotion to enable inline playback.</span>
                  </div>
                )}

                {soundOff ? (
                  <div
                    aria-label="Post excerpt"
                    className="space-y-1 border-t border-border bg-foreground px-4 py-2.5 text-center text-background"
                  >
                    {activeCut.captionPreviewLines.map((line, idx) => (
                      <p key={`${String(idx)}:${line}`} className="text-xs font-medium leading-snug">
                        {line}
                      </p>
                    ))}
                    {activeCut.srtLabel || activeCut.soundOffCaptionedLabel ? (
                      <p className="text-[11px] opacity-80">
                        Caption files on record · {[activeCut.soundOffCaptionedLabel, activeCut.srtLabel].filter(Boolean).join(" · ")}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </div>

              {activeCut.posterLabel ? (
                <div className="text-xs text-muted-foreground">Poster frame: {activeCut.posterLabel}</div>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Main Post
                </span>
                <button
                  type="button"
                  disabled={!canCopy || !activeCut.mainPost}
                  onClick={() => void copyText(mainKey, activeCut.mainPost)}
                  className="rounded px-1.5 py-0.5 text-xs text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-50"
                >
                  {clipboard?.key === mainKey ? clipboard.result : "Copy Main Post"}
                </button>
              </div>
              <div className="whitespace-pre-line rounded border border-border bg-background px-3.5 py-2.5 text-sm leading-relaxed text-foreground">
                {activeCut.mainPost || "No main post attached"}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  First Reply
                </span>
                {activeCut.firstReply ? (
                  <button
                    type="button"
                    disabled={!canCopy}
                    onClick={() => void copyText(replyKey, activeCut.firstReply ?? "")}
                    className="rounded px-1.5 py-0.5 text-xs text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-50"
                  >
                    {clipboard?.key === replyKey ? clipboard.result : "Copy First Reply"}
                  </button>
                ) : null}
              </div>
              {activeCut.firstReply ? (
                <div className="whitespace-pre-line rounded border border-border bg-background px-3.5 py-2.5 text-xs leading-relaxed text-foreground">
                  {activeCut.firstReply}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  No first reply attached yet — include a proof receipt or link when staging this cut.
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-xs">
              <span className="text-muted-foreground">
                Manual publish only — stops before {activeCut.stopBeforeButton ?? "Post"}
              </span>

              {pendingApproval && onApproveItem && onSkipItem ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={() => onSkipItem(pendingApproval)}
                    className="rounded border border-border bg-background px-3 py-1 text-xs text-muted-foreground hover:text-foreground disabled:opacity-50"
                  >
                    {skipping ? "Skipping…" : "Skip Cut"}
                  </button>
                  <button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={() => onApproveItem(pendingApproval)}
                    className="rounded bg-foreground px-3 py-1 text-xs font-medium text-background hover:opacity-90 disabled:opacity-50"
                  >
                    {approving ? "Approving…" : "Approve Cut"}
                  </button>
                </div>
              ) : null}
            </div>
          </article>
        </div>
      )}
    </section>
  );
}
