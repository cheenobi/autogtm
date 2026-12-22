import { useState } from "react";
import { formatTimestamp, shortDigest } from "./format.ts";
import {
  type AccountSummary,
  type MetaTriageCounts,
  type MetaTriageItem,
  type MetaTriageStatus,
} from "./types.ts";

type TriageFilter = "all" | "pending_approval" | "approved" | "dismissed" | "blocked" | "no_reply_needed";

export interface MetaTriageSectionProps {
  items: MetaTriageItem[];
  counts: MetaTriageCounts;
  accounts: AccountSummary[];
  reviewer: string;
  busyKey: string | null;
  onApproveTriage: (
    item: MetaTriageItem,
    options: { createAction: boolean; accountId?: string },
  ) => void;
  onDismissTriage: (
    item: MetaTriageItem,
    options: { suppressAuthor: boolean; reason: string },
  ) => void;
  onOpenAction: (actionId: string) => void;
}

const CITY_LABELS: Readonly<Record<string, string>> = {
  nyc: "NYC",
  sf: "SF",
  la: "LA",
  chicago: "Chicago",
  miami: "Miami",
};

const PLATFORM_LABELS: Readonly<Record<string, string>> = {
  x: "X",
  instagram: "Instagram",
  tiktok: "TikTok",
  linkedin: "LinkedIn",
  partiful: "Partiful",
  reddit: "Reddit",
};

function triageStatusTone(status: MetaTriageStatus): string {
  switch (status) {
    case "pending_approval":
      return "border-warn/30 bg-warn-wash text-warn";
    case "approved":
      return "border-ok/30 bg-ok-wash text-ok";
    case "blocked_suppressed":
    case "blocked_minor":
      return "border-destructive/30 bg-destructive-wash text-destructive";
    case "dismissed":
    case "no_reply_needed":
      return "border-border bg-muted text-muted-foreground";
  }
}

function triageStatusLabel(status: MetaTriageStatus): string {
  switch (status) {
    case "pending_approval":
      return "Pending Approval";
    case "approved":
      return "Approved";
    case "dismissed":
      return "Dismissed";
    case "blocked_suppressed":
      return "Blocked (STOP)";
    case "blocked_minor":
      return "Blocked (Minor 18+)";
    case "no_reply_needed":
      return "No Reply Needed";
  }
}

function copyText(value: string, onCopied: () => void): void {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    void navigator.clipboard.writeText(value).then(onCopied, onCopied);
    return;
  }
  onCopied();
}

interface TriageCardProps {
  item: MetaTriageItem;
  matchingAccounts: AccountSummary[];
  reviewer: string;
  busyKey: string | null;
  onApproveTriage: MetaTriageSectionProps["onApproveTriage"];
  onDismissTriage: MetaTriageSectionProps["onDismissTriage"];
  onOpenAction: (actionId: string) => void;
}

