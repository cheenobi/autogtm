import { useState } from "react";
import { formatTimestamp, shortDigest } from "./format.ts";
import {
  type GenerateMetaHandoffInput,
  type MetaCity,
  type MetaDoor,
  type MetaHandoffLinkPreview,
  type MetaScoutRunSummary,
  type SupplyDeficitsSnapshot,
} from "./types.ts";

export interface HandoffBuilderSectionProps {
  defaultPreview: MetaHandoffLinkPreview | null;
  supplyDeficits: SupplyDeficitsSnapshot | null;
  scoutRuns: MetaScoutRunSummary[];
  busyKey: string | null;
  onGenerateHandoffLink: (input: GenerateMetaHandoffInput) => Promise<MetaHandoffLinkPreview | null>;
}

const DOOR_OPTIONS: readonly { id: MetaDoor; domain: string; label: string }[] = [
  { id: "ntwrk", domain: "ntwrk.party", label: "ntwrk.party (Curated Rooms)" },
  { id: "friendship", domain: "friends.help", label: "friends.help (Friendship)" },
  { id: "love", domain: "slop.date", label: "slop.date (Dating)" },
  { id: "career", domain: "peon.biz", label: "peon.biz (Career & Gigs)" },
];

const CITY_OPTIONS: readonly { id: MetaCity; label: string }[] = [
  { id: "nyc", label: "NYC" },
  { id: "sf", label: "SF" },
  { id: "la", label: "LA" },
  { id: "chicago", label: "Chicago" },
  { id: "miami", label: "Miami" },
];

const PLATFORM_OPTIONS: readonly { id: string; label: string }[] = [
  { id: "x", label: "X" },
  { id: "instagram", label: "Instagram" },
  { id: "tiktok", label: "TikTok" },
  { id: "linkedin", label: "LinkedIn" },
  { id: "partiful", label: "Partiful" },
  { id: "reddit", label: "Reddit" },
];

const CONTEXT_TAG_OPTIONS: readonly { id: string; label: string }[] = [
  { id: "", label: "None (default)" },
  { id: "weekend_run_club", label: "weekend_run_club" },
  { id: "supper_club", label: "supper_club" },
  { id: "indie_film", label: "indie_film" },
  { id: "founder_coffee", label: "founder_coffee" },
  { id: "open_salon", label: "open_salon" },
];

function copyText(value: string, onCopied: () => void): void {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    void navigator.clipboard.writeText(value).then(onCopied, onCopied);
    return;
  }
  onCopied();
}

function priorityTone(priority: string): string {
  if (priority === "high") return "border-warn/30 bg-warn-wash text-warn";
  if (priority === "medium") return "border-primary/30 bg-accent text-accent-foreground";
  return "border-border bg-muted text-muted-foreground";
}

