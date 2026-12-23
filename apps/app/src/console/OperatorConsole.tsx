import { useRef, useState } from "react";
import { needsLogin } from "./accounts.ts";
import { AccountsView } from "./AccountsView.tsx";
import { ConsoleRail } from "./ConsoleRail.tsx";
import { type Desk, type Notice, type Prospects, type View } from "./desk.ts";
import { formatProjectLabel } from "./format.ts";
import { inboxItems, isWaiting } from "./inbox-items.ts";
import { InboxView } from "./InboxView.tsx";
import { PeopleView } from "./PeopleView.tsx";
import { ResultsView } from "./ResultsView.tsx";
import { SettingsView } from "./SettingsView.tsx";
import { HoldBar } from "./StopControl.tsx";
import {
  type ConsoleBootstrap,
  type ConsoleClient,
  type ConsoleMutationResponse,
  type HqPlaybooksSnapshot,
  type ProductDetail,
} from "./types.ts";
import { Button } from "./ui.tsx";

export interface OperatorConsoleProps {
  initialBootstrap: ConsoleBootstrap;
  initialProduct: ProductDetail | null;
  initialPlaybooks?: HqPlaybooksSnapshot | null;
  initialProspects?: Prospects | null;
  initialError?: string | null;
  client: ConsoleClient;
}

const CHANGED = "The ledger changed. Refresh before continuing.";
const messageOf = (cause: unknown, otherwise: string) => cause instanceof Error ? cause.message : otherwise;

function rehearsalOf(bootstrap: ConsoleBootstrap, detail: ProductDetail) {
  return bootstrap.mode.simulated && detail.mode.simulated && detail.gojiberry?.productId === detail.productId
    ? detail.gojiberry : null;
}

async function loadProspects(client: ConsoleClient, detail: ProductDetail): Promise<Prospects | null> {
  if (!client.loadProspecting) return null;
  const [view, queue] = await Promise.all([
    client.loadProspecting(detail.productId),
    client.loadProspectSocial?.(detail.productId),
  ]);
  if (view.productId !== detail.productId || view.simulated !== detail.mode.simulated) {
    throw new Error("Check the selected project and ledger mode.");
  }
  return { view, social: queue?.items ?? [] };
}

