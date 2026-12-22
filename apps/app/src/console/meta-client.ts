import {
  type CuaBrowserProfileSummary,
  type CuaOutcomeSummary,
  type CuaPlatform,
  type CuaProfileIsolationSummary,
  type CuaSkillSummary,
  type MetaCity,
  type MetaCuaSnapshot,
  type MetaDoor,
  type MetaHandoffLinkPreview,
  type MetaHandoffLinkResponse,
  type MetaScoutRunSummary,
  type MetaTriageCounts,
  type MetaTriageItem,
  type MetaTriageStatus,
  type SupplyDeficitCohort,
  type SupplyDeficitsSnapshot,
} from "./types.ts";

const CUA_PLATFORM_SET = new Set<string>(["x", "instagram", "tiktok", "linkedin", "partiful", "reddit"]);

function isRecord(value: unknown): value is Record<string, unknown> {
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

function strList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function strMap(value: unknown): Record<string, string> {
  if (!isRecord(value)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(value)) {
    if (typeof v === "string") out[k] = v;
  }
  return out;
}

function decodeCity(value: unknown): MetaCity {
  return value === "nyc" || value === "sf" || value === "la" || value === "chicago" || value === "miami"
    ? value
    : "nyc";
}

function decodeDoor(value: unknown): MetaDoor {
  return value === "ntwrk" || value === "friendship" || value === "love" || value === "career"
    ? value
    : "ntwrk";
}

function decodePlatform(value: unknown): CuaPlatform {
  const clean = str(value).toLowerCase();
  return CUA_PLATFORM_SET.has(clean) ? (clean as CuaPlatform) : "x";
}

function decodeTriageStatus(value: unknown): MetaTriageStatus {
  switch (value) {
    case "pending_approval":
    case "approved":
    case "dismissed":
    case "blocked_suppressed":
    case "blocked_minor":
    case "no_reply_needed":
      return value;
    default:
      return "no_reply_needed";
  }
}

function decodeTriageCounts(raw: unknown): MetaTriageCounts {
  const doc = isRecord(raw) ? raw : {};
  return {
    total: num(doc.total),
    pendingApproval: num(doc.pendingApproval),
    approved: num(doc.approved),
    dismissed: num(doc.dismissed),
    blockedSuppressed: num(doc.blockedSuppressed),
    blockedMinor: num(doc.blockedMinor),
    noReplyNeeded: num(doc.noReplyNeeded),
  };
}

function decodeTriageItems(raw: unknown): MetaTriageItem[] {
  if (!Array.isArray(raw)) return [];
  const list: MetaTriageItem[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    list.push({
      id: str(item.id),
      externalId: str(item.externalId),
      platform: str(item.platform),
      sourceType: str(item.sourceType, "api"),
      eventKind: str(item.eventKind, "mention"),
      authorHash: str(item.authorHash),
      city: decodeCity(item.city),
      door: decodeDoor(item.door),
      doorDomain: str(item.doorDomain, "ntwrk.party"),
      campaignId: str(item.campaignId),
      threadUrl: optStr(item.threadUrl),
      contactId: optStr(item.contactId),
      observedAt: num(item.observedAt),
      ingestedAt: num(item.ingestedAt),
      classification: str(item.classification, "neutral"),
      status: decodeTriageStatus(item.status),
      privacyRedacted: bool(item.privacyRedacted),
      inboundTextHash: str(item.inboundTextHash),
      redactedSnippet: str(item.redactedSnippet),
      handoffWebUrl: optStr(item.handoffWebUrl),
      handoffSmsUrl: optStr(item.handoffSmsUrl),
      draftReply: optStr(item.draftReply),
      draftFingerprint: optStr(item.draftFingerprint),
      autoSend: false,
      requiresHumanApproval: bool(item.requiresHumanApproval),
      approvedBy: optStr(item.approvedBy),
      approvedAt: optNum(item.approvedAt),
      dismissedBy: optStr(item.dismissedBy),
      dismissedAt: optNum(item.dismissedAt),
      actionId: optStr(item.actionId),
    });
  }
  return list;
}

function decodeBrowserProfile(raw: unknown, fallbackProduct: string, fallbackPlatform: CuaPlatform): CuaBrowserProfileSummary {
  const doc = isRecord(raw) ? raw : {};
  const rawStatus = str(doc.status);
  const status: CuaBrowserProfileSummary["status"] =
    rawStatus === "bound" || rawStatus === "unconfigured" ? rawStatus : "fallback";
  return {
    productId: str(doc.productId, fallbackProduct),
    platform: decodePlatform(doc.platform ?? fallbackPlatform),
    accountId: optStr(doc.accountId),
    profileId: str(doc.profileId),
    profileDir: str(doc.profileDir),
    expectedAccount: optStr(doc.expectedAccount),
    expectedHandle: optStr(doc.expectedHandle),
    singleAccountRequired: true,
    isolatedPerProduct: true,
    isolationScope: str(doc.isolationScope, "product-platform-account"),
    initialized: bool(doc.initialized),
    profileDigest: optStr(doc.profileDigest),
    status,
    source: doc.source === "engine" ? "engine" : "fallback",
  };
}

function decodeSkills(raw: unknown, productId: string): CuaSkillSummary[] {
  if (!Array.isArray(raw)) return [];
  const list: CuaSkillSummary[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const platform = decodePlatform(item.platform);
    list.push({
      platform,
      version: num(item.version, 1),
      path: str(item.path),
      sha256: str(item.sha256),
      defaultSurface: str(item.defaultSurface, "browser"),
      surfaces: strList(item.surfaces),
      driverBySurface: strMap(item.driverBySurface),
      targetUrls: strMap(item.targetUrls),
      allowedHosts: strList(item.allowedHosts),
      hourlyLimit: num(item.hourlyLimit),
      dailyLimit: num(item.dailyLimit),
      minIntervalSeconds: num(item.minIntervalSeconds),
      mediaMaxBytes: num(item.mediaMaxBytes),
      safetyGatesVerified: bool(item.safetyGatesVerified),
      hourlyUsed: num(item.hourlyUsed),
      dailyUsed: num(item.dailyUsed),
      completedRuns: num(item.completedRuns),
      pausedRuns: num(item.pausedRuns),
      lastRunAt: optNum(item.lastRunAt),
      browserProfile: decodeBrowserProfile(item.browserProfile, productId, platform),
    });
  }
  return list;
}

function decodeOutcomes(raw: unknown): CuaOutcomeSummary[] {
  if (!Array.isArray(raw)) return [];
  const list: CuaOutcomeSummary[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    list.push({
      id: str(item.id),
      actionId: str(item.actionId),
      platform: str(item.platform),
      surface: str(item.surface),
      driver: str(item.driver),
      state: str(item.state),
      fingerprint: str(item.fingerprint),
      evidence: str(item.evidence),
      postUrl: optStr(item.postUrl),
      receipt: optStr(item.receipt),
      profileId: optStr(item.profileId),
      reviewer: str(item.reviewer),
      recordedAt: num(item.recordedAt),
      requiresHumanAction: bool(item.requiresHumanAction),
      autoRetryAllowed: false,
    });
  }
  return list;
}

function decodeSupplyDeficits(raw: unknown): SupplyDeficitsSnapshot | null {
  if (!isRecord(raw)) return null;
  const cohorts: SupplyDeficitCohort[] = [];
  if (Array.isArray(raw.cohorts)) {
    for (const item of raw.cohorts) {
      if (!isRecord(item)) continue;
      cohorts.push({
        city: str(item.city),
        door: str(item.door),
        siteDomain: str(item.siteDomain),
        priority: str(item.priority),
        deficitScore: num(item.deficitScore),
        activeAdults: num(item.activeAdults),
        waitingAdults: num(item.waitingAdults),
        openTicketCount: num(item.openTicketCount),
        topTags: strList(item.topTags),
      });
    }
  }
  return {
    syncedAt: num(raw.syncedAt),
    kFloor: num(raw.kFloor, 5),
    digest: str(raw.digest),
    cohorts,
  };
}

function decodeScoutRuns(raw: unknown): MetaScoutRunSummary[] {
  if (!Array.isArray(raw)) return [];
  const list: MetaScoutRunSummary[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    list.push({
      id: str(item.id),
      source: str(item.source),
      city: str(item.city),
      door: str(item.door),
      campaignId: str(item.campaignId),
      tags: strList(item.tags),
      createdAt: num(item.createdAt),
      taskCount: num(item.taskCount),
      planDigest: str(item.planDigest),
      zeroPiiVerified: true,
    });
  }
  return list;
}

export function decodeHandoffLinkPreview(raw: unknown): MetaHandoffLinkPreview | null {
  if (!isRecord(raw)) return null;
  const webUrl = optStr(raw.webUrl);
  const smsUrl = optStr(raw.smsUrl);
  const prefillText = optStr(raw.prefillText);
  const linkDigest = optStr(raw.linkDigest);
  if (!webUrl || !smsUrl || !prefillText || !linkDigest) return null;
  return {
    door: decodeDoor(raw.door),
    domain: str(raw.domain, "ntwrk.party"),
    city: decodeCity(raw.city),
    platform: str(raw.platform, "x"),
    campaignId: str(raw.campaignId),
    webUrl,
    smsNumber: "+18087881821",
    smsUrl,
    prefillText,
    zeroPiiVerified: true,
    linkDigest,
  };
}

function decodeProfileIsolation(raw: unknown): CuaProfileIsolationSummary {
  const doc = isRecord(raw) ? raw : {};
  const missingPlatforms = strList(doc.missingPlatforms)
    .filter((item) => CUA_PLATFORM_SET.has(item))
    .map((item) => item as CuaPlatform);
  return {
    isolatedPerProduct: true,
    singleAccountRequired: true,
    isolationScope: str(doc.isolationScope, "product-platform-account"),
    profileRoot: str(doc.profileRoot),
    boundCount: num(doc.boundCount),
    missingPlatforms,
    source: doc.source === "engine" ? "engine" : "fallback",
  };
}

export function decodeMetaCuaSnapshot(raw: unknown): MetaCuaSnapshot | undefined {
  if (!isRecord(raw)) return undefined;
  const productId = str(raw.productId);
  return {
    productId,
    autoSend: false,
    zeroPiiVerified: true,
    triageCounts: decodeTriageCounts(raw.triageCounts),
    triageItems: decodeTriageItems(raw.triageItems),
    skills: decodeSkills(raw.skills, productId),
    cuaOutcomes: decodeOutcomes(raw.cuaOutcomes),
    profileIsolation: decodeProfileIsolation(raw.profileIsolation),
    supplyDeficits: decodeSupplyDeficits(raw.supplyDeficits),
    scoutRuns: decodeScoutRuns(raw.scoutRuns),
    defaultHandoffPreview: decodeHandoffLinkPreview(raw.defaultHandoffPreview),
  };
}

export function decodeMetaHandoffResponse(raw: unknown): MetaHandoffLinkResponse {
  const doc = isRecord(raw) ? raw : {};
  const link = decodeHandoffLinkPreview(doc.link);
  if (!link) throw new Error("Invalid handoff link response from local console bridge");
  return {
    ok: true,
    autoSend: false,
    productId: str(doc.productId),
    link,
  };
}
