import {
  type CreativeAsset,
  type GojiberryApprovalItem,
  type GojiberryContentItem,
  type GojiberryCuaAction,
  type GojiberrySnapshot,
} from "./types.ts";
import { formatChannelName } from "./hq-helpers.ts";

export interface PostDeskCut {
  id: string;
  title: string;
  channelLabel: string;
  status: "pending" | "staged" | "approved" | "skipped";
  statusLabel: string;
  aspect: string | null;
  studio: string | null;
  fileBytes: number | null;
  streamAvailable: boolean;
  streamUrl: string | null;
  soundOffCaptionedLabel: string | null;
  srtLabel: string | null;
  posterLabel: string | null;
  captionPreviewLines: string[];
  mainPost: string;
  firstReply: string | null;
  stopBeforeButton: string | null;
  approvalItem: GojiberryApprovalItem | null;
  cuaAction: GojiberryCuaAction | null;
}

const VIDEO_CONTENT_PATTERN = /\b(?:video|cut|clip|reel|commercial|storyboard|short|launch clip|viral)\b/iu;

function cleanCopyText(raw: string): string {
  const lines = raw.split(/\r?\n/u);
  const kept: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (/^(?:Needs IR\/Legal Review|Claims:|Route:|Depends on:)/iu.test(trimmed)) continue;
    kept.push(
      line
        .replace(/\s*\[(?:NEEDS IR REVIEW|IR CLEAR|Copy [A-C]|W\d-\d{3}|OPEN-SOURCE[^\]]*)\]\s*/giu, " ")
        .replace(/\s*\[(?:OWNER|ENG|LEGAL|IR|PR|SALES|TODO|TBD)(?::[^\]]*)?\]/giu, "")
        .replace(/\s*\(Wave\s+\d+,\s*Copy\s+[A-C]\)/giu, "")
        .replace(/\s*copySha256[^.\n]*\.?/giu, "")
        .replace(/\s*Claims:\s*S\d+(?:,\s*S\d+)*/giu, "")
        .replace(/[ \t]{2,}/gu, " ")
        .trimEnd(),
    );
  }
  return kept.join("\n").replace(/\n{3,}/gu, "\n\n").trim();
}

function cleanTitle(raw: string): string {
  return cleanCopyText(raw).replace(/\s+/gu, " ").trim();
}

function pathBasename(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parts = trimmed.split(/[\\/]/u).filter(Boolean);
  return parts[parts.length - 1] ?? null;
}

