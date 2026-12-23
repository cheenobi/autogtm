// spec/engine/index.md, "Story: Run a local prospecting pipeline"
import { Input } from "@autogtm/design-system";
import { useState, type ReactNode } from "react";
import { formatTimestamp } from "./format.ts";
import { ProspectSocialPanel } from "./ProspectSocialPanel.tsx";
import type {
  ConsoleClient, ProductDetail, ProspectCompany, ProspectingInput, ProspectingView, ProspectSegment,
} from "./types.ts";

const binding = { "data-story": 'spec/engine/index.md, "Story: Run a local prospecting pipeline"', "data-quint": "prospectDecision" };
const plain = "rounded-md border border-input bg-card px-3 py-2 text-xs font-medium text-foreground hover:bg-accent disabled:opacity-45";
const primary = "rounded-md bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-45";
const control = "mt-1 w-full min-w-0 rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground";
const card = "min-w-0 space-y-3 rounded-panel border border-border bg-card p-4 shadow-sm";
const muted = "text-xs leading-relaxed text-muted-foreground";
const companyStates = ["prospect", "relationship", "excluded"] as const;
const authorities = ["buyer", "approver", "champion", "user", "blocker", "contributor"] as const;
const signalKinds = ["hiring", "funding", "competitor", "inbound", "engagement", "event", "change", "referral", "visit"] as const;
type Props = {
  client: ConsoleClient;
  detail: ProductDetail;
  view: ProspectingView | null;
  reviewer: string;
  onSync: (input?: ProspectingInput) => void;
  onSocialBusy: (saving: boolean) => void;
  busy: boolean;
  error: string;
};
type Current = { view: ProspectingView; save: (input: Change) => void };
type WithoutReviewer<T> = T extends object ? Omit<T, "revision" | "reviewer"> : never;
type Change = WithoutReviewer<ProspectingInput>;

function Field({ label, name, value, type = "text", hint, readOnly, max }: {
  label: string; name: string; value?: string | number; type?: "date" | "number" | "text";
  hint?: string; readOnly?: boolean; max?: string;
}) {
  return (
    <label className="min-w-0 text-xs font-medium text-foreground">{label}
      <Input {...binding} className={control} name={name} type={type} required readOnly={readOnly} placeholder={hint}
        defaultValue={value} maxLength={320} min={type === "number" ? 0 : undefined} max={type === "number" ? 100 : max} />
    </label>
  );
}

