import {
  type AccountRosterEntry,
  type AccountSummary,
  type ConsoleBootstrap,
  type ConsoleClient,
  type ConsoleMutationResponse,
  type CreativeAsset,
  type DomainAuditItem,
  type DraftAction,
  type DraftPacket,
  type GojiberryApprovalItem,
  type GojiberryCompanyWave,
  type GojiberryContentItem,
  type GojiberryCuaAction,
  type GojiberrySignalItem,
  type GojiberrySnapshot,
  type GojiberryWaveSlot,
  type HqPlaybooksSnapshot,
  type MetaCuaSnapshot,
  type MetaTriageItem,
  type PortfolioRow,
  type ProductDetail,
  type ProspectingView,
  type ProviderConnection,
  type SyncedFounderMeeting,
} from "../src/console/types.ts";

export const NOW = 1798782982000;
export const hash = (digit: string) => digit.repeat(64);
export const mode = (simulated: boolean) => ({ simulated, principal: simulated ? "simulation" : "live", time: 0 });

export function detailOf(productId: string, given: Partial<ProductDetail> = {}): ProductDetail {
  return {
    productId, name: productId, url: "https://example.test", description: "A practice project", audience: "Operators", motion: "product",
    goals: [], markets: [], channels: ["email", "x"], exclusions: [], paused: false, armed: false,
    limits: { turns: 50, sends: 0, perTask: 0, daily: 0, monthly: 0, armed: false },
    lockdown: null, mode: mode(true), asOf: "2026-12-22T20:00:00.000Z",
    totals: { sent: 0, delivered: 0, replies: 0, positive: 0, stopped: 0, revenueCents: 0, committedCents: 0, fundedCents: 0, acquisitions: 0 },
    audiences: [], tasks: [], drafts: [], assets: [], accounts: [], alerts: [], optOuts: [], suppressions: [], channelRules: {},
    ...given,
  };
}

export function rowOf(product: string, given: Partial<PortfolioRow> = {}): PortfolioRow {
  return {
    product, motion: "product", paused: false, locked: false, priority: 1, pending: 1, waiting: 0, safety: 0, receipts: 0, next: null,
    tasks: { ready: 0, total: 0 }, pipeline: { open: 0, achieved: 0, lost: 0, incompleteHistory: 0 },
    outreach: { delivered: 0, replies: 0, measuredResponseBps: null, positive: 0, ambiguousReplies: 0 },
    finance: { measuredSpendCents: null, unmeasuredPlacements: 0, budgetExposureCents: 0, revenueCents: 0, committedCents: 0, fundedCents: 0 },
    ...given,
  };
}

export function provider(name: string, state: "configured" | "missing"): ProviderConnection {
  return {
    provider: name,
    checks: [{ use: "Publishing", state, settings: [{ key: `AUTOGTM_${name.toUpperCase()}_TOKEN`, state }], review: `Review ${name} permissions separately.` }],
  };
}

export function bootstrapOf(rows: PortfolioRow[], given: Partial<ConsoleBootstrap> = {}): ConsoleBootstrap {
  return {
    enabled: true, dbPath: "/tmp/practice.sqlite", mediaDir: null, mode: mode(true), lockdown: null,
    portfolio: {
      asOf: "2026-12-22T20:00:00.000Z", simulated: true, selection: "all",
      counts: { products: rows.length, paused: 0, safety: 0, receipts: 0 }, rows,
    },
    connections: {
      scope: "local-settings-only", providerReads: 0, workspaceOpened: false, authorizesRelease: false, limits: "",
      providers: [provider("x", "configured"), provider("youtube", "missing"), provider("slack", "missing")],
    },
    suppressions: [], defaultProductId: rows[0]?.product ?? null,
    ...given,
  };
}

