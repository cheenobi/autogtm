import { closeSync, constants, fstatSync, openSync, readFileSync } from "node:fs";
import { extname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import {
  type AccountRosterEntry,
  type AccountRosterOwner,
  type AccountRosterStatus,
  type HqPlaybooksSnapshot,
} from "../src/console/gojiberry-types.ts";
import { ID_PATTERN, isRecord, num, optStr, str, strList } from "./ledger-reader.ts";
import { type MetaBridgeErrorFactory } from "./meta-cua-bridge.ts";

const MAX_SCREENSHOT_BYTES = 25 * 1024 * 1024;

const IMAGE_MIME_BY_EXT: ReadonlyMap<string, string> = new Map([
  [".png", "image/png"],
  [".jpg", "image/jpeg"],
  [".jpeg", "image/jpeg"],
  [".webp", "image/webp"],
]);

const FORBIDDEN_SECRET_KEYS = new Set([
  "password",
  "passwd",
  "passphrase",
  "pwd",
  "secret",
  "secretkey",
  "apikey",
  "token",
  "accesstoken",
  "refreshtoken",
  "cookie",
  "cookies",
  "authorization",
  "credentials",
  "credential",
  "privatekey",
  "sessiontoken",
  "bearer",
]);

const SECRET_VALUE_PATTERN = /\b(?:sk-[a-zA-Z0-9]{12,}|gh[pousr]_[a-zA-Z0-9]{12,}|github_pat_[a-zA-Z0-9_]{12,}|AKIA[A-Z0-9]{16}|xox[baprs]-[a-zA-Z0-9-]{10,}|Bearer\s+[a-zA-Z0-9._-]{16,})/u;

function parseOwner(value: unknown): AccountRosterOwner {
  return value === "shaw" ? "shaw" : "nubs";
}

function parseStatus(value: unknown): AccountRosterStatus {
  if (value === "ready" || value === "warm") return value;
  return "needs_login";
}

function parseRosterDoc(doc: Record<string, unknown>): AccountRosterEntry | null {
  const id = str(doc.id);
  const projectId = str(doc.projectId);
  if (!id || !projectId) return null;
  const status = parseStatus(doc.loginStatus ?? doc.status);
  return {
    id,
    projectId,
    platform: str(doc.platform, "gmail"),
    label: str(doc.label, id),
    handleOrEmail: str(doc.handleOrEmail),
    chromeProfile: str(doc.chromeProfile),
    owner: parseOwner(doc.owner),
    loginStatus: status,
    status,
    vaultRef: str(doc.vaultRef),
    notes: optStr(doc.notes),
    updatedAt: num(doc.updatedAt),
  };
}

let cachedStarterRoster: AccountRosterEntry[] | undefined;
let cachedPlaybooks: HqPlaybooksSnapshot | undefined;

export function loadStarterRosterFixture(): AccountRosterEntry[] {
  if (cachedStarterRoster) return cachedStarterRoster;
  const fixturePath = fileURLToPath(
    new URL("../../../packages/engine/fixtures/launch/account-roster-seed.json", import.meta.url),
  );
  const raw: unknown = JSON.parse(readFileSync(fixturePath, "utf8"));
  const list = isRecord(raw) && Array.isArray(raw.entries) ? raw.entries : [];
  cachedStarterRoster = list
    .filter(isRecord)
    .map(parseRosterDoc)
    .filter((entry): entry is AccountRosterEntry => entry !== null);
  return cachedStarterRoster;
}

export function loadHqPlaybooksFixture(): HqPlaybooksSnapshot {
  if (cachedPlaybooks) return cachedPlaybooks;
  const fixturePath = fileURLToPath(
    new URL("../../../packages/engine/fixtures/launch/hq-playbooks.json", import.meta.url),
  );
  const raw: unknown = JSON.parse(readFileSync(fixturePath, "utf8"));
  const doc = isRecord(raw) ? raw : {};
  const agentPrompts = Array.isArray(doc.agentPrompts)
    ? doc.agentPrompts.filter(isRecord).map((item) => ({
        id: str(item.id),
        client: str(item.client),
        command: str(item.command, "pnpm gtm mcp"),
        prompt: str(item.prompt),
      }))
    : [];
  const ng = isRecord(doc.networkGuerrilla) ? doc.networkGuerrilla : {};
  const clubs = isRecord(ng.irlClubs) ? ng.irlClubs : {};
  const rawProjects = isRecord(doc.projectPlaybooks) ? doc.projectPlaybooks : {};
  const projectPlaybooks: HqPlaybooksSnapshot["projectPlaybooks"] = {};
  for (const [key, value] of Object.entries(rawProjects)) {
    if (!isRecord(value)) continue;
    projectPlaybooks[key] = {
      headline: str(value.headline),
      northStar: str(value.northStar),
      campaigns: Array.isArray(value.campaigns)
        ? value.campaigns.filter(isRecord).map((c) => ({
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
  cachedPlaybooks = {
    agentPrompts,
    networkGuerrilla: {
      northStar: str(ng.northStar),
      venues: Array.isArray(ng.venues)
        ? ng.venues.filter(isRecord).map((v) => ({
            name: str(v.name),
            location: str(v.location),
            angle: str(v.angle),
          }))
        : [],
      plays: Array.isArray(ng.plays)
        ? ng.plays.filter(isRecord).map((p) => ({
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
  return cachedPlaybooks;
}

export function assertNoApiSecrets(value: unknown, makeError: MetaBridgeErrorFactory): void {
  if (typeof value === "string") {
    if (SECRET_VALUE_PATTERN.test(value)) {
      throw makeError(400, "Raw credentials or API tokens are forbidden; store only a 1Password/vault reference");
    }
    return;
  }
  if (!value || typeof value !== "object") return;
  if (Array.isArray(value)) {
    for (const item of value) assertNoApiSecrets(item, makeError);
    return;
  }
  for (const [key, nested] of Object.entries(value)) {
    const normalized = key.toLowerCase().replace(/[^a-z0-9]/gu, "");
    if (FORBIDDEN_SECRET_KEYS.has(normalized)) {
      throw makeError(
        400,
        `Refused forbidden password/secret field "${key}"; store only a 1Password/vault reference`,
      );
    }
    assertNoApiSecrets(nested, makeError);
  }
}

export function readAccountRosterFromDb(dbPath: string, projectId?: string): AccountRosterEntry[] {
  const db = new DatabaseSync(dbPath, { readOnly: true, timeout: 5000 });
  try {
    const starters = loadStarterRosterFixture();
    const productIds = projectId
      ? [projectId]
      : (db.prepare("SELECT key FROM documents WHERE scope='workspace' AND collection='product' ORDER BY key").all() as Array<{ key?: unknown }>)
          .map((row) => str(row.key))
          .filter((key) => ID_PATTERN.test(key));

    const results: AccountRosterEntry[] = [];
    for (const pid of productIds) {
      const rows = db
        .prepare("SELECT data FROM documents WHERE scope=? AND collection='gojiberry-account-roster' AND version=1 ORDER BY rowid")
        .all(pid) as Array<{ data?: unknown }>;
      const persisted: AccountRosterEntry[] = [];
      for (const row of rows) {
        if (typeof row.data !== "string") continue;
        try {
          const parsed: unknown = JSON.parse(row.data);
          if (isRecord(parsed)) {
            const entry = parseRosterDoc(parsed);
            if (entry) persisted.push(entry);
          }
        } catch {
          continue;
        }
      }
      if (persisted.length > 0) {
        results.push(...persisted);
      } else {
        results.push(...starters.filter((entry) => entry.projectId === pid));
      }
    }
    return results.sort(
      (a, b) => a.projectId.localeCompare(b.projectId) || a.platform.localeCompare(b.platform) || a.id.localeCompare(b.id),
    );
  } finally {
    db.close();
  }
}

export interface VerifiedCuaScreenshot {
  path: string;
  format: string;
  size: number;
}

export function readVerifiedCuaScreenshot(
  dbPath: string,
  productId: string,
  actionId: string,
): VerifiedCuaScreenshot | null {
  if (!ID_PATTERN.test(productId) || !ID_PATTERN.test(actionId)) return null;
  const db = new DatabaseSync(dbPath, { readOnly: true, timeout: 5000 });
  let screenshotPath: string | null = null;
  try {
    const row = db
      .prepare("SELECT data FROM documents WHERE scope=? AND collection='gojiberry-cua-action' AND key=? AND version=1")
      .get(productId, actionId) as { data?: unknown } | undefined;
    if (typeof row?.data === "string") {
      const parsed: unknown = JSON.parse(row.data);
      if (isRecord(parsed)) screenshotPath = optStr(parsed.screenshotPath);
    }
  } catch {
    return null;
  } finally {
    db.close();
  }
  if (!screenshotPath) return null;
  const resolved = resolve(screenshotPath);
  const format = IMAGE_MIME_BY_EXT.get(extname(resolved).toLowerCase());
  if (!format) return null;
  let fd: number;
  try {
    fd = openSync(resolved, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  } catch {
    return null;
  }
  try {
    const info = fstatSync(fd);
    if (!info.isFile() || info.size <= 0 || info.size > MAX_SCREENSHOT_BYTES) return null;
    return { path: resolved, format, size: info.size };
  } finally {
    closeSync(fd);
  }
}
