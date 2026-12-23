import { type KeyboardEvent, useState } from "react";
import {
  type AccountRosterEntry,
  type ConsoleBootstrap,
  type ConsoleClient,
  type GojiberryApprovalItem,
  type GojiberrySnapshot,
  type HqPlaybooksSnapshot,
  type PortfolioSummary,
  type ProductDetail,
  type UpsertAccountRosterInput,
} from "./types.ts";
import { HqAccountsTab } from "./HqAccountsTab.tsx";
import { HqNextUpTab } from "./HqNextUpTab.tsx";
import { HqPipelineTab } from "./HqPipelineTab.tsx";
import { HqPlaybooksTab } from "./HqPlaybooksTab.tsx";
import {
  DEFAULT_HQ_PLAYBOOKS,
  type HqThemeSetting,
  applyThemePreference,
  buildPipelineRows,
  formatProjectLabel,
  nextTwoStateTheme,
  readInitialTheme,
  resolveRenderedTheme,
  sortProductIds,
} from "./hq-helpers.ts";

export interface CleanHqConsoleProps {
  bootstrap: ConsoleBootstrap;
  detail: ProductDetail | null;
  activeProductId: string | null;
  playbooks: HqPlaybooksSnapshot | null;
  reviewer: string;
  busyKey: string | null;
  notice: { tone: "ok" | "error"; text: string } | null;
  client: ConsoleClient;
  onSelectProduct: (productId: string) => void;
  onRefresh: () => void;
  onApproveGojiberryItem: (item: GojiberryApprovalItem) => void;
  onSkipGojiberryItem: (item: GojiberryApprovalItem) => void;
  onUpdatePortfolio: (portfolio: PortfolioSummary) => void;
  onDismissNotice: () => void;
  onSetNotice: (notice: { tone: "ok" | "error"; text: string } | null) => void;
  onSetBusyKey: (value: string | null) => void;
  onOpenClassic: () => void;
}

type HqTab = "next-up" | "pipeline" | "accounts" | "playbooks";

const TAB_ORDER: readonly HqTab[] = ["next-up", "pipeline", "accounts", "playbooks"];

function emptyGojiberrySnapshot(productId: string): GojiberrySnapshot {
  return {
    productId,
    hasData: false,
    armed: false,
    autoSend: false,
    sends: 0,
    signals: [],
    waves: [],
    warmTouches: [],
    variantMetrics: [],
    pixelTotals: {
      rawHits: 0,
      genuineOpens: 0,
      genuineClicks: 0,
      filteredInstantScanners: 0,
      filteredBotAgents: 0,
      filteredOther: 0,
      highIntentAlerts: 0,
    },
    pixelAlerts: [],
    contentQueue: [],
    wow: null,
    approvalQueue: [],
    cuaActions: [],
    accountRoster: [],
  };
}

function HqSidebar({
  projectIds,
  selectedProjectId,
  isArmed,
  liveSends,
  renderedTheme,
  busyKey,
  onSelectProduct,
  onToggleTheme,
  onOpenClassic,
}: {
  projectIds: readonly string[];
  selectedProjectId: string;
  isArmed: boolean;
  liveSends: number;
  renderedTheme: "light" | "dark";
  busyKey: string | null;
  onSelectProduct: (productId: string) => void;
  onToggleTheme: () => void;
  onOpenClassic: () => void;
}) {
  return (
    <aside
      data-hq-sidebar=""
      aria-label="Projects sidebar"
      className="flex shrink-0 flex-col justify-between border-b border-border lg:sticky lg:top-0 lg:h-screen lg:w-60 lg:border-r lg:border-b-0"
    >
      <div className="p-4">
        <div className="flex items-center justify-between px-2 py-1">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold tracking-tight text-foreground">AutoGTM</span>
            <span className="rounded border border-border bg-secondary px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
              HQ
            </span>
          </div>
        </div>

        <nav aria-label="Projects" className="mt-5 space-y-1">
          <div className="px-2 pb-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Projects
          </div>
          {projectIds.map((pid) => {
            const active = pid === selectedProjectId;
            return (
              <button
                key={pid}
                type="button"
                disabled={busyKey !== null}
                aria-current={active ? "page" : undefined}
                onClick={() => onSelectProduct(pid)}
                className={
                  active
                    ? "flex w-full items-center justify-between rounded-md bg-secondary px-2.5 py-2 text-left text-xs font-medium text-foreground"
                    : "flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-xs font-medium text-muted-foreground transition-colors hover:bg-secondary/60 hover:text-foreground"
                }
              >
                <span className="truncate">{formatProjectLabel(pid)}</span>
                <span
                  aria-hidden="true"
                  className={
                    active ? "size-1.5 rounded-full bg-foreground" : "size-1.5 rounded-full bg-border"
                  }
                />
              </button>
            );
          })}
        </nav>
      </div>

      <div className="space-y-2 border-t border-border p-4">
        <div className="flex items-center gap-2 rounded-md border border-border bg-card px-2.5 py-2 text-xs font-medium text-foreground">
          <span
            aria-hidden="true"
            className={isArmed ? "size-2 shrink-0 rounded-full bg-warn" : "size-2 shrink-0 rounded-full bg-ok"}
          />
          <span className="truncate font-mono text-xs tabular-nums">
            {isArmed ? "ARMED" : "DISARMED"} · {liveSends} LIVE SENDS
          </span>
        </div>

        <div className="space-y-1.5">
          <button
            type="button"
            onClick={onToggleTheme}
            className="flex w-full items-center justify-between rounded-md border border-border bg-card px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
          >
            <span>Appearance</span>
            <span className="text-foreground">{renderedTheme === "dark" ? "Light Mode" : "Dark Mode"}</span>
          </button>
          <button
            type="button"
            onClick={onOpenClassic}
            className="w-full rounded-md border border-border bg-card px-2.5 py-1.5 text-left text-xs font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
          >
            Classic Audit View
          </button>
        </div>
      </div>
    </aside>
  );
}