export function assetOf(productId: string, id: string, given: Partial<CreativeAsset> = {}): CreativeAsset {
  const gate = (stage: "VideoScript" | "VideoVoiceRender" | "VideoQa", evidence: string) => ({ stage, label: stage, passed: true, at: NOW, evidence });
  return {
    id, productId, digest: hash("f"), format: "video/mp4", description: id, created: NOW, stage: "VideoQa",
    safetyLintPass: true, qaApproved: true, qaApprovedAt: NOW, showsPerson: null, release: null,
    lintEvidence: "Script reviewed", qaEvidence: "Watched frame by frame", evidence: null, updated: NOW,
    streamAvailable: true, fileBytes: 2_919_886, streamUrl: `/api/console/products/${productId}/assets/${id}/stream`,
    gates: [gate("VideoScript", "Script reviewed"), gate("VideoVoiceRender", "Voice reviewed"), gate("VideoQa", "Watched frame by frame")],
    linkedDraftIds: [],
    ...given,
  };
}

export function draftOf(id: string, fingerprint: string, packet: Partial<DraftPacket> = {}, given: Partial<DraftAction> = {}): DraftAction {
  return {
    id, fingerprint, phase: "Draft", attempts: 0, created: NOW, reviewedBy: null, verifiedAt: null, result: null, receipt: null, erased: false,
    execution: { method: "Emulated social post", proof: "Awaiting release" }, channelRule: "No repeated messages.",
    packet: {
      id, accountId: "x-main", channel: "x", kind: "post", body: `Body of ${id}`, subject: null, target: "public", contactId: null,
      source: "https://ntwrk.party", campaign: "nyc-short-form-video", rights: "Cleared for the pilot.", review: "Checked captions.",
      asset: null, assetHash: null, videoUrl: null, imageUrl: null, privacy: null, madeForKids: null, synthetic: null, original: true,
      provider: true, sender: "ntwrk-x", dueAt: null, amountCents: null, ...packet,
    },
    ...given,
  };
}

export function accountOf(id: string, channel: string, sender: string, given: Partial<AccountSummary> = {}): AccountSummary {
  return { id, channel, sender, status: "ready", dailyCap: 10, warmupDay: 14, risk: 0, linkFree: false, suspended: false, takeover: false, providerId: null, ...given };
}

export function triageOf(id: string, digit: string, given: Partial<MetaTriageItem> = {}): MetaTriageItem {
  return {
    id, externalId: id, platform: "x", sourceType: "api", eventKind: "mention", authorHash: hash("c"), city: "nyc", door: "ntwrk", doorDomain: "ntwrk.party",
    campaignId: "the-network-v1-ntwrk-nyc-sf", threadUrl: `https://x.com/curious/status/${id}`, contactId: null, observedAt: NOW, ingestedAt: NOW,
    classification: "positive", status: "pending_approval", privacyRedacted: false, inboundTextHash: hash("d"),
    redactedSnippet: "Is this open in Brooklyn yet?", handoffWebUrl: "https://ntwrk.party/join?utm_source=x&city=nyc&door=ntwrk",
    handoffSmsUrl: "sms:+18087881821?body=Hey%20NYC", draftReply: "Yes, it is open in New York now.", draftFingerprint: hash(digit),
    autoSend: false, requiresHumanApproval: true, approvedBy: null, approvedAt: null, dismissedBy: null, dismissedAt: null, actionId: null,
    ...given,
  };
}

function metaOf(productId: string, triageItems: MetaTriageItem[]): MetaCuaSnapshot {
  return {
    productId, autoSend: false, zeroPiiVerified: true, triageItems, skills: [], cuaOutcomes: [], scoutRuns: [],
    triageCounts: { total: 2, pendingApproval: 2, approved: 0, dismissed: 0, blockedSuppressed: 0, blockedMinor: 0, noReplyNeeded: 0 },
    profileIsolation: {
      isolatedPerProduct: true, singleAccountRequired: true, isolationScope: "product-platform-account", profileRoot: "/tmp/profiles",
      boundCount: 0, missingPlatforms: [], source: "engine",
    },
    supplyDeficits: {
      syncedAt: NOW, kFloor: 5, digest: hash("5"),
      cohorts: [
        { city: "nyc", door: "friendship", siteDomain: "friends.help", priority: "high", deficitScore: 78, activeAdults: 24, waitingAdults: 11, openTicketCount: 8, topTags: [] },
        { city: "sf", door: "love", siteDomain: "slop.date", priority: "low", deficitScore: 10, activeAdults: 3, waitingAdults: 0, openTicketCount: 0, topTags: [] },
      ],
    },
    defaultHandoffPreview: {
      door: "ntwrk", domain: "ntwrk.party", city: "nyc", platform: "x", campaignId: `${productId}-ntwrk-nyc`,
      webUrl: "https://ntwrk.party/join?utm_source=x&city=nyc&door=ntwrk", smsNumber: "+18087881821", smsUrl: "sms:+18087881821?body=Hey%20NYC",
      prefillText: "Hey! Coming from x in NYC.", zeroPiiVerified: true, linkDigest: hash("6"),
    },
  };
}

