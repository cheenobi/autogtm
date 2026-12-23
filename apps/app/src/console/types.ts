import {
  type AccountRosterEntry,
  type AccountRosterResponse,
  type DomainCheckResponse,
  type DomainsAuditResponse,
  type GojiberryApprovalKind,
  type GojiberrySnapshot,
  type HqPlaybooksSnapshot,
  type SyncedMeetingsResponse,
  type UpsertAccountRosterInput,
} from "./gojiberry-types.ts";

export * from "./gojiberry-types.ts";

export interface ConsoleMode {
  simulated: boolean;
  principal: string;
  time: number;
}

export interface LockdownState {
  locked: boolean;
  reviewer: string;
  at: number;
  reasonDigest: string;
}

export interface PortfolioRow {
  product: string;
  motion: string;
  paused: boolean;
  locked: boolean;
  priority: number;
  pending: number;
  safety: number;
  receipts: number;
  next: { group: string; summary: string; reason: string } | null;
  tasks: { ready: number; total: number };
  pipeline: { open: number; achieved: number; lost: number; incompleteHistory: number };
  outreach: {
    delivered: number;
    replies: number;
    measuredResponseBps: number | null;
    positive: number;
    ambiguousReplies: number;
  };
  finance: {
    measuredSpendCents: number | null;
    unmeasuredPlacements: number;
    budgetExposureCents: number;
    revenueCents: number;
    committedCents: number;
    fundedCents: number;
  };
}

export interface PortfolioSummary {
  asOf: string;
  simulated: boolean;
  selection: string;
  counts: {
    products: number;
    paused: number;
    safety: number;
    receipts: number;
  };
  rows: PortfolioRow[];
}

export interface ProviderSetting {
  key: string;
  state: "configured" | "missing" | "check-setting";
}

export interface ProviderCheck {
  use: string;
  state: "configured" | "missing" | "check-setting";
  settings: ProviderSetting[];
  review: string;
}

export interface ProviderConnection {
  provider: string;
  checks: ProviderCheck[];
}

export interface ConnectionsReport {
  scope: string;
  providerReads: number;
  workspaceOpened: boolean;
  authorizesRelease: boolean;
  limits: string;
  providers: ProviderConnection[];
}

export interface SuppressionEntry {
  key: string;
  at: number;
  reason: string;
  personalOnly: boolean;
}

export interface ProductOptOut {
  actionId: string;
  at: number;
}

export interface AssetGate {
  stage: "VideoScript" | "VideoVoiceRender" | "VideoQa";
  label: string;
  passed: boolean;
  at: number | null;
  evidence: string | null;
}

export interface CreativeAsset {
  id: string;
  productId: string;
  digest: string;
  format: string;
  description: string;
  created: number;
  stage: string;
  safetyLintPass: boolean;
  qaApproved: boolean;
  qaApprovedAt: number | null;
  showsPerson: boolean | null;
  release: string | null;
  lintEvidence: string | null;
  qaEvidence: string | null;
  evidence: string | null;
  updated: number;
  streamAvailable: boolean;
  fileBytes: number | null;
  streamUrl: string;
  gates: AssetGate[];
  linkedDraftIds: string[];
  studio?: string | null;
  aspect?: string | null;
  firstReplyText?: string | null;
  soundOffCaptionedPath?: string | null;
  srtPath?: string | null;
  posterPath?: string | null;
}

export interface DraftPacket {
  id: string;
  accountId: string;
  channel: string;
  kind: string;
  body: string;
  subject: string | null;
  target: string;
  contactId: string | null;
  source: string;
  campaign: string;
  rights: string | null;
  review: string | null;
  asset: string | null;
  assetHash: string | null;
  videoUrl: string | null;
  imageUrl: string | null;
  privacy: string | null;
  madeForKids: boolean | null;
  synthetic: boolean | null;
  original: boolean | null;
  provider: boolean;
  sender: string;
  dueAt: number | null;
  amountCents: number | null;
}

export interface DraftAction {
  id: string;
  fingerprint: string;
  phase: "Draft" | "Approved" | "Reserved" | "Uncertain" | "Confirmed" | "Cancelled";
  attempts: number;
  created: number;
  reviewedBy: string | null;
  verifiedAt: number | null;
  result: string | null;
  receipt: string | null;
  erased: boolean;
  packet: DraftPacket;
  execution: { method: string; proof: string } | null;
  channelRule: string | null;
}

export interface PlanTask {
  id: string;
  audienceId: string | null;
  campaign: string | null;
  role: string;
  title: string;
  channel: string | null;
  dependsOn: string[];
  status: string;
  agent: string | null;
  deliverables: string[];
  metrics: string[];
}

export interface AudienceSummary {
  id: string;
  audience: string;
  campaign: string;
  hypothesis: string;
  channels: string[];
  successMetric: string;
  goal: string;
  successes: number;
  delivered: number;
  replies: number;
  positive: number;
  bounced: number;
  ambiguousReplies: number;
}

export interface AccountSummary {
  id: string;
  channel: string;
  sender: string;
  status: string;
  dailyCap: number;
  warmupDay: number;
  risk: number;
  linkFree: boolean;
  suspended: boolean;
  takeover: boolean;
  providerId: string | null;
}

