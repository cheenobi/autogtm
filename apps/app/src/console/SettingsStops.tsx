import { useState } from "react";
import { when } from "./format.ts";
import { stopRows } from "./settings.ts";
import { type ProductDetail } from "./types.ts";
import { Button, Fact, Facts, Row, Section } from "./ui.tsx";

const FIRST = 8;

export function SettingsStops({ suppressions, optOuts }: Pick<ProductDetail, "suppressions" | "optOuts">) {
  const [all, setAll] = useState(false);
  const rows = stopRows(suppressions, optOuts);
  return (
    <Section title="Do not contact">
      {rows.length ? (
        <ul aria-label="Do not contact">
          {(all ? rows : rows.slice(0, FIRST)).map((row) => (
            <Row key={row.id} title={when(row.at)} note={row.reason} aside={<span className="hidden text-muted-foreground sm:inline">{row.scope}</span>}>
              <Facts>
                <Fact label="Applies to">{row.scope}</Fact>
                <Fact label="Record" copy={row.fact}><code className="font-mono text-sm">{row.fact}</code></Fact>
              </Facts>
            </Row>
          ))}
        </ul>
      ) : <p className="text-muted-foreground">Nobody has asked to stop.</p>}
      {rows.length > FIRST && !all ? <Button kind="quiet" onClick={() => setAll(true)}>Show all</Button> : null}
    </Section>
  );
}
