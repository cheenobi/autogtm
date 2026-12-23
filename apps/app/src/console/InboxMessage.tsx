import { Input } from "@autogtm/design-system";
import { type ReactNode, type Ref, useRef, useState } from "react";
import { type Desk } from "./desk.ts";
import { formatDay } from "./format.ts";
import {
  approveItem, canApprove, canFollowUp, canReject, channelWord, type InboxAct, type InboxItem, REJECT_REASONS, rejectItem,
} from "./inbox-items.ts";
import { FollowupForm, SuggestionForm } from "./InboxForms.tsx";
import { Button, CopyButton, Details, Fact, Facts, Status } from "./ui.tsx";

const dialogClass = "m-auto w-full max-w-sm rounded-panel border border-border bg-popover p-6 text-popover-foreground shadow-lg backdrop:bg-background/80";

function Ask({ title, trigger, children }: {
  title: string;
  trigger: (open: () => void) => ReactNode;
  children: (close: () => void) => ReactNode;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const close = () => dialogRef.current?.close();
  return (
    <>
      {trigger(() => dialogRef.current?.showModal())}
      <dialog ref={dialogRef} aria-label={title} {...{ closedby: "any" }} className={dialogClass}>
        <div className="grid gap-2">
          <h2 className="pb-3 text-lg font-semibold">{title}</h2>
          {children(close)}
          <Button kind="quiet" onClick={close}>Cancel</Button>
        </div>
      </dialog>
    </>
  );
}

function RejectMenu({ desk, item, label, title }: { desk: Desk; item: InboxItem; label: string; title: string }) {
  return (
    <Ask title={title} trigger={(open) => <Button disabled={!canReject(desk, item)} onClick={open}>{label}</Button>}>
      {(close) => REJECT_REASONS.map(({ reason, label: words }) => (
        <Button key={reason} onClick={() => {
          close();
          void rejectItem(desk, item, reason);
        }}>{words}</Button>
      ))}
    </Ask>
  );
}

function Approve({ desk, item, account }: { desk: Desk; item: InboxItem; account: string }) {
  return (
    <Button kind="primary" disabled={!canApprove(desk, item)} onClick={() => void approveItem(desk, item, account)}
      data-story='spec/engine/index.md, "Story: Review an action before release"' data-quint="approve">Approve</Button>
  );
}

function Held({ item: { hold } }: { item: InboxItem }) {
  if (!hold) return null;
  return (
    <p className="flex min-h-10 min-w-0 items-center gap-2 text-sm font-medium">
      <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${hold.tone === "ok" ? "bg-ok" : "bg-warn"}`} />
      <span className="min-w-0 wrap-anywhere">{hold.text}</span>
    </p>
  );
}

function As({ desk }: { desk: Desk }) {
  return <span className="ml-auto text-sm text-muted-foreground">as {desk.reviewer}</span>;
}

type Social = Extract<InboxAct, { kind: "social" }>["social"];
function SocialActions({ desk, item, social, onEdit }: { desk: Desk; item: InboxItem; social: Social; onEdit: () => void }) {
  const { key, digest, profile, target } = social;
  const locked = !canReject(desk, item);
  const reviewing = social.status === "proposed" && !social.held;
  return (
    <form className="flex w-full flex-wrap items-center gap-2" onSubmit={(event) => {
      event.preventDefault();
      if (!reviewing) return;
      void desk.suggest({ op: "review", key, digest, profile, target, reviewer: desk.reviewer, sourceCurrent: true })
        .then((saved) => saved && desk.say({ tone: "ok", text: "Reviewed" }));
    }}>
      {reviewing ? (
        <>
          <label className="flex min-h-10 w-full items-center gap-3 text-sm">
            <Input required type="checkbox" disabled={locked} className="size-5 shrink-0 accent-primary"
              data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectSocialReady" />
            I verified this source, profile and target
          </label>
          <Button type="submit" kind="primary" disabled={locked}
            data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectSocialReady">Mark reviewed</Button>
        </>
      ) : null}
      <Button disabled={locked} onClick={onEdit}
        data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectSocialReady">Edit</Button>
      <Button disabled={locked} onClick={() => void rejectItem(desk, item)}
        data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectSocialReady">Skip</Button>
      <As desk={desk} />
    </form>
  );
}

type PersonAct = Extract<InboxAct, { kind: "person" }>;
function PersonActions({ desk, act: { followup }, onEdit }: { desk: Desk; act: PersonAct; onEdit: () => void }) {
  const locked = desk.busy !== null || desk.hold !== null;
  const open = followup?.status === "open";
  return (
    <>
      {open ? (
        <Button kind="primary" disabled={locked} onClick={() => {
          void desk.prospect({ op: "followup", ...followup, status: "done" }).then((saved) => saved && desk.say({ tone: "ok", text: "Done" }));
        }} data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectDecision">Mark done</Button>
      ) : null}
      <Button kind={open ? "plain" : "primary"} disabled={locked} onClick={onEdit}
        data-story='spec/engine/index.md, "Story: Run a local prospecting pipeline"' data-quint="prospectDecision">
        {open ? "Edit" : followup ? "Reopen" : "Schedule follow-up"}
      </Button>
    </>
  );
}

function Actions({ desk, item, account, setAccount, onEdit }: {
  desk: Desk;
  item: InboxItem;
  account: string;
  setAccount: (id: string) => void;
  onEdit: () => void;
}) {
  const { act } = item;
  switch (act.kind) {
    case "none": return null;
    case "draft": return act.draft.phase === "Draft" ? (
      <>
        {item.hold ? <Held item={item} /> : <Approve desk={desk} item={item} account={account} />}
        <RejectMenu desk={desk} item={item} label="Reject" title="Why reject it?" />
        <As desk={desk} />
      </>
    ) : <RejectMenu desk={desk} item={item} label="Withdraw" title="Why withdraw it?" />;
    case "queue": return (
      <>
        {item.hold ? <Held item={item} /> : <Approve desk={desk} item={item} account={account} />}
        <Button disabled={!canReject(desk, item)} onClick={() => void rejectItem(desk, item)}>Reject</Button>
        <As desk={desk} />
      </>
    );
    case "triage": return (
      <>
        {act.accounts.length > 1 ? (
          <label className="flex w-full items-center gap-3 text-sm">
            <span className="shrink-0">Reply from</span>
            <select value={act.accounts.find((row) => row.id === account)?.id ?? act.accounts[0]?.id} onChange={(event) => setAccount(event.target.value)}
              className="min-h-10 min-w-0 flex-1 rounded-md border border-input bg-background px-3 sm:max-w-xs">
              {act.accounts.map((row) => <option key={row.id} value={row.id}>{row.sender}</option>)}
            </select>
          </label>
        ) : null}
        <Approve desk={desk} item={item} account={account} />
        <Button disabled={!canReject(desk, item)} onClick={() => void rejectItem(desk, item)}>Reject</Button>
        <Ask title="Never contact them again?" trigger={(open) => (
          <Button kind="quiet" disabled={!canReject(desk, item)} onClick={open}
            data-story='spec/engine/index.md, "Story: Attribute replies and honor opt-outs"' data-quint="suppress">Never contact again</Button>
        )}>
          {(close) => (
            <>
              <p className="pb-3 text-sm">Every project will stop writing to this person. This cannot be undone here.</p>
              <Button kind="danger" onClick={() => {
                close();
                void rejectItem(desk, item, "Operator dismissed and added to global STOP", true);
              }} data-story='spec/engine/index.md, "Story: Attribute replies and honor opt-outs"' data-quint="suppress">Never contact again</Button>
            </>
          )}
        </Ask>
        <As desk={desk} />
      </>
    );
    case "social": return (
      <>
        <Held item={item} />
        <SocialActions key={act.social.digest} desk={desk} item={item} social={act.social} onEdit={onEdit} />
      </>
    );
    case "person": return canFollowUp(desk) && act.contactId ? <PersonActions desk={desk} act={act} onEdit={onEdit} /> : null;
  }
}

function hasActions(desk: Desk, { act }: InboxItem): boolean {
  if (act.kind === "person") return canFollowUp(desk) && act.contactId !== null;
  if (act.kind === "social") return desk.prospects?.view.observer === false;
  return act.kind !== "none";
}

function Screenshot({ src }: { src: string }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" aria-label="Enlarge screenshot" onClick={() => dialogRef.current?.showModal()}
        className="block w-full overflow-hidden rounded-panel border border-border">
        <img src={src} alt="" className="max-h-96 w-full object-cover object-top" />
      </button>
      <dialog ref={dialogRef} aria-label="Screenshot" {...{ closedby: "any" }} className="m-auto max-w-[95vw] rounded-panel bg-popover p-4 backdrop:bg-background/80">
        <img src={src} alt="What the agent prepared in Chrome" className="max-h-[80vh] max-w-full object-contain" />
        <div className="pt-3"><Button onClick={() => dialogRef.current?.close()}>Close</Button></div>
      </dialog>
    </>
  );
}

function Media({ asset, screenshot }: Pick<InboxItem, "asset" | "screenshot">) {
  if (screenshot) return <Screenshot src={screenshot} />;
  if (!asset?.streamAvailable || !asset.format.startsWith("video/")) return null;
  return (
    <video controls playsInline preload="metadata" aria-label="Video" src={asset.streamUrl}
      className="max-h-[60vh] max-w-full rounded-panel bg-secondary">
      <track kind="captions" />
    </video>
  );
}

function Quiet({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}

function Words({ children }: { children: string }) {
  return <p className="text-base/7 whitespace-pre-wrap wrap-anywhere">{children}</p>;
}

function Content({ desk, item, headingRef }: { desk: Desk; item: InboxItem; headingRef: Ref<HTMLHeadingElement> | undefined }) {
  const { act, title, meta, signedOut, outcome, why, incoming, body, firstReply, links, copies, notes, details } = item;
  const followup = act.kind === "person" && (act.followup?.status === "open" || item.group === "done") ? act.followup : null;
  return (
    <div className="max-w-2xl space-y-8">
      <header className="space-y-2">
        <h2 ref={headingRef} tabIndex={-1} className="text-xl font-semibold wrap-anywhere outline-none lg:text-2xl">{title}</h2>
        {meta ? <p className="text-sm text-muted-foreground wrap-anywhere">{meta}</p> : null}
        {outcome && outcome !== item.word?.text ? <p className="text-sm">{outcome}</p> : null}
        {outcome && outcome === item.word?.text ? <p className="text-sm"><Status tone={item.word.tone}>{outcome}</Status></p> : null}
        {act.kind === "none" ? <Held item={item} /> : null}
        {signedOut ? (
          <p className="flex flex-wrap items-center gap-x-3 text-sm text-warn">
            {signedOut} is signed out.
            <Button onClick={() => desk.go("accounts")}>Open accounts</Button>
          </p>
        ) : null}
      </header>
      {why && item.group !== "done" && item.group !== "check" ? <div className="space-y-1"><Quiet>Why now</Quiet><p className="wrap-anywhere">{why}</p></div> : null}
      {incoming ? (
        <div className="space-y-2">
          <Quiet>They wrote</Quiet>
          <blockquote className="rounded-panel bg-secondary px-5 py-4"><Words>{incoming}</Words></blockquote>
        </div>
      ) : null}
      <Media asset={item.asset} screenshot={item.screenshot} />
      {followup ? (
        <div className="space-y-1">
          <p className="text-base/7 wrap-anywhere">{followup.next}</p>
          <Quiet>{followup.status === "done" ? `Done by ${followup.owner}` : `${followup.owner}, due ${formatDay(followup.due)}`}</Quiet>
        </div>
      ) : null}
      {body ? <div className="space-y-2">{act.kind === "triage" ? <Quiet>Your reply</Quiet> : null}<Words>{body}</Words></div> : null}
      {firstReply ? <div className="space-y-2"><Quiet>First reply</Quiet><Words>{firstReply}</Words></div> : null}
      {notes.map((note) => <p key={note} className="text-sm font-medium text-warn">{note}</p>)}
      {copies.length || links.length ? (
        <div className="flex flex-wrap items-center gap-3">
          {copies.map(({ label, value }) => <CopyButton key={label} label={label} value={value} />)}
          {links.map(({ label, href }) => (
            <a key={href} href={href} target="_blank" rel="noreferrer"
              className="inline-flex min-h-10 items-center rounded-md text-sm font-medium text-primary underline-offset-4 hover:underline">{label}</a>
          ))}
        </div>
      ) : null}
      {details.length ? (
        <Details label="Details">
          <Facts>{details.map(([label, value]) => <Fact key={label} label={label}><span className="whitespace-pre-wrap">{value}</span></Fact>)}</Facts>
        </Details>
      ) : null}
    </div>
  );
}

export function InboxMessage({ desk, item, headingRef, account, setAccount }: {
  desk: Desk;
  item: InboxItem;
  headingRef: Ref<HTMLHeadingElement> | undefined;
  account: string;
  setAccount: (id: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const { act } = item;
  const close = () => setEditing(false);
  if (editing && (act.kind === "person" || act.kind === "social")) {
    return (
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-6 lg:px-12 lg:py-10">
        {act.kind === "social" ? <SuggestionForm desk={desk} item={act.social} onClose={close} />
          : <FollowupForm desk={desk} followup={act.followup} contactId={act.contactId} next={act.next} onClose={close} />}
      </div>
    );
  }
  return (
    <>
      <article aria-label={`${item.who}${item.channel ? `, ${channelWord(item.channel)}` : ""}`} className="min-h-0 flex-1 overflow-y-auto px-5 py-6 lg:px-12 lg:py-10">
        <Content desk={desk} item={item} headingRef={headingRef} />
      </article>
      {hasActions(desk, item) ? (
        <div role="group" aria-label="Decision" className="shrink-0 border-t border-border px-5 py-3 lg:px-12 lg:py-4">
          <div className="flex max-w-2xl flex-wrap items-center gap-2">
            <Actions desk={desk} item={item} account={account} setAccount={setAccount} onEdit={() => setEditing(true)} />
          </div>
        </div>
      ) : null}
    </>
  );
}
