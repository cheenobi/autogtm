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
}
