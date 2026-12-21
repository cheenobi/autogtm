import { useState } from "react";
import { formatTimestamp, phaseToneClass, shortDigest } from "./format.ts";
import { type CreativeAsset, type DraftAction } from "./types.ts";

const REJECT_REASONS = [
  "Copy needs revision before release",
  "Rights or synthetic disclosure verification pending",
  "Creative pacing or caption check failed",
  "Hold pending audience and channel timing",
  "Superseded by newer cut",
] as const;

type PhaseFilter = "all" | "Draft" | "Approved" | "Cancelled";

export interface ApprovalQueuePanelProps {
  drafts: DraftAction[];
  assets: CreativeAsset[];
  reviewer: string;
  busyKey: string | null;
  selectedDraftId: string | null;
  onSelectDraft: (draftId: string) => void;
  onOpenAsset: (assetId: string) => void;
  onApprove: (draft: DraftAction) => void;
  onReject: (draft: DraftAction, reason: string) => void;
}

interface DraftInspectorProps {
  draft: DraftAction;
  linkedAsset: CreativeAsset | null;
  reviewer: string;
  rejectReason: string;
  busyKey: string | null;
  onRejectReasonChange: (reason: string) => void;
  onOpenAsset: (assetId: string) => void;
  onApprove: (draft: DraftAction) => void;
  onReject: (draft: DraftAction, reason: string) => void;
}

