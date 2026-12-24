import { useState } from "react";
import { type Desk } from "./desk.ts";
import { when } from "./format.ts";
import { agentCommand } from "./settings.ts";
import { type SyncedFounderMeeting } from "./types.ts";
import { Button, CopyButton, Section } from "./ui.tsx";

function CallNotes({ desk }: { desk: Desk }) {
  const [meetings, setMeetings] = useState<SyncedFounderMeeting[] | null>(null);
  const load = async () => {
    const found = await desk.run("meetings", async () => desk.client.loadMeetings?.());
    if (found) setMeetings(found.meetings);
  };
  return (
    <Section
      title="Call notes"
      actions={meetings ? null : (
        <Button disabled={desk.busy !== null} onClick={() => void load()}>
          {desk.busy === "meetings" ? "Loading" : "Load"}<span className="sr-only"> call notes</span>
        </Button>
      )}
    >
      {meetings?.length === 0 ? <p className="text-muted-foreground">No call notes on this Mac.</p> : null}
      {meetings?.length ? (
        <ul aria-label="Call notes" className="space-y-8">
          {meetings.map((meeting) => (
            <li key={meeting.slug} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
              <div className="min-w-0 flex-1 basis-64 space-y-1">
                <h3 className="font-medium">{meeting.title}</h3>
                {meeting.started ? <p className="text-sm text-muted-foreground">{when(meeting.started)}</p> : null}
                <p className="line-clamp-3 max-w-prose">{meeting.summary}</p>
              </div>
              <CopyButton value={meeting.copyPrompt} label="Copy for agent" />
            </li>
          ))}
        </ul>
      ) : null}
    </Section>
  );
}

export function SettingsAgent({ desk }: { desk: Desk }) {
  const { prompts } = desk;
  const [chosen, setChosen] = useState(prompts[0]?.id ?? "");
  const command = agentCommand(desk.bootstrap.dbPath);
  const prompt = prompts.find((entry) => entry.id === chosen)?.prompt.replaceAll("{{project}}", desk.detail.productId);
  return (
    <>
      <Section title="Connect an agent">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <p>Add this command to your agent.<code className="sr-only"> {command}</code></p>
          <CopyButton value={command} label="Copy command" />
        </div>
        {prompt ? <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <select
            aria-label="Agent"
            value={chosen}
            onChange={(event) => setChosen(event.target.value)}
            className="min-h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground"
          >
            {prompts.map((entry) => <option key={entry.id} value={entry.id}>{entry.client}</option>)}
          </select>
          <CopyButton value={prompt} label="Copy prompt" />
        </div> : null}
      </Section>
      {desk.client.loadMeetings ? <CallNotes desk={desk} /> : null}
    </>
  );
}