export const NETWORK = "the-network-nyc-pilot";
export const ENTERPRISE = "alpha-enterprise";
export function pilot() {
  const film = assetOf(NETWORK, "match-cut", { description: "Match cut", linkedDraftIds: ["shorts", "x-video"] });
  const rough = assetOf(NETWORK, "rough-cut", { description: "Rough cut", digest: hash("1"), qaApproved: false, linkedDraftIds: ["rough"] });
  rough.gates = rough.gates.map((gate) => gate.stage === "VideoQa" ? { ...gate, passed: false, evidence: null } : gate);
  const suppressions = [{ key: hash("a"), at: NOW - 86_400_000, reason: "stop", personalOnly: false }];
  const network = detailOf(NETWORK, {
    channels: ["youtube", "x"], exclusions: ["Minors (under 18)"], suppressions,
    accounts: [accountOf("youtube", "youtube", "ntwrk-youtube", { dailyCap: 4 }), accountOf("x-main", "x", "ntwrk-x"), accountOf("x-second", "x", "ntwrk-friends")],
    assets: [film, rough, assetOf(NETWORK, "spare-cut", { description: "Spare cut", digest: hash("2") })],
    drafts: [
      draftOf("shorts", hash("e"), { channel: "youtube", accountId: "youtube", sender: "ntwrk-youtube", subject: "When an agent runs the intro", asset: film.id, assetHash: film.digest, synthetic: true }, { created: NOW + 2 }),
      draftOf("x-video", hash("9"), { subject: "No swipe decks", asset: film.id, assetHash: film.digest }, { created: NOW + 1 }),
      draftOf("rough", hash("3"), { subject: "The unfinished film", asset: rough.id, assetHash: rough.digest }),
    ],
    audiences: [{
      id: "short-video", audience: "New Yorkers looking for friends", campaign: "nyc-short-form-video", hypothesis: "Short films earn opt-ins.",
      channels: ["x"], successMetric: "signup", goal: "signup", successes: 0, delivered: 0, replies: 0, positive: 0, bounced: 0, ambiguousReplies: 0,
    }],
    tasks: ["Write the brief", "Film the pilot", "Cut the pilot"].map((title, index) => ({
      id: `task-${String(index)}`, audienceId: "short-video", campaign: null, role: "Producer", title: `short-video · ${title}`, channel: null, dependsOn: [],
      status: ["ready", "available", "waiting"][index] ?? "waiting", agent: null, deliverables: [], metrics: [],
    })),
    metaCua: metaOf(NETWORK, [
      triageOf("mention-1", "7"),
      triageOf("mention-2", "8", { redactedSnippet: "Inbound reply (neutral) on x · NYC / peon.biz · [PII redacted & SHA-256 hashed 88888888…8888]", classification: "decline" }),
    ]),
  });
  const enterprise = detailOf(ENTERPRISE, { suppressions, metaCua: metaOf(ENTERPRISE, []) });
  const bootstrap = bootstrapOf([rowOf(NETWORK, { waiting: 5 }), rowOf(ENTERPRISE), rowOf("missing-project", { safety: 1 })], { suppressions });
  return { bootstrap, details: { [NETWORK]: network, [ENTERPRISE]: enterprise } };
}

