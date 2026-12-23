import { closeSync, constants, existsSync, fstatSync, openSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join, resolve } from "node:path";
import {
  type DomainAuditItem,
  type DomainCheckResponse,
  type DomainDeliverabilityFix,
  type DomainDeliverabilityGrade,
  type DomainDkimSelectorCheck,
  type DomainsAuditResponse,
  type ProviderDnsRecordBlueprint,
  type ProviderSetupBlueprint,
  type SyncedFounderMeeting,
  type SyncedMeetingsResponse,
} from "../src/console/gojiberry-types.ts";
import { assertNoApiSecrets } from "./hq-roster.ts";
import { bool, isRecord, num, optNum, optStr, str, strList } from "./ledger-reader.ts";
import { type MetaBridgeErrorFactory } from "./meta-cua-bridge.ts";

export interface DefaultHqDomainMeta {
  domain: string;
  projectId: string | null;
  projectLabel: string;
  owner: "nubs" | "shaw";
}

export const DEFAULT_HQ_DOMAINS: readonly DefaultHqDomainMeta[] = [
  { domain: "alphacompute.ai", projectId: "alpha-phone", projectLabel: "Alpha Phone", owner: "nubs" },
  { domain: "ntwrk.party", projectId: "the-network-vip", projectLabel: "The Network", owner: "nubs" },
  { domain: "meatproxy.app", projectId: "meat-proxy", projectLabel: "Meat Proxy", owner: "nubs" },
  { domain: "slop.cash", projectId: "slop-cash", projectLabel: "Slop.cash", owner: "shaw" },
  { domain: "slop.tech", projectId: "slop-tech", projectLabel: "Slop.tech", owner: "shaw" },
  { domain: "nubs.site", projectId: null, projectLabel: "Personal", owner: "nubs" },
];

const DEFAULT_DOMAIN_BY_HOST = new Map(DEFAULT_HQ_DOMAINS.map((item) => [item.domain, item]));
const DOMAIN_HOST_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/u;
const MAX_MEETING_FILE_BYTES = 5 * 1024 * 1024;
const DEFAULT_DOMAIN_CACHE_TTL_MS = 5 * 60 * 1000;

