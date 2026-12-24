import { useRef, useState } from "react";
import { needsLogin } from "./accounts.ts";
import { AccountsView } from "./AccountsView.tsx";
import { ConsoleRail } from "./ConsoleRail.tsx";
import { type Desk, type Hold, type Ledger, loadProspects, type Notice, type Prospects, type View } from "./desk.ts";
import { formatProjectLabel } from "./format.ts";
import { inboxItems, isWaiting } from "./inbox-items.ts";
import { InboxView } from "./InboxView.tsx";
import { PeopleView } from "./PeopleView.tsx";
import { ResultsView } from "./ResultsView.tsx";
import { RestoreBackup } from "./SettingsBackup.tsx";
import { SettingsView } from "./SettingsView.tsx";
import { HoldBar } from "./StopControl.tsx";
import {
  CHANGED_SINCE_READ,
  type ConsoleBootstrap,
  type ConsoleClient,
  type ConsoleMutationResponse,
  type HqAgentPrompt,
  type ProductDetail,
} from "./types.ts";
import { Ask, Button } from "./ui.tsx";

export interface OperatorConsoleProps {
  initialBootstrap: ConsoleBootstrap;
  initialProduct: ProductDetail | null;
  initialPrompts?: HqAgentPrompt[];
  initialProspects?: Prospects | null;
  initialProspectError?: string;
  initialError?: string | null;
  client: ConsoleClient;
}

const CHANGED = "The ledger changed. Try again.";
const STOPPED = "Stopped by operator";
const OUTDATED = /^Stale prospecting review|^Refresh this social suggestion|no longer (?:pending|staged) or changed$/u;
const messageOf = (cause: unknown, otherwise: string) => !(cause instanceof Error) ? otherwise
  : OUTDATED.test(cause.message) ? CHANGED_SINCE_READ : cause.message;

function rehearsalOf(bootstrap: ConsoleBootstrap, detail: ProductDetail) {
  return bootstrap.mode.simulated && detail.mode.simulated && detail.gojiberry?.productId === detail.productId
    ? detail.gojiberry : null;
}

const holdOf = (bootstrap: ConsoleBootstrap, detail: ProductDetail | null): Hold =>
  bootstrap.lockdown?.locked ? "locked" : detail?.paused ? "paused" : null;

function useUnsaved() {
  const changedRef = useRef(false);
  const actRef = useRef<(() => void) | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const clear = () => {
    changedRef.current = false;
  };
  return {
    dialogRef,
    clear,
    mark: () => {
      changedRef.current = true;
    },
    leave: (act: () => void) => {
      if (!changedRef.current) return act();
      actRef.current = act;
      dialogRef.current?.showModal();
    },
    discard: () => {
      clear();
      actRef.current?.();
    },
  };
}

