// spec/engine/index.md, "Story: Run a local prospecting pipeline"
import { Input } from "@autogtm/design-system";
import { useState } from "react";
import { formatTimestamp } from "./format.ts";
import type { AccountSummary, ConsoleClient, ProductDetail, ProspectingView, ProspectSocialInput, ProspectSocialItem } from "./types.ts";

type Change = (input: ProspectSocialInput) => void;
type Kind = ProspectSocialItem["kind"];
const field = "mt-1 block w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-sm text-foreground";
const button = "rounded-md border border-border bg-background px-3 py-2 text-xs font-medium hover:bg-accent disabled:opacity-45";
const primary = "rounded-md bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-45";

function SuggestionForm({ item, accounts, view, change, cancel }: {
  item?: ProspectSocialItem;
  accounts: AccountSummary[];
  view: ProspectingView;
  change: Change;
  cancel: () => void;
}) {
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [kind, setKind] = useState<Kind>(item?.kind ?? "follow");
  const channel = accounts.find(account => account.id === accountId)?.channel;
  const options: Kind[] = ["follow", "like", "comment"];
  if (channel === "linkedin" || channel === "facebook") options.push("connect");
  return (
    <form className="grid gap-3 rounded-lg border border-border bg-background p-4 sm:grid-cols-2" autoComplete="off"
      onSubmit={event => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        const value = (name: string) => {
          const text = fields.get(name);
          return typeof text === "string" ? text.trim() : "";
        };
        const copy = {
          reason: value("reason"), observedAt: Date.parse(value("observedAt") + "Z"),
          ...(kind === "comment" ? { body: value("body") } : {}),
        };
        if (item) change({ op: "edit", key: item.key, digest: item.digest, ...copy });
        else change({
          op: "propose", accountId, kind, contactId: value("contactId"), campaign: value("campaign"), ...copy,
          ...(kind === "comment" || kind === "like" ? { post: value("post") } : {}),
        });
      }}>
      {!item ? <>
        <label>Contact
          <select required name="contactId" className={field} defaultValue=""
            data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectSocialReady">
            <option disabled value="">Select a person</option>
            {view.people.map(person => <option key={person.contactId} value={person.contactId}>{person.name} · {person.company}</option>)}
          </select>
        </label>
        <label>Social account
          <select required value={accountId} className={field} onChange={event => {
            setAccountId(event.target.value);
            setKind("follow");
          }} data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectSocialReady">
            {accounts.map(account => <option key={account.id} value={account.id}>{account.channel} · {account.sender}</option>)}
          </select>
        </label>
        <label>Campaign ID
          <Input required name="campaign" maxLength={100} className={field}
            data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectSocialReady" />
        </label>
        <label>Interaction
          <select className={field} value={kind} onChange={event => setKind(options.find(k => k === event.target.value) ?? "follow")}
            data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectSocialReady">
            {options.map(option => <option key={option} value={option}>{option}</option>)}
          </select>
        </label>
        {kind === "comment" || kind === "like" ? (
          <label className="sm:col-span-2">Post URL without tracking parameters
            <Input required type="url" name="post" maxLength={320} className={field}
              data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectSocialReady" />
          </label>
        ) : null}
      </> : null}
      <label>Reason for this interaction
        <Input required maxLength={320} name="reason" defaultValue={item?.reason} className={field}
          data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectSocialReady" />
      </label>
      <label>Observed in the last 24 hours (UTC)
        <Input type="datetime-local" required step="0.001" name="observedAt" className={field}
          defaultValue={item ? new Date(item.observedAt).toISOString().slice(0, -1) : ""}
          max={new Date(view.asOf).toISOString().slice(0, -1)}
          data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectSocialReady" />
      </label>
      {kind === "comment" ? (
        <label className="sm:col-span-2">Suggested comment · up to 280 characters, no links
          <Input required name="body" maxLength={280} defaultValue={item?.body} className={field}
            data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectSocialReady" />
        </label>
      ) : null}
      <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
        <button type="submit" className={primary}
          data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectSocialReady">
          {item ? "Save changes" : "Save suggestion"}
        </button>
        <button type="button" onClick={cancel} className={button}
          data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectSocialReady">Cancel</button>
        <span className="text-muted-foreground">Each change needs a fresh review.</span>
      </div>
    </form>
  );
}

