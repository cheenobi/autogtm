import { createReadStream } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import {
  type AccountRosterOwner,
  type AccountRosterStatus,
  type GojiberryApprovalKind,
} from "../src/console/gojiberry-types.ts";
import { readGojiberrySnapshot } from "./gojiberry-reader.ts";
import {
  assertNoApiSecrets,
  loadHqPlaybooksFixture,
  readAccountRosterFromDb,
  readVerifiedCuaScreenshot,
} from "./hq-roster.ts";
import { ID_PATTERN, SHA256_PATTERN, isRecord, num, readWorkspaceMeta } from "./ledger-reader.ts";
import { type MetaBridgeContext } from "./meta-cua-bridge.ts";

const LABEL_PATTERN = /^[^\p{Cc}]{1,320}$/u;
const VALID_KINDS = new Set<GojiberryApprovalKind>(["outreach_draft", "warm_touch", "content_item"]);
const VALID_OWNERS = new Set<AccountRosterOwner>(["nubs", "shaw"]);
const VALID_STATUSES = new Set<AccountRosterStatus>(["ready", "needs_login", "warm"]);

function decodeId(raw: string | undefined, name: string, ctx: MetaBridgeContext): string {
  try {
    const value = decodeURIComponent(raw ?? "");
    if (!ID_PATTERN.test(value)) throw ctx.makeError(400, `Invalid ${name}`);
    return value;
  } catch (error) {
    if (error instanceof Error && "status" in error) throw error;
    throw ctx.makeError(400, `Invalid ${name}`);
  }
}

function validateFingerprint(value: unknown, ctx: MetaBridgeContext): string {
  if (typeof value !== "string" || !SHA256_PATTERN.test(value)) {
    throw ctx.makeError(400, "Exact 64-character SHA-256 fingerprint is required");
  }
  return value;
}

function validateLabel(value: unknown, name: string, ctx: MetaBridgeContext): string {
  if (typeof value !== "string") throw ctx.makeError(400, `${name} is required`);
  const trimmed = value.trim();
  if (!trimmed || !LABEL_PATTERN.test(trimmed)) throw ctx.makeError(400, `Invalid ${name}`);
  return trimmed;
}

function validateKind(raw: string | undefined, ctx: MetaBridgeContext): GojiberryApprovalKind {
  const value = (raw ?? "") as GojiberryApprovalKind;
  if (!VALID_KINDS.has(value)) {
    throw ctx.makeError(400, "kind must be outreach_draft, warm_touch, or content_item");
  }
  return value;
}

function validateOwner(value: unknown, ctx: MetaBridgeContext): AccountRosterOwner {
  if (typeof value === "string" && VALID_OWNERS.has(value as AccountRosterOwner)) {
    return value as AccountRosterOwner;
  }
  throw ctx.makeError(400, "owner must be nubs or shaw");
}

function validateRosterStatus(value: unknown, ctx: MetaBridgeContext): AccountRosterStatus {
  if (typeof value === "string" && VALID_STATUSES.has(value as AccountRosterStatus)) {
    return value as AccountRosterStatus;
  }
  throw ctx.makeError(400, "loginStatus must be ready, needs_login, or warm");
}

function streamScreenshotFile(
  req: IncomingMessage | undefined,
  res: ServerResponse,
  filePath: string,
  format: string,
  size: number,
): Promise<void> {
  return new Promise((resolveStream) => {
    res.writeHead(200, {
      "Content-Type": format,
      "Content-Length": String(size),
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    });
    if (req?.method === "HEAD") {
      res.end();
      resolveStream();
      return;
    }
    const stream = createReadStream(filePath);
    stream.on("error", () => {
      if (!res.headersSent) res.writeHead(500);
      res.end();
      resolveStream();
    });
    res.on("close", () => {
      stream.destroy();
      resolveStream();
    });
    stream.on("end", () => resolveStream());
    stream.pipe(res);
  });
}