export interface ProductLimits {
  turns: number;
  sends: number;
  perTask: number;
  daily: number;
  monthly: number;
  armed: boolean;
}

export type MetaCity = "nyc" | "sf" | "la" | "chicago" | "miami";
export type MetaDoor = "ntwrk" | "friendship" | "love" | "career";
export type CuaPlatform = "x" | "instagram" | "tiktok" | "linkedin" | "partiful" | "reddit";
export type MetaTriageStatus =
  | "pending_approval"
  | "approved"
  | "dismissed"
  | "blocked_suppressed"
  | "blocked_minor"
  | "no_reply_needed";

export interface MetaTriageCounts {
  total: number;
  pendingApproval: number;
  approved: number;
  dismissed: number;
  blockedSuppressed: number;
  blockedMinor: number;
  noReplyNeeded: number;
}

export interface MetaTriageItem {
  id: string;
  externalId: string;
  platform: string;
  sourceType: string;
  eventKind: string;
  authorHash: string;
  city: MetaCity;
  door: MetaDoor;
  doorDomain: string;
  campaignId: string;
  threadUrl: string | null;
  contactId: string | null;
  observedAt: number;
  ingestedAt: number;
  classification: string;
  status: MetaTriageStatus;
  privacyRedacted: boolean;
  inboundTextHash: string;
  redactedSnippet: string;
  handoffWebUrl: string | null;
  handoffSmsUrl: string | null;
  draftReply: string | null;
  draftFingerprint: string | null;
  autoSend: false;
  requiresHumanApproval: boolean;
  approvedBy: string | null;
  approvedAt: number | null;
  dismissedBy: string | null;
  dismissedAt: number | null;
  actionId: string | null;
}

export interface CuaBrowserProfileSummary {
  productId: string;
  platform: CuaPlatform;
  accountId: string | null;
  profileId: string;
  profileDir: string;
  expectedAccount: string | null;
  expectedHandle: string | null;
  singleAccountRequired: true;
  isolatedPerProduct: true;
  isolationScope: string;
  initialized: boolean;
  profileDigest: string | null;
  status: "bound" | "unconfigured" | "fallback";
  source: "engine" | "fallback";
}

export interface CuaSkillSummary {
  platform: CuaPlatform;
  version: number;
  path: string;
  sha256: string;
  defaultSurface: string;
  surfaces: string[];
  driverBySurface: Record<string, string>;
  targetUrls: Record<string, string>;
  allowedHosts: string[];
  hourlyLimit: number;
  dailyLimit: number;
  minIntervalSeconds: number;
  mediaMaxBytes: number;
  safetyGatesVerified: boolean;
  hourlyUsed: number;
  dailyUsed: number;
  completedRuns: number;
  pausedRuns: number;
  lastRunAt: number | null;
  browserProfile: CuaBrowserProfileSummary;
}

export interface CuaOutcomeSummary {
  id: string;
  actionId: string;
  platform: string;
  surface: string;
  driver: string;
  state: string;
  fingerprint: string;
  evidence: string;
  postUrl: string | null;
  receipt: string | null;
  profileId: string | null;
  reviewer: string;
  recordedAt: number;
  requiresHumanAction: boolean;
  autoRetryAllowed: false;
}

export interface SupplyDeficitCohort {
  city: string;
  door: string;
  siteDomain: string;
  priority: string;
  deficitScore: number;
  activeAdults: number;
  waitingAdults: number;
  openTicketCount: number;
  topTags: string[];
}

export interface SupplyDeficitsSnapshot {
  syncedAt: number;
  kFloor: number;
  digest: string;
  cohorts: SupplyDeficitCohort[];
}

export interface MetaScoutRunSummary {
  id: string;
  source: string;
  city: string;
  door: string;
  campaignId: string;
  tags: string[];
  createdAt: number;
  taskCount: number;
  planDigest: string;
  zeroPiiVerified: true;
}

export interface MetaHandoffLinkPreview {
  door: MetaDoor;
  domain: string;
  city: MetaCity;
  platform: string;
  campaignId: string;
  webUrl: string;
  smsNumber: "+18087881821";
  smsUrl: string;
  prefillText: string;
  zeroPiiVerified: true;
  linkDigest: string;
}

export interface CuaProfileIsolationSummary {
  isolatedPerProduct: true;
  singleAccountRequired: true;
  isolationScope: string;
  profileRoot: string;
  boundCount: number;
  missingPlatforms: CuaPlatform[];
  source: "engine" | "fallback";
}

export interface MetaCuaSnapshot {
  productId: string;
  autoSend: false;
  zeroPiiVerified: true;
  triageCounts: MetaTriageCounts;
  triageItems: MetaTriageItem[];
  skills: CuaSkillSummary[];
  cuaOutcomes: CuaOutcomeSummary[];
  profileIsolation: CuaProfileIsolationSummary;
  supplyDeficits: SupplyDeficitsSnapshot | null;
  scoutRuns: MetaScoutRunSummary[];
  defaultHandoffPreview: MetaHandoffLinkPreview | null;
}