function DraftInspector({
  draft,
  linkedAsset,
  reviewer,
  rejectReason,
  busyKey,
  onRejectReasonChange,
  onOpenAsset,
  onApprove,
  onReject,
}: DraftInspectorProps) {
  const flags = [
    draft.packet.privacy ? `privacy:${draft.packet.privacy}` : null,
    draft.packet.synthetic === true ? "synthetic" : null,
    draft.packet.original === true ? "original" : null,
    draft.packet.madeForKids === false ? "not-for-kids" : null,
  ].filter((item): item is string => item !== null);

  return (
    <div className="rounded-panel border border-border bg-card p-5 shadow-sm lg:col-span-7">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-mono text-lg font-semibold text-foreground">{draft.id}</h2>
            <span className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${phaseToneClass(draft.phase)}`}>
              {draft.phase}
            </span>
            <span className="rounded bg-secondary px-2 py-0.5 text-xs font-medium uppercase text-secondary-foreground">
              {draft.packet.channel}
            </span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Account <span className="font-mono text-foreground">{draft.packet.accountId}</span> · Sender{" "}
            <span className="font-mono text-foreground">{draft.packet.sender}</span> · Target{" "}
            <span className="font-mono text-foreground">{draft.packet.target}</span>
          </p>
        </div>
        <div className="text-right text-xs text-muted-foreground">
          <div>Created {formatTimestamp(draft.created)}</div>
          {draft.execution ? (
            <div className="mt-0.5 font-medium text-foreground">
              {draft.execution.method} · {draft.execution.proof}
            </div>
          ) : null}
        </div>
      </div>

      <div className="mt-4 space-y-4">
        {draft.packet.subject ? (
          <div>
            <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Subject / Title</div>
            <p className="mt-1 rounded-md border border-border bg-muted px-3 py-2 text-sm font-medium text-foreground">
              {draft.packet.subject}
            </p>
          </div>
        ) : null}

        <div>
          <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Draft Copy</div>
          <p className="mt-1 whitespace-pre-wrap rounded-md border border-border bg-background px-3.5 py-3 text-sm leading-relaxed text-foreground">
            {draft.packet.body}
          </p>
        </div>

        <div className="rounded-lg border border-border bg-muted p-3">
          <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Exact SHA-256 Content Fingerprint (Bound on Approve / Reject)
          </div>
          <div className="mt-1 break-all font-mono text-xs text-foreground">{draft.fingerprint}</div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-border bg-background p-3">
            <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Rights Attestation</div>
            <p className="mt-1 text-xs leading-relaxed text-foreground">
              {draft.packet.rights ?? "No rights statement attached"}
            </p>
          </div>
          <div className="rounded-lg border border-border bg-background p-3">
            <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Pre-Flight Review Note</div>
            <p className="mt-1 text-xs leading-relaxed text-foreground">
              {draft.packet.review ?? "No pre-flight review note attached"}
            </p>
          </div>
        </div>

        {draft.channelRule ? (
          <div className="rounded-lg border border-border bg-secondary p-3">
            <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Channel Policy ({draft.packet.channel})
            </div>
            <p className="mt-1 text-xs leading-relaxed text-secondary-foreground">{draft.channelRule}</p>
          </div>
        ) : null}

        <dl className="grid grid-cols-2 gap-2 rounded-lg border border-border bg-background p-3 text-xs sm:grid-cols-3">
          <div>
            <dt className="text-muted-foreground">Campaign</dt>
            <dd className="mt-0.5 font-mono text-foreground">{draft.packet.campaign}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Source</dt>
            <dd className="mt-0.5 truncate font-mono text-foreground" title={draft.packet.source}>
              {draft.packet.source}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Disclosure / Flags</dt>
            <dd className="mt-0.5 text-foreground">{flags.join(" · ") || "standard"}</dd>
          </div>
        </dl>

        {linkedAsset ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted p-3">
            <div className="space-y-0.5">
              <div className="text-xs font-medium text-foreground">
                Attached Video Asset: <span className="font-mono">{linkedAsset.id}</span>
              </div>
              <div className="text-xs text-muted-foreground">
                Stage {linkedAsset.stage} · {linkedAsset.qaApproved ? "QA Approved" : "QA Pending"} ·{" "}
                {linkedAsset.streamAvailable ? "Local MP4 digest verified" : "Local MP4 not on disk"}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onOpenAsset(linkedAsset.id)}
              className="rounded-md border border-input bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent"
            >
              Screen video cut
            </button>
          </div>
        ) : null}

        {draft.reviewedBy || draft.result ? (
          <div className="rounded-lg border border-border bg-background p-3 text-xs">
            {draft.reviewedBy ? (
              <div className="text-foreground">
                Approved by <span className="font-mono font-medium">{draft.reviewedBy}</span>
              </div>
            ) : null}
            {draft.result ? (
              <div className="mt-1 text-muted-foreground">
                Disposition: <span className="text-foreground">{draft.result}</span>
                {draft.verifiedAt ? ` (${formatTimestamp(draft.verifiedAt)})` : ""}
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="border-t border-border pt-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <label className="block text-xs font-medium text-muted-foreground">
              Reject / Hold reason
              <select
                aria-label="Rejection or hold reason"
                value={rejectReason}
                onChange={(event) => onRejectReasonChange(event.target.value)}
                className="mt-1 block rounded-md border border-input bg-card px-2.5 py-1.5 text-xs text-foreground"
              >
                {REJECT_REASONS.map((reason) => (
                  <option key={reason} value={reason}>
                    {reason}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={draft.phase !== "Draft" || busyKey !== null}
                onClick={() => onApprove(draft)}
                className="rounded-md bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground shadow-sm hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
              >
                {busyKey === `approve:${draft.id}` ? "Approving..." : `Approve Draft as ${reviewer}`}
              </button>
              <button
                type="button"
                disabled={(draft.phase !== "Draft" && draft.phase !== "Approved") || busyKey !== null}
                onClick={() => onReject(draft, rejectReason)}
                className="rounded-md border border-destructive bg-destructive-wash px-4 py-2 text-xs font-semibold text-destructive hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
              >
                {busyKey === `reject:${draft.id}` ? "Holding..." : "Reject / Hold Draft"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ApprovalQueuePanel({
  drafts,
  assets,
  reviewer,
  busyKey,
  selectedDraftId,
  onSelectDraft,
  onOpenAsset,
  onApprove,
  onReject,
}: ApprovalQueuePanelProps) {
  const [filter, setFilter] = useState<PhaseFilter>("all");
  const [rejectReason, setRejectReason] = useState<string>(REJECT_REASONS[0]);

  const filtered = filter === "all" ? drafts : drafts.filter((draft) => draft.phase === filter);
  const selected =
    filtered.find((draft) => draft.id === selectedDraftId) ??
    drafts.find((draft) => draft.id === selectedDraftId) ??
    filtered[0] ??
    null;

  const linkedAsset = selected?.packet.asset
    ? assets.find((asset) => asset.id === selected.packet.asset) ?? null
    : null;

  const counts = {
    all: drafts.length,
    Draft: drafts.filter((draft) => draft.phase === "Draft").length,
    Approved: drafts.filter((draft) => draft.phase === "Approved").length,
    Cancelled: drafts.filter((draft) => draft.phase === "Cancelled").length,
  };

  if (drafts.length === 0) {
    return (
      <section aria-label="Approval queue" className="rounded-panel border border-border bg-card p-8 text-center shadow-sm">
        <h2 className="text-base font-semibold text-foreground">No drafts queued for this product</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Prepare social, video, or email drafts with the AutoGTM CLI and refresh to review exact content fingerprints here.
        </p>
      </section>
    );
  }

  return (
    <section aria-label="Approval queue" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter drafts by phase">
          {(["all", "Draft", "Approved", "Cancelled"] as const).map((phase) => {
            const active = filter === phase;
            const label = phase === "all" ? "All drafts" : phase === "Cancelled" ? "Rejected / Held" : phase;
            return (
              <button
                key={phase}
                type="button"
                onClick={() => setFilter(phase)}
                className={
                  active
                    ? "rounded-md border border-primary bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground"
                    : "rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent"
                }
              >
                {label} ({counts[phase]})
              </button>
            );
          })}
        </div>
        <span className="rounded-md border border-ok/30 bg-ok-wash px-2.5 py-1 text-xs font-medium text-ok">
          Local ledger approval only · 0 external sends
        </span>
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="space-y-2 lg:col-span-5">
          {filtered.map((draft) => {
            const isSelected = selected?.id === draft.id;
            return (
              <button
                key={draft.id}
                type="button"
                onClick={() => onSelectDraft(draft.id)}
                className={
                  isSelected
                    ? "w-full rounded-lg border border-primary bg-accent p-4 text-left shadow-sm"
                    : "w-full rounded-lg border border-border bg-card p-4 text-left hover:bg-muted"
                }
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-sm font-semibold text-foreground">{draft.id}</span>
                  <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${phaseToneClass(draft.phase)}`}>
                    {draft.phase}
                  </span>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span className="rounded bg-secondary px-1.5 py-0.5 font-medium uppercase text-secondary-foreground">
                    {draft.packet.channel}
                  </span>
                  <span>{draft.packet.kind}</span>
                  <span>·</span>
                  <span className="font-mono">{draft.packet.campaign}</span>
                </div>
                <p className="mt-2 line-clamp-2 text-sm text-foreground">{draft.packet.body}</p>
                <div className="mt-2 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span className="font-mono">{shortDigest(draft.fingerprint)}</span>
                  {draft.packet.asset ? (
                    <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-foreground">
                      asset: {draft.packet.asset}
                    </span>
                  ) : null}
                </div>
              </button>
            );
          })}
        </div>

        {selected ? (
          <DraftInspector
            draft={selected}
            linkedAsset={linkedAsset}
            reviewer={reviewer}
            rejectReason={rejectReason}
            busyKey={busyKey}
            onRejectReasonChange={setRejectReason}
            onOpenAsset={onOpenAsset}
            onApprove={onApprove}
            onReject={onReject}
          />
        ) : null}
      </div>
    </section>
  );
}
