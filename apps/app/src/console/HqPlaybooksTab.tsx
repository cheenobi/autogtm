import { type ChangeEvent, useState } from "react";
import { type GojiberryWowTracker, type HqPlaybooksSnapshot } from "./gojiberry-types.ts";
import { HqInput, HqTextarea } from "./HqControls.tsx";
import { formatProjectLabel } from "./hq-helpers.ts";

export interface HqPlaybooksTabProps {
  projectId: string;
  playbooks: HqPlaybooksSnapshot;
  wow: GojiberryWowTracker | null;
  busyKey: string | null;
  onExportJson: () => Promise<string | null>;
  onImportJson: (rawJson: string) => Promise<boolean>;
}

function NetworkGuerrillaSection({
  guerrilla,
  wow,
  copiedKey,
  onCopy,
}: {
  guerrilla: HqPlaybooksSnapshot["networkGuerrilla"];
  wow: GojiberryWowTracker | null;
  copiedKey: string | null;
  onCopy: (key: string, text: string) => void;
}) {
  const wowPct = wow
    ? Math.min(100, Math.max(4, Math.round((wow.currentUsers / Math.max(1, wow.targetUsers)) * 100)))
    : null;

  return (
    <section aria-label="The Network SF guerrilla playbook" className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            The Network · SF Guerrilla Playbook
          </h2>
          <p className="mt-0.5 text-xs text-foreground">
            North-Star: <span className="font-medium">{guerrilla.northStar}</span>
          </p>
        </div>
        {wow ? (
          <div className="flex items-center gap-3 text-xs tabular-nums text-muted-foreground">
            <span>
              Week {wow.currentWeek}: <strong className="text-foreground">{wow.currentUsers}</strong> / {wow.targetUsers}
            </span>
            <span>Luma: {wow.lumaEventsCompleted}/{wow.lumaEventsPlanned}</span>
          </div>
        ) : null}
      </div>

      {wow && wowPct !== null ? (
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-primary" style={{ width: `${wowPct}%` }} />
        </div>
      ) : null}

      <div className="grid gap-3 md:grid-cols-2">
        {guerrilla.plays.map((play, index) => (
          <article key={play.id} className="rounded-lg border border-border bg-card p-4">
            <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <span className="font-mono">0{index + 1}</span>
              <span>{play.cadence}</span>
            </div>
            <h3 className="mt-1.5 text-sm font-medium text-foreground">{play.title}</h3>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{play.summary}</p>
          </article>
        ))}

        <article className="rounded-lg border border-border bg-card p-4">
          <div className="text-xs text-muted-foreground">Cross-Pollination + Feedback Loop</div>
          <h3 className="mt-1.5 text-sm font-medium text-foreground">{guerrilla.irlClubs.title}</h3>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {guerrilla.irlClubs.communities.map((club) => (
              <span
                key={club}
                className="rounded-md border border-border bg-secondary px-2 py-0.5 text-xs text-secondary-foreground"
              >
                {club}
              </span>
            ))}
          </div>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            {guerrilla.irlClubs.feedbackLoop}
          </p>
        </article>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-lg border border-border bg-card p-4">
          <h3 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            4 SF Anchor Venues
          </h3>
          <ul className="mt-2.5 divide-y divide-border text-xs">
            {guerrilla.venues.map((venue) => (
              <li key={venue.name} className="py-2 first:pt-0 last:pb-0">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-medium text-foreground">{venue.name}</span>
                  <span className="text-muted-foreground">{venue.location}</span>
                </div>
                <p className="mt-0.5 text-muted-foreground">{venue.angle}</p>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-lg border border-border bg-card p-4">
          <h3 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Stickers &amp; Pitch Lines
          </h3>
          <ul className="mt-2.5 divide-y divide-border text-xs">
            {guerrilla.stickers.map((line, index) => {
              const key = `sticker:${index}`;
              return (
                <li key={line} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                  <span className="text-foreground">&ldquo;{line}&rdquo;</span>
                  <button
                    type="button"
                    onClick={() => onCopy(key, line)}
                    className="shrink-0 rounded border border-border bg-background px-2 py-0.5 text-xs text-muted-foreground hover:bg-secondary hover:text-foreground"
                  >
                    {copiedKey === key ? "Copied" : "Copy"}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </section>
  );
}

export function HqPlaybooksTab({
  projectId,
  playbooks,
  wow,
  busyKey,
  onExportJson,
  onImportJson,
}: HqPlaybooksTabProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [exportedText, setExportedText] = useState<string | null>(null);
  const [importText, setImportText] = useState("");
  const [showNetworkPlaybook, setShowNetworkPlaybook] = useState(projectId === "the-network-vip");

  const activePlaybook = playbooks.projectPlaybooks[projectId];
  const displayNetwork = projectId === "the-network-vip" || showNetworkPlaybook;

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
    <div className="space-y-8">
      <section aria-label="Agent 1-line MCP prompts" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            1-Line Agent Prompts (gtm mcp)
          </h2>
          <span className="font-mono text-xs text-muted-foreground">pnpm gtm mcp</span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {playbooks.agentPrompts.map((item) => {
            const promptText = item.prompt.replaceAll("{{project}}", projectId);
            const key = `prompt:${item.id}`;
            return (
              <div key={item.id} className="flex flex-col justify-between gap-3 rounded-lg border border-border bg-card p-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-foreground">{item.client}</span>
                    <button
                      type="button"
                      onClick={() => copyText(key, promptText)}
                      className="rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:bg-secondary"
                    >
                      {copiedKey === key ? "Copied" : "Copy"}
                    </button>
                  </div>
                  <p className="text-xs leading-relaxed text-muted-foreground">{promptText}</p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {activePlaybook ? (
        <section aria-label="Project campaigns and playbook" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                {formatProjectLabel(projectId)} Playbook
              </h2>
              <p className="mt-0.5 text-sm font-medium text-foreground">{activePlaybook.headline}</p>
            </div>
            {projectId !== "the-network-vip" ? (
              <button
                type="button"
                onClick={() => setShowNetworkPlaybook((prev) => !prev)}
                className="rounded-md border border-border bg-card px-2.5 py-1 text-xs font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"
              >
                {showNetworkPlaybook ? "Hide The Network SF Playbook" : "View The Network SF Playbook"}
              </button>
            ) : null}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {activePlaybook.campaigns.map((camp) => (
              <div key={camp.id} className="rounded-lg border border-border bg-card p-4">
                <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span>{camp.status}</span>
                  <span>{camp.channel}</span>
                </div>
                <h3 className="mt-1 text-sm font-medium text-foreground">{camp.name}</h3>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{camp.summary}</p>
              </div>
            ))}
          </div>

          <div className="rounded-lg border border-border bg-card p-4">
            <div className="text-xs font-medium text-foreground">
              North-Star: <span className="font-normal text-muted-foreground">{activePlaybook.northStar}</span>
            </div>
            <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-muted-foreground">
              {activePlaybook.bullets.map((bullet) => (
                <li key={bullet}>{bullet}</li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}

      {displayNetwork ? (
        <NetworkGuerrillaSection
          guerrilla={playbooks.networkGuerrilla}
          wow={wow}
          copiedKey={copiedKey}
          onCopy={copyText}
        />
      ) : null}

      <section aria-label="Share state with Shaw" className="space-y-3">
        <h2 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
          Share State with Shaw (Zero-Secret JSON)
        </h2>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-3 rounded-lg border border-border bg-card p-4">
            <div>
              <h3 className="text-sm font-medium text-foreground">Export JSON for Shaw</h3>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Exports projects, signals, waves, approvals, and safe vault references. Passwords and cookies are excluded.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() => void handleExport()}
                className="rounded-md bg-primary px-3.5 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-45"
              >
                {busyKey === "export-json" ? "Exporting..." : "Export JSON for Shaw"}
              </button>
              {exportedText ? (
                <button
                  type="button"
                  onClick={() => copyText("exported-json", exportedText)}
                  className="rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-secondary"
                >
                  {copiedKey === "exported-json" ? "Copied JSON" : "Copy JSON"}
                </button>
              ) : null}
            </div>
            {exportedText ? (
              <p className="font-mono text-xs text-muted-foreground">
                Ready ({exportedText.length.toLocaleString()} bytes · zero secrets · armed=false)
              </p>
            ) : null}
          </div>

          <div className="space-y-3 rounded-lg border border-border bg-card p-4">
            <div>
              <h3 className="text-sm font-medium text-foreground">Import JSON Snapshot</h3>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Paste or choose a shared snapshot file from Shaw. Verified before writing to local SQLite.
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
              placeholder='Paste exported JSON snapshot here...'
              className="w-full rounded-md border border-border bg-background p-2 font-mono text-xs text-foreground placeholder:text-muted-foreground"
            />
            <button
              type="button"
              disabled={busyKey !== null || !importText.trim()}
              onClick={() => void handleImport()}
              className="rounded-md border border-border bg-secondary px-3.5 py-1.5 text-xs font-medium text-secondary-foreground hover:bg-accent disabled:opacity-45"
            >
              {busyKey === "import-json" ? "Importing..." : "Import JSON"}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
