// spec/app/index.md, "Approval covers the text on the screen"
import { Input } from "@autogtm/design-system";
import { useState } from "react";
import type { PartProps } from "./Project.tsx";
import { toInbox, toProject } from "./route.ts";
import { when } from "./screen.ts";
import { button, Empty, Hold, Panel, primary, quiet } from "./ui.tsx";

const most = 50;

export function Email({ store, state, project, view, can }: PartProps) {
  const [left, setLeft] = useState<ReadonlySet<string>>(() => new Set());
  const { pass, wave, drafts } = view;
  const waiting = new Set(drafts.filter(row => row.state !== "sent").map(row => row.contactId));
  const ready = wave.filter(row => row.ready && !waiting.has(row.contactId));
  const chosen = ready.filter(row => !left.has(row.contactId)).slice(0, most);
  const heldRows = wave.filter(row => !row.ready);
  const preview = state.preview?.project === project ? state.preview : undefined;
  const names = new Map(view.people.map(row => [row.contactId, row.name]));
  const toApprove = drafts.filter(row => row.state === "to-approve" && row.contactId).length;
  const mail = [...view.instantly.filter(row => row.status !== "clear").map(row => row.accountId + ": " + (row.status === "failed" ? "could not be read" : String(row.pending) + " replies to review")),
    ...view.nativeMail.gmail.filter(row => row.status !== "clear").map(row => row.accountId + ": " + (row.status === "review" ? String(row.pending) + " replies to review" : "read this mailbox again"))];
  const toggle = (id: string) => {
    const next = new Set(left);
    if (!next.delete(id)) next.add(id);
    setLeft(next);
    if (preview) store.clearPreview();
  };
  return (
    <Panel title={pass.number === 2 ? "Email: one follow-up each" : "Email: first contact"}
      note={pass.number === 2 ? "Everyone has had a first email. One follow-up per person, then no more."
        : String(pass.remainingFirst) + (pass.remainingFirst === 1 ? " person" : " people") + " still to get a first email. Follow-ups open when the list is finished" +
          (pass.opensAt ? ", on " + when(pass.opensAt) : "") + "."}
      actions={toApprove ? <a className={button} href={toInbox(project, "approve")}>{toApprove} to approve</a> : null}>
      {mail.length ? <div className="space-y-1 px-4 pb-3 lg:px-6">{mail.map(text => <Hold key={text} reason={text} />)}</div> : null}
      {preview ? (
        <section aria-label="Exact emails" className="space-y-4 border-y border-border bg-background px-4 py-4 lg:px-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-semibold">{preview.emails.length ? "These exact emails will be drafted" : "Nobody can get an email now"}</h3>
              <p className={quiet}>Nothing is stored yet. Each one still needs your approval.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {preview.emails.length ? <button type="button" className={primary} aria-disabled={!!state.busy} onClick={() => void store.createDrafts()}
                data-story='spec/app/index.md, "Story: Approve messages and answer replies"' data-quint="approvalReady">
                {state.busy === "drafts" ? "Saving" : "Prepare " + String(preview.emails.length) + (preview.emails.length === 1 ? " draft" : " drafts")}</button> : null}
              <button type="button" className={button} onClick={store.clearPreview}>Close preview</button>
            </div>
          </div>
          {preview.held.map(row => <p key={row.contactId}><strong>{names.get(row.contactId) ?? row.contactId}</strong> is held. {row.reason}</p>)}
          {preview.emails.map(email => (
            <article key={email.contactId} aria-label={"Email to " + email.name} className="max-w-3xl rounded-lg border border-border bg-card p-4">
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                <dt className="text-muted-foreground">To</dt><dd className="wrap-anywhere">{email.name} · {email.to}</dd>
                <dt className="text-muted-foreground">From</dt><dd className="wrap-anywhere">{email.from}</dd>
                <dt className="text-muted-foreground">Subject</dt><dd className="font-medium">{email.subject}</dd>
              </dl>
              <p className="mt-3 whitespace-pre-wrap wrap-anywhere">{email.body}</p>
            </article>
          ))}
        </section>
      ) : null}
      {ready.length ? (
        <>
          <div className="flex flex-wrap items-center gap-3 px-4 py-3 lg:px-6">
            {can(false) ? <button type="button" className={preview ? button : primary} aria-disabled={!chosen.length || !!state.busy} onClick={() => {
              if (chosen.length) void store.preview(project, chosen.map(row => row.contactId));
            }} data-story='spec/app/index.md, "Story: Approve messages and answer replies"' data-quint="approvalReady">
              {state.busy === "preview" ? "Preparing" : "Preview " + String(chosen.length) + (chosen.length === 1 ? " email" : " emails")}</button> : null}
            <span className={quiet}>{ready.length > most ? "Up to 50 at a time, best match first." : "Best match first."}</span>
          </div>
          <ul className="divide-y divide-border border-y border-border">
            {ready.map(row => (
              <li key={row.contactId}>
                <label className="flex min-h-11 items-start gap-3 px-4 py-2.5 lg:px-6">
                  <Input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-primary" checked={!left.has(row.contactId)} onChange={() => toggle(row.contactId)} />
                  <span className="min-w-0">
                    <span className="font-medium">{row.name}</span> <span className="text-muted-foreground">· {row.domain} · {row.authority} · score {row.score}</span>
                    <span className={quiet + " block"}>{row.pass === 2 ? "Follow-up" : row.opener ? "Opens with: " + row.opener : "No opening sentence yet. You can add one in People."}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </>
      ) : <Empty title="Nobody is ready for an email"><p>{view.next} <a className="underline" href={toProject(project, "people")}>See people</a></p></Empty>}
      {heldRows.length ? (
        <details className="border-b border-border px-4 py-3 lg:px-6">
          <summary className="cursor-pointer font-medium">{heldRows.length} held</summary>
          <ul className="mt-2 space-y-2">
            {heldRows.map(row => <li key={row.contactId}><span className="font-medium">{row.name}</span> <span className="text-muted-foreground">· {row.domain}</span><Hold reason={row.reason} /></li>)}
          </ul>
        </details>
      ) : null}
    </Panel>
  );
}
