import { Input } from "@autogtm/design-system";
import { type KeyboardEvent, useState } from "react";
import { type Desk } from "./desk.ts";
import { formatProjectLabel } from "./format.ts";
import {
  canFollowUp, canPropose, channelWord, freeContacts, GROUPS, type InboxItem, inboxItems, isWaiting, nextProject,
} from "./inbox-items.ts";
import { FollowupForm, SuggestionForm } from "./InboxForms.tsx";
import { InboxMessage } from "./InboxMessage.tsx";
import { Button, Status } from "./ui.tsx";

type Form = "followup" | "social";
const FIELDS = "input, select, textarea, video, summary, dialog, form, [role=menu]";
const isTyping = () => document.activeElement?.matches("input, select, textarea") ?? false;

function takeFocus(row: HTMLElement | null): void {
  if (!isTyping()) row?.focus();
}
function keepFocus(row: HTMLElement | null): void {
  takeFocus(row);
}
function readOnPhone(heading: HTMLElement | null): void {
  if (!window.matchMedia("(min-width: 64rem)").matches) heading?.focus();
}

function NewMenu({ options, onPick }: { options: ReadonlyArray<{ form: Form; label: string }>; onPick: (form: Form) => void }) {
  const [open, setOpen] = useState(false);
  if (!options.length) return null;
  return (
    <div className="relative" onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }} onKeyDown={(event) => {
      if (event.key !== "Escape" || !open) return;
      setOpen(false);
      event.currentTarget.querySelector("button")?.focus();
    }}>
      <Button aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>New</Button>
      {open ? (
        <div role="menu" aria-label="New" className="absolute top-full right-0 z-10 mt-1 grid min-w-40 rounded-md border border-border bg-popover p-1 shadow-lg">
          {options.map(({ form, label }) => (
            <button key={form} type="button" role="menuitem" className="min-h-10 rounded-sm px-3 text-left text-sm hover:bg-secondary"
              onClick={() => {
                setOpen(false);
                onPick(form);
              }}>{label}</button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function Row({ item, current, focus, onOpen }: {
  item: InboxItem;
  current: boolean;
  focus: ((row: HTMLElement | null) => void) | undefined;
  onOpen: () => void;
}) {
  return (
    <li>
      <button ref={current ? focus : undefined} type="button" aria-current={current || undefined} tabIndex={current ? 0 : -1} onClick={onOpen}
        className="block w-full space-y-1 rounded-md px-4 py-3 text-left -outline-offset-2 hover:bg-secondary aria-current:bg-accent">
        <span className="flex items-baseline justify-between gap-3">
          <span className="truncate font-medium">{item.who}</span>
          <span className="shrink-0 text-sm text-muted-foreground">{item.channel ? channelWord(item.channel) : null}</span>
        </span>
        <span className="block truncate text-sm text-muted-foreground">{item.line}</span>
        {item.word ? <span className="block text-sm"><Status tone={item.word.tone}>{item.word.text}</Status></span> : null}
      </button>
    </li>
  );
}

function Trouble({ desk }: { desk: Desk }) {
  if (!desk.prospectError) return null;
  return (
    <div role="alert" className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-2 text-sm text-destructive">
      <span className="min-w-0 wrap-anywhere">{desk.prospectError}</span>
      {desk.prospects ? null : <Button disabled={desk.busy !== null} onClick={() => void desk.refresh()}>Try again</Button>}
    </div>
  );
}

function NothingWaiting({ desk }: { desk: Desk }) {
  const next = nextProject(desk);
  return (
    <div className="space-y-4 px-4 py-3">
      <p className="text-muted-foreground">Nothing to review.</p>
      {next ? <Button onClick={() => desk.select(next.product)}>Review {formatProjectLabel(next.product)} next</Button> : null}
    </div>
  );
}

export function InboxView({ desk }: { desk: Desk }) {
  const [done, setDone] = useState(false);
  const [query, setQuery] = useState("");
  const [channel, setChannel] = useState("");
  const items = inboxItems(desk);
  const [at, setAt] = useState({ id: desk.opened ?? "", index: 0, waiting: false });
  const [opened, setOpened] = useState(() => items.some((item) => item.id === desk.opened));
  const [form, setForm] = useState<Form | null>(null);
  const [edit, setEdit] = useState("");
  const [account, setAccount] = useState("");
  const { leave } = desk.unsaved;

  const scoped = items.filter((item) => (item.group === "done") === done);
  const channels = [...new Set(scoped.flatMap((item) => item.channel ? channelWord(item.channel) : []))].sort();
  const chosen = channels.includes(channel) ? channel : "";
  const needle = query.trim().toLowerCase();
  const visible = scoped.filter((item) => (!chosen || (item.channel && channelWord(item.channel) === chosen)) &&
    (!needle || [item.who, item.title, item.line, item.meta, item.body, item.incoming].some((text) => text?.toLowerCase().includes(needle))));
  const held = visible.find((item) => item.id === at.id);
  const snoozed = at.waiting && held?.group === "later";
  const selected = (snoozed ? null : held) ?? visible[Math.min(at.index, visible.length - 1)] ?? null;
  const index = selected ? visible.indexOf(selected) : 0;
  const waiting = selected !== null && isWaiting(selected);
  if (selected && (selected.id !== at.id || index !== at.index || waiting !== at.waiting)) setAt({ id: selected.id, index, waiting });

  const groups = done ? [{ group: "done", title: "" }] : GROUPS.filter(({ group }) => visible.some((item) => item.group === group));
  const options: Array<{ form: Form; label: string }> = desk.hold ? [] : [
    ...(canFollowUp(desk) && desk.prospects && freeContacts(desk.prospects.view).length ? [{ form: "followup" as const, label: "Follow-up" }] : []),
    ...(canPropose(desk) ? [{ form: "social" as const, label: "Suggestion" }] : []),
  ];
  const read = (item: InboxItem) => {
    setAt({ id: item.id, index: visible.indexOf(item), waiting: isWaiting(item) });
    setForm(null);
    setEdit("");
  };
  const back = () => {
    setOpened(false);
    setForm(null);
    setEdit("");
  };
  const show = (toDone: boolean) => {
    back();
    setDone(toDone);
    setAt({ id: "", index: 0, waiting: false });
  };
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const { target, key } = event;
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.nativeEvent.isComposing || form || !selected) return;
    if (!(target instanceof Element) || target.closest(FIELDS)) return;
    const step = key === "j" || key === "ArrowDown" ? 1 : key === "k" || key === "ArrowUp" ? -1 : 0;
    const next = visible[index + step];
    if (step && next) {
      event.preventDefault();
      leave(() => read(next));
    } else if (key === "Escape" && opened) leave(back);
  };
  const reading = (opened && selected !== null) || form !== null;

  return (
    <section aria-label="Inbox" onKeyDown={onKeyDown} className="flex min-h-0 flex-1 flex-col">
      <Trouble desk={desk} />
      <div className="flex min-h-0 flex-1">
        <div className={`min-h-0 w-full flex-col lg:flex lg:w-88 lg:shrink-0 ${selected ?? form ? "lg:border-r lg:border-border" : ""} ${reading ? "hidden" : "flex"}`}>
          <div className="shrink-0 space-y-4 px-5 pt-8 pb-3 lg:pt-10">
            <header className="flex min-h-10 items-center justify-between gap-3">
              <h1 className="text-2xl font-semibold tracking-tight">Inbox</h1>
              <NewMenu options={options} onPick={(next) => leave(() => {
                setEdit("");
                setForm(next);
              })} />
            </header>
            <div role="group" aria-label="Show" className="flex gap-5">
              {[false, true].map((value) => (
                <button key={String(value)} type="button" aria-pressed={done === value} onClick={() => leave(() => show(value))}
                  className="min-h-10 border-b-2 border-transparent text-sm font-medium text-muted-foreground hover:text-foreground aria-pressed:border-primary aria-pressed:text-foreground">
                  {value ? "Done" : "To do"}
                </button>
              ))}
            </div>
            {scoped.length > 5 || query || chosen ? (
              <div className="flex flex-wrap gap-2">
                <Input type="search" aria-label="Search" placeholder="Search" value={query} onChange={({ target: { value } }) => leave(() => setQuery(value))}
                  className="min-h-10 min-w-32 flex-1 rounded-md border border-input bg-background px-3 text-base sm:text-sm" />
                {channels.length > 1 ? (
                  <select aria-label="Channel" value={chosen} onChange={({ target: { value } }) => leave(() => setChannel(value))}
                    className="min-h-10 max-w-36 rounded-md border border-input bg-background px-2 text-sm">
                    <option value="">All channels</option>
                    {channels.map((name) => <option key={name}>{name}</option>)}
                  </select>
                ) : null}
              </div>
            ) : null}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-1 pb-6">
            {!done && !needle && !chosen && !visible.some(isWaiting) ? desk.prospectError ? null : <NothingWaiting desk={desk} />
              : visible.length === 0 ? <p className="px-4 py-3 text-muted-foreground">{scoped.length ? "No matches." : "Nothing here yet."}</p> : null}
            {groups.map(({ group, title }) => (
              <section key={group} aria-label={title || "Done"} className="pb-4">
                {title && groups.length > 1 ? <h2 className="px-4 pt-2 pb-1 text-sm font-medium text-muted-foreground">{title}</h2> : null}
                <ul className="space-y-0.5">
                  {visible.filter((item) => item.group === group).map((item) => (
                    <Row key={item.id} item={item} current={item === selected && form === null} focus={edit ? undefined : opened ? keepFocus : takeFocus}
                      onOpen={() => leave(() => {
                        read(item);
                        setOpened(true);
                      })} />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>
        {selected ?? form ? (
          <div className={`min-h-0 min-w-0 flex-1 flex-col lg:flex ${reading ? "flex" : "hidden"}`}>
            <div className="shrink-0 px-1 pt-2 lg:hidden"><Button kind="quiet" onClick={() => leave(back)}>Back</Button></div>
            {form ? (
              <div className="min-h-0 flex-1 overflow-y-auto px-5 py-6 lg:px-12 lg:py-10">
                {form === "social" ? <SuggestionForm desk={desk} item={null} onClose={back} /> : (
                  <FollowupForm desk={desk} followup={null} contactId={null} next="" onClose={back} />
                )}
              </div>
            ) : selected ? (
              <InboxMessage key={selected.id} desk={desk} item={selected} headingRef={opened ? readOnPhone : undefined} account={account} setAccount={setAccount}
                editing={edit === selected.id} setEditing={(on) => setEdit(on ? selected.id : "")} />
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}
