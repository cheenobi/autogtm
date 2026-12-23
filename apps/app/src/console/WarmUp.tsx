// spec/engine/index.md, "Keep paid discovery and social review separate from delivery"
import { Input } from "@autogtm/design-system";
import { useState } from "react";
import type { PartProps } from "./Project.tsx";
import { toSetup } from "./route.ts";
import type { ProspectSocialInput, ProspectSocialItem } from "./types.ts";
import { type Binding, useReturnFocus, when } from "./screen.ts";
import { button, Choice, Editor, Empty, Field, Hold, Panel, primary, quiet } from "./ui.tsx";

type Kind = ProspectSocialItem["kind"];
const social: Binding = { "data-story": 'spec/engine/index.md, "Story: Run a local prospecting pipeline"', "data-quint": "prospectSocialReady" };
const channels = new Set(["linkedin", "facebook", "x", "instagram", "tiktok"]);

export function WarmUp({ store, state, project, view, can }: PartProps) {
  const [editing, setEditing] = useState("");
  const [accountId, setAccountId] = useState("");
  const [kind, setKind] = useState<Kind>("follow");
  const focus = useReturnFocus();
  const items = state.social[project];
  const desk = state.desks[project];
  const reviewer = state.list?.operator ?? "";
  const accounts = desk?.accounts.filter(row => channels.has(row.channel) && !row.suspended && !row.takeover && row.dailyCap > 0 && row.warmupDay > 0) ?? [];
  const account = accounts.find(row => row.id === accountId) ?? accounts[0];
  const kinds: Kind[] = ["follow", "like", "comment", ...account?.channel === "linkedin" || account?.channel === "facebook" ? ["connect" as const] : []];
  const names = new Map(view.people.map(row => [row.contactId, row.name]));
  const close = () => setEditing("");
  const open = (key: string) => { focus.returnTo(key); setEditing(key); };
  const change = (input: ProspectSocialInput) => void store.changeSocial(project, input).then(done => { if (done) close(); });
  const busy = state.busy === "social";
  const editor = (item?: ProspectSocialItem) => (
    <Editor binding={social} title={item ? "Edit this touch" : "Suggest a touch"} submit="Save suggestion" busy={busy} error={state.problem} onClose={close}
      note="Every change needs a fresh review." onSave={read => {
        const now = item?.kind ?? kind;
        const copy = { reason: read("reason"), observedAt: Date.parse(read("observedAt") + "Z"), ...(now === "comment" ? { body: read("body") } : {}) };
        if (item) change({ op: "edit", key: item.key, digest: item.digest, ...copy });
        else if (account) change({
          op: "propose", accountId: account.id, kind, contactId: read("contactId"), campaign: read("campaign"), ...copy,
          ...(kind === "comment" || kind === "like" ? { post: read("post") } : {}),
        });
      }}>
      {item ? null : <>
        <Choice binding={social} first label="Person" name="contactId" options={view.people.filter(row => row.stage !== "Do not contact").map(row => [row.contactId, row.name + " · " + row.company])} />
        <Choice binding={social} label="Your account" value={account?.id ?? ""} onChange={id => { setAccountId(id); setKind("follow"); }}
          options={accounts.map(row => [row.id, row.channel + " · " + row.sender])} />
        <Choice binding={social} label="Touch" value={kind} onChange={value => setKind(kinds.find(one => one === value) ?? "follow")} options={kinds.map(one => [one, one])} />
        <Choice binding={social} label="Campaign" name="campaign" value={view.segments.find(row => row.active)?.id} options={view.segments.map(row => [row.id, row.name])} />
        {kind === "comment" || kind === "like" ? <Field binding={social} label="Link to the post" name="post" type="url" wide /> : null}
      </>}
      <Field binding={social} first={!!item} label="Reason" name="reason" value={item?.reason} />
      <label className="block text-xs font-medium">Seen in the last 24 hours, UTC
        <Input {...social} type="datetime-local" step="60" required name="observedAt" className="mt-1 block min-h-9 w-full rounded-md border border-input bg-card px-2.5 py-1.5 text-sm"
          defaultValue={new Date(item?.observedAt ?? view.asOf).toISOString().slice(0, 16)} max={new Date(view.asOf).toISOString().slice(0, 16)} />
      </label>
      {(item?.kind ?? kind) === "comment" ? <Field binding={social} label="Comment, up to 280 characters, no links" name="body" value={item?.body} long={280} /> : null}
    </Editor>
  );
  return (
    <Panel title="Warm up" note="Optional. One light touch per person per day. It never holds an email. You do the click yourself."
      actions={can(false) && accounts.length && view.people.length && editing !== "new" ? (
        <button type="button" className={button} ref={focus.opener("new")} onClick={() => open("new")}
          data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectSocialReady">Suggest a touch</button>
      ) : null}>
      {editing === "new" ? editor() : null}
      {desk && !accounts.length ? <p className="px-4 pb-3 lg:px-6">No social account is ready. <a className="underline" href={toSetup(project)}>Add one in Setup</a></p> : null}
      {items && !items.length && !editing ? <Empty title="No touches suggested"><p>Follow, like or comment before you email. Skip this step if you do not need it.</p></Empty> : null}
      {items ? (
        <ul className="divide-y divide-border border-y border-border">
          {items.map(item => {
            const { key, digest, profile, target } = item;
            const name = names.get(item.contactId) ?? item.contactId;
            const waits = item.status === "proposed" || item.status === "reviewed";
            return (
              <li key={key}>
                {editing === key ? editor(item) : (
                  <article aria-label={item.kind + " for " + name} className="grid gap-2 px-4 py-3 lg:grid-cols-12 lg:px-6">
                    <div className="min-w-0 space-y-1 lg:col-span-7">
                      <h3 className="font-medium">{name} · {item.kind} on {item.channel}</h3>
                      <p className={quiet + " wrap-anywhere"}>From {profile} to {target} · seen {when(item.observedAt)}</p>
                      {item.post ? <p className="text-xs wrap-anywhere">{item.post}</p> : null}
                      <p>{item.reason}</p>
                      {item.body ? <p className="rounded-md bg-background p-3 whitespace-pre-wrap wrap-anywhere">{item.body}</p> : null}
                      {item.holdReason ? <Hold reason={item.holdReason} /> : null}
                      <p className={quiet}>{item.status}{item.reviewer ? " by " + item.reviewer : ""}</p>
                    </div>
                    {waits && can(false) ? (
                      <div className="flex flex-wrap content-start gap-1.5 lg:col-span-5 lg:justify-end">
                        <button type="button" className={button} ref={focus.opener(key)} onClick={() => open(key)}
                          data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectSocialReady">Edit</button>
                        {reviewer ? <button type="button" className={button} onClick={() => change({ op: "skip", key, digest, reviewer })}
                          data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectSocialReady">Skip</button> : null}
                        {reviewer && item.status === "proposed" && !item.held ? <button type="button" className={primary}
                          onClick={() => change({ op: "review", key, digest, profile, target, reviewer, sourceCurrent: true })}
                          data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectSocialReady">I checked the page and the person</button> : null}
                        {reviewer ? null : <a className="underline" href={toSetup()}>Add your name to review</a>}
                      </div>
                    ) : null}
                  </article>
                )}
              </li>
            );
          })}
        </ul>
      ) : state.loading ? <p role="status" className="px-4 py-8 text-muted-foreground lg:px-6">Reading suggestions</p> : null}
    </Panel>
  );
}
