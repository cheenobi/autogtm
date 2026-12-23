import { useState } from "react";
import { type Desk } from "./desk.ts";
import { formatTimestamp } from "./format.ts";
import { BarRow } from "./ResultsCharts.tsx";
import { CITIES, count, demandOf, DOORS, PLATFORMS, sentence, TAGS } from "./results-helpers.ts";
import {
  type MetaCity,
  type MetaCuaSnapshot,
  type MetaDoor,
  type MetaHandoffLinkPreview,
  type MetaScoutRunSummary,
} from "./types.ts";
import { Button, CopyButton, Details, Section } from "./ui.tsx";

function Choice<T extends string>({ label, value, options, disabled, onChange }: {
  label: string;
  value: T;
  options: Readonly<Record<string, string>>;
  disabled: boolean;
  onChange: (value: T) => void;
}) {
  return (
    <label className="block min-w-0 space-y-2 text-sm">
      <span className="block">{label}</span>
      <select
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value as T)}
        className="block min-h-10 w-full rounded-md border border-input bg-background px-3 text-foreground"
      >
        {Object.entries(options).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>
    </label>
  );
}

function LinkRow({ label, text, value, copy }: { label: string; text: string; value: string; copy: string }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div className="min-w-0 text-sm">
        <p className="font-medium">{label}</p>
        <p className="text-muted-foreground wrap-anywhere">{text}</p>
      </div>
      <span className="shrink-0"><CopyButton value={value} label={copy} /></span>
    </div>
  );
}

function JoinLink({ desk, start }: { desk: Desk; start: MetaHandoffLinkPreview | null }) {
  const [door, setDoor] = useState<MetaDoor>(start?.door ?? "ntwrk");
  const [city, setCity] = useState<MetaCity>(start?.city ?? "nyc");
  const [platform, setPlatform] = useState(start?.platform ?? "x");
  const [tag, setTag] = useState("");
  const [link, setLink] = useState<MetaHandoffLinkPreview | null>(null);
  const busy = desk.busy !== null;
  const make = async () => {
    const { productId } = desk.detail;
    const made = await desk.run("join-link", async () => {
      const result = await desk.client.generateMetaHandoffLink(productId, { door, city, platform, contextHint: tag || undefined });
      if (result.productId !== productId) throw new Error("The ledger changed. Refresh before continuing.");
      return result.link;
    });
    setLink(made);
  };
  const change = <T,>(set: (value: T) => void) => (value: T) => {
    setLink(null);
    set(value);
  };
  return (
    <Section title="Make a join link">
      <div className="grid grid-cols-2 gap-4">
        <Choice label="Door" value={door} options={DOORS} disabled={busy} onChange={change(setDoor)} />
        <Choice label="City" value={city} options={CITIES} disabled={busy} onChange={change(setCity)} />
        <Choice label="Platform" value={platform} options={PLATFORMS} disabled={busy} onChange={change(setPlatform)} />
        <Choice label="Tag (optional)" value={tag} options={TAGS} disabled={busy} onChange={change(setTag)} />
      </div>
      <Button disabled={busy} onClick={() => void make()}>Make link</Button>
      <div aria-live="polite">
        {link ? (
          <div className="divide-y divide-border">
            <LinkRow label="Web link" text={`${link.domain}/join`} value={link.webUrl} copy="Copy web link" />
            <LinkRow label="Text message link" text={link.prefillText} value={link.smsUrl} copy="Copy text link" />
          </div>
        ) : null}
      </div>
    </Section>
  );
}

function ScoutRuns({ runs }: { runs: readonly MetaScoutRunSummary[] }) {
  return (
    <Details label="Demand searches">
      <ul className="space-y-3 text-sm">
        {runs.map((run) => (
          <li key={run.id}>
            <span className="font-medium">{CITIES[run.city] ?? run.city}, {DOORS[run.door] ?? run.door}</span>
            <span className="block text-muted-foreground">
              {[formatTimestamp(run.createdAt), ...run.tags.map(sentence)].join(", ")}
            </span>
          </li>
        ))}
      </ul>
    </Details>
  );
}

// spec/engine/index.md, "Story: Measure acquisition"
export function ResultsDemand({ desk, meta }: { desk: Desk; meta: MetaCuaSnapshot }) {
  const cohorts = demandOf(meta.supplyDeficits);
  const most = Math.max(1, ...cohorts.flatMap(({ waitingAdults, activeAdults }) => [waitingAdults, activeAdults]));
  const waiting = cohorts.length > 0 || meta.scoutRuns.length > 0;
  return (
    <div className={waiting ? "grid gap-14 lg:grid-cols-2" : "max-w-md"}>
      {waiting ? (
        <div className="space-y-6">
          {cohorts.length > 0 ? (
            <Section
              title="Where demand is waiting"
              data-story='spec/engine/index.md, "Story: Measure acquisition"'
              data-quint="supplyDemandCellReportable"
            >
              <ul className="space-y-6">
                {cohorts.map((cohort) => (
                  <li key={`${cohort.city}:${cohort.door}`} className="space-y-3">
                    <p className="font-medium">{CITIES[cohort.city] ?? cohort.city}, {DOORS[cohort.door] ?? cohort.door}</p>
                    <BarRow layout="inline" label="Waiting" value={count(cohort.waitingAdults)} length={cohort.waitingAdults / most} />
                    <BarRow layout="inline" label="Active" value={count(cohort.activeAdults)} length={cohort.activeAdults / most} tone="muted" />
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}
          {meta.scoutRuns.length > 0 ? <ScoutRuns runs={meta.scoutRuns} /> : null}
        </div>
      ) : null}
      <JoinLink desk={desk} start={meta.defaultHandoffPreview} />
    </div>
  );
}
