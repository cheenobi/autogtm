import { Input, Textarea } from "@autogtm/design-system";
import { useState } from "react";
import { type Desk, type Ledger } from "./desk.ts";
import { download, readSnapshot } from "./settings.ts";
import { Button, CopyButton, Details, Section } from "./ui.tsx";

function SnapshotFile({ onRead }: { onRead: (text: string) => void }) {
  return (
    <Input
      type="file"
      accept=".json,application/json"
      aria-label="Choose a snapshot"
      onChange={(event) => void event.target.files?.[0]?.text().then(onRead)}
      className="block field-sizing-content max-w-full text-sm text-muted-foreground file:mr-4 file:min-h-10 file:rounded-md file:border file:border-input file:bg-card file:px-4 file:font-medium file:text-foreground"
    />
  );
}

async function importInto({ client, run, refresh, say }: Ledger, text: string): Promise<boolean> {
  const result = await run("import", async () => client.importSharedState?.(readSnapshot(text)));
  if (!result) return false;
  const summary = result.projectsCreated === 0
    ? "The snapshot matches this ledger. No projects changed."
    : `Created ${result.projectsCreated} ${result.projectsCreated === 1 ? "project" : "projects"} from the snapshot.`;
  if (await refresh()) say({ tone: "ok", text: summary });
  else say({ tone: "error", text: `${summary} Reload the console to refresh the ledger.` });
  return true;
}

export function RestoreBackup({ ledger }: { ledger: Ledger }) {
  const [snapshot, setSnapshot] = useState("");
  return (
    <div className="flex max-w-full flex-col items-center gap-6 pt-6">
      <SnapshotFile onRead={setSnapshot} />
      <Button kind="primary" disabled={ledger.busy !== null || !snapshot.trim()} onClick={() => void importInto(ledger, snapshot)}>
        {ledger.busy === "import" ? "Restoring" : "Restore a backup"}
      </Button>
    </div>
  );
}

function Compare({ desk }: { desk: Desk }) {
  const [snapshot, setSnapshot] = useState("");
  const compare = async () => {
    if (await importInto(desk, snapshot)) setSnapshot("");
  };
  return (
    <div className="space-y-4">
      <SnapshotFile onRead={setSnapshot} />
      <Textarea
        aria-label="Shared state JSON payload"
        placeholder="Or paste it here"
        rows={4}
        value={snapshot}
        onChange={(event) => setSnapshot(event.target.value)}
        className="block w-full rounded-md border border-input bg-background p-3 font-mono text-sm text-foreground placeholder:font-sans placeholder:text-muted-foreground"
      />
      <Button disabled={desk.busy !== null || !snapshot.trim()} onClick={() => void compare()}>
        {desk.busy === "import" ? "Comparing" : "Compare"}
      </Button>
    </div>
  );
}

export function SettingsBackup({ desk }: { desk: Desk }) {
  const [exported, setExported] = useState<string | null>(null);
  const { client, busy } = desk;
  const exportAll = async () => {
    const state = await desk.run("export", async () => client.exportSharedState?.());
    if (state) setExported(JSON.stringify(state, null, 2));
  };
  return (
    <Section title="Backup">
      {client.exportSharedState ? (
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <p>Contains contacts from every project.</p>
          <div className="flex flex-wrap gap-2">
            {exported === null ? (
              <Button disabled={busy !== null} onClick={() => void exportAll()}>{busy === "export" ? "Exporting" : "Export all projects"}</Button>
            ) : (
              <>
                <CopyButton value={exported} label="Copy export" />
                <Button kind="primary" onClick={() => download(exported)}>Download export</Button>
              </>
            )}
          </div>
        </div>
      ) : null}
      {client.importSharedState ? <Details label="Compare a snapshot"><Compare desk={desk} /></Details> : null}
    </Section>
  );
}