const signalOf = (id: string, company: string, companyDomain: string, summary: string, given: Partial<GojiberrySignalItem> = {}): GojiberrySignalItem => ({
  id, kind: "social_post", company, companyDomain, personName: "DevRel lead", personTitle: "DevRel lead", email: null, linkedin: null, xHandle: null,
  vertical: "open-source · IR:no", summary, keywords: ["ir-clear"], employeeRange: null, foundedYear: null, activelyHiring: false, geography: "US",
  observedAt: NOW, relevance: 90, authority: 60, intent: 74, compositeScore: 77, tier: "hot", excluded: false, whySurfaced: ["open-source"], ...given,
});
const slotOf = (contactId: string, name: string, title: string, email: string, given: Partial<GojiberryWaveSlot> = {}): GojiberryWaveSlot => ({
  id: `slot-${contactId}`, leadId: contactId, contactId, name, title, email, linkedin: `https://linkedin.example/${contactId}`, xHandle: null, waveTier: 1, status: "queued",
  warmTouchId: null, warmCompletedAt: null, warmSkipped: false, lastContactedAt: null, actionId: null, copyVariant: "A", signalScore: 90, ...given,
});
const waveOf = (companyName: string, companyDomain: string, slots: GojiberryWaveSlot[], given: Partial<GojiberryCompanyWave> = {}): GojiberryCompanyWave => ({
  companyDomain, companyName, status: "active", waveWindowDays: 7, minPersonCooldownDays: 14, requireWarmTouch: true, warmDelayHours: 24, lastWaveSentAt: null,
  nextWaveUnlockAt: null, fenceReason: null, fencedAt: null, slots, updatedAt: NOW, ...given,
});
export const approvalOf = (id: string, digit: string, given: Partial<GojiberryApprovalItem> = {}): GojiberryApprovalItem => ({
  id, kind: "content_item", title: id, channel: "x", target: "official", preview: "", status: "pending", rawStatus: "pending_approval",
  fingerprint: hash(digit), createdAt: NOW, autoSend: false, ...given,
});
export const contentOf = (approval: GojiberryApprovalItem, given: Partial<GojiberryContentItem> = {}): GojiberryContentItem => ({
  id: approval.id, persona: approval.target === "astro-video" ? "astro-video" : "official", channel: approval.channel, title: approval.title, body: approval.body ?? "", aiDisclosed: true, complianceChecked: true,
  status: "pending_approval", contentFingerprint: approval.fingerprint, reviewer: null, reviewedAt: null, createdAt: approval.createdAt, ...given,
});
export const runOf = (actionId: string, given: Partial<GojiberryCuaAction> = {}): GojiberryCuaAction => ({
  actionId, projectId: "alpha-phone", platform: "gmail", actionType: "cold_email_draft", target: "david.chen@otis.com", companyDomain: "otis.com", waveNumber: 2, copyVariant: "B",
  subject: "A 60-day pilot for Otis", exactCopy: "Hi David, could a managed Android fleet help your field teams?", copySha256: hash("b"), mediaPath: null,
  browserProfileId: "cua-alpha-phone-gmail", skillPath: "skills/cua/gmail.md", stopBeforeButton: "Send", status: "staged_ready_for_click", screenshotPath: "/tmp/staged.png",
  screenshotUrl: "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", replyText: null, notes: null, reviewer: null, issuedAt: NOW, recordedAt: NOW, ...given,
});
export const loginOf = (id: string, platform: string, handleOrEmail: string, chromeProfile: string, given: Partial<AccountRosterEntry> = {}): AccountRosterEntry => ({
  id, projectId: "alpha-phone", platform, label: id, handleOrEmail, chromeProfile, owner: "nubs", loginStatus: "ready", status: "ready",
  vaultRef: `1Password · GTM Vault / ${id}`, notes: null, updatedAt: NOW, ...given,
});

export function snapshotOf(productId: string, given: Partial<GojiberrySnapshot> = {}): GojiberrySnapshot {
  return {
    productId, hasData: true, armed: false, autoSend: false, sends: 0, signals: [], waves: [], warmTouches: [], variantMetrics: [],
    pixelTotals: { rawHits: 0, genuineOpens: 0, genuineClicks: 0, filteredInstantScanners: 0, filteredBotAgents: 0, filteredOther: 0, highIntentAlerts: 0 },
    pixelAlerts: [], contentQueue: [], wow: null, approvalQueue: [], cuaActions: [], accountRoster: [], ...given,
  };
}

