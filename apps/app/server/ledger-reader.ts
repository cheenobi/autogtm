import { createHash } from "node:crypto";
import { closeSync, constants, fstatSync, openSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  type AssetGate,
  type ConsoleMode,
  type CreativeAsset,
  type DraftAction,
  type DraftPacket,
  type LockdownState,
  type ProductOptOut,
  type SuppressionEntry,
} from "../src/console/types.ts";

export const ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$/u;
export const SHA256_PATTERN = /^[a-f0-9]{64}$/u;
const MAX_MEDIA_BYTES = 128 * 1024 * 1024;

const FORMAT_EXTENSIONS: ReadonlyMap<string, readonly string[]> = new Map([
  ["video/mp4", [".mp4"]],
  ["video/webm", [".webm"]],
  ["image/png", [".png"]],
  ["image/jpeg", [".jpg", ".jpeg"]],
]);

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function str(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

export function optStr(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

export function num(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

export function optNum(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function bool(value: unknown, fallback = false): boolean {
  return typeof value === "boolean" ? value : fallback;
}

export function optBool(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

export function strList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function parseDocData(raw: unknown): Record<string, unknown> | null {
  if (typeof raw !== "string") return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function parsePhase(value: unknown): DraftAction["phase"] {
  switch (value) {
    case "Draft":
    case "Approved":
    case "Reserved":
    case "Uncertain":
    case "Confirmed":
    case "Cancelled":
      return value;
    default:
      return "Draft";
  }
}

function parseDraftPacket(raw: Record<string, unknown>, fallbackId: string): DraftPacket {
  return {
    id: str(raw.id, fallbackId),
    accountId: str(raw.accountId),
    channel: str(raw.channel),
    kind: str(raw.kind),
    body: str(raw.body),
    subject: optStr(raw.subject),
    target: str(raw.target),
    contactId: optStr(raw.contactId),
    source: str(raw.source),
    campaign: str(raw.campaign),
    rights: optStr(raw.rights),
    review: optStr(raw.review),
    asset: optStr(raw.asset),
    assetHash: optStr(raw.assetHash),
    videoUrl: optStr(raw.videoUrl),
    imageUrl: optStr(raw.imageUrl),
    privacy: optStr(raw.privacy),
    madeForKids: optBool(raw.madeForKids),
    synthetic: optBool(raw.synthetic),
    original: optBool(raw.original),
    provider: bool(raw.provider),
    sender: str(raw.sender),
    dueAt: optNum(raw.dueAt),
    amountCents: optNum(raw.amountCents),
  };
}

const digestCache = new Map<string, string>();

export interface VerifiedMediaFile {
  path: string;
  size: number;
  format: string;
  digest: string;
}

function readAndHashCandidate(candidate: string): { size: number; digest: string } | null {
  let fd: number;
  try {
    fd = openSync(candidate, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  } catch {
    return null;
  }
  try {
    const info = fstatSync(fd);
    if (!info.isFile() || info.size <= 0 || info.size > MAX_MEDIA_BYTES) return null;
    const cacheKey = `${candidate}:${info.mtimeMs}:${info.size}`;
    const cached = digestCache.get(cacheKey);
    if (cached !== undefined) return { size: info.size, digest: cached };
    const bytes = readFileSync(fd);
    if (bytes.length !== info.size) return null;
    const digest = createHash("sha256").update(bytes).digest("hex");
    if (digestCache.size > 256) digestCache.clear();
    digestCache.set(cacheKey, digest);
    return { size: info.size, digest };
  } finally {
    closeSync(fd);
  }
}

export function candidateMediaDirs(dbPath: string, mediaDir?: string): string[] {
  const dirs: string[] = [];
  const add = (dir: string | undefined) => {
    if (!dir) return;
    const resolved = resolve(dir);
    if (dirs.includes(resolved)) return;
    try {
      if (statSync(resolved).isDirectory()) dirs.push(resolved);
    } catch {
      return;
    }
  };
  add(mediaDir);
  add(join(dirname(resolve(dbPath)), "media"));
  add(dirname(resolve(dbPath)));
  return dirs;
}

export function resolveVerifiedMediaFile(
  dbPath: string,
  mediaDir: string | undefined,
  assetId: string,
  expectedDigest: string,
  format: string,
): VerifiedMediaFile | null {
  if (!ID_PATTERN.test(assetId) || !SHA256_PATTERN.test(expectedDigest)) return null;
  const exts = FORMAT_EXTENSIONS.get(format);
  if (!exts) return null;
  const dirs = candidateMediaDirs(dbPath, mediaDir);
  for (const dir of dirs) {
    const prefix = dir.endsWith(sep) ? dir : dir + sep;
    for (const ext of exts) {
      for (const name of [assetId + ext, assetId + "-" + expectedDigest.slice(0, 12) + ext, expectedDigest + ext]) {
        const candidate = resolve(dir, name);
        if (!candidate.startsWith(prefix)) continue;
        const checked = readAndHashCandidate(candidate);
        if (checked && checked.digest === expectedDigest) {
          return { path: candidate, size: checked.size, format, digest: checked.digest };
        }
      }
    }
  }
  return null;
}

function buildAssetGates(
  stage: string,
  safetyLintPass: boolean,
  qaApproved: boolean,
  qaApprovedAt: number | null,
  lintEvidence: string | null,
  qaEvidence: string | null,
  events: { at: number; reason: string }[],
): AssetGate[] {
  const findEventAt = (pattern: RegExp): number | null => {
    for (let index = events.length - 1; index >= 0; index -= 1) {
      const entry = events[index];
      if (entry && pattern.test(entry.reason)) return entry.at;
    }
    return null;
  };
  const stageRank: Record<string, number> = {
    VideoTrend: 0,
    VideoScript: 1,
    VideoVoiceRender: 2,
    VideoQa: 3,
    VideoPublished: 4,
    VideoMeasured: 5,
    VideoKilled: -1,
  };
  const rank = stageRank[stage] ?? 0;
  const scriptAt = findEventAt(/(?:^| )VideoScript$/u);
  const voiceAt = findEventAt(/(?:^| )VideoVoiceRender$/u);
  const qaAt = qaApprovedAt ?? findEventAt(/(?:^| )creative QA reviewed$/u);
  return [
    {
      stage: "VideoScript",
      label: "VideoScript",
      passed: rank >= 1 || scriptAt !== null,
      at: scriptAt,
      evidence: scriptAt !== null ? "Script review recorded in audit log" : null,
    },
    {
      stage: "VideoVoiceRender",
      label: "VideoVoiceRender",
      passed: safetyLintPass && (rank >= 2 || voiceAt !== null),
      at: voiceAt,
      evidence: lintEvidence,
    },
    {
      stage: "VideoQa",
      label: "VideoQa",
      passed: qaApproved && rank >= 3,
      at: qaAt,
      evidence: qaEvidence,
    },
  ];
}

export class InvalidLedgerMode extends Error {}

export interface WorkspaceLedgerMeta {
  mode: ConsoleMode;
  lockdown: LockdownState | null;
  suppressions: SuppressionEntry[];
  productIds: string[];
}

export function readWorkspaceMeta(dbPath: string): WorkspaceLedgerMeta {
  const db = new DatabaseSync(dbPath, { readOnly: true, timeout: 5000 });
  try {
    const modeRow = db.prepare("SELECT data FROM documents WHERE scope='workspace' AND collection='mode' AND key='clock' AND version=1").get();
    const modeDoc = parseDocData(isRecord(modeRow) ? modeRow.data : undefined);
    if (!modeDoc || typeof modeDoc.simulated !== "boolean" || typeof modeDoc.time !== "number" ||
        !Number.isSafeInteger(modeDoc.time) || modeDoc.time < 0 ||
        (modeDoc.simulated ? modeDoc.principal !== undefined && modeDoc.principal !== "simulation"
          : modeDoc.time !== 0 || typeof modeDoc.principal !== "string" || !SHA256_PATTERN.test(modeDoc.principal))) {
      throw new InvalidLedgerMode("Missing or invalid workspace mode. Select an initialized ledger.");
    }
    const mode: ConsoleMode = {
      simulated: modeDoc.simulated,
      principal: str(modeDoc.principal, "simulation"),
      time: modeDoc.time,
    };
    const lockRow = db.prepare("SELECT data FROM documents WHERE scope='workspace' AND collection='control' AND key='lockdown'").get();
    const lockDoc = parseDocData(isRecord(lockRow) ? lockRow.data : undefined);
    const lockdown: LockdownState | null = lockDoc
      ? {
          locked: bool(lockDoc.locked),
          reviewer: str(lockDoc.reviewer),
          at: num(lockDoc.at),
          reasonDigest: str(lockDoc.reasonDigest),
        }
      : null;
    const suppressionRows = db.prepare("SELECT key, data FROM documents WHERE scope='workspace' AND collection='suppression'").all();
    const suppressions: SuppressionEntry[] = [];
    for (const row of suppressionRows) {
      if (!isRecord(row)) continue;
      const key = str(row.key);
      const data = parseDocData(row.data);
      if (!key || !data) continue;
      suppressions.push({
        key,
        at: num(data.at),
        reason: str(data.reason, "stop"),
        personalOnly: bool(data.personalOnly),
      });
    }
    suppressions.sort((a, b) => b.at - a.at || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    const productRows = db.prepare("SELECT key FROM documents WHERE scope='workspace' AND collection='product' ORDER BY key").all();
    const productIds: string[] = [];
    for (const row of productRows) {
      const key = isRecord(row) ? str(row.key) : "";
      if (ID_PATTERN.test(key)) productIds.push(key);
    }
    return { mode, lockdown, suppressions, productIds };
  } finally {
    db.close();
  }
}

export function readWaitingCounts(dbPath: string, simulated: boolean): ReadonlyMap<string, number> {
  const db = new DatabaseSync(dbPath, { readOnly: true, timeout: 5000 });
  try {
    const rows = db.prepare(`
      SELECT scope, COUNT(*) AS waiting FROM documents WHERE CASE collection
        WHEN 'action' THEN data ->> '$.state.phase' = 'Draft' AND data ->> '$.erased' IS NOT 1
        WHEN 'meta-triage' THEN data ->> '$.status' = 'pending_approval'
        WHEN 'gojiberry-warm-touch' THEN :simulated AND version = 1
          AND COALESCE(data ->> '$.status', '') NOT IN ('approved', 'completed', 'skipped')
        WHEN 'gojiberry-content' THEN :simulated AND version = 1
          AND COALESCE(data ->> '$.status', '') NOT IN ('approved', 'skipped')
        ELSE 0 END
      GROUP BY scope`).all({ simulated: Number(simulated) });
    return new Map(rows.map((row) => [str(row.scope), num(row.waiting)]));
  } finally {
    db.close();
  }
}

export interface ProductLedgerRecords {
  drafts: DraftAction[];
  assets: CreativeAsset[];
  optOuts: ProductOptOut[];
}

export function readProductLedgerRecords(
  dbPath: string,
  productId: string,
  mediaDir?: string,
  executions?: ReadonlyMap<string, { method: string; proof: string }>,
  channelRules?: Readonly<Record<string, string>>,
): ProductLedgerRecords {
  const db = new DatabaseSync(dbPath, { readOnly: true, timeout: 5000 });
  try {
    const actionRows = db.prepare("SELECT key, data FROM documents WHERE scope=? AND collection='action' ORDER BY key").all(productId);
    const drafts: DraftAction[] = [];
    const draftsByAsset = new Map<string, string[]>();
    for (const row of actionRows) {
      if (!isRecord(row)) continue;
      const key = str(row.key);
      const doc = parseDocData(row.data);
      if (!key || !doc || !isRecord(doc.packet) || !isRecord(doc.state)) continue;
      const packet = parseDraftPacket(doc.packet, key);
      if (packet.asset) {
        const list = draftsByAsset.get(packet.asset) ?? [];
        list.push(packet.id);
        draftsByAsset.set(packet.asset, list);
      }
      const rule = channelRules && Object.hasOwn(channelRules, packet.channel) ? channelRules[packet.channel] : null;
      drafts.push({
        id: packet.id,
        fingerprint: str(doc.fingerprint),
        phase: parsePhase(doc.state.phase),
        attempts: num(doc.state.attempts),
        created: num(doc.created),
        reviewedBy: optStr(doc.reviewedBy),
        verifiedAt: optNum(doc.verifiedAt),
        result: optStr(doc.result),
        receipt: optStr(doc.receipt),
        erased: bool(doc.erased),
        packet,
        execution: executions?.get(packet.id) ?? null,
        channelRule: rule ?? null,
      });
    }
    drafts.sort((a, b) => b.created - a.created || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

    const creativeRows = db.prepare("SELECT key, data FROM documents WHERE scope=? AND collection='creative'").all(productId);
    const creativeMap = new Map<string, Record<string, unknown>>();
    for (const row of creativeRows) {
      if (!isRecord(row)) continue;
      const key = str(row.key);
      const doc = parseDocData(row.data);
      if (key && doc) creativeMap.set(key, doc);
    }

    const eventRows = db.prepare("SELECT key, at, reason FROM events WHERE scope=? AND collection='creative' ORDER BY seq").all(productId);
    const creativeEvents = new Map<string, { at: number; reason: string }[]>();
    for (const row of eventRows) {
      if (!isRecord(row)) continue;
      const key = str(row.key);
      if (!key) continue;
      const list = creativeEvents.get(key) ?? [];
      list.push({ at: num(row.at), reason: str(row.reason) });
      creativeEvents.set(key, list);
    }

    const generationRows = db
      .prepare("SELECT key, data FROM documents WHERE scope=? AND collection='video-generation'")
      .all(productId);
    const generationMap = new Map<string, Record<string, unknown>>();
    for (const row of generationRows) {
      if (!isRecord(row)) continue;
      const key = str(row.key);
      const doc = parseDocData(row.data);
      if (key && doc) generationMap.set(key, doc);
    }

    const mediaRows = db.prepare("SELECT key, data FROM documents WHERE scope=? AND collection='media' ORDER BY key").all(productId);
    const assets: CreativeAsset[] = [];
    for (const row of mediaRows) {
      if (!isRecord(row)) continue;
      const key = str(row.key);
      const mediaDoc = parseDocData(row.data);
      if (!key || !mediaDoc) continue;
      const creativeDoc = creativeMap.get(key);
      const genDoc = generationMap.get(key);
      const digest = str(mediaDoc.digest);
      const format = str(mediaDoc.format);
      const stage = str(creativeDoc?.stage, "VideoTrend");
      const safetyLintPass = bool(creativeDoc?.safetyLintPass);
      const qaApproved = bool(creativeDoc?.qaApproved);
      const qaApprovedAt = optNum(creativeDoc?.qaApprovedAt);
      const lintEvidence = optStr(creativeDoc?.lintEvidence);
      const qaEvidence = optStr(creativeDoc?.qaEvidence);
      const verifiedFile = resolveVerifiedMediaFile(dbPath, mediaDir, key, digest, format);
      const gates = buildAssetGates(
        stage,
        safetyLintPass,
        qaApproved,
        qaApprovedAt,
        lintEvidence,
        qaEvidence,
        creativeEvents.get(key) ?? [],
      );
      assets.push({
        id: key,
        productId,
        digest,
        format,
        description: str(mediaDoc.description),
        created: num(mediaDoc.created),
        stage,
        safetyLintPass,
        qaApproved,
        qaApprovedAt,
        showsPerson: optBool(creativeDoc?.showsPerson),
        release: optStr(creativeDoc?.release),
        lintEvidence,
        qaEvidence,
        evidence: optStr(creativeDoc?.evidence),
        updated: num(creativeDoc?.updated, num(mediaDoc.created)),
        streamAvailable: verifiedFile !== null,
        fileBytes: verifiedFile?.size ?? null,
        streamUrl: `/api/console/products/${encodeURIComponent(productId)}/assets/${encodeURIComponent(key)}/stream`,
        gates,
        linkedDraftIds: draftsByAsset.get(key) ?? [],
        studio: optStr(genDoc?.studio),
        aspect: optStr(genDoc?.aspect),
        firstReplyText: optStr(genDoc?.firstReplyText),
        soundOffCaptionedPath: optStr(genDoc?.soundOffCaptionedPath),
        srtPath: optStr(genDoc?.srtPath),
        posterPath: optStr(genDoc?.posterPath),
      });
    }

    const optOutRows = db.prepare("SELECT data FROM documents WHERE scope=? AND collection='optout'").all(productId);
    const optOuts: ProductOptOut[] = [];
    for (const row of optOutRows) {
      if (!isRecord(row)) continue;
      const doc = parseDocData(row.data);
      if (!doc) continue;
      const actionId = str(doc.actionId);
      if (actionId) optOuts.push({ actionId, at: num(doc.at) });
    }
    optOuts.sort((a, b) => b.at - a.at);

    return { drafts, assets, optOuts };
  } finally {
    db.close();
  }
}

export function readRegisteredMediaAsset(
  dbPath: string,
  productId: string,
  assetId: string,
): { id: string; digest: string; format: string } | null {
  if (!ID_PATTERN.test(productId) || !ID_PATTERN.test(assetId)) return null;
  const db = new DatabaseSync(dbPath, { readOnly: true, timeout: 5000 });
  try {
    const row = db.prepare("SELECT data FROM documents WHERE scope=? AND collection='media' AND key=?").get(productId, assetId);
    const doc = parseDocData(isRecord(row) ? row.data : undefined);
    if (!doc) return null;
    const digest = str(doc.digest);
    const format = str(doc.format);
    if (!SHA256_PATTERN.test(digest) || !FORMAT_EXTENSIONS.has(format)) return null;
    return { id: assetId, digest, format };
  } finally {
    db.close();
  }
}

export function readActionFingerprint(dbPath: string, productId: string, actionId: string): string | null {
  if (!ID_PATTERN.test(productId) || !ID_PATTERN.test(actionId)) return null;
  const db = new DatabaseSync(dbPath, { readOnly: true, timeout: 5000 });
  try {
    const row = db.prepare("SELECT data FROM documents WHERE scope=? AND collection='action' AND key=?").get(productId, actionId);
    const doc = parseDocData(isRecord(row) ? row.data : undefined);
    return doc ? optStr(doc.fingerprint) : null;
  } finally {
    db.close();
  }
}