function Suggestion({ item, view, reviewer, change }: {
  item: ProspectSocialItem;
  view: ProspectingView;
  reviewer: string;
  change: Change;
}) {
  const [editing, setEditing] = useState(false);
  const name = view.people.find(person => person.contactId === item.contactId)?.name ?? item.contactId;
  const { key, digest, profile, target } = item;
  return (
    <article aria-label={`${item.kind} for ${name}`} className="space-y-2 border-t border-border pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold">{name} · {item.channel} · {item.kind}</h4>
        <span className={item.held ? "font-semibold text-warn" : "font-medium text-muted-foreground"}>
          {item.status}{item.held ? " · held" : ""}
        </span>
      </div>
      <p className="break-all text-muted-foreground">{item.accountId} · {profile} → {target} · {item.campaign} · {formatTimestamp(item.observedAt)}</p>
      {item.holdReason ? <p className="text-warn">{item.holdReason}</p> : null}
      {item.reviewer ? <p>Decision by {item.reviewer}</p> : null}
      {item.receipt ? <p className="break-all font-mono">Receipt · {item.receipt}</p> : null}
      {item.post ? <p className="break-all font-mono">{item.post}</p> : null}
      {editing ? <SuggestionForm item={item} accounts={[]} view={view} change={change} cancel={() => setEditing(false)} /> : (
        <>
          <p>{item.reason}</p>
          {item.body ? <p className="rounded-md bg-muted p-3 text-sm wrap-anywhere">{item.body}</p> : null}
          {item.status === "proposed" || item.status === "reviewed" ? (
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className={button} onClick={() => setEditing(true)}
                data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectSocialReady">Edit suggestion</button>
              <button type="button" className={button} onClick={() => change({ op: "skip", key, digest, reviewer })}
                data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectSocialReady">Skip suggestion</button>
              {item.status === "proposed" && !item.held ? (
                <form className="flex flex-wrap items-center gap-2" onSubmit={event => {
                  event.preventDefault();
                  change({ op: "review", key, digest, profile, target, reviewer, sourceCurrent: true });
                }}>
                  <label className="flex items-center gap-2">
                    <Input required type="checkbox" data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectSocialReady" />
                    I verified this source, profile and target
                  </label>
                  <button type="submit" className={primary}
                    data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectSocialReady">Mark reviewed</button>
                </form>
              ) : null}
            </div>
          ) : null}
        </>
      )}
    </article>
  );
}

export function ProspectSocialPanel({ client, detail, view, reviewer, busy, onRefresh, onSocialBusy }: {
  client: ConsoleClient;
  detail: ProductDetail;
  view: ProspectingView;
  reviewer: string;
  busy: boolean;
  onRefresh: () => void;
  onSocialBusy: (saving: boolean) => void;
}) {
  const [items, setItems] = useState<ProspectSocialItem[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const accounts = detail.accounts.filter(account => !account.suspended && !account.takeover && account.dailyCap > 0 && account.warmupDay > 0 &&
    detail.channels.includes(account.channel) &&
    ["linkedin", "facebook", "x", "instagram", "tiktok"].includes(account.channel));
  const { productId, social } = view;
  const blocked = busy || loading || detail.productId !== productId || detail.mode.simulated !== view.simulated;
  const run = async (input?: ProspectSocialInput) => {
    if (blocked || !client.loadProspectSocial) return;
    setLoading(true);
    setError("");
    setNotice("");
    try {
      if (input) {
        if (!client.updateProspectSocial) return;
        onSocialBusy(true);
        try {
          const saved = await client.updateProspectSocial(productId, input);
          setNotice(`Saved locally as ${saved.status}.`);
        } finally {
          onSocialBusy(false);
        }
        setAdding(false);
        setItems(null);
        onRefresh();
      }
      const queue = await client.loadProspectSocial(productId);
      if (queue.productId !== productId || queue.simulated !== view.simulated) throw new Error("Check the selected project and ledger.");
      setItems(queue.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Check the social queue before trying again.");
    } finally {
      setLoading(false);
    }
  };
  const change: Change = input => void run(input);
  return (
    <section aria-label="Social review" className="space-y-3 rounded-panel border border-border bg-card p-5 text-xs shadow-sm"
      data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectSocialReady">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold">Social review</h3>
          <p className="text-muted-foreground">Save a suggestion for review. Nothing here posts or contacts anyone.</p>
        </div>
        <button type="button" className={button} disabled={blocked || !client.loadProspectSocial} onClick={() => void run()}
          data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectSocialReady">
          {loading ? "Checking queue…" : items ? "Refresh social queue" : "Load social queue"}
        </button>
      </div>
      <p className="text-muted-foreground">
        {social.proposed} proposed · {social.reviewed} reviewed · {social.skipped} skipped · {social.pending} pending · {social.rehearsed} rehearsed · {social.recorded} recorded · {social.held} held
      </p>
      {notice ? <p role="status" className="text-ok">{notice}</p> : null}
      {error ? <p role="alert" className="text-destructive">{error}</p> : null}
      {items ? (
        <fieldset disabled={blocked || !client.updateProspectSocial || detail.paused || detail.lockdown?.locked || view.observer} className="min-w-0 space-y-3">
          {adding ? <SuggestionForm accounts={accounts} view={view} change={change} cancel={() => setAdding(false)} /> : (
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className={button} disabled={!accounts.length || !view.people.length} onClick={() => setAdding(true)}
                data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectSocialReady">New suggestion</button>
              {!accounts.length || !view.people.length ? <span className="text-muted-foreground">Add a contact and an available social account first.</span> : null}
            </div>
          )}
          {items.length === 0 ? <p>No social suggestions yet.</p> : null}
          {items.map(item => <Suggestion key={item.digest + reviewer} item={item} view={view} reviewer={reviewer} change={change} />)}
        </fieldset>
      ) : null}
    </section>
  );
}