// spec/app/index.md, "Story: Browse the workspace"
function useDesk({
  initialBootstrap, initialProduct, initialPrompts = [], initialProspects, initialProspectError, initialError, client,
}: OperatorConsoleProps) {
  const [bootstrap, setBootstrap] = useState(initialBootstrap);
  const [detail, setDetail] = useState(initialProduct);
  const [prospects, setProspects] = useState(initialProspects ?? null);
  const [prospectError, setProspectError] = useState(initialProspectError ?? "");
  const [view, setView] = useState<View>("inbox");
  const [opened, setOpened] = useState<string | null>(null);
  const [reviewer, setReviewer] = useState(() => localStorage.getItem("reviewer") ?? "nubs-operator");
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<(Notice & { id: number }) | null>(
    initialError ? { tone: "error", text: initialError, id: 0 } : null,
  );

  const { dialogRef, discard, ...unsaved } = useUnsaved();
  const syncRef = useRef(0);
  const readRef = useRef(0);
  const turnRef = useRef(0);
  const say = (next: Notice | null) => setNotice((last) => next && { ...next, id: (last?.id ?? 0) + 1 });
  const hold = holdOf(bootstrap, detail);

  const sync = async (target: ProductDetail, refused = false) => {
    const turn = ++syncRef.current;
    try {
      const next = await loadProspects(client, target.productId, target.mode.simulated);
      if (turn !== syncRef.current) return;
      setProspects(next);
      if (!refused) setProspectError("");
    } catch (cause) {
      if (turn !== syncRef.current) return;
      setProspects(null);
      setProspectError(messageOf(cause, "The local pipeline was unavailable."));
    }
  };

  const done = (key: string) => setBusy((last) => last === key ? null : last);
  const run: Ledger["run"] = async (key, work, said) => {
    turnRef.current += 1;
    setBusy(key);
    say(null);
    try {
      const result = await work();
      if (said) say({ tone: "ok", text: typeof said === "string" ? said : said(result) });
      return result;
    } catch (cause) {
      say({ tone: "error", text: messageOf(cause, "The ledger refused this change.") });
      return null;
    } finally {
      done(key);
    }
  };

  const adopt = (result: ConsoleMutationResponse) => {
    if ((detail && result.detail.productId !== detail.productId) || result.detail.mode.simulated !== bootstrap.mode.simulated) {
      throw new Error(CHANGED);
    }
    turnRef.current += 1;
    setDetail((last) => last && last.productId !== result.detail.productId ? last : result.detail);
    setBootstrap((last) => ({
      ...last, portfolio: result.portfolio, lockdown: result.lockdown, suppressions: result.detail.suppressions,
    }));
    return result;
  };

  const load = async (productId: string, ledger: ConsoleBootstrap) => {
    const next = await client.loadProduct(productId);
    if (next.productId !== productId || next.mode.simulated !== ledger.mode.simulated) {
      throw new Error("Check the selected project and ledger mode.");
    }
    return next;
  };

  const renew = async (refused = false): Promise<Hold> => {
    const turn = turnRef.current;
    const read = ++readRef.current;
    const reads = Promise.all([client.loadBootstrap(), detail && load(detail.productId, bootstrap), detail && sync(detail, refused)]);
    const [ledger, product] = await reads.catch(() => []);
    if (!ledger || turn !== turnRef.current || read !== readRef.current || ledger.mode.simulated !== bootstrap.mode.simulated) return hold;
    setBootstrap(ledger);
    setDetail((last) => product && last?.productId === product.productId ? product : last);
    return holdOf(ledger, product ?? null);
  };

  const decide: Desk["decide"] = async (key, work, said) => {
    const synced = syncRef.current;
    let latest = true;
    const result = await run(key, async () => {
      const turn = turnRef.current;
      const next = await work();
      latest = turn === turnRef.current;
      return latest ? adopt(next) : next;
    }, said);
    if (result && latest) {
      if (synced === syncRef.current) await sync(result.detail);
    } else if (await renew() !== hold) say(null);
    return result !== null;
  };

  const open = async (productId: string) => {
    const next = await run(`product:${productId}`, () => load(productId, bootstrap));
    if (!next) return;
    unsaved.clear();
    setOpened(null);
    setDetail(next);
    await sync(next);
  };

  const refresh: Ledger["refresh"] = async () => {
    const next = await run("refresh", async () => {
      const turn = turnRef.current;
      const ledger = await client.loadBootstrap();
      const target = detail?.productId ?? ledger.defaultProductId;
      const product = target ? await load(target, ledger) : null;
      if (turn === turnRef.current) {
        setBootstrap(ledger);
        setDetail(product);
      }
      return { product };
    });
    if (next?.product) await sync(next.product);
    return next !== null;
  };

  const show = (next: View, itemId?: string) => {
    setView(next);
    setOpened(itemId ?? null);
    say(null);
    if (busy === null) void renew();
  };
  const select = (productId: string) => {
    if (productId === detail?.productId) show(view);
    else if (busy === null) unsaved.leave(() => void open(productId));
  };
  const go: Desk["go"] = (next, itemId) => next === view ? show(next, itemId) : unsaved.leave(() => show(next, itemId));

  const record = async <T,>(key: string, work: () => Promise<T>, target: ProductDetail): Promise<T | null> => {
    turnRef.current += 1;
    setBusy(key);
    setProspectError("");
    try {
      return await work();
    } catch (cause) {
      setProspectError(messageOf(cause, `${target.name} could not be updated.`));
      void renew(true).then((now) => now === hold ? undefined : setProspectError(""));
      return null;
    } finally {
      done(key);
    }
  };

  const ledger: Ledger = { client, bootstrap, busy, run, refresh, say };
  const desk: Desk | null = detail && {
    ...ledger,
    detail,
    snapshot: rehearsalOf(bootstrap, detail),
    prompts: initialPrompts,
    prospects: prospects?.view.productId === detail.productId ? prospects : null,
    prospectError,
    opened,
    unsaved,
    reviewer,
    hold,
    decide,
    prospect: async (...steps) => {
      const current = prospects?.view;
      if (!current || !client.updateProspecting || busy || hold || current.observer) return false;
      const saved = await record("prospecting", async () => {
        let { revision } = current;
        for (const step of steps) {
          const view = await client.updateProspecting?.(detail.productId, { ...step, revision, reviewer });
          if (!view) return false;
          revision = view.revision;
          syncRef.current += 1;
          setProspects((last) => ({ view, social: last?.social ?? [] }));
        }
        return true;
      }, detail);
      return saved === true;
    },
    suggest: async (input) => {
      if (!client.updateProspectSocial || busy || hold) return false;
      const saved = await record("prospect-social", async () => client.updateProspectSocial?.(detail.productId, input), detail);
      if (!saved) return false;
      await sync(detail);
      return true;
    },
    setReviewer: (name) => {
      localStorage.setItem("reviewer", name);
      setReviewer(name);
    },
    setRoster: (accountRoster) => setDetail((last) =>
      last?.gojiberry ? { ...last, gojiberry: { ...last.gojiberry, accountRoster } } : last),
    recheck: async () => {
      const found = await run("connections", () => client.loadConnections());
      if (found) setBootstrap((last) => ({ ...last, ...found }));
    },
    clearProspectError: () => setProspectError(""),
    go,
    select,
  };

  return {
    ledger, desk, view, hold, notice, dialogRef, discard, select, go,
    pause: () => detail ? decide("pause", () => client.pauseProduct(detail.productId, STOPPED), "") : undefined,
    resume: () => detail
      ? decide("resume", () => client.resumeProduct(detail.productId, "Resumed by operator"), "Sending can continue.") : undefined,
    lock: () => decide("lockdown", () => client.lockdownWorkspace(STOPPED, reviewer, detail?.productId), ""),
    unlock: () => decide("unlock", () =>
      client.unlockWorkspace("Resumed by operator", reviewer, detail?.productId), "Sending can continue."),
  };
}

