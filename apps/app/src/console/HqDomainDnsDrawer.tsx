import { useState } from "react";
import {
  type DomainAuditItem,
  type ProviderDnsRecordBlueprint,
  type ProviderSetupBlueprint,
} from "./gojiberry-types.ts";

export interface HqDomainDnsDrawerProps {
  item: DomainAuditItem;
  onClose: () => void;
}

function formatDnsLine(record: ProviderDnsRecordBlueprint): string {
  const host = record.host.endsWith(".") ? record.host : `${record.host}.`;
  if (record.type === "MX") {
    return `${host} ${record.ttl} IN MX ${record.priority ?? 10} ${record.value}`;
  }
  if (record.type === "TXT") {
    return `${host} ${record.ttl} IN TXT "${record.value}"`;
  }
  return `${host} ${record.ttl} IN ${record.type} ${record.value}`;
}

function formatAllDnsRecords(blueprint: ProviderSetupBlueprint): string {
  return [
    `; ${blueprint.name}`,
    ...blueprint.records.map((rec) => formatDnsLine(rec)),
  ].join("\n");
}

function gradeColorClass(grade: DomainAuditItem["grade"]): string {
  if (grade === "A+" || grade === "A") return "text-ok";
  if (grade === "B" || grade === "C") return "text-warn";
  return "text-destructive";
}

function formatOwner(owner: DomainAuditItem["owner"]): string {
  if (owner === "shaw") return "Shaw";
  if (owner === "nubs") return "Nubs";
  return "Custom";
}