export async function handleGojiberryGetRoute(
  ctx: MetaBridgeContext,
  pathname: string,
  res: ServerResponse,
  searchParams?: URLSearchParams,
  req?: IncomingMessage,
): Promise<boolean> {
  if (pathname === "/api/console/accounts") {
    const rawProjectId = searchParams?.get("projectId")?.trim() || undefined;
    const projectId = rawProjectId ? decodeId(rawProjectId, "projectId", ctx) : undefined;
    const accounts = readAccountRosterFromDb(ctx.dbPath, projectId);
    ctx.sendJson(res, 200, {
      ok: true,
      armed: false,
      autoSend: false,
      liveSends: 0,
      zeroPasswordsVerified: true,
      projectId: projectId ?? null,
      accounts,
    });
    return true;
  }

  if (pathname === "/api/console/playbooks") {
    ctx.sendJson(res, 200, loadHqPlaybooksFixture());
    return true;
  }

  if (pathname === "/api/console/gojiberry/export") {
    const meta = readWorkspaceMeta(ctx.dbPath);
    const snapshot = await ctx.runEngine([
      ...ctx.dbArgs(meta.mode.simulated),
      "projects",
      JSON.stringify({ op: "export" }),
    ]);
    ctx.sendJson(res, 200, snapshot);
    return true;
  }

  const screenshotMatch = /^\/api\/console\/products\/([^/]+)\/gojiberry\/cua\/([^/]+)\/screenshot$/u.exec(pathname);
  if (screenshotMatch) {
    const productId = decodeId(screenshotMatch[1], "product ID", ctx);
    const actionId = decodeId(screenshotMatch[2], "action ID", ctx);
    const verified = readVerifiedCuaScreenshot(ctx.dbPath, productId, actionId);
    if (!verified) {
      throw ctx.makeError(404, "Staged CUA screenshot file not found");
    }
    await streamScreenshotFile(req, res, verified.path, verified.format, verified.size);
    return true;
  }

  const match = /^\/api\/console\/products\/([^/]+)\/gojiberry$/u.exec(pathname);
  if (!match) return false;
  const productId = decodeId(match[1], "product ID", ctx);
  const meta = readWorkspaceMeta(ctx.dbPath);
  if (!meta.productIds.includes(productId)) {
    throw ctx.makeError(404, `Unknown product: ${productId}`);
  }
  ctx.sendJson(res, 200, readGojiberrySnapshot(ctx.dbPath, productId));
  return true;
}