const VIEWS = { inbox: InboxView, people: PeopleView, results: ResultsView, accounts: AccountsView, settings: SettingsView };

export function OperatorConsole(props: OperatorConsoleProps) {
  const at = useDesk(props);
  const { desk, notice, ledger: { bootstrap, busy, say } } = at;
  const project = desk ? formatProjectLabel(desk.detail.productId) : null;
  const Shown = VIEWS[at.view];
  return (
    <div className="relative flex h-dvh flex-col overflow-clip bg-card text-foreground lg:flex-row">
      <ConsoleRail
        desk={desk}
        bootstrap={bootstrap}
        view={at.view}
        waiting={desk ? inboxItems(desk).filter(isWaiting).length : 0}
        attention={desk ? needsLogin(desk) : false}
        busy={busy !== null}
        hold={at.hold}
        onSelect={at.select}
        onGo={at.go}
        onPause={() => void at.pause()}
        onLock={() => void at.lock()}
      />
      <main aria-label={project ?? "Console"} aria-busy={busy !== null} className="relative flex min-h-0 min-w-0 flex-1 flex-col pb-14 lg:pb-0">
        <HoldBar
          project={project}
          hold={at.hold}
          lockdown={bootstrap.lockdown}
          busy={busy !== null}
          onResume={() => void at.resume()}
          onUnlock={() => void at.unlock()}
        />
        {notice?.tone === "error" && notice.text ? (
          <div key={notice.id} role="alert" className="flex shrink-0 items-center justify-between gap-4 border-b border-border px-5 py-2 text-sm text-destructive">
            <span className="min-w-0 wrap-anywhere">{notice.text}</span>
            <Button kind="quiet" onClick={() => say(null)}>Dismiss</Button>
          </div>
        ) : null}
        {desk ? <Shown key={desk.detail.productId} desk={desk} /> : (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
            <h1 className="text-xl font-semibold">{bootstrap.portfolio.rows.length ? "Choose a project" : "No projects yet"}</h1>
            {bootstrap.mode.simulated && !bootstrap.portfolio.rows.length && at.ledger.client.importSharedState
              ? <RestoreBackup ledger={at.ledger} /> : null}
          </div>
        )}
        {notice?.tone === "ok" && notice.text ? (
          <p key={notice.id} role="status" data-notice="ok" className="pointer-events-none absolute bottom-36 left-1/2 z-30 max-w-[calc(100%-2.5rem)] -translate-x-1/2 truncate rounded-full bg-foreground px-5 py-2 text-sm font-medium text-background shadow-lg lg:right-8 lg:bottom-24 lg:left-auto lg:translate-x-0">
            {notice.text}
          </p>
        ) : null}
      </main>
      <Ask title="Discard your changes?" cancel="Keep editing" dialogRef={at.dialogRef}>
        {(close) => (
          <Button kind="danger" onClick={() => {
            close();
            at.discard();
          }}>Discard</Button>
        )}
      </Ask>
    </div>
  );
}
