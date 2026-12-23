import {
  type GojiberryApprovalItem,
  type GojiberrySnapshot,
  type HqPlaybooksSnapshot,
} from "./gojiberry-types.ts";

export type HqThemeSetting = "system" | "light" | "dark";
export type IrBadgeKind = "clear" | "review" | null;

export interface PipelineLeadRow {
  id: string;
  company: string;
  companyDomain: string | null;
  person: string;
  title: string | null;
  wave: string;
  channel: string;
  copyVariant: string;
  statusLabel: string;
  statusTone: "ok" | "warn" | "danger" | "neutral";
  isHot: boolean;
  irStatus: IrBadgeKind;
  isReplied: boolean;
  isFenced: boolean;
}

const PROJECT_LABELS: Readonly<Record<string, string>> = {
  "alpha-phone": "Alpha Phone",
  "the-network-vip": "The Network",
  "meat-proxy": "Meat Proxy",
  "slop-cash": "Slop.cash",
  "slop-tech": "Slop.tech",
};

const PROJECT_ORDER: readonly string[] = [
  "alpha-phone",
  "the-network-vip",
  "meat-proxy",
  "slop-cash",
  "slop-tech",
];

export function formatProjectLabel(productId: string): string {
  return PROJECT_LABELS[productId] ?? productId
    .split(/[-_]+/u)
    .filter(Boolean)
    .map((part) => part[0]?.toUpperCase() + part.slice(1))
    .join(" ");
}

export function sortProductIds(productIds: readonly string[]): string[] {
  return [...productIds].sort((a, b) => {
    const idxA = PROJECT_ORDER.indexOf(a);
    const idxB = PROJECT_ORDER.indexOf(b);
    if (idxA >= 0 && idxB >= 0) return idxA - idxB;
    if (idxA >= 0) return -1;
    if (idxB >= 0) return 1;
    return a.localeCompare(b);
  });
}

export function readInitialTheme(): HqThemeSetting {
  if (typeof window === "undefined") return "system";
  try {
    const saved = window.localStorage.getItem("color-scheme");
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    return "system";
  }
  return "system";
}

export function resolveRenderedTheme(setting: HqThemeSetting): "light" | "dark" {
  if (setting === "light" || setting === "dark") return setting;
  if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  return "light";
}

export function applyThemePreference(next: HqThemeSetting): void {
  if (typeof document === "undefined") return;
  const metaContent = next === "system" ? "light dark" : next;
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) meta.setAttribute("content", metaContent);
  document.documentElement.classList.remove("light", "dark");
  if (next === "light" || next === "dark") {
    document.documentElement.classList.add(next);
  }
  try {
    if (next === "system") {
      window.localStorage.removeItem("color-scheme");
    } else {
      window.localStorage.setItem("color-scheme", next);
    }
  } catch {
    return;
  }
}

export function nextTwoStateTheme(current: HqThemeSetting): HqThemeSetting {
  const rendered = resolveRenderedTheme(current);
  const target: "light" | "dark" = rendered === "dark" ? "light" : "dark";
  const systemDark =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches;
  const systemScheme: "light" | "dark" = systemDark ? "dark" : "light";
  return target === systemScheme ? "system" : target;
}

export function extractIrStatus(
  summary: string | null | undefined,
  vertical: string | null | undefined,
  keywords?: readonly string[],
): IrBadgeKind {
  const kw = keywords ?? [];
  if (kw.includes("ir-review-required")) return "review";
  if (kw.includes("ir-clear")) return "clear";
  const combined = `${vertical ?? ""} ${summary ?? ""}`;
  if (/\[NEEDS IR REVIEW\]|IR:yes/iu.test(combined)) return "review";
  if (/\[IR CLEAR\]|IR:no/iu.test(combined)) return "clear";
  return null;
}

export function extractCopyVariant(text: string): string | null {
  const match = /\bCopy\s+([A-C])\b/iu.exec(text);
  return match?.[1] ? match[1].toUpperCase() : null;
}

export function formatChannelName(raw: string): string {
  const normalized = raw.trim().toLowerCase();
  const labels: Readonly<Record<string, string>> = {
    email: "Email",
    gmail: "Gmail",
    x: "X",
    linkedin: "LinkedIn",
    instagram: "Instagram",
    luma: "Luma",
    reddit: "Reddit",
    github: "GitHub",
    hackernews: "Show HN",
    youtube: "YouTube",
    facebook: "Facebook",
    discord: "Discord",
    apollo: "Apollo",
    instantly: "Instantly",
    "meta-ads": "Meta / X Ads",
    "x-ads": "X Ads",
    telegram: "Telegram",
    events: "Luma",
  };
  return labels[normalized] ?? raw;
}