function TriageCard({
  item,
  matchingAccounts,
  reviewer,
  busyKey,
  onApproveTriage,
  onDismissTriage,
  onOpenAction,
}: TriageCardProps) {
  const [selectedAccountId, setSelectedAccountId] = useState<string>(matchingAccounts[0]?.id ?? "");
  const [copiedField, setCopiedField] = useState<"web" | "sms" | null>(null);

  const effectiveAccountId =
    matchingAccounts.some((acc) => acc.id === selectedAccountId)
      ? selectedAccountId
      : matchingAccounts[0]?.id ?? "";
  const canCreateAction =
    Boolean(effectiveAccountId) && (item.eventKind !== "dm" || Boolean(item.contactId));
  const isPending = item.status === "pending_approval" && Boolean(item.draftFingerprint);

  const markCopied = (field: "web" | "sms") => {
    setCopiedField(field);
  };

  return (
    <article className="rounded-panel border border-border bg-card p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border pb-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded bg-secondary px-2 py-0.5 text-xs font-semibold text-secondary-foreground">
            {PLATFORM_LABELS[item.platform] ?? item.platform}
          </span>
          <span className="rounded border border-border bg-background px-2 py-0.5 font-mono text-xs text-foreground">
            {CITY_LABELS[item.city] ?? item.city.toUpperCase()} · {item.doorDomain}
          </span>
          <span className="rounded border border-border bg-muted px-2 py-0.5 text-xs text-muted-foreground">
            {item.eventKind} · {item.classification}
          </span>
          {item.privacyRedacted ? (
            <span className="rounded-full border border-ok/30 bg-ok-wash px-2 py-0.5 text-xs font-medium text-ok">
              PII Redacted
            </span>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          <span className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${triageStatusTone(item.status)}`}>
            {triageStatusLabel(item.status)}
          </span>
        </div>
      </div>

      <div className="mt-3 space-y-3">
        <div className="rounded-md border border-border bg-muted px-3 py-2 text-xs text-foreground">
          <div className="font-medium">{item.redactedSnippet}</div>
          <div className="mt-1 flex flex-wrap gap-3 font-mono text-muted-foreground">
            <span title={item.authorHash}>authorHash: {shortDigest(item.authorHash)}</span>
            <span title={item.inboundTextHash}>textHash: {shortDigest(item.inboundTextHash)}</span>
            <span>observed: {formatTimestamp(item.observedAt)}</span>
          </div>
        </div>

        {item.draftReply ? (
          <div>
            <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Drafted 1-Tap Handoff Reply (Human Approval Required)
            </div>
            <p className="mt-1 whitespace-pre-wrap rounded-md border border-border bg-background px-3 py-2.5 text-xs leading-relaxed text-foreground">
              {item.draftReply}
            </p>
          </div>
        ) : null}

        {item.handoffWebUrl || item.handoffSmsUrl ? (
          <div className="grid gap-2 sm:grid-cols-2">
            {item.handoffWebUrl ? (
              <div className="rounded-md border border-border bg-background p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-muted-foreground">1-Tap Join URL</span>
                  <button
                    type="button"
                    onClick={() => copyText(item.handoffWebUrl ?? "", () => markCopied("web"))}
                    className="rounded border border-input bg-card px-2 py-0.5 text-xs font-medium text-foreground hover:bg-accent"
                  >
                    {copiedField === "web" ? "Copied" : "Copy URL"}
                  </button>
                </div>
                <div className="mt-1 truncate font-mono text-xs text-primary" title={item.handoffWebUrl}>
                  {item.handoffWebUrl}
                </div>
              </div>
            ) : null}
            {item.handoffSmsUrl ? (
              <div className="rounded-md border border-border bg-background p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-muted-foreground">SMS Deep Link (+18087881821)</span>
                  <button
                    type="button"
                    onClick={() => copyText(item.handoffSmsUrl ?? "", () => markCopied("sms"))}
                    className="rounded border border-input bg-card px-2 py-0.5 text-xs font-medium text-foreground hover:bg-accent"
                  >
                    {copiedField === "sms" ? "Copied" : "Copy SMS"}
                  </button>
                </div>
                <div className="mt-1 truncate font-mono text-xs text-foreground" title={item.handoffSmsUrl}>
                  {item.handoffSmsUrl}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {item.draftFingerprint ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted px-3 py-1.5 font-mono text-xs text-muted-foreground">
            <span title={item.draftFingerprint}>SHA-256 draftFingerprint: {shortDigest(item.draftFingerprint)}</span>
            <span>autoSend: false</span>
          </div>
        ) : null}

        {isPending ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              {matchingAccounts.length > 0 && canCreateAction ? (
                <label className="flex items-center gap-1.5">
                  <span>Queue account:</span>
                  <select
                    aria-label={`Queue account for ${item.id}`}
                    value={effectiveAccountId}
                    onChange={(event) => setSelectedAccountId(event.target.value)}
                    className="rounded border border-input bg-background px-2 py-1 font-mono text-xs text-foreground"
                  >
                    {matchingAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.id} ({acc.sender})
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <span>
                  {item.eventKind === "dm" && !item.contactId
                    ? "DM lacks verified contactId — approves triage record only (never posts publicly)"
                    : "Approves triage record in ledger (0 live sends)"}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() =>
                  onApproveTriage(item, {
                    createAction: canCreateAction,
                    accountId: canCreateAction ? effectiveAccountId : undefined,
                  })
                }
                className="rounded-md bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground shadow-sm hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
              >
                {busyKey === `meta-approve:${item.id}`
                  ? "Approving..."
                  : canCreateAction
                    ? "Approve to Queue"
                    : `Approve as ${reviewer}`}
              </button>
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() =>
                  onDismissTriage(item, {
                    suppressAuthor: false,
                    reason: "Dismissed by operator in local console",
                  })
                }
                className="rounded-md border border-border bg-secondary px-3 py-1.5 text-xs font-medium text-secondary-foreground hover:bg-accent disabled:cursor-not-allowed disabled:opacity-45"
              >
                {busyKey === `meta-dismiss:${item.id}` ? "Dismissing..." : "Dismiss"}
              </button>
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() =>
                  onDismissTriage(item, {
                    suppressAuthor: true,
                    reason: "Operator dismissed and added to global STOP",
                  })
                }
                className="rounded-md border border-destructive bg-destructive-wash px-3 py-1.5 text-xs font-semibold text-destructive hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
              >
                {busyKey === `meta-stop:${item.id}` ? "Suppressing..." : "Dismiss + STOP"}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5 text-xs text-muted-foreground">
            <span>
              {item.approvedBy
                ? `Approved by ${item.approvedBy} at ${formatTimestamp(item.approvedAt)}`
                : item.dismissedBy
                  ? `Dismissed by ${item.dismissedBy} at ${formatTimestamp(item.dismissedAt)}`
                  : item.status === "blocked_minor"
                    ? "Blocked automatically by 18+ adult-only fence"
                    : item.status === "blocked_suppressed"
                      ? "Blocked automatically by global STOP suppression fence"
                      : "No outbound reply required"}
            </span>
            {item.actionId ? (
              <button
                type="button"
                onClick={() => onOpenAction(item.actionId ?? "")}
                className="rounded border border-input bg-background px-2.5 py-1 font-mono text-xs font-medium text-foreground hover:bg-accent"
              >
                Open Action {item.actionId}
              </button>
            ) : null}
          </div>
        )}
      </div>
    </article>
  );
}

export function MetaTriageSection({
  items,
  counts,
  accounts,
  reviewer,
  busyKey,
  onApproveTriage,
  onDismissTriage,
  onOpenAction,
}: MetaTriageSectionProps) {
  const [filter, setFilter] = useState<TriageFilter>(
    counts.pendingApproval > 0 ? "pending_approval" : "all",
  );

  const blockedCount = counts.blockedSuppressed + counts.blockedMinor;
  const filtered = items.filter((item) => {
    if (filter === "all") return true;
    if (filter === "blocked") return item.status === "blocked_suppressed" || item.status === "blocked_minor";
    return item.status === filter;
  });

  const filters: readonly { id: TriageFilter; label: string; count: number }[] = [
    { id: "pending_approval", label: "Pending Approval", count: counts.pendingApproval },
    { id: "all", label: "All", count: counts.total },
    { id: "approved", label: "Approved", count: counts.approved },
    { id: "dismissed", label: "Dismissed", count: counts.dismissed },
    { id: "blocked", label: "Blocked STOP/Minor", count: blockedCount },
    { id: "no_reply_needed", label: "No Reply", count: counts.noReplyNeeded },
  ];

  return (
    <section aria-label="Inbound triage queue" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-foreground">Inbound Triage Queue</h2>
          <p className="text-xs text-muted-foreground">
            Zero raw PII stored · SHA-256 draftFingerprint verified on approve and dismiss · STOP &amp; 18+ fences enforced.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter triage queue by status">
          {filters.map((entry) => {
            const active = filter === entry.id;
            return (
              <button
                key={entry.id}
                type="button"
                onClick={() => setFilter(entry.id)}
                className={
                  active
                    ? "rounded-md border border-primary bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground"
                    : "rounded-md border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground hover:bg-accent"
                }
              >
                {entry.label} ({entry.count})
              </button>
            );
          })}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-panel border border-border bg-card p-6 text-center text-xs text-muted-foreground shadow-sm">
          No inbound triage items in this view. Ingest observations via{" "}
          <span className="font-mono text-foreground">meta-network triage-ingest</span> to review drafted 1-tap replies here.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => {
            const expectedChannel = item.platform === "partiful" ? "events" : item.platform;
            const matchingAccounts = accounts.filter(
              (acc) =>
                !acc.suspended &&
                (acc.channel.toLowerCase() === item.platform.toLowerCase() ||
                  acc.channel.toLowerCase() === expectedChannel),
            );
            return (
              <TriageCard
                key={item.id}
                item={item}
                matchingAccounts={matchingAccounts}
                reviewer={reviewer}
                busyKey={busyKey}
                onApproveTriage={onApproveTriage}
                onDismissTriage={onDismissTriage}
                onOpenAction={onOpenAction}
              />
            );
          })}
        </div>
      )}
    </section>
  );
}
