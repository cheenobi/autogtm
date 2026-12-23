import { useState } from "react";
import {
  type AccountRosterEntry,
  type ConsoleBootstrap,
  type ConsoleClient,
  type CreativeAsset,
  type DomainAuditItem,
  type GojiberryApprovalItem,
  type GojiberrySnapshot,
  type HqPlaybooksSnapshot,
  type PortfolioSummary,
  type ProductDetail,
  type SyncedFounderMeeting,
  type UpsertAccountRosterInput,
} from "./types.ts";
import { HqAccountsView } from "./HqAccountsView.tsx";
import { HqAgentSyncView } from "./HqAgentSyncView.tsx";
import { HqCampaignsView } from "./HqCampaignsView.tsx";
import { HqInboxView } from "./HqInboxView.tsx";
import { HqNavRail } from "./HqNavRail.tsx";
import { HqPeopleView } from "./HqPeopleView.tsx";
import {
  DEFAULT_HQ_PLAYBOOKS,
  type ChannelKey,
  type HqThemeSetting,
  type NavSelection,
  applyThemePreference,
  buildInboxMessages,
  buildPipelineRows,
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
  initialDomains?: DomainAuditItem[] | null;
  initialMeetings?: SyncedFounderMeeting[] | null;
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

function computeChannelCounts(messages: ReturnType<typeof buildInboxMessages>): Record<ChannelKey, number> {
  const activeItems = messages.filter((m) => m.bucket === "review" || m.bucket === "staged");
  return {
    all: activeItems.length,
    email: activeItems.filter((m) => m.channelKey === "email").length,
    x: activeItems.filter((m) => m.channelKey === "x").length,
    linkedin: activeItems.filter((m) => m.channelKey === "linkedin").length,
    messaging: activeItems.filter((m) => m.channelKey === "messaging").length,
    social: activeItems.filter((m) => m.channelKey === "social").length,
    reddit: activeItems.filter((m) => m.channelKey === "reddit").length,
    luma: activeItems.filter((m) => m.channelKey === "luma").length,
    github: activeItems.filter((m) => m.channelKey === "github").length,
  };
}

function CleanHqMainContent({
  selection,
  projectId,
  messages,
  accounts,
  assets,
  snapshot,
  resolvedPlaybooks,
  domains,
  domainsLoading,
  meetings,
  meetingsLoading,
  busyKey,
  onApproveGojiberryItem,
  onSkipGojiberryItem,
  onOpenAccounts,
  onSaveAccount,
  onRefreshDomains,
  onCheckDomain,
  onExportJson,
  onImportJson,
}: {
  selection: NavSelection;
  projectId: string;
  messages: ReturnType<typeof buildInboxMessages>;
  accounts: AccountRosterEntry[];
  assets: readonly CreativeAsset[];
  snapshot: GojiberrySnapshot;
  resolvedPlaybooks: HqPlaybooksSnapshot;
  domains: DomainAuditItem[] | null;
  domainsLoading: boolean;
  meetings: SyncedFounderMeeting[] | null;
  meetingsLoading: boolean;
  busyKey: string | null;
  onApproveGojiberryItem: (item: GojiberryApprovalItem) => void;
  onSkipGojiberryItem: (item: GojiberryApprovalItem) => void;
  onOpenAccounts: () => void;
  onSaveAccount: (input: UpsertAccountRosterInput) => Promise<boolean>;
  onRefreshDomains: () => void;
  onCheckDomain: (domain: string) => Promise<DomainAuditItem | null>;
  onExportJson: () => Promise<string | null>;
  onImportJson: (rawJson: string) => Promise<boolean>;
}) {
  if (selection.kind === "channel") {
    return (
      <HqInboxView
        key={`${projectId}:${selection.channel}`}
        channel={selection.channel}
        messages={messages}
        accounts={accounts}
        variantMetrics={snapshot.variantMetrics}
        busyKey={busyKey}
        onApproveItem={onApproveGojiberryItem}
        onSkipItem={onSkipGojiberryItem}
        onOpenAccounts={onOpenAccounts}
      />
    );
  }
  if (selection.section === "people") {
    return <HqPeopleView key={projectId} snapshot={snapshot} />;
  }
  if (selection.section === "accounts") {
    return (
      <HqAccountsView
        key={projectId}
        projectId={projectId}
        accounts={accounts}
        domains={domains}
        domainsLoading={domainsLoading}
        busyKey={busyKey}
        onSaveAccount={onSaveAccount}
        onRefreshDomains={onRefreshDomains}
        onCheckDomain={onCheckDomain}
      />
    );
  }
  if (selection.section === "campaigns") {
    return (
      <HqCampaignsView
        key={projectId}
        projectId={projectId}
        playbooks={resolvedPlaybooks}
        variantMetrics={snapshot.variantMetrics}
        wow={snapshot.wow}
        assets={assets}
        snapshot={snapshot}
        busyKey={busyKey}
        onApproveItem={onApproveGojiberryItem}
        onSkipItem={onSkipGojiberryItem}
      />
    );
  }
  return (
    <HqAgentSyncView
      key={projectId}
      projectId={projectId}
      playbooks={resolvedPlaybooks}
      meetings={meetings}
      meetingsLoading={meetingsLoading}
      busyKey={busyKey}
      onExportJson={onExportJson}
      onImportJson={onImportJson}
    />
  );
}

export function CleanHqConsole({
  bootstrap,
  detail,
  activeProductId,
  playbooks,
  initialDomains,
  initialMeetings,
  busyKey,
  notice,
  client,
  onSelectProduct,
  onApproveGojiberryItem,
  onSkipGojiberryItem,
  onUpdatePortfolio,
  onDismissNotice,
  onSetNotice,
  onSetBusyKey,
  onOpenClassic,
}: CleanHqConsoleProps) {
  const [selection, setSelection] = useState<NavSelection>({ kind: "channel", channel: "all" });
  const [theme, setTheme] = useState<HqThemeSetting>(() => readInitialTheme());
  const [accountsByProject, setAccountsByProject] = useState<Record<string, AccountRosterEntry[]>>({});
  const [domains, setDomains] = useState<DomainAuditItem[] | null>(initialDomains ?? null);
  const [domainsLoading, setDomainsLoading] = useState(false);
  const [meetings, setMeetings] = useState<SyncedFounderMeeting[] | null>(initialMeetings ?? null);
  const [meetingsLoading, setMeetingsLoading] = useState(false);

  const resolvedPlaybooks = playbooks ?? DEFAULT_HQ_PLAYBOOKS;
  const selectedProjectId = detail?.productId ?? activeProductId ?? bootstrap.defaultProductId ?? "alpha-phone";
  const projectId = selectedProjectId;
  const snapshot = detail?.gojiberry ?? emptyGojiberrySnapshot(projectId);
  const isArmed = Boolean(detail?.armed || snapshot.armed);
  const liveSends = snapshot.sends;
  const projectIds = sortProductIds(bootstrap.portfolio.rows.map((row) => row.product));
  const accounts = accountsByProject[projectId] ?? snapshot.accountRoster ?? [];
  const messages = buildInboxMessages(snapshot, resolvedPlaybooks);
  const peopleCount = buildPipelineRows(snapshot).length;
  const campaignsCount = resolvedPlaybooks.projectPlaybooks[projectId]?.campaigns.length ?? 0;
  const renderedTheme = resolveRenderedTheme(theme);

  const channelCounts = computeChannelCounts(messages);

  const handleToggleTheme = () => {
    const next = nextTwoStateTheme(theme);
    applyThemePreference(next);
    setTheme(next);
  };

  const loadDomainsList = async (refresh = false): Promise<void> => {
    if (!client.loadDomains) return;
    setDomainsLoading(true);
    try {
      const res = await client.loadDomains({ refresh });
      setDomains(res.domains);
    } catch (error) {
      onSetNotice({ tone: "error", text: error instanceof Error ? error.message : "Failed to audit domains" });
    } finally {
      setDomainsLoading(false);
    }
  };

  const loadMeetingsList = async (): Promise<void> => {
    if (!client.loadMeetings) return;
    setMeetingsLoading(true);
    try {
      const res = await client.loadMeetings();
      setMeetings(res.meetings);
    } catch {
      setMeetings([]);
    } finally {
      setMeetingsLoading(false);
    }
  };

  const handleCheckDomain = async (rawDomain: string): Promise<DomainAuditItem | null> => {
    if (!client.checkDomain) {
      onSetNotice({ tone: "error", text: "Domain DNS audit API is unavailable" });
      return null;
    }
    onSetBusyKey("domain-check");
    onSetNotice(null);
    try {
      const res = await client.checkDomain(rawDomain);
      setDomains(res.domains);
      onSetNotice({
        tone: "ok",
        text: `Audited ${res.domain.domain} — Grade ${res.domain.grade} (${res.domain.score}/100)`,
      });
      return res.domain;
    } catch (error) {
      onSetNotice({ tone: "error", text: error instanceof Error ? error.message : "Failed to check domain" });
      return null;
    } finally {
      onSetBusyKey(null);
    }
  };

  const handleSelectNav = (next: NavSelection) => {
    setSelection(next);
    if (next.kind === "workspace" && next.section === "accounts" && domains === null && !domainsLoading) {
      void loadDomainsList(false);
    }
    if (next.kind === "workspace" && next.section === "agent" && meetings === null && !meetingsLoading) {
      void loadMeetingsList();
    }
  };

  const handleSaveAccount = async (input: UpsertAccountRosterInput): Promise<boolean> => {
    if (!client.upsertAccount) {
      onSetNotice({ tone: "error", text: "Accounts API is unavailable" });
      return false;
    }
    onSetBusyKey("account-save");
    onSetNotice(null);
    try {
      const res = await client.upsertAccount(input);
      setAccountsByProject((prev) => ({ ...prev, [input.projectId]: res.accounts }));
      onSetNotice({ tone: "ok", text: `Saved ${res.entry.label} (${res.entry.chromeProfile})` });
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
      onSetNotice({ tone: "error", text: "Export API is unavailable" });
      return null;
    }
    onSetBusyKey("export-json");
    onSetNotice(null);
    try {
      const data = await client.exportSharedState();
      const text = JSON.stringify(data, null, 2);
      onSetNotice({ tone: "ok", text: "Exported shared state JSON for Shaw" });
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
      onSetNotice({ tone: "error", text: "Import API is unavailable" });
      return false;
    }
    onSetBusyKey("import-json");
    onSetNotice(null);
    try {
      const parsed: unknown = JSON.parse(rawJson);
      const res = await client.importSharedState(parsed);
      onUpdatePortfolio(res.portfolio);
      onSetNotice({ tone: "ok", text: `Imported ${res.projectsTotal} projects` });
      return true;
    } catch (error) {
      onSetNotice({ tone: "error", text: error instanceof Error ? error.message : "Invalid snapshot JSON" });
      return false;
    } finally {
      onSetBusyKey(null);
    }
  };

  return (
    <div
      data-hq-shell=""
      data-hq-theme={theme}
      className="flex min-h-screen flex-col bg-background text-foreground lg:h-screen lg:flex-row lg:overflow-hidden"
    >
      <HqNavRail
        projectIds={projectIds}
        selectedProjectId={selectedProjectId}
        selection={selection}
        channelCounts={channelCounts}
        peopleCount={peopleCount}
        accountsCount={accounts.length}
        campaignsCount={campaignsCount}
        isArmed={isArmed}
        liveSends={liveSends}
        renderedTheme={renderedTheme}
        busyKey={busyKey}
        onSelectProject={(pid) => {
          onSelectProduct(pid);
          if (selection.kind === "channel") setSelection({ kind: "channel", channel: "all" });
        }}
        onSelectNav={handleSelectNav}
        onToggleTheme={handleToggleTheme}
        onOpenClassic={onOpenClassic}
      />

      <main className="relative flex min-h-0 min-w-0 flex-1 flex-col lg:h-full">
        {notice ? (
          <div
            role={notice.tone === "error" ? "alert" : "status"}
            className="flex shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-5 py-2 text-xs"
          >
            <span className={notice.tone === "error" ? "text-destructive" : "text-foreground"}>
              {notice.text}
            </span>
            <button
              type="button"
              onClick={onDismissNotice}
              className="text-muted-foreground hover:text-foreground"
            >
              Dismiss
            </button>
          </div>
        ) : null}

        <CleanHqMainContent
          selection={selection}
          projectId={projectId}
          messages={messages}
          accounts={accounts}
          assets={detail?.assets ?? []}
          snapshot={snapshot}
          resolvedPlaybooks={resolvedPlaybooks}
          domains={domains}
          domainsLoading={domainsLoading}
          meetings={meetings}
          meetingsLoading={meetingsLoading}
          busyKey={busyKey}
          onApproveGojiberryItem={onApproveGojiberryItem}
          onSkipGojiberryItem={onSkipGojiberryItem}
          onOpenAccounts={() => handleSelectNav({ kind: "workspace", section: "accounts" })}
          onSaveAccount={handleSaveAccount}
          onRefreshDomains={() => void loadDomainsList(true)}
          onCheckDomain={handleCheckDomain}
          onExportJson={handleExportJson}
          onImportJson={handleImportJson}
        />
      </main>
    </div>
  );
}
