import type { ServerResponse } from "node:http";
import { type GojiberryApprovalKind } from "../src/console/gojiberry-types.ts";
import { readGojiberrySnapshot } from "./gojiberry-reader.ts";
import { ID_PATTERN, SHA256_PATTERN, readWorkspaceMeta } from "./ledger-reader.ts";
import { type MetaBridgeContext } from "./meta-cua-bridge.ts";

const LABEL_PATTERN = /^[^\p{Cc}]{1,320}$/u;
const VALID_KINDS = new Set<GojiberryApprovalKind>(["outreach_draft", "warm_touch", "content_item"]);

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

export async function handleGojiberryGetRoute(
  ctx: MetaBridgeContext,
  pathname: string,
  res: ServerResponse,
): Promise<boolean> {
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