export async function handleGojiberryPostRoute(
  ctx: MetaBridgeContext,
  pathname: string,
  body: Record<string, unknown>,
  res: ServerResponse,
): Promise<boolean> {
  if (pathname === "/api/console/accounts") {
    assertNoApiSecrets(body, ctx.makeError);
    const op = body.op === "remove" ? "remove" : "upsert";
    const projectId = decodeId(typeof body.projectId === "string" ? body.projectId : "", "projectId", ctx);
    const meta = readWorkspaceMeta(ctx.dbPath);
    if (!meta.productIds.includes(projectId)) {
      throw ctx.makeError(404, `Unknown product: ${projectId}`);
    }
    if (op === "remove") {
      const id = decodeId(typeof body.id === "string" ? body.id : "", "account id", ctx);
      const result = await ctx.enqueueMutation(async () => {
        const currentMeta = readWorkspaceMeta(ctx.dbPath);
        await ctx.runEngine([
          ...ctx.dbArgs(currentMeta.mode.simulated),
          "accounts",
          JSON.stringify({ op: "remove", projectId, id }),
        ]);
        return {
          ok: true as const,
          armed: false as const,
          autoSend: false as const,
          liveSends: 0 as const,
          zeroPasswordsVerified: true as const,
          projectId,
          removedId: id,
          accounts: readAccountRosterFromDb(ctx.dbPath, projectId),
        };
      });
      ctx.sendJson(res, 200, result);
      return true;
    }

    const rawId = typeof body.id === "string" && body.id.trim().length > 0
      ? decodeId(body.id.trim(), "account id", ctx)
      : undefined;
    const platform = decodeId(typeof body.platform === "string" ? body.platform.trim().toLowerCase() : "", "platform", ctx);
    const label = validateLabel(body.label, "label", ctx);
    const handleOrEmail = validateLabel(body.handleOrEmail, "handleOrEmail", ctx);
    const chromeProfile = validateLabel(body.chromeProfile, "chromeProfile", ctx);
    const owner = validateOwner(body.owner, ctx);
    const loginStatus = validateRosterStatus(body.loginStatus ?? body.status ?? "needs_login", ctx);
    const vaultRef = validateLabel(body.vaultRef, "vaultRef", ctx);
    const notes = typeof body.notes === "string" && body.notes.trim().length > 0
      ? validateLabel(body.notes, "notes", ctx)
      : null;

    const payload: Record<string, unknown> = {
      op: "upsert",
      ...(rawId ? { id: rawId } : {}),
      projectId,
      platform,
      label,
      handleOrEmail,
      chromeProfile,
      owner,
      loginStatus,
      vaultRef,
      notes,
    };

    const result = await ctx.enqueueMutation(async () => {
      const currentMeta = readWorkspaceMeta(ctx.dbPath);
      const rawRes = await ctx.runEngine([
        ...ctx.dbArgs(currentMeta.mode.simulated),
        "accounts",
        JSON.stringify(payload),
      ]);
      const entry = isRecord(rawRes) && isRecord(rawRes.entry) ? rawRes.entry : null;
      return {
        ok: true as const,
        armed: false as const,
        autoSend: false as const,
        liveSends: 0 as const,
        zeroPasswordsVerified: true as const,
        projectId,
        entry,
        accounts: readAccountRosterFromDb(ctx.dbPath, projectId),
      };
    });
    ctx.sendJson(res, 200, result);
    return true;
  }

  if (pathname === "/api/console/gojiberry/import") {
    assertNoApiSecrets(body, ctx.makeError);
    const snapshot = isRecord(body.snapshot) ? body.snapshot : body;
    const result = await ctx.enqueueMutation(async () => {
      const meta = readWorkspaceMeta(ctx.dbPath);
      const rawImport = await ctx.runEngine([
        ...ctx.dbArgs(meta.mode.simulated),
        "projects",
        JSON.stringify({ op: "import", snapshot }),
      ]);
      const doc = isRecord(rawImport) ? rawImport : {};
      const portfolio = await ctx.runEngine([...ctx.dbArgs(meta.mode.simulated), "portfolio"]);
      return {
        ok: true as const,
        armed: false as const,
        autoSend: false as const,
        liveSends: 0 as const,
        projectsTotal: num(doc.projectsTotal),
        projectsCreated: num(doc.projectsCreated),
        signalsImported: num(doc.signalsImported),
        portfolio,
      };
    });
    ctx.sendJson(res, 200, result);
    return true;
  }

  const match = /^\/api\/console\/products\/([^/]+)\/gojiberry\/approval\/([^/]+)\/([^/]+)\/(approve|skip)$/u.exec(pathname);
  if (!match) return false;
  const productId = decodeId(match[1], "product ID", ctx);
  const kind = validateKind(match[2], ctx);
  const itemId = decodeId(match[3], "item ID", ctx);
  const op = match[4] === "approve" ? "approve" : "skip";
  const fingerprint = validateFingerprint(body.fingerprint, ctx);
  const reviewer = validateLabel(body.reviewer, "reviewer", ctx);
  const reason = op === "skip" && typeof body.reason === "string" && body.reason.trim()
    ? validateLabel(body.reason, "reason", ctx)
    : undefined;

  const result = await ctx.enqueueMutation(async () => {
    const meta = readWorkspaceMeta(ctx.dbPath);
    if (!meta.productIds.includes(productId)) {
      throw ctx.makeError(404, `Unknown product: ${productId}`);
    }
    const payload: Record<string, unknown> = {
      op,
      kind,
      id: itemId,
      fingerprint,
      reviewer,
      ...(reason ? { reason } : {}),
    };
    await ctx.runEngine([
      ...ctx.dbArgs(meta.mode.simulated),
      "approval-queue",
      productId,
      JSON.stringify(payload),
    ]);
    return ctx.buildMutationResult(`gojiberry-${op}`, productId);
  });

  ctx.sendJson(res, 200, result);
  return true;
}