export function HqDomainDnsDrawer({ item, onClose }: HqDomainDnsDrawerProps) {
  const [selectedBlueprintId, setSelectedBlueprintId] = useState<ProviderSetupBlueprint["id"]>(
    item.mx.providerHint?.toLowerCase().includes("google") ? "google-workspace-gmail" : "cloudflare-resend",
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const activeBlueprint =
    item.providerBlueprints.find((bp) => bp.id === selectedBlueprintId) ??
    item.providerBlueprints[0] ??
    null;

  const copyValue = (key: string, value: string) => {
    void navigator.clipboard?.writeText(value).catch(() => undefined);
    setCopiedKey(key);
  };

  return (
    <aside
      aria-label="Domain DNS setup"
      className="flex min-h-0 w-full shrink-0 flex-col border-t border-border bg-card lg:h-full lg:w-[360px] lg:border-t-0 lg:border-l xl:w-[400px] 2xl:w-[440px]"
    >
      <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-border px-5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate font-mono text-xs font-medium text-foreground">{item.domain}</span>
          <span className={`shrink-0 font-mono text-xs font-semibold tabular-nums ${gradeColorClass(item.grade)}`}>
            {item.grade} · {item.score}/100
          </span>
        </div>
        <button
          type="button"
          aria-label="Close domain DNS setup"
          onClick={onClose}
          className="shrink-0 rounded px-2 py-1 text-xs text-muted-foreground hover:bg-secondary hover:text-foreground"
        >
          Close
        </button>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto p-5">
        <dl className="grid grid-cols-[92px_1fr] gap-x-3 gap-y-2 border-b border-border pb-4 text-xs">
          <dt className="text-muted-foreground">Project</dt>
          <dd className="text-foreground">
            {item.projectLabel} · {formatOwner(item.owner)}
          </dd>

          <dt className="text-muted-foreground">Provider</dt>
          <dd className="text-foreground">{item.mx.providerHint ?? "No MX detected"}</dd>

          <dt className="text-muted-foreground">Readiness</dt>
          <dd className="inline-flex items-center gap-1.5 text-foreground">
            <span
              aria-hidden="true"
              className={item.readyForColdEmail ? "size-1.5 rounded-full bg-ok" : "size-1.5 rounded-full bg-warn"}
            />
            <span>{item.readyForColdEmail ? "Ready for authenticated email" : "Needs DNS setup"}</span>
          </dd>

          <dt className="text-muted-foreground">SPF</dt>
          <dd className="truncate font-mono text-foreground" title={item.spf.record ?? "Missing"}>
            {item.spf.present ? `${item.spf.qualifier ?? "present"} (${item.spf.lookupCount}/10 lookups)` : "Missing"}
          </dd>

          <dt className="text-muted-foreground">DMARC</dt>
          <dd className="font-mono text-foreground">
            {item.dmarc.present ? `p=${item.dmarc.policy ?? "invalid"}` : "Missing"}
          </dd>

          <dt className="text-muted-foreground">DKIM</dt>
          <dd className="font-mono text-foreground">
            {item.dkim.verifiedSelectors.length > 0 ? item.dkim.verifiedSelectors.join(", ") : "None verified"}
          </dd>
        </dl>

        {item.fixes.length > 0 ? (
          <div className="space-y-2 border-b border-border pb-4">
            <h3 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Audit Findings ({item.fixes.length})
            </h3>
            <div className="divide-y divide-border">
              {item.fixes.map((fix) => {
                const key = `fix:${fix.recordType}:${fix.host}`;
                return (
                  <div key={key} className="space-y-1 py-2 first:pt-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-medium text-foreground">
                        {fix.recordType} · {fix.host}
                      </span>
                      <button
                        type="button"
                        onClick={() => copyValue(key, fix.suggestedRecord)}
                        className="shrink-0 rounded px-1.5 py-0.5 text-xs text-muted-foreground hover:bg-secondary hover:text-foreground"
                      >
                        {copiedKey === key ? "Copied" : "Copy"}
                      </button>
                    </div>
                    <p className="text-xs text-muted-foreground">{fix.issue}</p>
                    <div className="break-all rounded bg-muted px-2 py-1 font-mono text-xs text-foreground">
                      {fix.suggestedRecord}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}

        {item.providerBlueprints.length > 0 && activeBlueprint ? (
          <div className="space-y-4">
            <div className="space-y-1">
              <h3 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                DNS Setup Blueprints
              </h3>
              <div role="tablist" aria-label="DNS provider blueprints" className="flex items-center gap-4 border-b border-border">
                {item.providerBlueprints.map((bp) => {
                  const active = bp.id === activeBlueprint.id;
                  const shortLabel = bp.id === "cloudflare-resend" ? "Cloudflare + Resend" : "Google Workspace / Gmail";
                  return (
                    <button
                      key={bp.id}
                      type="button"
                      role="tab"
                      data-hq-tab=""
                      aria-selected={active}
                      onClick={() => setSelectedBlueprintId(bp.id)}
                      className={
                        active
                          ? "py-2 text-xs font-medium text-foreground"
                          : "py-2 text-xs text-muted-foreground transition-colors hover:text-foreground"
                      }
                    >
                      {shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <p className="leading-relaxed text-muted-foreground">{activeBlueprint.summary}</p>
              <dl className="grid grid-cols-[68px_1fr] gap-x-2 gap-y-1 text-xs">
                <dt className="text-muted-foreground">Inbound</dt>
                <dd className="text-foreground">{activeBlueprint.inboundPath}</dd>
                <dt className="text-muted-foreground">Outbound</dt>
                <dd className="text-foreground">{activeBlueprint.outboundPath}</dd>
              </dl>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-foreground">
                  Copy-Paste DNS Records ({activeBlueprint.records.length})
                </span>
                <button
                  type="button"
                  onClick={() => copyValue(`all:${activeBlueprint.id}`, formatAllDnsRecords(activeBlueprint))}
                  className="rounded-md border border-border bg-background px-2 py-0.5 text-xs text-foreground hover:bg-secondary"
                >
                  {copiedKey === `all:${activeBlueprint.id}` ? "Copied" : "Copy All DNS"}
                </button>
              </div>

              <div className="divide-y divide-border border-y border-border">
                {activeBlueprint.records.map((rec, idx) => {
                  const recKey = `rec:${activeBlueprint.id}:${idx}:${rec.host}`;
                  return (
                    <div key={recKey} className="space-y-1 py-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2 font-mono text-xs">
                          <span className="shrink-0 font-semibold text-foreground">{rec.type}</span>
                          <span className="truncate text-foreground" title={rec.host}>
                            {rec.host}
                          </span>
                          {rec.priority !== undefined ? (
                            <span className="shrink-0 text-muted-foreground">prio {rec.priority}</span>
                          ) : null}
                        </div>
                        <button
                          type="button"
                          onClick={() => copyValue(recKey, rec.value)}
                          className="shrink-0 rounded px-1.5 py-0.5 text-xs text-muted-foreground hover:bg-secondary hover:text-foreground"
                        >
                          {copiedKey === recKey ? "Copied" : "Copy"}
                        </button>
                      </div>
                      <div className="select-all break-all rounded bg-muted px-2 py-1 font-mono text-xs text-foreground">
                        {rec.value}
                      </div>
                      <div className="text-xs text-muted-foreground">{rec.purpose}</div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5 text-xs text-muted-foreground">
              <div className="font-medium text-foreground">Vault &amp; Safety Notes</div>
              <ul className="space-y-1">
                {activeBlueprint.secretRefs.map((ref) => (
                  <li key={ref}>· {ref}</li>
                ))}
                {activeBlueprint.notes.map((note) => (
                  <li key={note}>· {note}</li>
                ))}
              </ul>
            </div>
          </div>
        ) : null}
      </div>
    </aside>
  );
}
