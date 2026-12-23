export type GojiberrySignalTier = "hot" | "warm" | "watch";

export interface GojiberrySignalItem {
  id: string;
  kind: string;
  company: string;
  companyDomain: string | null;
  personName: string | null;
  personTitle: string | null;
  email: string | null;
  linkedin: string | null;
  xHandle: string | null;
  vertical: string | null;
  summary: string;
  employeeRange: string | null;
  foundedYear: number | null;
  activelyHiring: boolean | null;
  geography: string | null;
  observedAt: number;
  relevance: number;
  authority: number;
  intent: number;
  compositeScore: number;
  tier: GojiberrySignalTier;
  excluded: boolean;
  whySurfaced: string[];
}

export interface GojiberryWaveSlot {
  id: string;
  leadId: string;
  contactId: string | null;
  name: string;
  title: string;
  email: string | null;
  linkedin: string | null;
  xHandle: string | null;
  waveTier: 1 | 2 | 3;
  status: string;
  warmTouchId: string | null;
  warmCompletedAt: number | null;
  warmSkipped: boolean;
  lastContactedAt: number | null;
  actionId: string | null;
  copyVariant: string | null;
  signalScore: number;
}

export interface GojiberryCompanyWave {
  companyDomain: string;
  companyName: string;
  status: "active" | "paused_replied" | "fenced_stopped" | "fenced_bounced";
  waveWindowDays: number;
  minPersonCooldownDays: number;
  requireWarmTouch: boolean;
  warmDelayHours: number;
  lastWaveSentAt: number | null;
  nextWaveUnlockAt: number | null;
  fenceReason: string | null;
  fencedAt: number | null;
  slots: GojiberryWaveSlot[];
  updatedAt: number;
}

export interface GojiberryWarmTouch {
  id: string;
  companyDomain: string;
  slotId: string;
  name: string;
  platform: "linkedin" | "x";
  targetProfile: string;
  touchKind: "follow" | "like";
  status: "staged" | "approved" | "completed" | "skipped";
  dryRun: true;
  autoSend: false;
  skillPath: string;
  browserProfileId: string;
  contentFingerprint: string;
  reviewer: string | null;
  stagedAt: number;
  completedAt: number | null;
}

export interface GojiberryVariantMetric {
  variant: string;
  sent: number;
  genuineOpens: number;
  genuineClicks: number;
  replies: number;
  stopped: number;
  bounced: number;
  clickRateBps: number | null;
  replyRateBps: number | null;
  clickPct: number | null;
  replyPct: number | null;
}

export interface GojiberryPixelAlert {
  actionId: string;
  companyDomain: string | null;
  contactName: string | null;
  contactTitle: string | null;
  genuineOpens: number;
  genuineClicks: number;
  filteredInstantScanners: number;
  filteredBotAgents: number;
  hasHumanReply: boolean;
  highIntentAlert: boolean;
  alertReason: string | null;
  lastGenuineAt: number | null;
}

export interface GojiberryPixelTotals {
  rawHits: number;
  genuineOpens: number;
  genuineClicks: number;
  filteredInstantScanners: number;
  filteredBotAgents: number;
  filteredOther: number;
  highIntentAlerts: number;
}

export interface GojiberryContentItem {
  id: string;
  persona: "official" | "cami-ai" | "astro-video" | "technical-blog";
  channel: string;
  title: string;
  body: string;
  aiDisclosed: boolean;
  complianceChecked: boolean;
  status: "pending_approval" | "approved" | "skipped";
  contentFingerprint: string;
  reviewer: string | null;
  reviewedAt: number | null;
  createdAt: number;
}

export interface GojiberryWowTracker {
  productId: string;
  baselineUsers: number;
  targetUsers: number;
  weeklyRateBps: number;
  currentWeek: number;
  currentUsers: number;
  lumaEventsPlanned: number;
  lumaEventsCompleted: number;
  milestones: Array<{ week: number; targetUsers: number; label: string }>;
  updatedAt: number;
}

export type GojiberryApprovalKind = "outreach_draft" | "warm_touch" | "content_item";

export interface GojiberryApprovalItem {
  id: string;
  kind: GojiberryApprovalKind;
  title: string;
  channel: string;
  target: string;
  preview: string;
  status: "pending" | "approved" | "skipped";
  rawStatus: string;
  fingerprint: string;
  createdAt: number;
  autoSend: false;
}

export interface GojiberryCuaAction {
  actionId: string;
  projectId: string;
  platform: string;
  actionType: string;
  target: string;
  companyDomain: string | null;
  waveNumber: number | null;
  copyVariant: string | null;
  subject: string | null;
  exactCopy: string;
  copySha256: string;
  mediaPath: string | null;
  browserProfileId: string;
  skillPath: string;
  stopBeforeButton: string;
  status: string;
  screenshotPath: string | null;
  replyText: string | null;
  notes: string | null;
  reviewer: string | null;
  issuedAt: number;
  recordedAt: number | null;
}

export interface GojiberrySnapshot {
  productId: string;
  hasData: boolean;
  armed: false;
  autoSend: false;
  sends: 0;
  signals: GojiberrySignalItem[];
  waves: GojiberryCompanyWave[];
  warmTouches: GojiberryWarmTouch[];
  variantMetrics: GojiberryVariantMetric[];
  pixelTotals: GojiberryPixelTotals;
  pixelAlerts: GojiberryPixelAlert[];
  contentQueue: GojiberryContentItem[];
  wow: GojiberryWowTracker | null;
  approvalQueue: GojiberryApprovalItem[];
  cuaActions: GojiberryCuaAction[];
}
