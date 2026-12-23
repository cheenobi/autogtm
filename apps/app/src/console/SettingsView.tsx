import { Input } from "@autogtm/design-system";
import { useState } from "react";
import { type Desk } from "./desk.ts";
import { REVIEWERS, when } from "./settings.ts";
import { SettingsAgent } from "./SettingsAgent.tsx";
import { SettingsBackup } from "./SettingsBackup.tsx";
import { SettingsConnections } from "./SettingsConnections.tsx";
import { SettingsStops } from "./SettingsStops.tsx";
import { applyTheme, readTheme, type ThemeSetting } from "./theme.ts";
import { Button, Details, Fact, Facts, Page, Section } from "./ui.tsx";

const THEMES: ReadonlyArray<{ value: ThemeSetting; label: string }> = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

function You({ desk }: { desk: Desk }) {
  const [theme, setTheme] = useState(readTheme);
  const names = REVIEWERS.includes(desk.reviewer) ? REVIEWERS : [desk.reviewer, ...REVIEWERS];
  return (
    <Section title="You">
      <Facts>
        <Fact label="Approve as">
          <select
            aria-label="Approve as"
            value={desk.reviewer}
            onChange={(event) => desk.setReviewer(event.target.value)}
            className="min-h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground"
          >
            {names.map((name) => <option key={name}>{name}</option>)}
          </select>
        </Fact>
        <Fact label="Appearance">
          <span role="radiogroup" aria-label="Appearance" className="inline-flex rounded-md border border-input">
            {THEMES.map((option) => (
              <label key={option.value} className="relative flex min-h-10 cursor-pointer items-center rounded-md px-4 text-sm text-muted-foreground hover:text-foreground has-checked:bg-accent has-checked:font-medium has-checked:text-foreground has-focus-visible:outline-2 has-focus-visible:outline-ring">
                <Input
                  type="radio"
                  name="appearance"
                  checked={theme === option.value}
                  onChange={() => {
                    applyTheme(option.value);
                    setTheme(option.value);
                  }}
                  className="absolute inset-0 size-full cursor-pointer opacity-0"
                />
                {option.label}
              </label>
            ))}
          </span>
        </Fact>
      </Facts>
    </Section>
  );
}

function Project({ desk }: { desk: Desk }) {
  const { detail } = desk;
  return (
    <Details label="This project">
      <Facts>
        {detail.url ? (
          <Fact label="Link"><a href={detail.url} target="_blank" rel="noreferrer" className="text-primary underline underline-offset-4">{detail.url}</a></Fact>
        ) : null}
        {detail.description ? <Fact label="What it is">{detail.description}</Fact> : null}
        {detail.audience ? <Fact label="Audience">{detail.audience}</Fact> : null}
        {detail.goals.length ? <Fact label="Goals">{detail.goals.join("; ")}</Fact> : null}
        {detail.markets.length ? <Fact label="Markets">{detail.markets.join(", ")}</Fact> : null}
        {detail.exclusions.length ? (
          <Fact label="Do not claim">
            <ul className="space-y-1">{detail.exclusions.map((claim) => <li key={claim}>{claim}</li>)}</ul>
          </Fact>
        ) : null}
      </Facts>
    </Details>
  );
}

export function SettingsView({ desk }: { desk: Desk }) {
  const { bootstrap, detail } = desk;
  return (
    <Page title="Settings">
      <You desk={desk} />
      <SettingsConnections desk={desk} />
      <SettingsStops suppressions={bootstrap.suppressions} optOuts={detail.optOuts} />
      {desk.snapshot ? <SettingsAgent desk={desk} /> : null}
      {desk.snapshot ? <SettingsBackup desk={desk} /> : null}
      <Project desk={desk} />
      <footer className="flex flex-wrap items-center justify-between gap-4 text-sm text-muted-foreground">
        <p className="min-w-0 flex-1 basis-64 wrap-anywhere">Read from {bootstrap.dbPath}, {when(detail.asOf, true)}</p>
        <Button disabled={desk.busy !== null} onClick={() => void desk.refresh()}>Refresh</Button>
      </footer>
    </Page>
  );
}
