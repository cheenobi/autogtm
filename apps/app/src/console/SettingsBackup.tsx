import { Input, Textarea } from "@autogtm/design-system";
import { useState } from "react";
import { type Desk } from "./desk.ts";
import { download } from "./settings.ts";
import { Button, CopyButton, Details, Section } from "./ui.tsx";

function readSnapshot(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch (cause) {
    throw new Error("That is not a snapshot.", { cause });
  }
}

export function SettingsBackup({ desk }: { desk: Desk }) {
  const [exported, setExported] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState("");
  const { client, busy } = desk;

  const exportAll = async () => {
    const state = await desk.run("export", async () => client.exportSharedState?.());
    if (state) setExported(JSON.stringify(state, null, 2));
  };
  const compare = async () => {
    const result = await desk.run("import", async () => {
      return client.importSharedState?.(readSnapshot(snapshot));
    });
    if (!result) return;
    setSnapshot("");
    const summary = result.projectsCreated === 0
      ? "The snapshot matches this ledger. No projects changed."
      : `Created ${result.projectsCreated} ${result.projectsCreated === 1 ? "project" : "projects"} from the snapshot.`;
    if (await desk.refresh()) desk.say({ tone: "ok", text: summary });
    else desk.say({ tone: "error", text: `${summary} Reload the console to refresh the ledger.` });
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
      {client.importSharedState ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <Input
              type="file"
              accept=".json,application/json"
              aria-label="Choose a snapshot"
              onChange={(event) => void event.target.files?.[0]?.text().then(setSnapshot)}
              className="min-w-0 flex-1 basis-64 text-sm text-muted-foreground file:mr-4 file:min-h-10 file:rounded-md file:border file:border-input file:bg-card file:px-4 file:font-medium file:text-foreground"
            />
            <Button disabled={busy !== null || !snapshot.trim()} onClick={() => void compare()}>
              {busy === "import" ? "Comparing" : "Compare a snapshot"}
            </Button>
          </div>
          <Details label="Paste instead">
            <Textarea
              aria-label="Shared state JSON payload"
              rows={4}
              value={snapshot}
              onChange={(event) => setSnapshot(event.target.value)}
              className="block w-full rounded-md border border-input bg-background p-3 font-mono text-sm text-foreground"
            />
          </Details>
        </div>
      ) : null}
    </Section>
  );
}