export interface ProductDetail {
  productId: string;
  name: string;
  url: string;
  description: string;
  audience: string;
  motion: string;
  goals: string[];
  markets: string[];
  channels: string[];
  exclusions: string[];
  paused: boolean;
  armed: boolean;
  limits: ProductLimits;
  lockdown: LockdownState | null;
  mode: ConsoleMode;
  asOf: string;
  totals: {
    sent: number;
    delivered: number;
    replies: number;
    positive: number;
    stopped: number;
    revenueCents: number;
    committedCents: number;
    fundedCents: number;
    acquisitions: number;
  };
  audiences: AudienceSummary[];
  tasks: PlanTask[];
  drafts: DraftAction[];
  assets: CreativeAsset[];
  accounts: AccountSummary[];
  alerts: string[];
  optOuts: ProductOptOut[];
  suppressions: SuppressionEntry[];
  channelRules: Record<string, string>;
  metaCua?: MetaCuaSnapshot;
  gojiberry?: GojiberrySnapshot;
}

export interface ConsoleBootstrap {
  enabled: true;
  dbPath: string;
  mediaDir: string | null;
  mode: ConsoleMode;
  lockdown: LockdownState | null;
  portfolio: PortfolioSummary;
  connections: ConnectionsReport;
  suppressions: SuppressionEntry[];
  defaultProductId: string | null;
}

export interface ConsoleMutationResponse {
  ok: true;
  action: string;
  productId: string;
  detail: ProductDetail;
  portfolio: PortfolioSummary;
  lockdown: LockdownState | null;
}

export interface MetaTriageMutationResponse extends ConsoleMutationResponse {
  triageId: string;
  autoSend: false;
  suppressed?: boolean;
  createdActionId?: string | null;
}

export interface MetaHandoffLinkResponse {
  ok: true;
  autoSend: false;
  productId: string;
  link: MetaHandoffLinkPreview;
}

export interface ApproveMetaTriageInput {
  draftFingerprint: string;
  reviewer: string;
  createAction?: boolean;
  accountId?: string;
}

export interface DismissMetaTriageInput {
  draftFingerprint: string;
  reviewer: string;
  reason?: string;
  suppressAuthor?: boolean;
}

export interface GenerateMetaHandoffInput {
  door: MetaDoor;
  city: MetaCity;
  platform: string;
  campaignId?: string;
  contextHint?: string;
}

export interface ConsoleClient {
  loadBootstrap(): Promise<ConsoleBootstrap>;
  loadProduct(productId: string): Promise<ProductDetail>;
  loadConnections(): Promise<{ connections: ConnectionsReport; suppressions: SuppressionEntry[] }>;
  approveDraft(productId: string, actionId: string, fingerprint: string, reviewer: string): Promise<ConsoleMutationResponse>;
  rejectDraft(productId: string, actionId: string, fingerprint: string, reviewer: string, reason: string): Promise<ConsoleMutationResponse>;
  pauseProduct(productId: string, reason: string): Promise<ConsoleMutationResponse>;
  resumeProduct(productId: string, reason: string): Promise<ConsoleMutationResponse>;
  lockdownWorkspace(reason: string, reviewer: string): Promise<ConsoleMutationResponse>;
  unlockWorkspace(reason: string, reviewer: string): Promise<ConsoleMutationResponse>;
  approveMetaTriage(productId: string, triageId: string, input: ApproveMetaTriageInput): Promise<MetaTriageMutationResponse>;
  dismissMetaTriage(productId: string, triageId: string, input: DismissMetaTriageInput): Promise<MetaTriageMutationResponse>;
  generateMetaHandoffLink(productId: string, input: GenerateMetaHandoffInput): Promise<MetaHandoffLinkResponse>;
  approveGojiberryItem?(
    productId: string,
    kind: GojiberryApprovalKind,
    itemId: string,
    fingerprint: string,
    reviewer: string,
  ): Promise<ConsoleMutationResponse>;
  skipGojiberryItem?(
    productId: string,
    kind: GojiberryApprovalKind,
    itemId: string,
    fingerprint: string,
    reviewer: string,
    reason?: string,
  ): Promise<ConsoleMutationResponse>;
  loadAccounts?(projectId?: string): Promise<AccountRosterResponse>;
  upsertAccount?(input: UpsertAccountRosterInput): Promise<AccountRosterResponse & { entry: AccountRosterEntry }>;
  loadDomains?(options?: { refresh?: boolean }): Promise<DomainsAuditResponse>;
  checkDomain?(domain: string): Promise<DomainCheckResponse>;
  loadMeetings?(): Promise<SyncedMeetingsResponse>;
  loadPlaybooks?(): Promise<HqPlaybooksSnapshot>;
  exportSharedState?(): Promise<Record<string, unknown>>;
  importSharedState?(snapshot: unknown): Promise<{
    ok: true;
    armed: false;
    autoSend: false;
    liveSends: 0;
    projectsTotal: number;
    projectsCreated: number;
    signalsImported: number;
    portfolio: PortfolioSummary;
  }>;
}
