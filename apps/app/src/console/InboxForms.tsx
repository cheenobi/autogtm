import { type SyntheticEvent, type ReactNode, useRef, useState } from "react";
import { type Desk } from "./desk.ts";
import { channelWord, dayOf, freeContacts, planFollowup, socialAccounts } from "./inbox-items.ts";
import { Area, Choice, Field } from "./PeopleForm.tsx";
import { type ProspectFollowup, type ProspectSocialItem } from "./types.ts";
import { Button } from "./ui.tsx";

type Read = (field: string) => string;

function focusFirst(form: HTMLFormElement | null): void {
  form?.querySelector<HTMLElement>("input, select, textarea")?.focus();
}

function Sheet({ title, desk, onSave, onClose, children, actions }: {
  title: string;
  desk: Desk;
  onSave: (read: Read) => Promise<boolean>;
  onClose: () => void;
  children: ReactNode;
  actions: (locked: boolean, cancel: () => void) => ReactNode;
}) {
  const cancelledRef = useRef(false);
  const locked = desk.busy !== null || desk.hold !== null;
  const close = () => {
    desk.unsaved.clear();
    desk.clearProspectError();
    onClose();
  };
  const cancel = () => {
    cancelledRef.current = true;
    close();
  };
  const submit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    void onSave((field) => {
      const value = values.get(field);
      return typeof value === "string" ? value.replace(/\s+/gu, " ").trim() : "";
    }).then((saved) => saved && !cancelledRef.current ? close() : undefined);
  };
  return (
    <form ref={focusFirst} aria-label={title} autoComplete="off" onInput={desk.unsaved.mark} onSubmit={submit} className="max-w-xl space-y-6">
      <h2 className="text-xl font-semibold lg:text-2xl">{title}</h2>
      <fieldset disabled={locked} className="min-w-0 space-y-6">{children}</fieldset>
      <div className="flex flex-wrap gap-2 pt-2">{actions(locked, cancel)}</div>
    </form>
  );
}

export function FollowupForm({ desk, followup, contactId, next, onClose }: {
  desk: Desk;
  followup: ProspectFollowup | null;
  contactId: string | null;
  next: string;
  onClose: () => void;
}) {
  const view = desk.prospects?.view;
  if (!view) return null;
  const title = !followup ? "New follow-up" : followup.status === "done" ? "Reopen follow-up" : "Edit follow-up";
  const save = (read: Read) => planFollowup(desk,
    { contactId: contactId ?? read("contactId"), owner: read("owner"), due: read("due"), next: read("next") });
  return (
    <Sheet title={title} desk={desk} onSave={save} onClose={onClose} actions={(locked, cancel) => (
      <>
        <Button type="submit" kind="primary" disabled={locked}
          data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectDecision">Save follow-up</Button>
        <Button kind="quiet" onClick={cancel}
          data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectDecision">Cancel</Button>
      </>
    )}>
      {contactId ? null : (
        <Choice label="Contact" name="contactId" defaultValue=""
          items={freeContacts(view).map((person) => ({ id: person.contactId, name: `${person.name}, ${person.company}` }))} />
      )}
      <Field label="Next action" name="next" defaultValue={followup?.next ?? next} />
      <div className="grid gap-6 sm:grid-cols-2">
        <Field label="Due date" name="due" type="date" defaultValue={followup?.status === "open" ? followup.due : dayOf(view.asOf, 1)} />
        <Field label="Owner" name="owner" defaultValue={followup?.owner ?? desk.reviewer} />
      </div>
    </Sheet>
  );
}

type Kind = ProspectSocialItem["kind"];
const KINDS: Readonly<Record<Kind, string>> = { follow: "Follow", like: "Like", comment: "Comment", connect: "Connect" };

export function SuggestionForm({ desk, item, onClose }: { desk: Desk; item: ProspectSocialItem | null; onClose: () => void }) {
  const accounts = socialAccounts(desk.detail);
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [kind, setKind] = useState<Kind>(item?.kind ?? "follow");
  const view = desk.prospects?.view;
  if (!view) return null;
  const channel = accounts.find((account) => account.id === accountId)?.channel;
  const kinds: Kind[] = channel === "linkedin" || channel === "facebook" ? ["follow", "like", "comment", "connect"] : ["follow", "like", "comment"];
  const campaigns = [...new Map(desk.detail.audiences.filter((row) => channel && row.channels.includes(channel))
    .map(({ campaign, audience }) => [campaign, { id: campaign, name: audience }])).values()];
  const save = (read: Read) => {
    const copy = {
      reason: read("reason"), observedAt: Date.parse(`${read("observedAt")}Z`), ...(kind === "comment" ? { body: read("body") } : {}),
    };
    return desk.suggest(item ? { op: "edit", key: item.key, digest: item.digest, ...copy } : {
      op: "propose", accountId, kind, contactId: read("contactId"), campaign: read("campaign"), ...copy,
      ...(kind === "comment" || kind === "like" ? { post: read("post") } : {}),
    });
  };
  return (
    <Sheet title={item ? "Edit suggestion" : "New suggestion"} desk={desk} onSave={save} onClose={onClose} actions={(locked, cancel) => (
      <>
        <Button type="submit" kind="primary" disabled={locked} data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectSocialReady">
          {item ? "Save changes" : "Save suggestion"}
        </Button>
        <Button kind="quiet" onClick={cancel}
          data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectSocialReady">Cancel</Button>
      </>
    )}>
      {item ? null : (
        <>
          <Choice label="Contact" name="contactId" defaultValue=""
            data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectSocialReady"
            items={view.people.map((person) => ({ id: person.contactId, name: `${person.name}, ${person.company}` }))} />
          <div className="grid gap-6 sm:grid-cols-2">
            <Choice label="Social account" value={accountId}
              data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectSocialReady"
              onChange={(event) => {
                setAccountId(event.target.value);
                setKind("follow");
              }}
              items={accounts.map(({ id, channel: network, sender }) => ({ id, name: `${sender}, ${channelWord(network)}` }))} />
            <Choice label="Interaction" value={kind}
              data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectSocialReady"
              onChange={(event) => setKind(kinds.find((name) => name === event.target.value) ?? "follow")}
              items={kinds.map((id) => ({ id, name: KINDS[id] }))} />
          </div>
          {kind === "comment" || kind === "like" ? (
            <Field label="Post URL without tracking parameters" type="url" name="post"
              data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectSocialReady" />
          ) : null}
        </>
      )}
      {kind === "comment" ? (
        <Area label="Suggested comment, no links" name="body" maxLength={280} defaultValue={item?.body}
          data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectSocialReady" />
      ) : null}
      <Field label="Reason for this interaction" name="reason" defaultValue={item?.reason}
        data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectSocialReady" />
      <div className="grid gap-6 sm:grid-cols-2">
        <Field label="Observed in the last 24 hours (UTC)" type="datetime-local" step="0.001" name="observedAt"
          defaultValue={item ? new Date(item.observedAt).toISOString().slice(0, -1) : ""} max={new Date(view.asOf).toISOString().slice(0, -1)}
          data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectSocialReady" />
        {item ? null : campaigns.length ? (
          <Choice key={channel} label="Campaign" name="campaign" defaultValue={campaigns.length > 1 ? "" : campaigns[0]?.id} items={campaigns}
            data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectSocialReady" />
        ) : (
          <Field label="Campaign ID" name="campaign" maxLength={100}
            data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectSocialReady" />
        )}
      </div>
    </Sheet>
  );
}