export function HandoffBuilderSection({
  defaultPreview,
  supplyDeficits,
  scoutRuns,
  busyKey,
  onGenerateHandoffLink,
}: HandoffBuilderSectionProps) {
  const [door, setDoor] = useState<MetaDoor>(defaultPreview?.door ?? "ntwrk");
  const [city, setCity] = useState<MetaCity>(defaultPreview?.city ?? "nyc");
  const [platform, setPlatform] = useState<string>(defaultPreview?.platform ?? "x");
  const [contextHint, setContextHint] = useState<string>("");
  const [generated, setGenerated] = useState<MetaHandoffLinkPreview | null>(null);
  const [copiedField, setCopiedField] = useState<"web" | "sms" | null>(null);

  const preview = generated ?? defaultPreview;

  const markCopied = (field: "web" | "sms") => {
    setCopiedField(field);
  };

  const handleBuild = async () => {
    setCopiedField(null);
    const result = await onGenerateHandoffLink({
      door,
      city,
      platform,
      contextHint: contextHint.trim() || undefined,
    });
    if (result) setGenerated(result);
  };

  return (
    <section aria-label="1-tap handoff link builder and demand scout" className="grid gap-4 lg:grid-cols-12">
      <div className="rounded-panel border border-border bg-card p-5 shadow-sm lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-foreground">1-Tap Handoff Link Builder</h2>
            <p className="text-xs text-muted-foreground">
              Generate zero-PII 4-door web join URLs and <span className="font-mono">sms:+18087881821</span> deep links via{" "}
              <span className="font-mono">meta-network</span>.
            </p>
          </div>
          <span className="rounded-full border border-ok/30 bg-ok-wash px-2.5 py-0.5 text-xs font-semibold text-ok">
            Zero PII · 0 Sends
          </span>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <label className="block text-xs font-medium text-muted-foreground">
            Door
            <select
              aria-label="Handoff door"
              value={door}
              onChange={(event) => setDoor(event.target.value as MetaDoor)}
              className="mt-1 block w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-xs text-foreground"
            >
              {DOOR_OPTIONS.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs font-medium text-muted-foreground">
            City
            <select
              aria-label="Handoff city"
              value={city}
              onChange={(event) => setCity(event.target.value as MetaCity)}
              className="mt-1 block w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-xs text-foreground"
            >
              {CITY_OPTIONS.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs font-medium text-muted-foreground">
            Platform
            <select
              aria-label="Handoff platform"
              value={platform}
              onChange={(event) => setPlatform(event.target.value)}
              className="mt-1 block w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-xs text-foreground"
            >
              {PLATFORM_OPTIONS.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className="min-w-48 flex-1 text-xs font-medium text-muted-foreground">
            Optional Zero-PII Context Tag
            <select
              aria-label="Handoff context tag"
              value={contextHint}
              onChange={(event) => setContextHint(event.target.value)}
              className="mt-1 block w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-xs text-foreground"
            >
              {CONTEXT_TAG_OPTIONS.map((option) => (
                <option key={option.id || "none"} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            disabled={busyKey !== null}
            onClick={() => void handleBuild()}
            className="rounded-md bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground shadow-sm hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {busyKey === "meta-handoff" ? "Generating..." : "Generate 1-Tap Link"}
          </button>
        </div>

        {preview ? (
          <div className="mt-4 space-y-2.5 rounded-lg border border-border bg-background p-3.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono font-semibold text-foreground">
                {preview.domain} · {preview.city.toUpperCase()} · {preview.platform}
              </span>
              <span className="font-mono text-muted-foreground" title={preview.linkDigest}>
                digest: {shortDigest(preview.linkDigest)}
              </span>
            </div>

            <div className="rounded-md border border-border bg-card p-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-muted-foreground">1-Tap Web URL</span>
                <button
                  type="button"
                  onClick={() => copyText(preview.webUrl, () => markCopied("web"))}
                  className="rounded border border-input bg-background px-2 py-0.5 text-xs font-medium text-foreground hover:bg-accent"
                >
                  {copiedField === "web" ? "Copied" : "Copy Web URL"}
                </button>
              </div>
              <div className="mt-1 break-all font-mono text-primary">{preview.webUrl}</div>
            </div>

            <div className="rounded-md border border-border bg-card p-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-muted-foreground">SMS Deep Link ({preview.smsNumber})</span>
                <button
                  type="button"
                  onClick={() => copyText(preview.smsUrl, () => markCopied("sms"))}
                  className="rounded border border-input bg-background px-2 py-0.5 text-xs font-medium text-foreground hover:bg-accent"
                >
                  {copiedField === "sms" ? "Copied" : "Copy SMS Link"}
                </button>
              </div>
              <div className="mt-1 break-all font-mono text-foreground">{preview.smsUrl}</div>
              <div className="mt-1.5 text-muted-foreground">Prefill: {preview.prefillText}</div>
            </div>
          </div>
        ) : (
          <div className="mt-4 rounded-lg border border-border bg-muted p-4 text-xs text-muted-foreground">
            Click <strong className="text-foreground">Generate 1-Tap Link</strong> to build a zero-PII UTM handoff link
            and <span className="font-mono">sms:+18087881821</span> deep link.
          </div>
        )}
      </div>

      <div className="rounded-panel border border-border bg-card p-5 shadow-sm lg:col-span-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-foreground">Demand Scout &amp; Supply Deficits</h2>
            <p className="text-xs text-muted-foreground">
              Cached k-anonymous cohorts (k&gt;=5) and single-player discovery plans.
            </p>
          </div>
          {supplyDeficits ? (
            <span className="rounded-full border border-ok/30 bg-ok-wash px-2 py-0.5 font-mono text-xs text-ok">
              k&gt;={supplyDeficits.kFloor}
            </span>
          ) : null}
        </div>

        <div className="mt-4 space-y-3 text-xs">
          {supplyDeficits && supplyDeficits.cohorts.length > 0 ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-muted-foreground">
                <span>Supply-Deficit Cohorts ({supplyDeficits.cohorts.length})</span>
                <span className="font-mono">{formatTimestamp(supplyDeficits.syncedAt)}</span>
              </div>
              {supplyDeficits.cohorts.slice(0, 4).map((cohort) => (
                <div
                  key={`${cohort.city}-${cohort.door}`}
                  className="rounded-lg border border-border bg-background p-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-foreground">
                      {cohort.city} · {cohort.siteDomain}
                    </span>
                    <span className={`rounded-full border px-2 py-0.5 font-medium ${priorityTone(cohort.priority)}`}>
                      {cohort.priority} ({cohort.deficitScore})
                    </span>
                  </div>
                  <div className="mt-1 font-mono text-muted-foreground">
                    {cohort.activeAdults} active · {cohort.waitingAdults} waiting · {cohort.openTicketCount} open
                  </div>
                  {cohort.topTags.length > 0 ? (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {cohort.topTags.slice(0, 4).map((tag) => (
                        <span key={tag} className="rounded bg-muted px-1.5 py-0.5 font-mono text-foreground">
                          {tag}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-lg border border-border bg-muted p-3 text-muted-foreground">
              No cached <span className="font-mono text-foreground">supply-deficits</span> snapshot synced yet.
            </div>
          )}

          {scoutRuns.length > 0 ? (
            <div className="space-y-2 border-t border-border pt-3">
              <div className="font-medium text-muted-foreground">Cached Meta Scout Runs ({scoutRuns.length})</div>
              {scoutRuns.slice(0, 3).map((run) => (
                <div key={run.id} className="rounded-lg border border-border bg-background p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-medium text-foreground">
                      {run.city.toUpperCase()} · {run.door} ({run.source})
                    </span>
                    <span className="font-mono text-muted-foreground">{run.taskCount} tasks</span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-muted-foreground">
                    <span>{run.tags.join(", ") || run.campaignId}</span>
                    <span className="font-mono">{shortDigest(run.planDigest)}</span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-lg border border-border bg-background p-3 text-muted-foreground">
              Single-player scouting ready: run <span className="font-mono text-foreground">meta-network scout-plan</span>{" "}
              to cache read-only local event &amp; community discovery tasks.
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