const variantOf = (variant: "A" | "B", sent: number, replies: number) => ({
  variant, sent, genuineOpens: 7, genuineClicks: 4, replies, stopped: 0, bounced: 0, clickRateBps: 4000, replyRateBps: 3000, clickPct: 40, replyPct: 30,
});

export const FIRST_REPLY = "Source and signed app: github.com/AlphaPhone/alpha";
export const PIN_POST = "People spent $700 on a lapel pin that became a paperweight.\n\nWe made a free launcher for the phone you already have.";
export function rehearsal() {
  const pin = approvalOf("pin", "d", { title: "Your $700 AI Pin Just Got Bricked [IR CLEAR]", target: "astro-video", body: PIN_POST, createdAt: NOW + 9 });
  const post = approvalOf("official-launch", "a", {
    title: "Alpha Enterprise Pilot (Copy A) [IR CLEAR]", channel: "linkedin", target: "@alphaphone", createdAt: NOW + 8,
    body: "Target: Devon Brooks (Wrench Group) · Needs IR/Legal Review: NO (open-source)\nClaims: S1, S2\nSubject: A launcher for existing field fleets\n\nDeploy the launcher onto your existing Android fleet.",
  });
  const press = approvalOf("press", "4", { title: "Embargo note", channel: "email", target: "official", createdAt: NOW + 6, body: "Subject: Pre-launch coverage\nDepends on: [OWNER: legal]\n\nCould you hold this until Tuesday?" });
  const outreach = approvalOf("outreach", "f", {
    kind: "outreach_draft", channel: "email", target: "recipient@example.test", title: "Verify this outreach", createdAt: NOW + 7,
    body: "Target: a line of copy\nSubject: remains in the body\nKeep this entire draft.",
  });
  const alpha = snapshotOf("alpha-phone", {
    signals: [
      signalOf("s-eliza", "elizaOS", "github.com", "[IR CLEAR] [W1-001] [OPEN-SOURCE] — Run your agent on Alpha — Route: Warm intro [OWNER: introducer] — Depends on: [ENG: confirm APK]"),
      signalOf("s-foss", "It's FOSS", "itsfoss.com", "[NEEDS IR REVIEW] [W1-006] Pre-launch embargo coverage", { personName: "Press lead", keywords: ["ir-review-required"] }),
    ],
    waves: [
      waveOf("Otis Worldwide", "otis.com", [slotOf("otis-david", "David Chen", "CTO", "david.chen@otis.com")]),
      waveOf("Wrench Group", "wrenchgroup.com", [slotOf("wrench-devon", "Devon Brooks", "Head of Service Digital", "dbrooks@wrenchgroup.com", { status: "replied", warmCompletedAt: NOW, lastContactedAt: NOW })],
        { status: "paused_replied", fenceReason: "Human reply received", fencedAt: NOW }),
      waveOf("DPR Construction", "dpr.com", [slotOf("dpr-marcus", "Marcus Sterling", "Director of Mobility", "m.sterling@dpr.com", { status: "stopped", warmCompletedAt: NOW, lastContactedAt: NOW })],
        { status: "fenced_stopped", fenceReason: "STOP received", fencedAt: NOW }),
    ],
    variantMetrics: [variantOf("A", 10, 3), variantOf("B", 10, 1)],
    contentQueue: [pin, post, press].map((item) => contentOf(item)),
    approvalQueue: [pin, post, outreach, press],
    cuaActions: [runOf("staged"), runOf("halted", { status: "stopped", target: "stopped@example.test", subject: "Pilot" }), runOf("elsewhere", { projectId: "the-network-vip", target: "other@example.test" })],
    accountRoster: [
      loginOf("Alpha Gmail", "gmail", "enterprise@alphaphone.example", "Alpha Phone · Enterprise Mail"),
      loginOf("Cami Persona IG", "instagram", "@cami.alphaphone", "Alpha Phone · Cami", { loginStatus: "needs_login", status: "needs_login" }),
      loginOf("Alpha LinkedIn", "linkedin", "alphaphone-enterprise", "Alpha Phone · LinkedIn"),
    ],
  });
  const network = snapshotOf("the-network-vip", {
    wow: {
      productId: "the-network-vip", baselineUsers: 10, targetUsers: 300, weeklyRateBps: 1000, currentWeek: 2, currentUsers: 13,
      lumaEventsPlanned: 4, lumaEventsCompleted: 2, milestones: [], updatedAt: NOW,
    },
    accountRoster: [loginOf("Network Luma", "luma", "lu.ma/thenetwork-sf", "The Network · Luma", { projectId: "the-network-vip" })],
  });
  const pinFilm = assetOf("alpha-phone", "pin-16x9", {
    description: "AI pin film", linkedDraftIds: ["pin"], firstReplyText: FIRST_REPLY, srtPath: "/tmp/alpha-pin.srt", soundOffCaptionedPath: "/tmp/alpha-pin-captioned.mp4",
  });
  return {
    bootstrap: bootstrapOf(["alpha-phone", "the-network-vip", "meat-proxy"].map((id) => rowOf(id))),
    details: {
      "alpha-phone": detailOf("alpha-phone", { gojiberry: alpha, assets: [pinFilm] }),
      "the-network-vip": detailOf("the-network-vip", { gojiberry: network }),
    },
  };
}

