import { type Desk } from "./desk.ts";
import { CONNECTION_WORDS, connectionState, providerName, usedConnections } from "./settings.ts";
import { type ProviderSetting } from "./types.ts";
import { Button, Details, Row, Status } from "./ui.tsx";

function State({ state }: { state: ProviderSetting["state"] }) {
  const { tone, word } = CONNECTION_WORDS[state];
  return <Status tone={tone}>{word}</Status>;
}

export function SettingsConnections({ desk }: { desk: Desk }) {
  const used = usedConnections(desk.bootstrap.connections.providers, desk.detail.channels);
  if (used.length === 0) return null;
  const malformed = used.some((entry) => connectionState(entry) === "check-setting");
  return (
    <Details label={<span className="flex items-center gap-4">API keys{malformed ? <State state="check-setting" /> : null}</span>}>
      <div className="space-y-4">
        <ul aria-label="API keys">
          {used.map((entry) => (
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
        <Button disabled={desk.busy !== null} onClick={() => void desk.recheck()}>{desk.busy === "connections" ? "Checking" : "Check again"}</Button>
      </div>
    </Details>
  );
}