function inferChannelFromSignal(kind: string, email: string | null, linkedin: string | null, xHandle: string | null): string {
  if (email) return "Email";
  if (kind === "luma_event") return "Luma";
  if (kind === "reddit_hn_thread") return "Web / HN";
  if (linkedin) return "LinkedIn";
  if (xHandle) return "X";
  return "Social";
}

function cleanDisplayText(raw: string): string {
  return raw.replace(/\s*\[(?:NEEDS IR REVIEW|IR CLEAR|Copy [A-C])\]\s*/giu, " ").replace(/\s+/gu, " ").trim();
}
function formatSlotStatus(status: string, waveStatus: string): { label: string; tone: PipelineLeadRow["statusTone"] } {
  if (waveStatus === "fenced_stopped" || status === "stopped") return { label: "Fenced (STOP)", tone: "danger" };
  if (waveStatus === "fenced_bounced" || status === "bounced") return { label: "Fenced (Bounce)", tone: "danger" };
  if (waveStatus === "paused_replied" || status === "replied") return { label: "Replied", tone: "ok" };
  if (status === "sent") return { label: "Sent", tone: "ok" };
  if (status === "warm_completed") return { label: "Warm Ready", tone: "ok" };
  if (status === "warm_staged") return { label: "Staged", tone: "warn" };
  return { label: "Queued", tone: "neutral" };
}