function Select({ label, name, items, value }: {
  label: string; name: string; items: readonly (string | { id: string; name: string })[]; value?: string;
}) {
  return (
    <label className="min-w-0 text-xs font-medium text-foreground">{label}
      <select {...binding} name={name} defaultValue={value ?? ""} required className={control}>
        <option disabled value="">Choose…</option>
        {items.map(item => typeof item === "string" ? <option key={item} value={item}>{item}</option>
          : <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
    </label>
  );
}

function Editor({ title, children, submit, cancel, onSave }: {
  title: string; children: ReactNode; submit: string; cancel: () => void;
  onSave: (read: (field: string) => string) => void;
}) {
  return (
    <form {...binding} aria-label={title} autoComplete="off" className={card} onSubmit={event => {
      event.preventDefault();
      const values = new FormData(event.currentTarget);
      onSave(field => {
        const value = values.get(field);
        return typeof value === "string" ? value.trim() : "";
      });
    }}>
      <h3 className="font-semibold">{title}</h3>
      <div className="grid gap-3 sm:grid-cols-2">{children}</div>
      <div className="flex flex-wrap gap-2">
        <button {...binding} className={primary} type="submit">{submit}</button>
        <button {...binding} className={plain} type="button" onClick={cancel}>Cancel</button>
      </div>
    </form>
  );
}

function Segments({ view, save, detail }: Current & { detail: ProductDetail }) {
  const [editing, setEditing] = useState<ProspectSegment | "new" | null>(null);
  const item = editing === "new" ? undefined : editing;
  const unused = detail.audiences.filter(a => !view.segments.some(s => s.id === a.id));
  return (
    <section {...binding} aria-label="Market segments" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold">Market segments</h3>
          <p className={muted}>Focus limits research to focused segments. Editing a pitch returns it to review.</p>
          {detail.audiences.length && !unused.length ? <p className={muted}>To research another market, add its audience to the project brief first.</p> : null}
        </div>
        {!editing && (!detail.audiences.length || unused.length > 0) ? (
          <button type="button" {...binding} className={primary} onClick={() => setEditing("new")}>Add segment</button>
        ) : null}
      </div>
      {editing ? (
        <Editor title={item ? "Edit " + item.name : "Propose a segment"} submit="Save segment" cancel={() => setEditing(null)}
          onSave={read => save({ op: "segment", id: read("id"), name: read("name"), problem: read("problem"),
            roles: read("roles").split(",").map(role => role.trim()), pitch: read("pitch"), ask: read("ask"), evidence: read("evidence") })}>
          {!item && unused.length ? (
            <Select label="Brief audience" name="id" items={unused.map(a => ({ id: a.id, name: a.audience + " · " + a.id }))} />
          ) : <Field label="Segment ID" name="id" readOnly={!!item} value={item?.id} hint="fleet-teams" />}
          <Field label="Segment name" name="name" value={item?.name} />
          <Field label="Problem" name="problem" value={item?.problem} />
          <Field label="Roles" name="roles" hint="Up to 8 roles, separated by commas" value={item?.roles.join(", ")} />
          <Field label="Pitch" name="pitch" value={item?.pitch} />
          <Field label="Ask" name="ask" value={item?.ask} />
          <Field label="Evidence" name="evidence" value={item?.evidence} />
        </Editor>
      ) : null}
      {!editing && !view.segments.length ? (
        <p className={card}>Start with one audience, its problem and the evidence for your offer.</p>
      ) : null}
      <div className="grid gap-4 lg:grid-cols-2">
        {view.segments.map(row => (
          <article className={card} key={row.id}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-base font-semibold">{row.name}</h4>
              <span role="status" aria-label={row.name + " is " + row.status}
                className={row.active ? "rounded-full bg-ok-wash px-3 py-1 text-xs text-ok"
                : "rounded-full bg-warn-wash px-3 py-1 text-xs text-warn"}>
                <span className="sr-only">{row.name} is </span>{row.status}
              </span>
            </div>
            <p className={muted}>{row.id} · {row.roles.join(", ")}{!row.active ? " · On hold" : ""}</p>
            <p>{row.problem}</p>
            <div className="space-y-1 rounded-lg bg-muted p-3">
              <p>{row.pitch}</p>
              <p className="font-medium">{row.ask}</p>
            </div>
            <p className={muted}>Evidence · {row.evidence}</p>
            {!editing ? (
              <div className="flex flex-wrap gap-2">
                {([["Approve", "approved"], ["Focus", "focused"], ["Disable", "disabled"]] as const).map(([label, status]) => (
                  <button key={status} type="button" aria-label={label + " " + row.name}
                    data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectDecision"
                    className={status === "approved" && row.status === "proposed" ? primary : plain}
                    disabled={row.status === status}
                    onClick={() => save({ op: "decide", id: row.id, status })}>{label}</button>
                ))}
                <button {...binding} type="button" className={plain} aria-label={"Edit " + row.name} onClick={() => setEditing(row)}>Edit</button>
              </div>
            ) : null}
          </article>
        ))}
      </div>
    </section>
  );
}

function Companies({ view, save }: Current) {
  const [editing, setEditing] = useState<ProspectCompany | "new" | "signal" | null>(null);
  const row = typeof editing === "object" ? editing : null;
  const segments = view.segments.filter(s => s.active || s.id === row?.segment);
  const companies = view.companies.filter(c => c.status === "prospect" && segments.some(s => s.id === c.segment));
  return (
    <section aria-label="Companies and signals" {...binding} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-semibold">Companies and signals</h3>
        {!editing ? <div className="flex gap-2">
          <button {...binding} type="button" className={plain} disabled={!companies.length} onClick={() => setEditing("signal")}>Add signal</button>
          <button {...binding} type="button" className={primary} disabled={!segments.length} onClick={() => setEditing("new")}>Add company</button>
        </div> : null}
      </div>
      {!segments.length ? <p>Approve a segment before adding companies.</p> : null}
      {editing === "signal" ? (
        <Editor title="New signal" submit="Save signal" cancel={() => setEditing(null)}
          onSave={read => {
            const kind = signalKinds.find(k => k === read("kind"));
            if (kind) save({ op: "signal", domain: read("domain"), kind, source: read("source"),
              observedOn: read("observedOn"), evidence: read("evidence") });
          }}>
          <Select label="Company" name="domain" items={companies.map(c => c.domain)} />
          <Select label="Signal type" name="kind" items={signalKinds} />
          <Field label="Source" name="source" hint="https://company.example/careers" />
          <Field label="Observed on" name="observedOn" type="date" max={new Date(view.asOf).toISOString().slice(0, 10)} />
          <Field label="Evidence" name="evidence" />
        </Editor>
      ) : editing ? (
        <Editor title={row ? "Review " + row.name : "New company"} submit="Save company" cancel={() => setEditing(null)}
          onSave={read => {
            const status = companyStates.find(s => s === read("status"));
            if (status) save({ op: "company", domain: read("domain").toLowerCase().replace(/^www\./u, ""), name: read("name"),
              segment: read("segment"), status, value: Number(read("value")), urgency: Number(read("urgency")), evidence: read("evidence") });
          }}>
          <Field label="Company name" name="name" value={row?.name} />
          <Field label="Domain" name="domain" value={row?.domain} readOnly={!!row} hint="northfield.example" />
          <Select label="Segment" name="segment" items={segments} value={row?.segment} />
          <Select label="Company decision" name="status" items={companyStates} value={row?.status} />
          <Field label="Value (0–100)" name="value" value={row?.value} type="number" />
          <Field label="Urgency (0–100)" name="urgency" value={row?.urgency} type="number" />
          <Field label="Evidence" name="evidence" value={row?.evidence} />
        </Editor>
      ) : null}
      <div className="grid gap-4 lg:grid-cols-2">
        {view.companies.map(company => (
          <article key={company.domain} className={card}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-semibold">{company.name}</h4>
              <button {...binding} type="button" className={plain} disabled={!!editing} aria-label={"Review " + company.name}
                onClick={() => setEditing(company)}>Review</button>
            </div>
            <p className={muted}>{company.domain} · {company.segment} · {company.status}</p>
            {company.status === "relationship" ? <p className="text-warn">Existing relationship. Check with the account owner.</p> : null}
            {company.status === "excluded" ? <p className="text-warn">Company excluded from research.</p> : null}
            <p>Value {company.value} / 100 · Urgency {company.urgency} / 100</p>
            <p className={muted}>{company.evidence}</p>
            {view.signals.filter(s => s.domain === company.domain).map(signal => (
              <div className="space-y-1 border-t border-border pt-2" key={JSON.stringify(signal)}>
                <p>{signal.observedOn} · {signal.kind} · {signal.current ? "Current" : "Expired"}</p>
                <p>{signal.evidence}</p><p className={muted}>{signal.source}</p>
              </div>
            ))}
          </article>
        ))}
      </div>
    </section>
  );
}

function People({ view, save }: Current) {
  const [selected, setSelected] = useState("");
  const person = view.people.find(p => p.contactId === selected);
  const buyer = view.buyers.find(row => row.contactId === selected);
  const companies = view.companies.filter(c => c.status === "prospect" && view.segments.some(s => s.id === c.segment && s.active));
  return (
    <section aria-label="People and outreach order" {...binding} className="space-y-4">
      <div>
        <h3 className="text-base font-semibold">Outreach order</h3>
        <p className={muted}>One decision maker per company at a time. Each draft still needs approval.</p>
      </div>
      {!view.wave.length ? <p className={card}>Review a contact and link them to a company to see their rank.</p> : (
        <ol className="divide-y divide-border rounded-panel border border-border bg-card">
          {view.wave.map((row, index) => (
            <li key={row.contactId} className="flex flex-wrap items-center gap-3 p-4">
              <span className="font-mono text-sm text-muted-foreground">{index + 1}</span>
              <div className="min-w-0 flex-1">
                <strong>{row.name}</strong> · {row.authority}
                <p className={muted}>{row.domain} · {row.segment} · Score {row.score}</p>
              </div>
              <div className="min-w-0 basis-full sm:basis-2/5">
                <span className={row.ready ? "font-medium text-ok" : "font-medium text-warn"}>{row.ready ? "Ready" : "Held"}</span>
                <p className={muted}>{row.reason}</p>
              </div>
            </li>
          ))}
        </ol>
      )}
      <h3 className="text-base font-semibold">CRM contacts</h3>
      {!view.people.length ? <p>Enrich an approved segment and import its contacts into this project.</p>
        : !companies.length ? <p>Review a company in an active segment to link its contacts.</p> : null}
      {person ? (
        <Editor title={"Review " + person.name} submit="Save role" cancel={() => setSelected("")} onSave={read => {
          const authority = authorities.find(item => item === read("authority"));
          if (authority) save({ op: "buyer", contactId: selected, domain: read("domain"), authority, evidence: read("evidence") });
        }}>
          <Select label="Company" name="domain" items={companies.filter(c => c.segment === person.segment).map(c => c.domain)} value={buyer?.domain} />
          <Select label="Buying role" name="authority" items={authorities} value={buyer?.authority} />
          <Field label="Evidence" name="evidence" value={buyer?.evidence} hint="Source for this role" />
        </Editor>
      ) : null}
      <div className="grid gap-3 lg:grid-cols-2">
        {view.people.map(contact => (
          <article key={contact.contactId} className={card}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-semibold">{contact.name}</h4>
              <button {...binding} type="button" className={plain} disabled={!!selected || !companies.some(c => c.segment === contact.segment)}
                aria-label={"Review " + contact.name} onClick={() => setSelected(contact.contactId)}>Review</button>
            </div>
            <p>{contact.title} · {contact.company}</p>
            <p className={muted}>{contact.contactId} · {contact.segment} · {contact.role}</p>
            {view.buyers.filter(b => b.contactId === contact.contactId).map(role => (
              <p key={role.contactId} className="border-t border-border pt-2">{role.authority} · {role.domain} · {role.evidence}</p>
            ))}
          </article>
        ))}
      </div>
    </section>
  );
}

function AccountInbox({ view, assign, editing }: { view: ProspectingView; assign: (id: string) => void; editing: boolean }) {
  const { threads, receipts } = view.inbox;
  const accounts = new Set([...threads, ...receipts, ...view.instantly, ...view.nativeMail.gmail].map(item => item.accountId));
  return (
    <div className="grid items-start gap-3 lg:grid-cols-2">
      {Array.from(accounts, account => (
        <article key={account ?? ""} className={card}>
          <h4 className="font-semibold">{account ?? "Unassigned account"}</h4>
          {receipts.filter(r => r.accountId === account).map(r => (
            <div key={r.actionId} className="space-y-1 rounded-lg bg-warn-wash p-3 text-warn">
              <p className="font-medium">{r.channel} · {r.actionId} · {r.phase}</p>
              <p>Check the receipt before attempting another action.</p>
            </div>
          ))}
          {threads.filter(t => t.accountId === account).map(thread => {
            const person = view.people.find(p => p.contactId === thread.contactId);
            const task = view.followups.find(f => f.contactId === thread.contactId && f.status === "open");
            return (
              <div className="space-y-2 border-t border-border pt-3" key={thread.actionId}>
                <p className="font-medium">{person?.name ?? thread.contactId ?? "Unmatched contact"} · {thread.type}</p>
                <p className={muted}>{thread.channel ?? "Unknown channel"} · {thread.actionId} · {formatTimestamp(thread.at)}</p>
                <p>{thread.next}</p>
                {task ? <p className={muted}>{task.owner} · {task.due} · {task.next}</p> : null}
                {person ? <button type="button" {...binding} className={plain} disabled={editing}
                  onClick={() => assign(person.contactId)}>{task ? "Update" : "Schedule"} follow-up for {person.name}</button> : null}
              </div>
            );
          })}
          {view.instantly.filter(row => row.accountId === account).map(mail => (
            <div key={mail.scope} className="space-y-1 border-t border-border pt-3">
              <h5 className="font-medium">Instantly · {mail.scope}</h5>
              <p className={mail.status === "clear" ? "text-ok" : "text-warn"}>
                {mail.status} · {mail.messages} messages · {mail.pending} pending · {mail.safety} safety flags
              </p>
              <p className={muted}>Checked {formatTimestamp(mail.checkedAt)} · Last read {formatTimestamp(mail.lastReadAt)}</p>
            </div>
          ))}
          {view.nativeMail.gmail.filter(row => row.accountId === account).map(mail => (
            <div key={mail.actionId} className="space-y-1 border-t border-border pt-3">
              <h5 className="font-medium">Gmail · {mail.actionId}</h5>
              <p className={mail.status === "clear" ? "text-ok" : "text-warn"}>{mail.status} · {mail.pending} pending</p>
              <p className={muted}>Checked {formatTimestamp(mail.checkedAt)} · Last read {formatTimestamp(mail.lastReadAt)}</p>
            </div>
          ))}
        </article>
      ))}
    </div>
  );
}

function Inbox({ view, save, reviewer }: Current & { reviewer: string }) {
  const [editing, setEditing] = useState<string | null>(null);
  const row = view.followups.find(item => item.contactId === editing);
  const thread = view.inbox.threads.find(item => item.contactId === editing);
  const available = view.people.filter(p => !view.followups.some(f => f.contactId === p.contactId));
  const today = new Date(view.asOf).toISOString().slice(0, 10);
  const due = view.followups.filter(f => f.status === "open" && f.due <= today);
  return (
    <section aria-label="Inbox and follow-ups" {...binding} className="space-y-4">
      <div>
        <h3 className="text-base font-semibold">Inbox</h3>
        <p>{view.inbox.unanswered} unanswered · {view.inbox.uncertain} uncertain · {view.inbox.review} for review</p>
        {view.nativeMail.clear ? null : (
          <p className="text-warn">Check mail before outreach · {view.nativeMail.uncertain} uncertain attempts · {view.nativeMail.uncredited} uncredited replies</p>
        )}
        {!view.instantly.length ? <p className={muted}>No Instantly checks recorded. Confirm account coverage before outreach.</p> : null}
      </div>
      <AccountInbox view={view} assign={setEditing} editing={editing !== null} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-semibold">Follow-ups · {due.length} due through today</h3>
        {editing === null ? (
          <button {...binding} className={primary} type="button" disabled={!available.length} onClick={() => setEditing("")}>Add follow-up</button>
        ) : null}
      </div>
      {!view.people.length ? <p>Import a contact before assigning a next action.</p> : null}
      {editing !== null ? (
        <Editor title={row?.status === "done" ? "Reopen follow-up" : row ? "Update follow-up" : "New follow-up"}
          submit="Save follow-up" cancel={() => setEditing(null)}
          onSave={read => save({ op: "followup", contactId: row?.contactId ?? read("contactId"), owner: read("owner"),
            due: read("due"), next: read("next"), status: read("status") === "done" ? "done" : "open" })}>
          {row ? <p>{row.contactId}</p> : <Select label="Contact" name="contactId" value={editing}
            items={available.map(p => ({ id: p.contactId, name: p.name + " · " + p.company + " · " + p.contactId }))} />}
          <Field label="Owner" name="owner" value={row?.owner ?? reviewer} />
          <Field label="Due date" name="due" type="date" value={row?.due ?? today} />
          <Field label="Next action" name="next" value={row?.next ?? thread?.next} />
          <Select label="Follow-up status" name="status" items={row?.status === "open" ? ["open", "done"] : ["open"]} value="open" />
        </Editor>
      ) : null}
      <div className="grid gap-3 lg:grid-cols-2">
        {view.followups.map(item => {
          const name = view.people.find(p => p.contactId === item.contactId)?.name ?? item.contactId;
          return (
            <article key={item.contactId} className={card}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-semibold">{name}</h4>
                <button {...binding} type="button" className={plain} disabled={editing !== null}
                  aria-label={"Edit follow-up for " + name} onClick={() => setEditing(item.contactId)}>Edit</button>
              </div>
              <p>{item.next}</p>
              <p className={item.status === "open" && item.due < today ? "text-sm text-warn" : muted}>
                {item.owner} · {item.due} · {item.status === "done" ? "done" : item.due < today ? "Overdue" : item.due === today ? "Due today" : "Scheduled"}
              </p>
            </article>
          );
        })}
      </div>
    </section>
  );
}

const pages = ["Segments", "Companies", "People", "Social", "Follow-ups"] as const;

export function ProspectingPanel({ client, detail, view, reviewer, onSync, onSocialBusy, busy, error }: Props) {
  const [page, setPage] = useState<typeof pages[number]>("Segments");
  const held = detail.paused || detail.lockdown?.locked || view?.observer;
  const save = (input: Change) => {
    if (view && !busy && !held) onSync({ ...input, revision: view.revision, reviewer });
  };
  return (
    <section data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectDecision"
      aria-label="Prospecting pipeline" aria-busy={busy} className="min-w-0 space-y-5 text-sm wrap-anywhere">
      <div className={card}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">{detail.name} · Prospecting</h2>
            <p className={muted}>Local review only. No messages or social actions are sent here.</p>
          </div>
          <button {...binding} type="button" className={plain} disabled={busy} onClick={() => onSync()}>Refresh pipeline</button>
        </div>
        {view ? (
          <>
            <dl className="grid grid-cols-2 gap-2 border-y border-border py-3 sm:grid-cols-4">
              {([["Active segments", view.segments.filter(s => s.active).length], ["Ready", view.wave.filter(w => w.ready).length],
                ["Held", view.wave.filter(w => !w.ready).length], ["Unanswered", view.inbox.unanswered]] as const).map(([label, count]) => (
                <div key={label}>
                  <dt className={muted}>{label}</dt>
                  <dd className="text-xl font-semibold tabular-nums">{count}</dd>
                </div>
              ))}
            </dl>
            <p><strong>Next step</strong> · {view.next}</p>
            <p className={muted}>{view.simulated ? "Simulation" : "Live ledger"} · {formatTimestamp(view.asOf)} · Reviewer {reviewer}</p>
          </>
        ) : null}
        {held ? <p className="text-warn">{view?.observer ? "Read-only project copy. Record changes on the dispatch ledger."
          : "Project on hold. Changes are disabled."}</p> : null}
        {error ? <p role="alert" className="text-warn">{error}</p> : null}
        {busy ? <p role="status" className={muted}>Checking the local ledger…</p> : null}
      </div>
      {view ? (
        <>
          <nav aria-label="Prospecting sections" className="flex flex-wrap gap-2">
            {pages.map(name => (
              <button key={name} {...binding} type="button" aria-pressed={page === name} className={page === name ? primary : plain}
                disabled={busy} onClick={() => setPage(name)}>{name}</button>
            ))}
          </nav>
          {page === "Social" ? (
            <ProspectSocialPanel client={client} detail={detail} view={view} reviewer={reviewer} busy={busy}
              onSocialBusy={onSocialBusy} onRefresh={() => onSync()} />
          ) : (
            <fieldset key={view.revision} className="min-w-0" disabled={busy || held}>
              {page === "Segments" ? <Segments view={view} save={save} detail={detail} /> : null}
              {page === "Companies" ? <Companies view={view} save={save} /> : null}
              {page === "People" ? <People view={view} save={save} /> : null}
              {page === "Follow-ups" ? <Inbox view={view} save={save} reviewer={reviewer} /> : null}
            </fieldset>
          )}
        </>
      ) : null}
    </section>
  );
}
