import { type ChangeEvent, useState } from "react";
import { type HqPlaybooksSnapshot, type SyncedFounderMeeting } from "./gojiberry-types.ts";
import { HqInput, HqTextarea } from "./HqControls.tsx";

export interface HqAgentSyncViewProps {
  projectId: string;
  playbooks: HqPlaybooksSnapshot;
  meetings: SyncedFounderMeeting[] | null;
  meetingsLoading: boolean;
  busyKey: string | null;
  onExportJson: () => Promise<string | null>;
  onImportJson: (rawJson: string) => Promise<boolean>;
}

function formatMeetingMeta(started: string | null, duration: string | null): string {
  const parts: string[] = [];
  if (started) {
    const parsed = Date.parse(started);
    if (Number.isFinite(parsed)) {
      parts.push(
        new Intl.DateTimeFormat("en-US", {
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        }).format(new Date(parsed)),
      );
    } else {
      parts.push(started);
    }
  }
  if (duration) parts.push(duration);
  return parts.join(" · ");
}

export function HqAgentSyncView({
  projectId,
  playbooks,
  meetings,
  meetingsLoading,
  busyKey,
  onExportJson,
  onImportJson,
}: HqAgentSyncViewProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [exportedText, setExportedText] = useState<string | null>(null);
  const [importText, setImportText] = useState("");
  const meetingList = meetings ?? [];

  const copyText = (key: string, value: string) => {
    void navigator.clipboard?.writeText(value).catch(() => undefined);
    setCopiedKey(key);
  };

  const handleExport = async () => {
    const jsonText = await onExportJson();
    if (!jsonText) return;
    setExportedText(jsonText);
    try {
      const blob = new Blob([jsonText], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `autogtm-shared-state-${projectId}.json`;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      return;
    }
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    void file.text().then((content) => setImportText(content));
  };

  const handleImport = async () => {
    if (!importText.trim()) return;
    const ok = await onImportJson(importText);
    if (ok) setImportText("");
  };

  return (
    <section aria-label="Agent and sync settings" className="flex min-h-0 min-w-0 flex-1 flex-col bg-background lg:h-full">
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-border px-6">
        <h1 className="font-medium text-foreground">Agent &amp; Sync</h1>
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-ok" />
          MCP ready
        </span>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="max-w-2xl space-y-8 px-6 py-7">
        <div className="space-y-2 border-b border-border pb-6">
          <h2 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            MCP Connection
          </h2>
          <div className="flex items-center justify-between gap-4 py-1">
            <div>
              <div className="font-mono text-xs text-foreground">pnpm gtm mcp</div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Local stdio server exposing signals, waves, accounts, approval queue, and supervised Chrome staging.
              </p>
            </div>
            <button
              type="button"
              onClick={() => copyText("mcp-cmd", "pnpm gtm mcp")}
              className="shrink-0 rounded-md border border-border bg-card px-2.5 py-1 text-xs text-foreground hover:bg-secondary"
            >
              {copiedKey === "mcp-cmd" ? "Copied" : "Copy"}
            </button>
          </div>
        </div>

        <section aria-label="Synced Founder Calls" className="space-y-2 border-b border-border pb-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Synced Founder Calls
            </h2>
            <span className="text-xs tabular-nums text-muted-foreground">
              {meetingsLoading && meetingList.length === 0
                ? "Loading..."
                : `${meetingList.length} synced`}
            </span>
          </div>

          {meetingList.length === 0 ? (
            <p className="py-1 text-xs text-muted-foreground">
              {meetingsLoading
                ? "Reading local founder call notes..."
                : "No local synced founder calls found. Run ~/.autogtm/private-hq/sync.sh to sync shared call transcripts."}
            </p>
          ) : (
            <div className="divide-y divide-border">
              {meetingList.map((meeting) => {
                const key = `meeting:${meeting.slug}`;
                const meta = formatMeetingMeta(meeting.started, meeting.duration);
                return (
                  <div key={meeting.slug} className="flex items-start justify-between gap-4 py-3 first:pt-1">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <span className="text-xs font-medium text-foreground">{meeting.title}</span>
                        {meta ? (
                          <span className="text-xs tabular-nums text-muted-foreground">{meta}</span>
                        ) : null}
                      </div>
                      <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                        {meeting.summary}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyText(key, meeting.copyPrompt)}
                      className={
                        copiedKey === key
                          ? "shrink-0 rounded-md border border-ok/40 bg-ok-wash px-2.5 py-1 text-xs font-medium text-ok"
                          : "shrink-0 rounded-md border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground hover:bg-secondary"
                      }
                    >
                      {copiedKey === key ? "Copied" : "Copy for Agent"}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <div className="space-y-2 border-b border-border pb-6">
          <h2 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Agent Prompts
          </h2>
          <div className="divide-y divide-border">
            {playbooks.agentPrompts.map((item) => {
              const promptText = item.prompt.replaceAll("{{project}}", projectId);
              const key = `prompt:${item.id}`;
              return (
                <div key={item.id} className="flex items-start justify-between gap-4 py-3 first:pt-1">
                  <div className="min-w-0 space-y-1">
                    <div className="text-xs font-medium text-foreground">{item.client}</div>
                    <p className="text-xs leading-relaxed text-muted-foreground">{promptText}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyText(key, promptText)}
                    className="shrink-0 rounded-md border border-border bg-card px-2.5 py-1 text-xs text-foreground hover:bg-secondary"
                  >
                    {copiedKey === key ? "Copied" : "Copy"}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        <div className="space-y-5">
          <h2 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Share State with Shaw
          </h2>

          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-5">
            <div>
              <div className="text-xs font-medium text-foreground">Export JSON</div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Downloads projects, signals, waves, and 1Password pointers with zero secrets.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() => void handleExport()}
                className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-45"
              >
                {busyKey === "export-json" ? "Exporting..." : "Export JSON for Shaw"}
              </button>
              {exportedText ? (
                <button
                  type="button"
                  onClick={() => copyText("exported-json", exportedText)}
                  className="rounded-md border border-border bg-card px-3 py-1.5 text-xs text-foreground hover:bg-secondary"
                >
                  {copiedKey === "exported-json" ? "Copied" : "Copy JSON"}
                </button>
              ) : null}
            </div>
          </div>

          <div className="space-y-2.5">
            <div>
              <div className="text-xs font-medium text-foreground">Import JSON</div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Select or paste a snapshot from Shaw to merge into your local ledger.
              </p>
            </div>
            <HqInput
              type="file"
              accept=".json,application/json"
              aria-label="Choose shared state JSON file"
              onChange={handleFileChange}
              className="block w-full text-xs text-muted-foreground file:mr-2.5 file:rounded-md file:border file:border-border file:bg-secondary file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-foreground"
            />
            <HqTextarea
              aria-label="Shared state JSON payload"
              rows={3}
              value={importText}
              onChange={(event) => setImportText(event.target.value)}
              placeholder="Paste exported JSON snapshot..."
              className="w-full rounded-md border border-input bg-card p-2.5 font-mono text-xs text-foreground placeholder:text-muted-foreground"
            />
            <button
              type="button"
              disabled={busyKey !== null || !importText.trim()}
              onClick={() => void handleImport()}
              className="rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-secondary disabled:opacity-45"
            >
              {busyKey === "import-json" ? "Importing..." : "Import JSON"}
            </button>
          </div>
        </div>
      </div>
      </div>
    </section>
  );
}