export function normalizeDomainInput(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const cleaned =
    raw
      .trim()
      .normalize("NFKC")
      .toLowerCase()
      .replace(/^https?:\/\//u, "")
      .replace(/^www\./u, "")
      .split(/[/?#]/u)[0]
      ?.replace(/\.+$/u, "") ?? "";
  if (!cleaned || cleaned.length > 253) return null;
  return DOMAIN_HOST_RE.test(cleaned) ? cleaned : null;
}

function buildFallbackBlueprints(domain: string): ProviderSetupBlueprint[] {
  return [
    {
      id: "cloudflare-resend",
      name: "Cloudflare Email Routing + Resend",
      summary:
        "Free inbound forwarding via Cloudflare Email Routing to your personal inbox paired with Resend authenticated outbound delivery.",
      inboundPath: `Cloudflare Email Routing (*.mx.cloudflare.net) -> forward @${domain} to personal inbox`,
      outboundPath: `Resend outbound bounce subdomain (send.${domain}) + DKIM (resend._domainkey.${domain})`,
      secretRefs: [
        "CLOUDFLARE_API_TOKEN (local env or 1Password · GTM Vault — never stored in repo or SQLite)",
        "RESEND_API_KEY (local env or 1Password · GTM Vault — never stored in repo or SQLite)",
      ],
      notes: [
        "Enable Email Routing in Cloudflare DNS to provision route1/route2/route3.mx.cloudflare.net MX records and forward replies to your personal email.",
        `Add ${domain} in Resend to verify the region-specific feedback-smtp host on send.${domain} and paste your exact RSA key into resend._domainkey.${domain}.`,
        "Keep CLOUDFLARE_API_TOKEN and RESEND_API_KEY strictly in local environment variables or 1Password.",
      ],
      records: [
        {
          type: "MX",
          host: domain,
          priority: 10,
          ttl: 3600,
          value: "route1.mx.cloudflare.net",
          purpose: "Cloudflare Email Routing inbound (primary)",
        },
        {
          type: "MX",
          host: domain,
          priority: 20,
          ttl: 3600,
          value: "route2.mx.cloudflare.net",
          purpose: "Cloudflare Email Routing inbound (secondary)",
        },
        {
          type: "MX",
          host: domain,
          priority: 30,
          ttl: 3600,
          value: "route3.mx.cloudflare.net",
          purpose: "Cloudflare Email Routing inbound (tertiary)",
        },
        {
          type: "TXT",
          host: domain,
          ttl: 3600,
          value: "v=spf1 include:_spf.mx.cloudflare.net ~all",
          purpose: "Root SPF authorizing Cloudflare Email Routing",
        },
        {
          type: "MX",
          host: `send.${domain}`,
          priority: 10,
          ttl: 3600,
          value: "feedback-smtp.us-east-1.amazonses.com",
          purpose: "Resend outbound bounce / Return-Path MX (match your Resend region)",
        },
        {
          type: "TXT",
          host: `send.${domain}`,
          ttl: 3600,
          value: "v=spf1 include:amazonses.com ~all",
          purpose: "Resend outbound SPF on send subdomain",
        },
        {
          type: "TXT",
          host: `resend._domainkey.${domain}`,
          ttl: 3600,
          value: "p=<PASTE_RESEND_DKIM_PUBLIC_KEY>",
          purpose: "Resend DKIM public key (copy exact p= string from Resend Domains)",
        },
        {
          type: "TXT",
          host: `_dmarc.${domain}`,
          ttl: 3600,
          value: `v=DMARC1; p=quarantine; pct=100; rua=mailto:dmarc@${domain}; adkim=r; aspf=r`,
          purpose: "DMARC policy required by Gmail and Yahoo bulk sender rules",
        },
      ],
    },
    {
      id: "google-workspace-gmail",
      name: "Google Workspace / Personal Gmail",
      summary:
        "Direct Google Workspace custom-domain DNS, or Cloudflare Email Routing forwarding into a Personal Gmail isolated Chrome profile.",
      inboundPath: "Google Workspace MX (smtp.google.com) or Cloudflare Email Routing -> Personal Gmail",
      outboundPath:
        "Google Workspace mailbox or Personal Gmail supervised CUA profile via skills/cua/gmail.md (STOP before Send)",
      secretRefs: [
        "1Password · GTM Vault (isolated Chrome profile login — never plaintext passwords)",
        "skills/cua/gmail.md (supervised staging only; armed: false, autoSend: false, sends: 0)",
      ],
      notes: [
        "For Google Workspace seats: publish smtp.google.com MX, _spf.google.com SPF, and google._domainkey DKIM from Google Admin.",
        "For Personal Gmail without Workspace seats: keep Cloudflare Email Routing MX records forwarding to your personal Gmail, and bind a dedicated Chrome profile via skills/cua/gmail.md.",
        "AutoGTM always stops before Send in Gmail compose until a human reviews and clicks Send.",
      ],
      records: [
        {
          type: "MX",
          host: domain,
          priority: 1,
          ttl: 3600,
          value: "smtp.google.com",
          purpose: "Google Workspace inbound MX (modern single-MX record)",
        },
        {
          type: "TXT",
          host: domain,
          ttl: 3600,
          value: "v=spf1 include:_spf.google.com ~all",
          purpose: "Google Workspace SPF authorization",
        },
        {
          type: "TXT",
          host: `google._domainkey.${domain}`,
          ttl: 3600,
          value: "v=DKIM1; k=rsa; p=<PASTE_GOOGLE_WORKSPACE_DKIM_KEY>",
          purpose: "Google Workspace DKIM key (Admin Console -> Gmail -> Authenticate email)",
        },
        {
          type: "TXT",
          host: `_dmarc.${domain}`,
          ttl: 3600,
          value: `v=DMARC1; p=quarantine; pct=100; rua=mailto:dmarc@${domain}; adkim=s; aspf=s`,
          purpose: "DMARC alignment policy for Google Workspace sending",
        },
      ],
    },
  ];
}

function decodeGrade(value: unknown): DomainDeliverabilityGrade {
  if (value === "A+" || value === "A" || value === "B" || value === "C" || value === "D") return value;
  return "F";
}

function decodeRecordType(value: unknown): ProviderDnsRecordBlueprint["type"] {
  if (value === "MX" || value === "CNAME") return value;
  return "TXT";
}

function decodeFixType(value: unknown): DomainDeliverabilityFix["recordType"] {
  if (value === "MX" || value === "SPF" || value === "DMARC") return value;
  return "DKIM";
}

function decodeFixSeverity(value: unknown): DomainDeliverabilityFix["severity"] {
  if (value === "critical" || value === "high" || value === "medium") return value;
  return "info";
}

function decodeBlueprints(raw: unknown, domain: string): ProviderSetupBlueprint[] {
  if (!Array.isArray(raw)) return buildFallbackBlueprints(domain);
  const parsed: ProviderSetupBlueprint[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const id = item.id === "google-workspace-gmail" ? "google-workspace-gmail" : "cloudflare-resend";
    const records: ProviderDnsRecordBlueprint[] = Array.isArray(item.records)
      ? item.records.filter(isRecord).map((rec) => ({
          type: decodeRecordType(rec.type),
          host: str(rec.host),
          value: str(rec.value),
          ...(typeof rec.priority === "number" && Number.isFinite(rec.priority) ? { priority: rec.priority } : {}),
          ttl: num(rec.ttl, 3600),
          purpose: str(rec.purpose),
        }))
      : [];
    parsed.push({
      id,
      name: str(item.name),
      summary: str(item.summary),
      inboundPath: str(item.inboundPath),
      outboundPath: str(item.outboundPath),
      secretRefs: strList(item.secretRefs),
      notes: strList(item.notes),
      records,
    });
  }
  return parsed.length > 0 ? parsed : buildFallbackBlueprints(domain);
}

function decodeFixes(raw: unknown): DomainDeliverabilityFix[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(isRecord).map((fix) => ({
    recordType: decodeFixType(fix.recordType),
    severity: decodeFixSeverity(fix.severity),
    host: str(fix.host),
    issue: str(fix.issue),
    suggestedRecord: str(fix.suggestedRecord),
  }));
}

function decodeDkimResults(raw: unknown): DomainDkimSelectorCheck[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(isRecord).map((row) => ({
    selector: str(row.selector),
    host: str(row.host),
    found: bool(row.found),
    valid: bool(row.valid),
    revoked: bool(row.revoked),
    record: optStr(row.record),
  }));
}

function parseEngineDomainReport(
  domain: string,
  raw: unknown,
  checkedAt: number,
  cached: boolean,
): DomainAuditItem {
  const doc = isRecord(raw) ? raw : {};
  const mxDoc = isRecord(doc.mx) ? doc.mx : {};
  const spfDoc = isRecord(doc.spf) ? doc.spf : {};
  const dmarcDoc = isRecord(doc.dmarc) ? doc.dmarc : {};
  const dkimDoc = isRecord(doc.dkim) ? doc.dkim : {};
  const meta = DEFAULT_DOMAIN_BY_HOST.get(domain);

  return {
    domain,
    projectId: meta?.projectId ?? null,
    projectLabel: meta?.projectLabel ?? "Custom",
    owner: meta?.owner ?? "custom",
    custom: !meta,
    checkedAt,
    cached,
    score: num(doc.score),
    grade: decodeGrade(doc.grade),
    readyForColdEmail: bool(doc.readyForColdEmail),
    mx: {
      valid: bool(mxDoc.valid),
      nullMx: bool(mxDoc.nullMx),
      providerHint: optStr(mxDoc.providerHint),
      records: Array.isArray(mxDoc.records)
        ? mxDoc.records.filter(isRecord).map((row) => ({
            exchange: str(row.exchange),
            priority: num(row.priority),
          }))
        : [],
    },
    spf: {
      present: bool(spfDoc.present),
      valid: bool(spfDoc.valid),
      duplicateRecords: bool(spfDoc.duplicateRecords),
      qualifier: optStr(spfDoc.qualifier),
      lookupCount: num(spfDoc.lookupCount),
      exceedsLookupLimit: bool(spfDoc.exceedsLookupLimit),
      record: optStr(spfDoc.record),
    },
    dmarc: {
      present: bool(dmarcDoc.present),
      valid: bool(dmarcDoc.valid),
      host: str(dmarcDoc.host, `_dmarc.${domain}`),
      policy: optStr(dmarcDoc.policy),
      subdomainPolicy: optStr(dmarcDoc.subdomainPolicy),
      pct: optNum(dmarcDoc.pct),
      rua: optStr(dmarcDoc.rua),
      record: optStr(dmarcDoc.record),
    },
    dkim: {
      checkedSelectors: strList(dkimDoc.checkedSelectors),
      verifiedSelectors: strList(dkimDoc.verifiedSelectors),
      valid: bool(dkimDoc.valid),
      results: decodeDkimResults(dkimDoc.results),
    },
    fixes: decodeFixes(doc.fixes),
    providerBlueprints: decodeBlueprints(doc.providerBlueprints, domain),
    armed: false,
    autoSend: false,
    sends: 0,
  };
}

function buildOfflineMockReport(domain: string): Record<string, unknown> {
  const isGoogle = domain === "alphacompute.ai" || domain === "slop.tech";
  const isCfResend = domain === "ntwrk.party" || domain === "nubs.site";
  if (isCfResend) {
    return {
      op: "check-domain",
      domain,
      score: 100,
      grade: "A+",
      readyForColdEmail: true,
      mx: {
        valid: true,
        nullMx: false,
        providerHint: "Cloudflare Email Routing + Resend",
        records: [
          { exchange: "route1.mx.cloudflare.net", priority: 10 },
          { exchange: "route2.mx.cloudflare.net", priority: 20 },
        ],
      },
      spf: {
        present: true,
        valid: true,
        duplicateRecords: false,
        qualifier: "~all",
        lookupCount: 1,
        exceedsLookupLimit: false,
        record: "v=spf1 include:_spf.mx.cloudflare.net ~all",
      },
      dmarc: {
        present: true,
        valid: true,
        host: `_dmarc.${domain}`,
        policy: "reject",
        subdomainPolicy: null,
        pct: 100,
        rua: `mailto:dmarc@${domain}`,
        record: `v=DMARC1; p=reject; pct=100; rua=mailto:dmarc@${domain}`,
      },
      dkim: {
        checkedSelectors: ["default", "google", "resend", "resend1", "cf2024-1", "s1", "s2", "selector1", "selector2", "k1"],
        verifiedSelectors: ["resend"],
        valid: true,
        results: [
          {
            selector: "resend",
            host: `resend._domainkey.${domain}`,
            found: true,
            valid: true,
            revoked: false,
            record: "p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQCoffline",
          },
        ],
      },
      fixes: [],
      providerBlueprints: buildFallbackBlueprints(domain),
      armed: false,
      autoSend: false,
      sends: 0,
    };
  }
  if (isGoogle) {
    return {
      op: "check-domain",
      domain,
      score: 96,
      grade: "A+",
      readyForColdEmail: true,
      mx: {
        valid: true,
        nullMx: false,
        providerHint: "Google Workspace",
        records: [{ exchange: "smtp.google.com", priority: 1 }],
      },
      spf: {
        present: true,
        valid: true,
        duplicateRecords: false,
        qualifier: "~all",
        lookupCount: 1,
        exceedsLookupLimit: false,
        record: "v=spf1 include:_spf.google.com ~all",
      },
      dmarc: {
        present: true,
        valid: true,
        host: `_dmarc.${domain}`,
        policy: "quarantine",
        subdomainPolicy: null,
        pct: 100,
        rua: `mailto:dmarc@${domain}`,
        record: `v=DMARC1; p=quarantine; pct=100; rua=mailto:dmarc@${domain}`,
      },
      dkim: {
        checkedSelectors: ["default", "google", "resend", "resend1", "cf2024-1", "s1", "s2", "selector1", "selector2", "k1"],
        verifiedSelectors: ["google"],
        valid: true,
        results: [
          {
            selector: "google",
            host: `google._domainkey.${domain}`,
            found: true,
            valid: true,
            revoked: false,
            record: "v=DKIM1; k=rsa; p=MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8Aoffline",
          },
        ],
      },
      fixes: [],
      providerBlueprints: buildFallbackBlueprints(domain),
      armed: false,
      autoSend: false,
      sends: 0,
    };
  }
  return {
    op: "check-domain",
    domain,
    score: 25,
    grade: "F",
    readyForColdEmail: false,
    mx: {
      valid: true,
      nullMx: false,
      providerHint: "Cloudflare Email Routing",
      records: [{ exchange: "route1.mx.cloudflare.net", priority: 10 }],
    },
    spf: {
      present: false,
      valid: false,
      duplicateRecords: false,
      qualifier: null,
      lookupCount: 0,
      exceedsLookupLimit: false,
      record: null,
    },
    dmarc: {
      present: false,
      valid: false,
      host: `_dmarc.${domain}`,
      policy: null,
      subdomainPolicy: null,
      pct: null,
      rua: null,
      record: null,
    },
    dkim: {
      checkedSelectors: ["default", "google", "resend", "resend1", "cf2024-1", "s1", "s2", "selector1", "selector2", "k1"],
      verifiedSelectors: [],
      valid: false,
      results: [],
    },
    fixes: [
      {
        recordType: "SPF",
        severity: "critical",
        host: domain,
        issue: "Missing SPF TXT record; receiving MTAs will flag or reject outbound cold email.",
        suggestedRecord: `${domain}. 3600 IN TXT "v=spf1 include:_spf.mx.cloudflare.net ~all"`,
      },
      {
        recordType: "DMARC",
        severity: "critical",
        host: `_dmarc.${domain}`,
        issue: "Missing valid DMARC record; Gmail and Yahoo bulk sender rules require DMARC.",
        suggestedRecord: `_dmarc.${domain}. 3600 IN TXT "v=DMARC1; p=quarantine; pct=100; rua=mailto:dmarc@${domain}; adkim=r; aspf=r"`,
      },
      {
        recordType: "DKIM",
        severity: "high",
        host: `resend._domainkey.${domain}`,
        issue: "No active DKIM public key found across checked selectors.",
        suggestedRecord: `resend._domainkey.${domain}. 3600 IN TXT "p=<PASTE_RESEND_DKIM_PUBLIC_KEY>"`,
      },
    ],
    providerBlueprints: buildFallbackBlueprints(domain),
    armed: false,
    autoSend: false,
    sends: 0,
  };
}

export type DomainAuditRunner = (domain: string) => Promise<unknown>;

export interface DomainAuditor {
  listDomains(options?: { refresh?: boolean }): Promise<DomainsAuditResponse>;
  checkDomain(rawDomain: unknown, makeError: MetaBridgeErrorFactory): Promise<DomainCheckResponse>;
}

export function createDomainAuditor(options: {
  runEngine: (args: readonly string[]) => Promise<unknown>;
  domainChecker?: DomainAuditRunner;
  ttlMs?: number;
}): DomainAuditor {
  const ttlMs = options.ttlMs ?? DEFAULT_DOMAIN_CACHE_TTL_MS;
  const cache = new Map<string, { item: DomainAuditItem; expiresAt: number }>();
  const customDomains: string[] = [];

  const auditSingle = async (domain: string, forceRefresh: boolean): Promise<DomainAuditItem> => {
    const now = Date.now();
    const cachedEntry = cache.get(domain);
    if (!forceRefresh && cachedEntry && cachedEntry.expiresAt > now) {
      return { ...cachedEntry.item, cached: true };
    }
    const raw = options.domainChecker
      ? await options.domainChecker(domain)
      : process.env.AUTOGTM_OFFLINE_DNS === "1"
        ? buildOfflineMockReport(domain)
        : await options.runEngine(["check-domain", JSON.stringify({ domain })]);
    const checkedAt = Date.now();
    const item = parseEngineDomainReport(domain, raw, checkedAt, false);
    cache.set(domain, { item, expiresAt: checkedAt + ttlMs });
    return item;
  };

  const allTrackedDomains = (): string[] => [
    ...DEFAULT_HQ_DOMAINS.map((item) => item.domain),
    ...customDomains,
  ];

  return {
    async listDomains(opts) {
      const refresh = Boolean(opts?.refresh);
      const domains = await Promise.all(allTrackedDomains().map((domain) => auditSingle(domain, refresh)));
      return {
        ok: true,
        armed: false,
        autoSend: false,
        liveSends: 0,
        checkedAt: Date.now(),
        domains,
      };
    },
    async checkDomain(rawBody, makeError) {
      assertNoApiSecrets(rawBody, makeError);
      const rawDomain = isRecord(rawBody) ? rawBody.domain : rawBody;
      const domain = normalizeDomainInput(rawDomain);
      if (!domain) {
        throw makeError(400, "Provide a valid domain name (e.g. alphacompute.ai or yourdomain.com)");
      }
      const checked = await auditSingle(domain, true);
      if (!DEFAULT_DOMAIN_BY_HOST.has(domain) && !customDomains.includes(domain)) {
        customDomains.push(domain);
      }
      const domains = await Promise.all(allTrackedDomains().map((host) => auditSingle(host, false)));
      return {
        ok: true,
        armed: false,
        autoSend: false,
        liveSends: 0,
        domain: checked,
        domains,
      };
    },
  };
}

function expandHomePath(raw: string): string {
  return raw.replace(/^~(?=\/|$)/u, homedir());
}

function resolveLocalMeetingsDir(explicitDir?: string): string {
  const candidate =
    explicitDir?.trim() || process.env.AUTOGTM_MEETINGS_DIR?.trim() || join(homedir(), ".autogtm", "local-meetings");
  return resolve(expandHomePath(candidate));
}

function resolvePrivateHqDir(explicitDir?: string): string {
  const candidate = explicitDir?.trim() || process.env.AUTOGTM_PRIVATE_HQ_DIR?.trim() || join(homedir(), ".autogtm", "private-hq");
  return resolve(expandHomePath(candidate));
}

function readSafeMarkdownFile(filePath: string): string | null {
  let fd: number;
  try {
    fd = openSync(filePath, constants.O_RDONLY | constants.O_NOFOLLOW);
  } catch {
    return null;
  }
  try {
    const info = fstatSync(fd);
    if (!info.isFile() || info.size <= 0 || info.size > MAX_MEETING_FILE_BYTES) return null;
    return readFileSync(fd, "utf8");
  } catch {
    return null;
  } finally {
    closeSync(fd);
  }
}

function cleanMarkdownText(raw: string): string {
  return raw
    .replace(/\*\*([^*]+)\*\*/gu, "$1")
    .replace(/\*([^*]+)\*/gu, "$1")
    .replace(/`([^`]+)`/gu, "$1")
    .replace(/\s+/gu, " ")
    .trim();
}

type MeetingsSourceKind = "local-meetings" | "private-hq";

function parseMeetingMarkdown(slug: string, content: string, source: MeetingsSourceKind): SyncedFounderMeeting {
  const transcriptIdx = content.indexOf("\n## Transcript");
  const preamble = transcriptIdx >= 0 ? content.slice(0, transcriptIdx) : content.slice(0, 4000);
  const lines = preamble.split(/\r?\n/u);

  let title = slug;
  let started: string | null = null;
  let duration: string | null = null;
  let hexId: string | null = null;

  for (const line of lines.slice(0, 30)) {
    const trimmed = line.trim();
    if (trimmed.startsWith("# ") && title === slug) {
      title = trimmed.slice(2).trim() || slug;
    } else if (trimmed.startsWith("- Started:")) {
      started = trimmed.slice("- Started:".length).trim() || null;
    } else if (trimmed.startsWith("- Duration:")) {
      duration = trimmed.slice("- Duration:".length).trim() || null;
    } else if (trimmed.startsWith("- Meeting:")) {
      hexId = trimmed.slice("- Meeting:".length).trim() || null;
    }
  }

  let inSummary = false;
  const summaryParts: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (/^##\s+Summary\b/iu.test(trimmed)) {
      inSummary = true;
      continue;
    }
    if (inSummary && /^##\s+/u.test(trimmed)) {
      break;
    }
    if (inSummary && trimmed) {
      const stripped = trimmed.replace(/^[-*]\s+/u, "");
      summaryParts.push(cleanMarkdownText(stripped));
    }
  }

  const rawSummary = summaryParts
    .join(" · ")
    .replace(/:\s*·\s*/gu, " — ");
  const summary =
    rawSummary.length > 360 ? `${rawSummary.slice(0, 357).trimEnd()}...` : rawSummary || "Synced founder meeting notes.";

  const meetingsScript =
    source === "local-meetings" ? "~/.autogtm/local-meetings/meetings.sh" : "~/.autogtm/private-hq/meetings.sh";
  const copyPrompt = [
    `Use our ${source === "local-meetings" ? "Local" : "Private"} AutoGTM meeting "${title}" as context.`,
    "",
    "Read its summary and transcript:",
    `  ${meetingsScript} show ${slug}`,
    "",
    "Read summary only first:",
    `  ${meetingsScript} show ${slug} --summary`,
    "",
    "Find a topic, then read around the time it came up:",
    `  ${meetingsScript} search --meeting ${slug} "<words>"`,
    `  ${meetingsScript} show ${slug} --from <mm:ss> --to <mm:ss>`,
  ].join("\n");

  return {
    slug,
    title,
    started,
    duration,
    hexId,
    summary,
    copyPrompt,
  };
}

function readMeetingsFromDir(meetingsDir: string, source: MeetingsSourceKind): SyncedFounderMeeting[] {
  if (!existsSync(meetingsDir)) return [];
  try {
    if (!statSync(meetingsDir).isDirectory()) return [];
  } catch {
    return [];
  }

  const entries = readdirSync(meetingsDir, { withFileTypes: true });
  const meetings: SyncedFounderMeeting[] = [];
  for (const entry of entries) {
    if (!entry.name.toLowerCase().endsWith(".md")) continue;
    if (entry.name.toLowerCase() === "readme.md") continue;
    if (entry.isSymbolicLink()) continue;
    const filePath = join(meetingsDir, entry.name);
    const content = readSafeMarkdownFile(filePath);
    if (!content) continue;
    const slug = basename(entry.name, ".md");
    meetings.push(parseMeetingMarkdown(slug, content, source));
  }

  meetings.sort((a, b) => {
    const timeA = a.started ? Date.parse(a.started) : 0;
    const timeB = b.started ? Date.parse(b.started) : 0;
    if (Number.isFinite(timeA) && Number.isFinite(timeB) && timeA !== timeB) {
      return timeB - timeA;
    }
    return b.slug.localeCompare(a.slug);
  });

  return meetings;
}

export function readSyncedFounderMeetings(
  privateHqDir?: string,
  localMeetingsDir?: string,
): SyncedMeetingsResponse {
  const candidates: Array<{ dir: string; source: MeetingsSourceKind }> = [];
  if (localMeetingsDir !== undefined) {
    candidates.push({ dir: resolveLocalMeetingsDir(localMeetingsDir), source: "local-meetings" });
    if (privateHqDir !== undefined) {
      candidates.push({ dir: join(resolvePrivateHqDir(privateHqDir), "notes", "meetings"), source: "private-hq" });
    }
  } else if (privateHqDir !== undefined) {
    candidates.push({ dir: join(resolvePrivateHqDir(privateHqDir), "notes", "meetings"), source: "private-hq" });
  } else {
    candidates.push({ dir: resolveLocalMeetingsDir(), source: "local-meetings" });
    candidates.push({ dir: join(resolvePrivateHqDir(), "notes", "meetings"), source: "private-hq" });
  }

  for (const candidate of candidates) {
    const meetings = readMeetingsFromDir(candidate.dir, candidate.source);
    if (meetings.length > 0) {
      return {
        ok: true,
        armed: false,
        autoSend: false,
        liveSends: 0,
        meetings,
      };
    }
  }

  return {
    ok: true,
    armed: false,
    autoSend: false,
    liveSends: 0,
    meetings: [],
  };
}