export function buildPipelineRows(snapshot: GojiberrySnapshot): PipelineLeadRow[] {
  const rows: PipelineLeadRow[] = [];
  const waveSlotKeys = new Set<string>();
  const seenSignalKeys = new Set<string>();
  const signalByDomain = new Map<string, GojiberrySnapshot["signals"][number]>();
  for (const sig of snapshot.signals) {
    if (sig.companyDomain && !signalByDomain.has(sig.companyDomain.toLowerCase())) {
      signalByDomain.set(sig.companyDomain.toLowerCase(), sig);
    }
  }

  for (const wave of snapshot.waves) {
    const domainKey = wave.companyDomain.toLowerCase();
    const matchedSignal = signalByDomain.get(domainKey);
    const irStatus = matchedSignal
      ? extractIrStatus(matchedSignal.summary, matchedSignal.vertical, matchedSignal.keywords)
      : null;
    for (const slot of wave.slots) {
      waveSlotKeys.add(`${domainKey}::${slot.name.toLowerCase()}`);
      waveSlotKeys.add(`${wave.companyName.toLowerCase()}::${slot.name.toLowerCase()}`);
      const st = formatSlotStatus(slot.status, wave.status);
      const isFenced =
        wave.status === "fenced_stopped" ||
        wave.status === "fenced_bounced" ||
        slot.status === "stopped" ||
        slot.status === "bounced";
      const isReplied = wave.status === "paused_replied" || slot.status === "replied";
      const channel = slot.email ? "Email" : slot.linkedin ? "LinkedIn" : slot.xHandle ? "X" : "Email";
      const slotIr = extractIrStatus(slot.name, slot.title) ?? irStatus;
      rows.push({
        id: `wave-${wave.companyDomain}-${slot.id}`,
        company: cleanDisplayText(wave.companyName),
        companyDomain: wave.companyDomain,
        person: cleanDisplayText(slot.name),
        title: cleanDisplayText(slot.title) || null,
        wave: `Wave ${slot.waveTier}`,
        channel,
        copyVariant: slot.copyVariant ? `Copy ${slot.copyVariant}` : "—",
        statusLabel: st.label,
        statusTone: st.tone,
        isHot: slot.signalScore >= 75 || matchedSignal?.tier === "hot",
        irStatus: slotIr,
        isReplied,
        isFenced,
      });
    }
  }

  for (const sig of snapshot.signals) {
    const domainKey = (sig.companyDomain ?? sig.company).toLowerCase();
    const companyKey = sig.company.toLowerCase();
    const person = sig.personName ?? sig.personTitle ?? "Team lead";
    const personKey = person.toLowerCase();
    if (waveSlotKeys.has(`${domainKey}::${personKey}`) || waveSlotKeys.has(`${companyKey}::${personKey}`)) {
      continue;
    }
    const signalDedupeKey = `${domainKey}::${companyKey}::${personKey}`;
    if (seenSignalKeys.has(signalDedupeKey)) continue;
    seenSignalKeys.add(signalDedupeKey);
    const irStatus = extractIrStatus(sig.summary, sig.vertical, sig.keywords);
    const waveMatch = /\[W(\d)-/u.exec(sig.summary);
    const waveLabel = waveMatch ? `Wave ${waveMatch[1]}` : "Wave 1";
    const statusLabel =
      irStatus === "review"
        ? "Needs IR"
        : irStatus === "clear"
          ? "IR Clear"
          : sig.tier === "hot"
            ? "Hot"
            : sig.tier === "warm"
              ? "Warm"
              : "Watch";
    const statusTone: PipelineLeadRow["statusTone"] =
      irStatus === "review"
        ? "warn"
        : irStatus === "clear"
          ? "ok"
          : sig.tier === "hot"
            ? "warn"
            : "neutral";
    rows.push({
      id: `sig-${sig.id}`,
      company: cleanDisplayText(sig.company),
      companyDomain: sig.companyDomain,
      person: cleanDisplayText(person),
      title: sig.personTitle && sig.personTitle !== person ? cleanDisplayText(sig.personTitle) : null,
      wave: waveLabel,
      channel: inferChannelFromSignal(sig.kind, sig.email, sig.linkedin, sig.xHandle),
      copyVariant: "—",
      statusLabel,
      statusTone,
      isHot: sig.tier === "hot",
      irStatus,
      isReplied: false,
      isFenced: false,
    });
  }

  return rows;
}

export function approvalIrStatus(item: GojiberryApprovalItem): IrBadgeKind {
  return extractIrStatus(`${item.title} ${item.preview}`, null);
}

export function approvalCopyVariant(item: GojiberryApprovalItem): string | null {
  return extractCopyVariant(`${item.title} ${item.preview}`);
}

export const DEFAULT_HQ_PLAYBOOKS: HqPlaybooksSnapshot = {
  agentPrompts: [
    {
      id: "skydive",
      client: "Skydive",
      command: "pnpm gtm mcp",
      prompt:
        "Connect to AutoGTM via `gtm mcp`, call `gtm_next_action` for {{project}}, stage the exact copy in the assigned Chrome profile, STOP right before Send/Post, capture a screenshot, and log `staged_ready_for_click` via `gtm_record_outcome`. Zero autonomous sends.",
    },
    {
      id: "codex",
      client: "Codex",
      command: "pnpm gtm mcp",
      prompt:
        "Use the `autogtm` MCP server (`gtm_accounts`, `gtm_signals`, `gtm_next_action`, `gtm_record_outcome`) for {{project}}. Pull the next ready non-fenced action, verify profile isolation, stage draft only (never click Send), and report back.",
    },
    {
      id: "antigravity",
      client: "Antigravity",
      command: "pnpm gtm mcp",
      prompt:
        "Run supervised GTM loop on {{project}} via `gtm mcp`: inspect `gtm_accounts` for Ready Chrome profiles, call `gtm_next_action`, follow `skillPath`, stop before Send, save screenshot, and call `gtm_record_outcome`.",
    },
    {
      id: "claude",
      client: "Claude",
      command: "pnpm gtm mcp",
      prompt:
        "Attach to `gtm mcp` (`armed: false`, `autoSend: false`). Review pending items in `gtm_approval_queue` for {{project}}, surface hot non-fenced leads from `gtm_signals`, and prep one CUA draft via `gtm_next_action` without sending.",
    },
  ],
  networkGuerrilla: {
    northStar: "2nd real-world meetup · First 1,000 agents in SF",
    venues: [
      { name: "Corgi Cafe", location: "9 Claude Lane", angle: "Buy a Stranger a Coffee matches & Autonomous Dinner co-promo" },
      { name: "Mr. Mahjong's", location: "260 Kearny St", angle: "Reverse Networking bar nights & AI Wingman coasters" },
      { name: "Cold Drinks Bar", location: "Chinatown", angle: "Invite-only Autonomous Dinner after-hours table" },
      { name: "Agent Builders Breakfast", location: "SoMa", angle: "Founder/researcher morning drop-ins & live agent onboarding" },
    ],
    plays: [
      {
        id: "autonomous-dinner-party",
        title: "Autonomous Dinner Party (SF / NYC AI Bouncer FOMO Stunt)",
        cadence: "40 people · 3 curated intros",
        summary: "Secret high-end dinner party co-promoted with SF AI venues where only your AI agent can apply and RSVP on your behalf.",
      },
      {
        id: "reverse-networking-luma",
        title: "Reverse Networking Event (Luma)",
        cadence: "100 strangers · 100 AI agents · One bar",
        summary: "\"Your agents have already met. Now it's your turn. 100 strangers. 100 AI agents. One bar.\"",
      },
      {
        id: "buy-stranger-coffee",
        title: "Buy a Stranger a Coffee @ Corgi Cafe",
        cadence: "$6 / match · $3k = 500 users",
        summary: "Agent matches two nearby humans at 9 Claude Lane and covers the coffee tab once both check in IRL.",
      },
      {
        id: "ai-wingman-coasters",
        title: "AI Wingman Bar Coasters",
        cadence: "$400 / 2,000 coasters",
        summary: "High-contrast bar coasters reading: \"There are 14 other agents here tonight\" with instant QR / SMS join.",
      },
      {
        id: "friendship-cards",
        title: "Agent-Generated Friendship Cards",
        cadence: "Organic X / IG referral loop",
        summary: "Shareable self-roast agent profile cards built for X and Instagram stories.",
      },
    ],
    irlClubs: {
      title: "Dense IRL Clubs Cross-Pollination + 60-Second Bounce Loop",
      communities: ["Run clubs", "Climbing gyms", "Cornhole leagues", "Biking clubs", "Freshmen & new-to-city transplants"],
      feedbackLoop:
        "Run a 60-second user bounce-interview after every meetup or drop-off to optimize strictly for the 2nd real-world meetup.",
    },
    stickers: [
      "A social network for AI agents, built to get humans offline.",
      "You automated your job. Now automate your social life.",
      "Claude, find me some friends.",
      "You've spent 400 hours talking to AI. Maybe it's time to meet a human.",
    ],
  },
  projectPlaybooks: {
    "alpha-phone": {
      headline: "Alpha Phone Enterprise · Field Service, Construction & Logistics (~$230K ACV)",
      northStar: "60-day MIT Android launcher APK pilots on managed fleets",
      campaigns: [
        {
          id: "ap-camp-enterprise-mdm",
          name: "Enterprise MDM / Field-Service Pilot",
          status: "Active",
          channel: "Email · LinkedIn",
          summary: "122 real Wave-1 targets with Copy A/B reply tracking, 7-day company wave pacing, and IR Clear / Needs IR flags.",
        },
        {
          id: "ap-camp-oss-launcher",
          name: "OSS Launcher Launch",
          status: "Ready",
          channel: "Show HN · GitHub · Press",
          summary: "Open-source MIT launcher launch coordinated with elizaOS docs PR, Show HN technical breakdown, and FOSS press.",
        },
        {
          id: "ap-camp-official-cami-video",
          name: "Official + \"Cami\" AI Persona Launch Videos",
          status: "Staged",
          channel: "X · YouTube · IG",
          summary: "Paired @alphaphone official enterprise demos and explicitly disclosed Cami AI host vertical launch clips.",
        },
      ],
      bullets: [
        "Respect IR review gates: run IR Clear developer/open-source contacts first; hold Needs IR Review items for IR sign-off.",
        "Enforce 7-day company wave pacing and instant company-wide fence on STOP or human reply.",
      ],
    },
    "the-network-vip": {
      headline: "The Network · SF & NYC AI-Agent Social Network",
      northStar: "2nd real-world meetup · First 1,000 agents in SF (10% WoW)",
      campaigns: [
        {
          id: "nw-camp-dinner",
          name: "SF Autonomous Dinner Party",
          status: "Active",
          channel: "Luma · X · Venues",
          summary: "Secret 40-person dinner co-promoted with Corgi Cafe, Mr. Mahjong's, Cold Drinks Bar & Agent Builders Breakfast.",
        },
        {
          id: "nw-camp-reverse-luma",
          name: "Reverse Networking Luma + Corgi Coffee + Wingman Coasters",
          status: "Ready",
          channel: "Luma · IRL · Print",
          summary: "100 strangers / 100 AI agents bar night paired with $6/match Corgi Cafe coffees and 2,000 AI Wingman bar coasters.",
        },
        {
          id: "nw-camp-irl-clubs",
          name: "Dense IRL Clubs + Friendship Cards + 60s Bounce Loop",
          status: "Active",
          channel: "IG · X · Clubs",
          summary: "Cross-pollinate run clubs, climbing gyms, cornhole, biking & new-to-city transplants with 60s bounce interviews.",
        },
        {
          id: "nw-camp-wow",
          name: "10% WoW Compounding Growth Tracker",
          status: "Tracking",
          channel: "Weekly Cohort",
          summary: "Compound active SF/NYC cohort 10% WoW (10 -> 300 -> 1,000 agents) anchored on 2nd real-world meetup retention.",
        },
      ],
      bullets: [
        "Every IRL play funnels into one north-star metric: 2nd real-world meetup on the path to the first 1,000 agents in SF.",
        "Run 60-second bounce interviews immediately after events to fix pairing friction within 24 hours.",
      ],
    },
    "meat-proxy": {
      headline: "Meat Proxy · $5/mo Standalone Mac Mini Scale Wedge",
      northStar: "Profitable $5/mo self-serve funnel before dedicated Mac Mini scale-out",
      campaigns: [
        {
          id: "mp-camp-social-replies",
          name: "High-Intent Social Replies ($5/mo Funnel)",
          status: "Active",
          channel: "Reddit · X · Facebook",
          summary: "Targeted supervised replies on r/LocalLLaMA, X, and self-hosted groups.",
        },
        {
          id: "mp-camp-paid-ads-ab",
          name: "Micro-Budget Paid Ads ICP A/B Test",
          status: "Ready",
          channel: "Meta Ads · X Ads",
          summary: "Validate profitable $5/mo CAC before spinning up a dedicated Mac Mini.",
        },
      ],
      bullets: [
        "Target Reddit r/LocalLLaMA and X threads asking for lightweight local proxies without $99/mo SaaS bloat.",
        "Validate micro-budget paid ad CAC before committing dedicated Mac Mini hardware.",
      ],
    },
    "slop-cash": {
      headline: "Slop.cash · On-Chain AI-Agent PR Payouts & Smart-Contract Bug Bounties",
      northStar: "Verified $2k/bug DeFi bounties & monthly funded OSS PR treasury pools",
      campaigns: [
        {
          id: "sc-camp-defi-bounties",
          name: "DeFi / Protocol Smart-Contract Agent Bug Bounties",
          status: "Active",
          channel: "Email · X · Discord",
          summary: "Continuous AI-agent bug hunting for DeFi/crypto protocols paying $2k only on reproducible, verified findings.",
        },
        {
          id: "sc-camp-oss-pools",
          name: "Funded OSS Maintainer PR Payout Pools",
          status: "Ready",
          channel: "GitHub · Email · X",
          summary: "Monthly on-chain USDC treasury pools rewarding external contributors and agents on CI-verified merged PRs.",
        },
      ],
      bullets: [
        "Lead with reproducible PoC quality: protocols pay only on verified critical/high bugs ($2k/bug).",
        "Position monthly OSS treasury pools as turnkey contributor growth for well-funded open-source repos.",
      ],
    },
    "slop-tech": {
      headline: "Slop.tech · Hosted Vibestack Builder for Streamers & Dev Shops",
      northStar: "Live co-built Vibestack apps & profitable US 5-20 person agency adoption",
      campaigns: [
        {
          id: "st-camp-streamers",
          name: "Tech Streamer Live Co-Build Campaigns",
          status: "Active",
          channel: "X · YouTube · HN",
          summary: "Live 48-hour build sprints with tech streamers shipping verified Vibestack production apps on camera.",
        },
        {
          id: "st-camp-devshop-email",
          name: "Low-Volume US 5-20 Employee Dev-Shop / Agency Cold Email (Copy A/B)",
          status: "Ready",
          channel: "Email · LinkedIn",
          summary: "Targeted Copy A/B outreach to boutique US software agencies replacing brittle AI scaffolding.",
        },
      ],
      bullets: [
        "Activate live-coding streamers comparing brittle AI app generators against spec-verified builds.",
        "Run low-volume Copy A/B cold email tests to US 5-20 person dev shops before scaling.",
      ],
    },
  },
};