const campaign = (id: string, name: string, status: string) => ({ id, name, status, channel: "X", summary: `${name} summary` });
export const playbooks: HqPlaybooksSnapshot = {
  agentPrompts: ["Skydive", "Codex"].map((client) => ({ id: client.toLowerCase(), client, command: "", prompt: `${client}, review {{project}}.` })),
  networkGuerrilla: {
    northStar: "", venues: [], stickers: [], irlClubs: { title: "", communities: [], feedbackLoop: "" },
    plays: [{ id: "dinner", title: "Autonomous Dinner Party", cadence: "", summary: "Only an agent can reply." }],
  },
  projectPlaybooks: {
    "alpha-phone": { headline: "", northStar: "A pilot with one fleet", campaigns: [campaign("fleet", "Fleet pilot", "Active")], bullets: [] },
    "the-network-vip": { headline: "", northStar: "A second meetup", campaigns: [campaign("dinner", "Dinner in San Francisco", "Ready")], bullets: ["Ask after every event."] },
  },
};

export function domainOf(domain: string, projectId: string | null, ready = true): DomainAuditItem {
  const record = (type: "MX" | "TXT", host: string, value: string, purpose: string) => ({ type, host, value, purpose, ttl: 3600, ...(type === "MX" ? { priority: 10 } : {}) });
  return {
    domain, projectId, projectLabel: "Alpha Phone", owner: "nubs", custom: false, checkedAt: NOW, cached: false, score: ready ? 96 : 60, grade: ready ? "A+" : "C",
    readyForColdEmail: ready,
    mx: { valid: true, nullMx: false, providerHint: "Cloudflare", records: [] },
    spf: { present: true, valid: true, duplicateRecords: false, qualifier: "~all", lookupCount: 1, exceedsLookupLimit: false, record: null },
    dmarc: { present: ready, valid: ready, host: `_dmarc.${domain}`, policy: "none", subdomainPolicy: null, pct: 100, rua: null, record: null },
    dkim: { checkedSelectors: [], verifiedSelectors: [], valid: true, results: [] },
    fixes: ready ? [] : [{ recordType: "DMARC", severity: "high", host: `_dmarc.${domain}`, issue: "Missing DMARC", suggestedRecord: `_dmarc.${domain}. 3600 IN TXT "v=DMARC1; p=none"` }],
    providerBlueprints: [
      {
        id: "cloudflare-resend", name: "Cloudflare and Resend", summary: "", inboundPath: "", outboundPath: "", secretRefs: [], notes: [],
        records: [record("MX", `send.${domain}`, "feedback.example", "Bounces"), record("TXT", `resend._domainkey.${domain}`, "p=KEY", "Signing key")],
      },
      {
        id: "google-workspace-gmail", name: "Google Workspace", summary: "", inboundPath: "", outboundPath: "", secretRefs: [], notes: [],
        records: [record("MX", domain, "smtp.google.com", "Incoming mail")],
      },
    ],
    armed: false, autoSend: false, sends: 0,
  };
}

