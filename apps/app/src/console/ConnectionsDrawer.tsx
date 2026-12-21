import { useState } from "react";
import { connectionToneClass, formatTimestamp, shortDigest } from "./format.ts";
import { type ConnectionsReport, type ProductOptOut, type SuppressionEntry } from "./types.ts";

export interface ConnectionsDrawerProps {
  open: boolean;
  connections: ConnectionsReport;
  suppressions: SuppressionEntry[];
  optOuts: ProductOptOut[];
  onClose: () => void;
  onRefresh: () => void;
}

export function ConnectionsDrawer({
  open,
  connections,
  suppressions,
  optOuts,
  onClose,
  onRefresh,
}: ConnectionsDrawerProps) {
  const [section, setSection] = useState<"connections" | "suppressions">("connections");

  if (!open) return null;

  const configuredProviders = connections.providers.filter((provider) =>
    provider.checks.some((check) => check.state === "configured"),
  ).length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Connections and global STOP suppressions"
      className="fixed inset-0 z-50 flex justify-end bg-foreground/30"
    >
      <div className="flex h-full w-full max-w-2xl flex-col border-l border-border bg-card shadow-lg">
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-foreground">Connections & STOP Suppressions</h2>
            <p className="text-xs text-muted-foreground">
              {connections.providerReads} network calls · local env presence only · zero secret values read
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onRefresh}
              className="rounded-md border border-input bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent"
            >
              Recheck
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-border bg-secondary px-3 py-1.5 text-xs font-medium text-secondary-foreground hover:bg-accent"
            >
              Close
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 border-b border-border px-5 py-3">
          <button
            type="button"
            onClick={() => setSection("connections")}
            className={
              section === "connections"
                ? "rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground"
                : "rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent"
            }
          >
            Provider Connections ({configuredProviders}/{connections.providers.length} configured)
          </button>
          <button
            type="button"
            onClick={() => setSection("suppressions")}
            className={
              section === "suppressions"
                ? "rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground"
                : "rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent"
            }
          >
            Global STOP Suppressions ({suppressions.length})
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {section === "connections" ? (
            <div className="space-y-3">
              <div className="rounded-lg border border-border bg-muted p-3 text-xs text-muted-foreground">
                {connections.limits}
              </div>
              {connections.providers.map((provider) => {
                const anyConfigured = provider.checks.some((check) => check.state === "configured");
                const anyCheck = provider.checks.some((check) => check.state === "check-setting");
                const summaryState: "configured" | "missing" | "check-setting" = anyConfigured
                  ? "configured"
                  : anyCheck
                    ? "check-setting"
                    : "missing";
                return (
                  <article key={provider.provider} className="rounded-lg border border-border bg-background p-4">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-mono text-sm font-semibold uppercase text-foreground">
                        {provider.provider}
                      </h3>
                      <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${connectionToneClass(summaryState)}`}>
                        {summaryState}
                      </span>
                    </div>
                    <div className="mt-3 space-y-2.5">
                      {provider.checks.map((check) => (
                        <div key={check.use} className="rounded-md border border-border bg-card p-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-foreground">{check.use}</span>
                            <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${connectionToneClass(check.state)}`}>
                              {check.state}
                            </span>
                          </div>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {check.settings.map((setting) => (
                              <span
                                key={setting.key}
                                className={`rounded border px-2 py-0.5 font-mono text-xs ${connectionToneClass(setting.state)}`}
                              >
                                {setting.key}: {setting.state}
                              </span>
                            ))}
                          </div>
                          <p className="mt-2 text-xs text-muted-foreground">{check.review}</p>
                        </div>
                      ))}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-lg border border-border bg-muted p-3 text-xs text-muted-foreground">
                Workspace-wide STOP fence applies across every product and channel in this SQLite ledger. Route identities are stored as SHA-256 digests.
              </div>
              {suppressions.length === 0 ? (
                <div className="rounded-lg border border-border bg-background p-6 text-center text-xs text-muted-foreground">
                  No global STOP suppression entries recorded in this ledger yet.
                </div>
              ) : (
                <div className="overflow-hidden rounded-lg border border-border">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="bg-muted text-muted-foreground">
                      <tr className="border-b border-border">
                        <th className="px-3 py-2 font-medium">Route Hash</th>
                        <th className="px-3 py-2 font-medium">Reason</th>
                        <th className="px-3 py-2 font-medium">Scope</th>
                        <th className="px-3 py-2 font-medium">Recorded</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border bg-card">
                      {suppressions.map((entry) => (
                        <tr key={entry.key}>
                          <td className="px-3 py-2 font-mono text-foreground" title={entry.key}>
                            {shortDigest(entry.key)}
                          </td>
                          <td className="px-3 py-2">
                            <span className="rounded-full border border-destructive/30 bg-destructive-wash px-2 py-0.5 font-medium text-destructive">
                              {entry.reason}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-muted-foreground">
                            {entry.personalOnly ? "Personal route only" : "Global contact + site fence"}
                          </td>
                          <td className="px-3 py-2 font-mono text-muted-foreground">
                            {formatTimestamp(entry.at)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {optOuts.length > 0 ? (
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Active Product Opt-Out Events ({optOuts.length})
                  </h3>
                  <ul className="space-y-1.5 text-xs">
                    {optOuts.map((item) => (
                      <li
                        key={`${item.actionId}-${item.at}`}
                        className="flex items-center justify-between rounded-md border border-border bg-background px-3 py-2"
                      >
                        <span className="font-mono text-foreground">{item.actionId}</span>
                        <span className="font-mono text-muted-foreground">{formatTimestamp(item.at)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