export function splitPostAndFirstReply(
  rawBody: string,
  explicitFirstReply?: string | null,
): { mainPost: string; firstReply: string | null } {
  const cleanedExplicit = explicitFirstReply ? cleanCopyText(explicitFirstReply) : "";
  const match = /(?:^|\n)\s*(?:first\s*reply|reply\s*#?1)\s*:\s*/iu.exec(rawBody);
  if (match && match.index !== undefined) {
    const before = cleanCopyText(rawBody.slice(0, match.index));
    const after = cleanCopyText(rawBody.slice(match.index + match[0].length));
    return {
      mainPost: before || cleanCopyText(rawBody),
      firstReply: cleanedExplicit || after || null,
    };
  }
  return {
    mainPost: cleanCopyText(rawBody),
    firstReply: cleanedExplicit || null,
  };
}

function buildCaptionPreviewLines(mainPost: string, title: string): string[] {
  const source = mainPost || title;
  const rawLines = source
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter(Boolean);
  const beats: string[] = [];
  for (const line of rawLines) {
    const sentences = line.split(/(?<=[.!?])\s+/u).map((part) => part.trim()).filter(Boolean);
    for (const sentence of sentences) {
      if (beats.length >= 2) break;
      const clipped = sentence.length > 76 ? `${sentence.slice(0, 73).trimEnd()}…` : sentence;
      beats.push(clipped);
    }
    if (beats.length >= 2) break;
  }
  if (beats.length === 0) {
    return [title.slice(0, 76)];
  }
  return beats;
}

function isVideoContentItem(item: GojiberryContentItem): boolean {
  if (item.persona === "astro-video" || item.persona === "cami-ai") return true;
  const ch = item.channel.trim().toLowerCase();
  if (ch === "youtube" || ch === "tiktok" || ch === "video-upload") return true;
  return VIDEO_CONTENT_PATTERN.test(`${item.title} ${item.body}`);
}

function isVideoApprovalItem(item: GojiberryApprovalItem): boolean {
  if (item.kind !== "content_item") return false;
  if (item.target === "astro-video" || item.target === "cami-ai") return true;
  const ch = item.channel.trim().toLowerCase();
  if (ch === "youtube" || ch === "tiktok" || ch === "video-upload") return true;
  return VIDEO_CONTENT_PATTERN.test(`${item.title} ${item.body ?? item.preview}`);
}

function statusMeta(
  approvalItem: GojiberryApprovalItem | null,
  cuaAction: GojiberryCuaAction | null,
  fallbackStatus: "pending" | "approved" | "skipped" = "pending",
): { status: PostDeskCut["status"]; statusLabel: string } {
  if (cuaAction && cuaAction.status === "staged_ready_for_click") {
    return {
      status: "staged",
      statusLabel: `Staged in Chrome — paused before ${cuaAction.stopBeforeButton || "Post"}`,
    };
  }
  const resolved = approvalItem?.status ?? fallbackStatus;
  if (resolved === "approved") {
    return { status: "approved", statusLabel: "Approved — ready to stage" };
  }
  if (resolved === "skipped") {
    return { status: "skipped", statusLabel: "Skipped" };
  }
  return { status: "pending", statusLabel: "Pending review" };
}

function formatStudioLabel(studio: string | null | undefined): string | null {
  if (!studio) return null;
  if (studio === "launch-videos") return "Remotion (launch-videos)";
  if (studio === "hyperframes") return "HyperFrames";
  if (studio === "cold-open") return "Cold Open";
  if (studio === "export") return "Local export";
  return studio;
}

export function buildPostDeskCuts(
  assets: readonly CreativeAsset[],
  snapshot: GojiberrySnapshot,
): PostDeskCut[] {
  const cuts: PostDeskCut[] = [];
  const usedApprovalIds = new Set<string>();
  const usedContentIds = new Set<string>();
  const usedCuaIds = new Set<string>();

  const approvalById = new Map<string, GojiberryApprovalItem>();
  for (const item of snapshot.approvalQueue) {
    if (item.kind === "content_item") approvalById.set(item.id, item);
  }
  const contentById = new Map<string, GojiberryContentItem>();
  for (const item of snapshot.contentQueue) {
    contentById.set(item.id, item);
  }

  for (const asset of assets) {
    if (!asset.format.startsWith("video/")) continue;
    const matchedApproval =
      approvalById.get(asset.id) ??
      asset.linkedDraftIds.map((draftId) => approvalById.get(draftId)).find(Boolean) ??
      null;
    const matchedContent =
      contentById.get(asset.id) ??
      (matchedApproval ? contentById.get(matchedApproval.id) : undefined) ??
      null;
    const matchedCua =
      snapshot.cuaActions.find(
        (action) =>
          !usedCuaIds.has(action.actionId) &&
          (action.actionId === asset.id ||
            (action.mediaPath !== null && action.mediaPath.includes(asset.id))),
      ) ?? null;

    if (matchedApproval) usedApprovalIds.add(matchedApproval.id);
    if (matchedContent) usedContentIds.add(matchedContent.id);
    if (matchedCua) usedCuaIds.add(matchedCua.actionId);

    const rawBody = matchedContent?.body ?? matchedApproval?.body ?? matchedCua?.exactCopy ?? asset.description;
    const { mainPost, firstReply } = splitPostAndFirstReply(rawBody, asset.firstReplyText);
    const title = cleanTitle(matchedContent?.title ?? matchedApproval?.title ?? asset.description ?? asset.id);
    const channelRaw = matchedContent?.channel ?? matchedApproval?.channel ?? matchedCua?.platform ?? "x";
    const { status, statusLabel } = statusMeta(matchedApproval, matchedCua, asset.qaApproved ? "approved" : "pending");

    cuts.push({
      id: `asset:${asset.id}`,
      title,
      channelLabel: formatChannelName(channelRaw),
      status,
      statusLabel,
      aspect: asset.aspect ?? null,
      studio: formatStudioLabel(asset.studio),
      fileBytes: asset.fileBytes,
      streamAvailable: asset.streamAvailable,
      streamUrl: asset.streamAvailable ? asset.streamUrl : null,
      soundOffCaptionedLabel: pathBasename(asset.soundOffCaptionedPath),
      srtLabel: pathBasename(asset.srtPath),
      posterLabel: pathBasename(asset.posterPath),
      captionPreviewLines: buildCaptionPreviewLines(mainPost, title),
      mainPost,
      firstReply,
      stopBeforeButton: matchedCua?.stopBeforeButton ?? "Post",
      approvalItem: matchedApproval,
      cuaAction: matchedCua,
    });
  }

  for (const content of snapshot.contentQueue) {
    if (usedContentIds.has(content.id) || !isVideoContentItem(content)) continue;
    const matchedApproval = approvalById.get(content.id) ?? null;
    if (matchedApproval) usedApprovalIds.add(matchedApproval.id);
    usedContentIds.add(content.id);

    const { mainPost, firstReply } = splitPostAndFirstReply(content.body);
    const title = cleanTitle(content.title);
    const fallbackStatus =
      content.status === "approved" ? "approved" : content.status === "skipped" ? "skipped" : "pending";
    const { status, statusLabel } = statusMeta(matchedApproval, null, fallbackStatus);

    cuts.push({
      id: `content:${content.id}`,
      title,
      channelLabel: formatChannelName(content.channel),
      status,
      statusLabel,
      aspect: null,
      studio: content.persona === "astro-video" ? "HyperFrames / Remotion" : null,
      fileBytes: null,
      streamAvailable: false,
      streamUrl: null,
      soundOffCaptionedLabel: null,
      srtLabel: null,
      posterLabel: null,
      captionPreviewLines: buildCaptionPreviewLines(mainPost, title),
      mainPost,
      firstReply,
      stopBeforeButton: "Post",
      approvalItem: matchedApproval,
      cuaAction: null,
    });
  }

  for (const approval of snapshot.approvalQueue) {
    if (usedApprovalIds.has(approval.id) || !isVideoApprovalItem(approval)) continue;
    usedApprovalIds.add(approval.id);
    const { mainPost, firstReply } = splitPostAndFirstReply(approval.body ?? approval.preview);
    const title = cleanTitle(approval.title);
    const { status, statusLabel } = statusMeta(approval, null, approval.status);

    cuts.push({
      id: `approval:${approval.id}`,
      title,
      channelLabel: formatChannelName(approval.channel),
      status,
      statusLabel,
      aspect: null,
      studio: approval.target === "astro-video" ? "HyperFrames / Remotion" : null,
      fileBytes: null,
      streamAvailable: false,
      streamUrl: null,
      soundOffCaptionedLabel: null,
      srtLabel: null,
      posterLabel: null,
      captionPreviewLines: buildCaptionPreviewLines(mainPost, title),
      mainPost,
      firstReply,
      stopBeforeButton: "Post",
      approvalItem: approval,
      cuaAction: null,
    });
  }

  for (const cua of snapshot.cuaActions) {
    if (usedCuaIds.has(cua.actionId)) continue;
    if (cua.platform !== "video-upload" && cua.mediaPath === null) continue;
    usedCuaIds.add(cua.actionId);
    const { mainPost, firstReply } = splitPostAndFirstReply(cua.exactCopy, cua.replyText);
    const title = cleanTitle(cua.subject ?? `${formatChannelName(cua.platform)} viral cut`);
    const { status, statusLabel } = statusMeta(null, cua, "pending");

    cuts.push({
      id: `cua:${cua.actionId}`,
      title,
      channelLabel: formatChannelName(cua.platform),
      status,
      statusLabel,
      aspect: null,
      studio: null,
      fileBytes: null,
      streamAvailable: false,
      streamUrl: null,
      soundOffCaptionedLabel: null,
      srtLabel: null,
      posterLabel: null,
      captionPreviewLines: buildCaptionPreviewLines(mainPost, title),
      mainPost,
      firstReply,
      stopBeforeButton: cua.stopBeforeButton || "Post",
      approvalItem: null,
      cuaAction: cua,
    });
  }

  const order: Readonly<Record<PostDeskCut["status"], number>> = {
    pending: 0,
    staged: 1,
    approved: 2,
    skipped: 3,
  };
  return cuts.sort(
    (a, b) =>
      order[a.status] - order[b.status] ||
      Number(b.streamAvailable) - Number(a.streamAvailable) ||
      a.title.localeCompare(b.title),
  );
}
