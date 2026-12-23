import {
  type AccountRosterEntry,
  type AccountRosterOwner,
  type AccountRosterResponse,
  type AccountRosterStatus,
  type GojiberryApprovalItem,
  type GojiberryApprovalKind,
  type GojiberryCompanyWave,
  type GojiberryContentItem,
  type GojiberryCuaAction,
  type GojiberryPixelAlert,
  type GojiberrySignalItem,
  type GojiberrySignalTier,
  type GojiberrySnapshot,
  type GojiberryVariantMetric,
  type GojiberryWarmTouch,
  type GojiberryWaveSlot,
  type GojiberryWowTracker,
  type HqPlaybooksSnapshot,
} from "./gojiberry-types.ts";

function isRec(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function str(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function optStr(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function num(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function optNum(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function bool(value: unknown, fallback = false): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function optBool(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

function strList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function decodeTier(value: unknown): GojiberrySignalTier {
  if (value === "hot" || value === "warm") return value;
  return "watch";
}

function decodeWaveTier(value: unknown): 1 | 2 | 3 {
  if (value === 1 || value === 2) return value;
  return 3;
}

function decodeWaveStatus(value: unknown): GojiberryCompanyWave["status"] {
  if (value === "paused_replied" || value === "fenced_stopped" || value === "fenced_bounced") return value;
  return "active";
}

function decodeWarmStatus(value: unknown): GojiberryWarmTouch["status"] {
  if (value === "approved" || value === "completed" || value === "skipped") return value;
  return "staged";
}

function decodeContentPersona(value: unknown): GojiberryContentItem["persona"] {
  if (value === "cami-ai" || value === "astro-video" || value === "technical-blog") return value;
  return "official";
}

function decodeContentStatus(value: unknown): GojiberryContentItem["status"] {
  if (value === "approved" || value === "skipped") return value;
  return "pending_approval";
}

function decodeApprovalKind(value: unknown): GojiberryApprovalKind {
  if (value === "warm_touch" || value === "content_item") return value;
  return "outreach_draft";
}

function decodeApprovalStatus(value: unknown): GojiberryApprovalItem["status"] {
  if (value === "approved" || value === "skipped") return value;
  return "pending";
}

function decodeSignals(raw: unknown): GojiberrySignalItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(isRec).map((item) => ({
    id: str(item.id),
    kind: str(item.kind),
    company: str(item.company),
    companyDomain: optStr(item.companyDomain),
    personName: optStr(item.personName),
    personTitle: optStr(item.personTitle),
    email: optStr(item.email),
    linkedin: optStr(item.linkedin),
    xHandle: optStr(item.xHandle),
    vertical: optStr(item.vertical),
    summary: str(item.summary),
    sourceUrl: optStr(item.sourceUrl),
    keywords: strList(item.keywords),
    employeeRange: optStr(item.employeeRange),
    foundedYear: optNum(item.foundedYear),
    activelyHiring: optBool(item.activelyHiring),
    geography: optStr(item.geography),
    observedAt: num(item.observedAt),
    relevance: num(item.relevance),
    authority: num(item.authority),
    intent: num(item.intent),
    compositeScore: num(item.compositeScore),
    tier: decodeTier(item.tier),
    excluded: bool(item.excluded),
    whySurfaced: strList(item.whySurfaced),
  }));
}

function decodeSlots(raw: unknown): GojiberryWaveSlot[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(isRec).map((item) => ({
    id: str(item.id),
    leadId: str(item.leadId),
    contactId: optStr(item.contactId),
    name: str(item.name),
    title: str(item.title),
    email: optStr(item.email),
    linkedin: optStr(item.linkedin),
    xHandle: optStr(item.xHandle),
    waveTier: decodeWaveTier(item.waveTier),
    status: str(item.status, "queued"),
    warmTouchId: optStr(item.warmTouchId),
    warmCompletedAt: optNum(item.warmCompletedAt),
    warmSkipped: bool(item.warmSkipped),
    lastContactedAt: optNum(item.lastContactedAt),
    actionId: optStr(item.actionId),
    copyVariant: optStr(item.copyVariant),
    signalScore: num(item.signalScore),
  }));
}

function decodeWaves(raw: unknown): GojiberryCompanyWave[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(isRec).map((item) => ({
    companyDomain: str(item.companyDomain),
    companyName: str(item.companyName),
    status: decodeWaveStatus(item.status),
    waveWindowDays: num(item.waveWindowDays, 7),
    minPersonCooldownDays: num(item.minPersonCooldownDays, 14),
    requireWarmTouch: bool(item.requireWarmTouch, true),
    warmDelayHours: num(item.warmDelayHours, 24),
    lastWaveSentAt: optNum(item.lastWaveSentAt),
    nextWaveUnlockAt: optNum(item.nextWaveUnlockAt),
    fenceReason: optStr(item.fenceReason),
    fencedAt: optNum(item.fencedAt),
    slots: decodeSlots(item.slots),
    updatedAt: num(item.updatedAt),
  }));
}

function decodeWarmTouches(raw: unknown): GojiberryWarmTouch[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(isRec).map((item) => ({
    id: str(item.id),
    companyDomain: str(item.companyDomain),
    slotId: str(item.slotId),
    name: str(item.name),
    platform: item.platform === "x" ? "x" : "linkedin",
    targetProfile: str(item.targetProfile),
    touchKind: item.touchKind === "like" ? "like" : "follow",
    status: decodeWarmStatus(item.status),
    dryRun: true,
    autoSend: false,
    skillPath: str(item.skillPath),
    browserProfileId: str(item.browserProfileId),
    contentFingerprint: str(item.contentFingerprint),
    reviewer: optStr(item.reviewer),
    stagedAt: num(item.stagedAt),
    completedAt: optNum(item.completedAt),
  }));
}

function decodeVariantMetrics(raw: unknown): GojiberryVariantMetric[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(isRec).map((item) => ({
    variant: str(item.variant, "A"),
    sent: num(item.sent),
    genuineOpens: num(item.genuineOpens),
    genuineClicks: num(item.genuineClicks),
    replies: num(item.replies),
    stopped: num(item.stopped),
    bounced: num(item.bounced),
    clickRateBps: optNum(item.clickRateBps),
    replyRateBps: optNum(item.replyRateBps),
    clickPct: optNum(item.clickPct),
    replyPct: optNum(item.replyPct),
  }));
}

function decodePixelAlerts(raw: unknown): GojiberryPixelAlert[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(isRec).map((item) => ({
    actionId: str(item.actionId),
    companyDomain: optStr(item.companyDomain),
    contactName: optStr(item.contactName),
    contactTitle: optStr(item.contactTitle),
    genuineOpens: num(item.genuineOpens),
    genuineClicks: num(item.genuineClicks),
    filteredInstantScanners: num(item.filteredInstantScanners),
    filteredBotAgents: num(item.filteredBotAgents),
    hasHumanReply: bool(item.hasHumanReply),
    highIntentAlert: bool(item.highIntentAlert),
    alertReason: optStr(item.alertReason),
    lastGenuineAt: optNum(item.lastGenuineAt),
  }));
}

function decodeContentQueue(raw: unknown): GojiberryContentItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(isRec).map((item) => ({
    id: str(item.id),
    persona: decodeContentPersona(item.persona),
    channel: str(item.channel),
    title: str(item.title),
    body: str(item.body),
    aiDisclosed: bool(item.aiDisclosed),
    complianceChecked: bool(item.complianceChecked),
    status: decodeContentStatus(item.status),
    contentFingerprint: str(item.contentFingerprint),
    reviewer: optStr(item.reviewer),
    reviewedAt: optNum(item.reviewedAt),
    createdAt: num(item.createdAt),
  }));
}

function decodeWow(raw: unknown): GojiberryWowTracker | null {
  if (!isRec(raw)) return null;
  const milestones = Array.isArray(raw.milestones)
    ? raw.milestones.filter(isRec).map((m) => ({
        week: num(m.week),
        targetUsers: num(m.targetUsers),
        label: str(m.label),
      }))
    : [];
  return {
    productId: str(raw.productId),
    baselineUsers: num(raw.baselineUsers, 10),
    targetUsers: num(raw.targetUsers, 300),
    weeklyRateBps: num(raw.weeklyRateBps, 1000),
    currentWeek: num(raw.currentWeek),
    currentUsers: num(raw.currentUsers),
    lumaEventsPlanned: num(raw.lumaEventsPlanned),
    lumaEventsCompleted: num(raw.lumaEventsCompleted),
    milestones,
    updatedAt: num(raw.updatedAt),
  };
}

function decodeApprovalQueue(raw: unknown): GojiberryApprovalItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(isRec).map((item) => ({
    id: str(item.id),
    kind: decodeApprovalKind(item.kind),
    title: str(item.title),
    channel: str(item.channel),
    target: str(item.target),
    preview: str(item.preview),
    body: typeof item.body === "string" ? item.body : undefined,
    status: decodeApprovalStatus(item.status),
    rawStatus: str(item.rawStatus),
    fingerprint: str(item.fingerprint),
    createdAt: num(item.createdAt),
    autoSend: false,
  }));
}

function decodeCuaActions(raw: unknown): GojiberryCuaAction[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(isRec).map((item) => ({
    actionId: str(item.actionId),
    projectId: str(item.projectId),
    platform: str(item.platform),
    actionType: str(item.actionType),
    target: str(item.target),
    companyDomain: optStr(item.companyDomain),
    waveNumber: optNum(item.waveNumber),
    copyVariant: optStr(item.copyVariant),
    subject: optStr(item.subject),
    exactCopy: str(item.exactCopy),
    copySha256: str(item.copySha256),
    mediaPath: optStr(item.mediaPath),
    browserProfileId: str(item.browserProfileId),
    skillPath: str(item.skillPath),
    stopBeforeButton: str(item.stopBeforeButton, "Send"),
    status: str(item.status, "issued"),
    screenshotPath: optStr(item.screenshotPath),
    screenshotUrl: optStr(item.screenshotUrl),
    replyText: optStr(item.replyText),
    notes: optStr(item.notes),
    reviewer: optStr(item.reviewer),
    issuedAt: num(item.issuedAt),
    recordedAt: optNum(item.recordedAt),
  }));
}

function decodeRosterOwner(value: unknown): AccountRosterOwner {
  return value === "shaw" ? "shaw" : "nubs";
}

function decodeRosterStatus(value: unknown): AccountRosterStatus {
  if (value === "ready" || value === "warm") return value;
  return "needs_login";
}

export function decodeAccountRosterEntry(raw: unknown): AccountRosterEntry | null {
  if (!isRec(raw)) return null;
  const id = str(raw.id);
  const projectId = str(raw.projectId);
  if (!id || !projectId) return null;
  const loginStatus = decodeRosterStatus(raw.loginStatus ?? raw.status);
  return {
    id,
    projectId,
    platform: str(raw.platform, "gmail"),
    label: str(raw.label, id),
    handleOrEmail: str(raw.handleOrEmail),
    chromeProfile: str(raw.chromeProfile),
    owner: decodeRosterOwner(raw.owner),
    loginStatus,
    status: loginStatus,
    vaultRef: str(raw.vaultRef),
    notes: optStr(raw.notes),
    updatedAt: num(raw.updatedAt),
  };
}

export function decodeAccountRosterList(raw: unknown): AccountRosterEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.map(decodeAccountRosterEntry).filter((item): item is AccountRosterEntry => item !== null);
}

export function decodeAccountRosterResponse(raw: unknown): AccountRosterResponse {
  const doc = isRec(raw) ? raw : {};
  return {
    ok: true,
    armed: false,
    autoSend: false,
    liveSends: 0,
    zeroPasswordsVerified: true,
    projectId: optStr(doc.projectId),
    accounts: decodeAccountRosterList(doc.accounts),
  };
}

export function decodeHqPlaybooksSnapshot(raw: unknown): HqPlaybooksSnapshot {
  const doc = isRec(raw) ? raw : {};
  const agentPrompts = Array.isArray(doc.agentPrompts)
    ? doc.agentPrompts.filter(isRec).map((item) => ({
        id: str(item.id),
        client: str(item.client),
        command: str(item.command, "pnpm gtm mcp"),
        prompt: str(item.prompt),
      }))
    : [];
  const ng = isRec(doc.networkGuerrilla) ? doc.networkGuerrilla : {};
  const clubs = isRec(ng.irlClubs) ? ng.irlClubs : {};
  const rawProjects = isRec(doc.projectPlaybooks) ? doc.projectPlaybooks : {};
  const projectPlaybooks: HqPlaybooksSnapshot["projectPlaybooks"] = {};
  for (const [key, value] of Object.entries(rawProjects)) {
    if (!isRec(value)) continue;
    projectPlaybooks[key] = {
      headline: str(value.headline),
      northStar: str(value.northStar),
      campaigns: Array.isArray(value.campaigns)
        ? value.campaigns.filter(isRec).map((c) => ({
            id: str(c.id),
            name: str(c.name),
            status: str(c.status, "Ready"),
            channel: str(c.channel),
            summary: str(c.summary),
          }))
        : [],
      bullets: strList(value.bullets),
    };
  }
  return {
    agentPrompts,
    networkGuerrilla: {
      northStar: str(ng.northStar),
      venues: Array.isArray(ng.venues)
        ? ng.venues.filter(isRec).map((v) => ({
            name: str(v.name),
            location: str(v.location),
            angle: str(v.angle),
          }))
        : [],
      plays: Array.isArray(ng.plays)
        ? ng.plays.filter(isRec).map((p) => ({
            id: str(p.id),
            title: str(p.title),
            cadence: str(p.cadence),
            summary: str(p.summary),
          }))
        : [],
      irlClubs: {
        title: str(clubs.title),
        communities: strList(clubs.communities),
        feedbackLoop: str(clubs.feedbackLoop),
      },
      stickers: strList(ng.stickers),
    },
    projectPlaybooks,
  };
}

export function decodeGojiberrySnapshot(raw: unknown): GojiberrySnapshot | undefined {
  if (!isRec(raw)) return undefined;
  const pt = isRec(raw.pixelTotals) ? raw.pixelTotals : {};
  return {
    productId: str(raw.productId),
    hasData: bool(raw.hasData),
    armed: false,
    autoSend: false,
    sends: 0,
    signals: decodeSignals(raw.signals),
    waves: decodeWaves(raw.waves),
    warmTouches: decodeWarmTouches(raw.warmTouches),
    variantMetrics: decodeVariantMetrics(raw.variantMetrics),
    pixelTotals: {
      rawHits: num(pt.rawHits),
      genuineOpens: num(pt.genuineOpens),
      genuineClicks: num(pt.genuineClicks),
      filteredInstantScanners: num(pt.filteredInstantScanners),
      filteredBotAgents: num(pt.filteredBotAgents),
      filteredOther: num(pt.filteredOther),
      highIntentAlerts: num(pt.highIntentAlerts),
    },
    pixelAlerts: decodePixelAlerts(raw.pixelAlerts),
    contentQueue: decodeContentQueue(raw.contentQueue),
    wow: decodeWow(raw.wow),
    approvalQueue: decodeApprovalQueue(raw.approvalQueue),
    cuaActions: decodeCuaActions(raw.cuaActions),
    accountRoster: decodeAccountRosterList(raw.accountRoster),
  };
}