// spec/app/index.md, "Story: Browse the workspace"
function useDesk({ initialBootstrap, initialProduct, initialPlaybooks, initialProspects, initialError, client }: OperatorConsoleProps) {
  const [bootstrap, setBootstrap] = useState(initialBootstrap);
  const [detail, setDetail] = useState(initialProduct);
  const [prospects, setProspects] = useState(initialProspects ?? null);
  const [prospectError, setProspectError] = useState("");
  const [view, setView] = useState<View>("inbox");
  const [reviewer, setReviewer] = useState(() => localStorage.getItem("reviewer") ?? "nubs-operator");
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<(Notice & { id: number }) | null>(
    initialError ? { tone: "error", text: initialError, id: 0 } : null,
  );

  const syncedRef = useRef(initialProduct?.productId);
  const say = (next: Notice | null) => setNotice((last) => next && { ...next, id: (last?.id ?? 0) + 1 });
  const hold: Desk["hold"] = bootstrap.lockdown?.locked ? "locked" : detail?.paused ? "paused" : null;

  const sync = async (target: ProductDetail) => {
    syncedRef.current = target.productId;
    try {
      const next = await loadProspects(client, target);
      if (syncedRef.current !== target.productId) return;
      setProspects(next);
      setProspectError("");
    } catch (cause) {
      if (syncedRef.current !== target.productId) return;
      setProspects(null);
      setProspectError(messageOf(cause, "The local pipeline was unavailable."));
    }
  };

  const run: Desk["run"] = async (key, work, said) => {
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
      setBusy(null);
    }
  };

  const adopt = (result: ConsoleMutationResponse) => {
    if ((detail && result.detail.productId !== detail.productId) || result.detail.mode.simulated !== bootstrap.mode.simulated) {
      throw new Error(CHANGED);
    }
    setDetail(result.detail);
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

  const decide: Desk["decide"] = async (key, work, said) => {
    const result = await run(key, async () => adopt(await work()), said);
    if (result) await sync(result.detail);
    else if (detail) {
      const fresh = await load(detail.productId, bootstrap).catch(() => detail);
      setDetail((last) => last?.productId === fresh.productId ? fresh : last);
    }
    return result !== null;
  };

  const select = async (productId: string) => {
    const next = await run(`product:${productId}`, () => load(productId, bootstrap));
    if (!next) return;
    setDetail(next);
    await sync(next);
  };

  const refresh = async () => {
    const next = await run("refresh", async () => {
      const ledger = await client.loadBootstrap();
      const target = detail?.productId ?? ledger.defaultProductId;
      const product = target ? await load(target, ledger) : null;
      setBootstrap(ledger);
      setDetail(product);
      return { product };
    });
    if (next?.product) await sync(next.product);
    return next !== null;
  };

  const go = (next: View) => {
    setView(next);
    say(null);
    if (detail && (next === "people" || next === "inbox")) void sync(detail);
  };

  const record = async <T,>(key: string, work: () => Promise<T>, target: ProductDetail): Promise<T | null> => {
    setBusy(key);
    setProspectError("");
    try {
      return await work();
    } catch (cause) {
      setProspectError(messageOf(cause, `${target.name} could not be updated.`));
      return null;
    } finally {
      setBusy(null);
    }
  };

  const desk: Desk | null = detail && {
    client,
    bootstrap,
    detail,
    snapshot: rehearsalOf(bootstrap, detail),
    playbooks: rehearsalOf(bootstrap, detail) ? initialPlaybooks ?? null : null,
    prospects: prospects?.view.productId === detail.productId ? prospects : null,
    prospectError,
    reviewer,
    busy,
    hold,
    run,
    decide,
    prospect: async (input) => {
      const current = prospects?.view;
      if (!current || !client.updateProspecting || busy || hold || current.observer) return false;
      const saved = await record("prospecting", async () =>
        client.updateProspecting?.(detail.productId, { ...input, revision: current.revision, reviewer }), detail);
      if (!saved) return false;
      setProspects((last) => ({ view: saved, social: last?.social ?? [] }));
      return true;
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
    refresh,
    go,
    say,
  };

  return {
    bootstrap, desk, view, busy, hold, notice, say, select, refresh, go,
    pause: (reason: string) => detail
      ? decide("pause", () => client.pauseProduct(detail.productId, reason), "") : undefined,
    resume: () => detail
      ? decide("resume", () => client.resumeProduct(detail.productId, "Resumed by operator"), "Sending can continue.") : undefined,
    lock: (reason: string) => decide("lockdown", () => client.lockdownWorkspace(reason, reviewer, detail?.productId), ""),
    unlock: () => decide("unlock", () =>
      client.unlockWorkspace("Resumed by operator", reviewer, detail?.productId), "Sending can continue."),
  };
}

const VIEWS = { inbox: InboxView, people: PeopleView, results: ResultsView, accounts: AccountsView, settings: SettingsView };

export function OperatorConsole(props: OperatorConsoleProps) {
  const at = useDesk(props);
  const { desk, bootstrap, notice } = at;
  const project = desk ? formatProjectLabel(desk.detail.productId) : null;
  const Shown = VIEWS[at.view];
  return (
    <div className="flex h-dvh flex-col bg-card text-foreground lg:flex-row">
      <ConsoleRail
        desk={desk}
        bootstrap={bootstrap}
        view={at.view}
        waiting={desk ? inboxItems(desk).filter(isWaiting).length : 0}
        attention={desk ? needsLogin(desk) : false}
        busy={at.busy !== null}
        hold={at.hold}
        onSelect={(productId) => void at.select(productId)}
        onGo={at.go}
        onPause={(reason) => void at.pause(reason)}
        onLock={(reason) => void at.lock(reason)}
      />
      <main aria-label={project ?? "Console"} aria-busy={at.busy !== null} className="relative flex min-h-0 min-w-0 flex-1 flex-col pb-14 lg:pb-0">
        <HoldBar
          project={project}
          hold={at.hold}
          lockdown={bootstrap.lockdown}
          busy={at.busy !== null}
          onResume={() => void at.resume()}
          onUnlock={() => void at.unlock()}
        />
        {notice?.tone === "error" && notice.text ? (
          <div key={notice.id} role="alert" className="flex shrink-0 items-center justify-between gap-4 border-b border-border px-5 py-2 text-sm text-destructive lg:px-10">
            <span className="min-w-0 wrap-anywhere">{notice.text}</span>
            <Button kind="quiet" onClick={() => at.say(null)}>Dismiss</Button>
          </div>
        ) : null}
        {desk ? <Shown key={desk.detail.productId} desk={desk} /> : (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
            <h1 className="text-xl font-semibold">{bootstrap.portfolio.rows.length ? "Choose a project" : "No projects yet"}</h1>
          </div>
        )}
        {notice?.tone === "ok" && notice.text ? (
          <p key={notice.id} role="status" data-notice="ok" className="pointer-events-none absolute top-4 left-1/2 z-30 -translate-x-1/2 rounded-full bg-foreground px-5 py-2 text-sm font-medium text-background shadow-lg">
            {notice.text}
          </p>
        ) : null}
      </main>
    </div>
  );
}