export function CleanHqConsole({
  bootstrap,
  detail,
  activeProductId,
  playbooks,
  busyKey,
  notice,
  client,
  onSelectProduct,
  onRefresh,
  onApproveGojiberryItem,
  onSkipGojiberryItem,
  onUpdatePortfolio,
  onDismissNotice,
  onSetNotice,
  onSetBusyKey,
  onOpenClassic,
}: CleanHqConsoleProps) {
  const [activeTab, setActiveTab] = useState<HqTab>("next-up");
  const [theme, setTheme] = useState<HqThemeSetting>(() => readInitialTheme());
  const [accountsByProject, setAccountsByProject] = useState<Record<string, AccountRosterEntry[]>>({});

  const resolvedPlaybooks = playbooks ?? DEFAULT_HQ_PLAYBOOKS;
  const selectedProjectId = activeProductId ?? detail?.productId ?? bootstrap.defaultProductId ?? "alpha-phone";
  const projectId = detail?.productId ?? selectedProjectId;
  const snapshot = detail?.gojiberry ?? emptyGojiberrySnapshot(projectId);
  const isArmed = Boolean(detail?.armed || snapshot.armed);
  const liveSends = snapshot.sends;
  const projectIds = sortProductIds(bootstrap.portfolio.rows.map((row) => row.product));
  const accounts = accountsByProject[projectId] ?? snapshot.accountRoster ?? [];
  const pendingCount = snapshot.approvalQueue.filter((item) => item.status === "pending").length;
  const stagedCuaCount = snapshot.cuaActions.filter((a) => a.status === "staged_ready_for_click").length;
  const pipelineCount = buildPipelineRows(snapshot).length;
  const readyAccountsCount = accounts.filter((a) => a.loginStatus === "ready").length;
  const starterCampaigns = resolvedPlaybooks.projectPlaybooks[projectId]?.campaigns ?? [];
  const renderedTheme = resolveRenderedTheme(theme);

  const handleToggleTheme = () => {
    const next = nextTwoStateTheme(theme);
    applyThemePreference(next);
    setTheme(next);
  };

  const handleTabKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    const index = TAB_ORDER.indexOf(activeTab);
    const delta = event.key === "ArrowRight" ? 1 : -1;
    const nextTab = TAB_ORDER[(index + delta + TAB_ORDER.length) % TAB_ORDER.length];
    if (nextTab) setActiveTab(nextTab);
  };

  const handleSaveAccount = async (input: UpsertAccountRosterInput): Promise<boolean> => {
    if (!client.upsertAccount) {
      onSetNotice({ tone: "error", text: "Accounts roster API is not connected" });
      return false;
    }
    onSetBusyKey("account-save");
    onSetNotice(null);
    try {
      const res = await client.upsertAccount(input);
      setAccountsByProject((prev) => ({ ...prev, [input.projectId]: res.accounts }));
      onSetNotice({
        tone: "ok",
        text: `Saved ${res.entry.label} (${res.entry.chromeProfile}) — 0 passwords stored`,
      });
      return true;
    } catch (error) {
      onSetNotice({ tone: "error", text: error instanceof Error ? error.message : "Failed to save account" });
      return false;
    } finally {
      onSetBusyKey(null);
    }
  };

  const handleExportJson = async (): Promise<string | null> => {
    if (!client.exportSharedState) {
      onSetNotice({ tone: "error", text: "Export API is not connected" });
      return null;
    }
    onSetBusyKey("export-json");
    onSetNotice(null);
    try {
      const data = await client.exportSharedState();
      const text = JSON.stringify(data, null, 2);
      onSetNotice({ tone: "ok", text: "Exported zero-secret shared state JSON for Shaw" });
      return text;
    } catch (error) {
      onSetNotice({ tone: "error", text: error instanceof Error ? error.message : "Export failed" });
      return null;
    } finally {
      onSetBusyKey(null);
    }
  };

  const handleImportJson = async (rawJson: string): Promise<boolean> => {
    if (!client.importSharedState) {
      onSetNotice({ tone: "error", text: "Import API is not connected" });
      return false;
    }
    onSetBusyKey("import-json");
    onSetNotice(null);
    try {
      const parsed: unknown = JSON.parse(rawJson);
      const res = await client.importSharedState(parsed);
      onUpdatePortfolio(res.portfolio);
      onSetNotice({
        tone: "ok",
        text: `Imported ${res.projectsTotal} projects (${res.signalsImported} signals) · 0 live sends`,
      });
      return true;
    } catch (error) {
      onSetNotice({ tone: "error", text: error instanceof Error ? error.message : "Invalid snapshot JSON" });
      return false;
    } finally {
      onSetBusyKey(null);
    }
  };

  const tabs: ReadonlyArray<{ id: HqTab; label: string; badge?: string }> = [
    { id: "next-up", label: "Next Up", badge: String(pendingCount + stagedCuaCount) },
    { id: "pipeline", label: "Pipeline", badge: String(pipelineCount) },
    { id: "accounts", label: "Accounts & Profiles", badge: `${readyAccountsCount}/${accounts.length}` },
    { id: "playbooks", label: "Playbooks & Share" },
  ];

  return (
    <div
      data-hq-shell=""
      data-hq-theme={theme}
      className="flex min-h-screen flex-col bg-background text-foreground lg:flex-row"
    >
      <HqSidebar
        projectIds={projectIds}
        selectedProjectId={selectedProjectId}
        isArmed={isArmed}
        liveSends={liveSends}
        renderedTheme={renderedTheme}
        busyKey={busyKey}
        onSelectProduct={onSelectProduct}
        onToggleTheme={handleToggleTheme}
        onOpenClassic={onOpenClassic}
      />

      <main className="min-w-0 flex-1">
        <div className="mx-auto max-w-6xl px-6 py-7 lg:px-10">
          <header className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <h1 className="text-xl font-semibold tracking-tight text-foreground">
                {formatProjectLabel(projectId)}
              </h1>
              <p className="text-xs text-muted-foreground tabular-nums">
                {pipelineCount} pipeline leads · {stagedCuaCount} CUA staged · {pendingCount} pending review
              </p>
            </div>

            <button
              type="button"
              disabled={busyKey !== null}
              onClick={onRefresh}
              className="rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground disabled:opacity-45"
            >
              {busyKey === "refresh" ? "Refreshing..." : "Refresh"}
            </button>
          </header>

          {notice ? (
            <div
              role={notice.tone === "error" ? "alert" : "status"}
              className={
                notice.tone === "error"
                  ? "mt-4 flex items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive-wash px-4 py-2.5 text-xs text-destructive"
                  : "mt-4 flex items-center justify-between gap-3 rounded-lg border border-ok/30 bg-ok-wash px-4 py-2.5 text-xs text-ok"
              }
            >
              <span>{notice.text}</span>
              <button
                type="button"
                onClick={onDismissNotice}
                className="rounded border border-current/25 px-2 py-0.5 text-xs"
              >
                Dismiss
              </button>
            </div>
          ) : null}

          <div
            role="tablist"
            aria-label="HQ workspace sections"
            onKeyDown={handleTabKeyDown}
            className="mt-6 flex items-center gap-6 overflow-x-auto border-b border-border"
          >
            {tabs.map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  id={`hq-tab-${tab.id}`}
                  type="button"
                  role="tab"
                  data-hq-tab=""
                  aria-selected={selected}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setActiveTab(tab.id)}
                  className={
                    selected
                      ? "flex shrink-0 items-center gap-2 pb-3 text-sm font-medium text-foreground"
                      : "flex shrink-0 items-center gap-2 pb-3 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
                  }
                >
                  <span>{tab.label}</span>
                  {tab.badge ? (
                    <span className="rounded-full bg-secondary px-2 py-0.5 text-xs tabular-nums text-muted-foreground">
                      {tab.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          <div role="tabpanel" aria-labelledby={`hq-tab-${activeTab}`} className="mt-6">
            {activeTab === "next-up" ? (
              <HqNextUpTab
                snapshot={snapshot}
                campaigns={starterCampaigns}
                busyKey={busyKey}
                onApproveItem={onApproveGojiberryItem}
                onSkipItem={onSkipGojiberryItem}
              />
            ) : null}

            {activeTab === "pipeline" ? <HqPipelineTab snapshot={snapshot} /> : null}

            {activeTab === "accounts" ? (
              <HqAccountsTab
                key={projectId}
                projectId={projectId}
                accounts={accounts}
                busyKey={busyKey}
                onSaveAccount={handleSaveAccount}
              />
            ) : null}

            {activeTab === "playbooks" ? (
              <HqPlaybooksTab
                key={projectId}
                projectId={projectId}
                playbooks={resolvedPlaybooks}
                wow={snapshot.wow}
                busyKey={busyKey}
                onExportJson={handleExportJson}
                onImportJson={handleImportJson}
              />
            ) : null}
          </div>
        </div>
      </main>
    </div>
  );
}
