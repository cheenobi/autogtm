import { type CreativeAsset, type GojiberryApprovalItem, type GojiberryContentItem, type GojiberryCuaAction, type GojiberrySnapshot } from "./types.ts";

const REVIEW_HOLD = /\bneeds?\s+(?:IR|Legal)\s+review\b|\[(?:OWNER|ENG|LEGAL|IR|PR|SALES|TODO|TBD)[:\]]|^\s*Depends on:/imu;

export function needsSignOff(text: string, keywords: readonly string[] = []): boolean {
  if (keywords.includes("ir-review-required")) return true;
  return !keywords.includes("ir-clear") && /\[NEEDS IR REVIEW\]|IR:yes|Needs IR\/Legal Review:\s*YES/iu.test(text);
}

function cleanCopyText(raw: string): string {
  const lines = raw.split(/\r?\n/u);
  const kept: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (/^(?:Needs IR\/Legal Review:\s*NO\b|Claims:|Route:)/iu.test(trimmed)) continue;
    kept.push(
      line
        .replace(/\s*\[(?:IR CLEAR|Copy [A-C]|W\d-\d{3}|OPEN-SOURCE[^\]]*)\]\s*/giu, " ")
        .replace(/\s*\(Wave\s+\d+,\s*Copy\s+[A-C]\)/giu, "")
        .replace(/\s*copySha256[^.\n]*\.?/giu, "")
        .replace(/\s*Claims:\s*S\d+(?:,\s*S\d+)*/giu, "")
        .replace(/[ \t]{2,}/gu, " ")
        .trimEnd(),
    );
  }
  return kept.join("\n").replace(/\n{3,}/gu, "\n\n").trim();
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
      mainPost: before,
      firstReply: cleanedExplicit || after || null,
    };
  }
  return {
    mainPost: cleanCopyText(rawBody),
    firstReply: cleanedExplicit || null,
  };
}

export interface PostSources {
  id: string;
  asset?: CreativeAsset;
  content?: GojiberryContentItem;
  approval?: GojiberryApprovalItem;
  action?: GojiberryCuaAction;
  ambiguous?: boolean;
}

export type CopyHold = "changed" | "review" | "video";

export function copyHold({ texts, asset, changed = false, checked = true }: {
  texts: ReadonlyArray<string | null | undefined>;
  asset?: CreativeAsset;
  changed?: boolean;
  checked?: boolean;
}): CopyHold | null {
  if (changed) return "changed";
  if (!checked || texts.some(value => value && (needsSignOff(value) || REVIEW_HOLD.test(value)))) return "review";
  return asset && (!asset.qaApproved || !asset.safetyLintPass || !asset.streamAvailable) ? "video" : null;
}

export function sourceHold({ asset, content, approval, action }: PostSources): CopyHold | null {
  return copyHold({
    asset,
    checked: content?.complianceChecked !== false,
    changed: Boolean((content && approval && (content.contentFingerprint !== approval.fingerprint ||
      content.title !== approval.title || content.body !== approval.body)) ||
      (action && content && (action.exactCopy !== content.body || action.subject !== content.title))),
    texts: [content?.title, content?.body, approval?.title, approval?.body, approval?.preview,
      asset?.description, asset?.firstReplyText, action?.exactCopy, action?.subject],
  });
}

const fileName = (path: string | null | undefined) => path?.split(/[\\/]/u).at(-1) ?? "";

export function collectPosts(
  assets: readonly CreativeAsset[],
  snapshot: GojiberrySnapshot,
): PostSources[] {
  const cuts: PostSources[] = [];
  const posts = new Map<string, PostSources>();
  for (const content of snapshot.contentQueue) {
    posts.set(content.id, { id: "content:" + content.id, content });
  }
  for (const approval of snapshot.approvalQueue) {
    if (approval.kind !== "content_item") continue;
    const cut = posts.get(approval.id) ?? { id: "approval:" + approval.id };
    cut.approval = approval;
    posts.set(approval.id, cut);
  }

  for (const asset of assets) {
    if (asset.productId !== snapshot.productId || !asset.format.startsWith("video/")) continue;
    const ids = [...new Set([asset.id, ...asset.linkedDraftIds])].filter(id => posts.has(id));
    const linked = posts.get(ids[0]);
    if (ids.length === 1 && linked && !linked.asset) {
      linked.asset = asset;
      linked.id = "asset:" + asset.id;
    } else {
      for (const id of ids) {
        const conflict = posts.get(id);
        if (conflict) conflict.ambiguous = true;
      }
      cuts.push({ id: "asset:" + asset.id, asset, ambiguous: ids.length > 0 });
    }
  }
  cuts.push(...posts.values());
  const byFile = new Map<string, Set<PostSources>>();
  for (const cut of cuts) {
    const names = new Set<string>();
    if (cut.asset) {
      names.add(cut.asset.id + ".mp4");
      names.add(cut.asset.id + "-" + cut.asset.digest.slice(0, 12) + ".mp4");
    }
    const postId = cut.content?.id ?? cut.approval?.id;
    if (postId) names.add(postId + ".mp4");
    for (const name of names) {
      const matches = byFile.get(name) ?? new Set<PostSources>();
      matches.add(cut);
      byFile.set(name, matches);
    }
  }

  for (const action of snapshot.cuaActions) {
    if (action.projectId !== snapshot.productId || action.platform !== "video-upload") continue;
    const candidates = byFile.get(fileName(action.mediaPath));
    const [match] = candidates ?? [];
    if (match && candidates?.size === 1 && !match.action) {
      match.action = action;
    } else {
      if (candidates) for (const cut of candidates) cut.ambiguous = true;
      cuts.push({ id: "cua:" + action.actionId, action, ambiguous: Boolean(candidates) });
    }
  }

  return cuts;
}
