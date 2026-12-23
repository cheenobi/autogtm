import { type Desk } from "./desk.ts";
import { CONNECTION_WORDS, connectionState, providerName, sortConnections } from "./settings.ts";
import { type ProviderConnection, type ProviderSetting } from "./types.ts";
import { Button, Details, Row, Section, Status } from "./ui.tsx";

function State({ state }: { state: ProviderSetting["state"] }) {
  const { tone, word } = CONNECTION_WORDS[state];
  return <Status tone={tone}>{word}</Status>;
}

function Providers({ label, providers }: { label: string; providers: readonly ProviderConnection[] }) {
  return (
    <ul aria-label={label}>
      {providers.map((entry) => (
        <Row key={entry.provider} title={providerName(entry.provider)} aside={<State state={connectionState(entry)} />}>
          <ul className="space-y-6">
            {entry.checks.map((check) => (
              <li key={check.use} className="space-y-2">
                <p className="font-medium">{check.use}</p>
                <ul className="space-y-1 text-sm">
                  {check.settings.map((setting) => (
                    <li key={setting.key} className="flex flex-wrap items-baseline justify-between gap-x-6">
                      <code className="font-mono wrap-anywhere">{setting.key}</code>
                      <span className="text-muted-foreground">{CONNECTION_WORDS[setting.state].word}</span>
                    </li>
                  ))}
                </ul>
                <p className="max-w-prose text-sm text-muted-foreground">{check.review}</p>
              </li>
            ))}
          </ul>
        </Row>
      ))}
    </ul>
  );
}

export function SettingsConnections({ desk }: { desk: Desk }) {
  const { used, unused } = sortConnections(desk.bootstrap.connections.providers, desk.detail.channels);
  return (
    <Section
      title="Connections"
      actions={<Button disabled={desk.busy !== null} onClick={() => void desk.recheck()}>{desk.busy === "connections" ? "Checking" : "Check again"}</Button>}
    >
      {used.length ? <Providers label="Used by this project" providers={used} /> : null}
      {unused.length ? <Details label="Not used by this project"><Providers label="Not used by this project" providers={unused} /></Details> : null}
    </Section>
  );
}