export const meeting: SyncedFounderMeeting = {
  slug: "founder-call", title: "Founder call", started: "2026-12-22T19:10:08-08:00", duration: "47:27", hexId: null,
  summary: "Ask people right after the event.", copyPrompt: "Use the founder call as context.",
};

export function prospectingOf(productId: string, given: Partial<ProspectingView> = {}): ProspectingView {
  return {
    productId, simulated: true, revision: "r1", enabled: true, observer: false, asOf: NOW, next: "Review a segment",
    segments: [], companies: [], people: [], buyers: [], wave: [], signals: [], followups: [],
    inbox: { unanswered: 0, uncertain: 0, review: 0, threads: [], receipts: [] },
    social: { proposed: 0, reviewed: 0, skipped: 0, pending: 0, rehearsed: 0, recorded: 0, held: 0 },
    instantly: [], nativeMail: { clear: true, uncertain: 0, uncredited: 0, gmail: [] }, ...given,
  };
}

export function ledgerClient(state: { bootstrap: ConsoleBootstrap; details: Record<string, ProductDetail> }) {
  const calls: string[] = [];
  const detailFor = (productId: string) => {
    const detail = state.details[productId];
    if (!detail) throw new Error(`No ${productId} in this ledger.`);
    return detail;
  };
  const change = (productId: string, call: string, edit: (detail: ProductDetail) => ProductDetail = (detail) => detail): Promise<ConsoleMutationResponse> => {
    calls.push(call);
    const detail = edit(detailFor(productId));
    state.details = { ...state.details, [productId]: detail };
    state.bootstrap = { ...state.bootstrap, portfolio: {
      ...state.bootstrap.portfolio, rows: state.bootstrap.portfolio.rows.map((row) => row.product === productId ? { ...row, paused: detail.paused } : row),
    } };
    return Promise.resolve({ ok: true, action: call, productId, detail, portfolio: state.bootstrap.portfolio, lockdown: state.bootstrap.lockdown });
  };
  const draft = (id: string, given: Partial<DraftAction>) => (detail: ProductDetail) => ({
    ...detail, drafts: detail.drafts.map((item) => item.id === id ? { ...item, ...given } : item),
  });
  const queue = (id: string, status: "approved" | "skipped") => (detail: ProductDetail) => detail.gojiberry ? {
    ...detail, gojiberry: {
      ...detail.gojiberry,
      approvalQueue: detail.gojiberry.approvalQueue.map((item) => item.id === id ? { ...item, status } : item),
      contentQueue: detail.gojiberry.contentQueue.map((item) => item.id === id ? { ...item, status } : item),
    },
  } : detail;
  const triage = (id: string, given: Partial<MetaTriageItem>) => (detail: ProductDetail) => detail.metaCua ? {
    ...detail, metaCua: { ...detail.metaCua, triageItems: detail.metaCua.triageItems.map((item) => item.id === id ? { ...item, ...given } : item) },
  } : detail;
  const hold = (locked: boolean, reviewer: string) => {
    state.bootstrap = { ...state.bootstrap, lockdown: locked ? { locked, reviewer, at: NOW, reasonDigest: hash("b") } : null };
  };
  const client: ConsoleClient = {
    loadBootstrap: () => Promise.resolve(state.bootstrap),
    loadProduct: (productId) => Promise.resolve().then(() => detailFor(productId)),
    loadConnections: () => Promise.resolve({ connections: state.bootstrap.connections, suppressions: state.bootstrap.suppressions }),
    approveDraft: (productId, id, fingerprint, reviewer) =>
      change(productId, ["approve", productId, id, fingerprint, reviewer].join(":"), draft(id, { phase: "Approved", reviewedBy: reviewer })),
    rejectDraft: (productId, id, fingerprint, reviewer, reason) =>
      change(productId, ["reject", productId, id, fingerprint, reviewer, reason].join(":"), draft(id, { phase: "Cancelled", result: reason })),
    pauseProduct: (productId, reason) => change(productId, ["pause", productId, reason].join(":"), (detail) => ({ ...detail, paused: true })),
    resumeProduct: (productId) => change(productId, ["resume", productId].join(":"), (detail) => ({ ...detail, paused: false })),
    lockdownWorkspace: (reason, reviewer, productId = NETWORK) => {
      hold(true, reviewer);
      return change(productId, ["lock", reviewer, reason].join(":"));
    },
    unlockWorkspace: (_reason, reviewer, productId = NETWORK) => {
      hold(false, reviewer);
      return change(productId, ["unlock", reviewer].join(":"));
    },
    approveMetaTriage: async (productId, id, { draftFingerprint, reviewer, accountId }) => ({
      ...await change(productId, ["triage", productId, id, draftFingerprint, reviewer, accountId].join(":"), triage(id, { status: "approved", approvedBy: reviewer })),
      triageId: id, autoSend: false,
    }),
    dismissMetaTriage: async (productId, id, { draftFingerprint, reviewer, suppressAuthor }) => ({
      ...await change(productId, ["dismiss", productId, id, draftFingerprint, reviewer, String(suppressAuthor)].join(":"), (detail) => ({
        ...triage(id, { status: "dismissed", dismissedBy: reviewer })(detail),
        suppressions: suppressAuthor ? [...detail.suppressions, { key: hash("0"), at: NOW, reason: "stop", personalOnly: false }] : detail.suppressions,
      })),
      triageId: id, autoSend: false,
    }),
    generateMetaHandoffLink: (productId, { door, city, platform }) => {
      calls.push(["link", productId, door, city, platform].join(":"));
      const webUrl = `https://slop.date/join?utm_source=${platform}&city=${city}&door=${door}`;
      return Promise.resolve({ ok: true, autoSend: false, productId, link: {
        door, domain: "slop.date", city, platform, campaignId: productId, webUrl, smsNumber: "+18087881821", smsUrl: "sms:+18087881821?body=Hey",
        prefillText: "Hey, I want to join.", zeroPiiVerified: true, linkDigest: hash("4"),
      } });
    },
    approveGojiberryItem: (productId, kind, id, fingerprint, reviewer) => change(productId, ["approve", productId, kind, id, fingerprint, reviewer].join(":"), queue(id, "approved")),
    skipGojiberryItem: (productId, kind, id, fingerprint, reviewer) => change(productId, ["skip", productId, kind, id, fingerprint, reviewer].join(":"), queue(id, "skipped")),
    upsertAccount: (input) => {
      calls.push(["account", input.projectId, input.platform, input.handleOrEmail, input.loginStatus].join(":"));
      const entry = loginOf(input.id ?? "new-account", input.platform, input.handleOrEmail, input.chromeProfile, { ...input, id: input.id ?? "new-account", status: input.loginStatus });
      const accounts = [...(detailFor(input.projectId).gojiberry?.accountRoster ?? []).filter((account) => account.id !== entry.id), entry];
      return Promise.resolve({ ok: true, armed: false, autoSend: false, liveSends: 0, zeroPasswordsVerified: true, projectId: input.projectId, entry, accounts });
    },
    loadDomains: () => {
      calls.push("domains");
      return Promise.resolve({
        ok: true, armed: false, autoSend: false, liveSends: 0, checkedAt: NOW, domains: [domainOf("alphaphone.example", "alpha-phone"), domainOf("other.example", "slop-tech")],
      });
    },
    checkDomain: (name) => {
      calls.push(`domain:${name}`);
      const domain = domainOf(name, null, false);
      return Promise.resolve({ ok: true, armed: false, autoSend: false, liveSends: 0, domain, domains: [domain] });
    },
    loadMeetings: () => Promise.resolve({ ok: true, armed: false, autoSend: false, liveSends: 0, meetings: [meeting] }),
    exportSharedState: () => Promise.resolve({ schemaVersion: "autogtm-shared-state/v2" }),
    importSharedState: () => Promise.resolve({
      ok: true, armed: false, autoSend: false, liveSends: 0, projectsTotal: 3, projectsCreated: 0, signalsImported: 0, portfolio: state.bootstrap.portfolio,
    }),
  };
  return { client, calls };
}
