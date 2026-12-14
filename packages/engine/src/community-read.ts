// spec/engine/index.md, "Story: Attribute responses and honor opt-outs"
// spec/engine/index.md, "Story: Publish reviewed social content and reconcile delivery"
import { Schema as S } from "effect";
import { humanReply, suppress } from "../gen/engine.ts";
import { incomingText, timestamp, youtubeAuthor, youtubeId } from "./community-input.ts";
import type { CommunityComment, CommunityPage, CommunityPost } from "./community-types.ts";
import { classifyReply } from "./inbound.ts";
import { fingerprint, requireThat } from "./ledger.ts";
import {
  graph, nodeId, numberId, sameId, single, type SocialClient, verifyAccount, videoId, youtubeVideo,
} from "./social-network.ts";

export const threadPage = S.Struct({
  nextPageToken: S.optionalKey(S.NonEmptyString),
  items: S.Array(S.Struct({
    id: youtubeId,
    snippet: S.Struct({
      channelId: youtubeAuthor, videoId, canReply: S.Boolean, isPublic: S.Boolean,
      totalReplyCount: S.Int.check(S.isGreaterThanOrEqualTo(0)),
      topLevelComment: S.Struct({
        id: youtubeId,
        snippet: S.Struct({
          channelId: youtubeAuthor, videoId, authorChannelId: S.Struct({ value: youtubeAuthor }),
          textDisplay: incomingText, updatedAt: timestamp, parentId: S.optionalKey(S.Never),
          moderationStatus: S.optionalKey(S.Literal("published")), imageUrl: S.optionalKey(S.String),
        }),
      }),
    }),
  })),
});
const media = S.Struct({ id: numberId, owner: nodeId, username: S.NonEmptyString, is_comment_enabled: S.Boolean });
const paging = S.optionalKey(S.Struct({ next: S.optionalKey(S.NonEmptyString) }));
export const mediaPage = S.Struct({
  paging, data: S.Array(S.Struct({
    id: numberId, from: S.Struct({ id: numberId, username: S.NonEmptyString }),
    user: S.optionalKey(S.Union([nodeId, numberId])), media: nodeId, hidden: S.Boolean,
    text: incomingText, timestamp, parent_id: S.optionalKey(S.Never),
    replies: S.optionalKey(S.Struct({ data: S.Array(nodeId).check(S.isMaxLength(1)), paging })),
  })),
});

type Incoming = Pick<CommunityComment, "commentId" | "threadId" | "authorId" | "text" | "updatedAt" | "canReply">;

async function youtube({ request }: SocialClient, post: CommunityPost, limit: number) {
  const { receipt, accountId } = post;
  const videos = await request(S.Struct({ items: S.Array(youtubeVideo) }), "/youtube/v3/videos?part=snippet,status&id=" + receipt);
  const video = single(videos.items);
  sameId(receipt, video.id);
  sameId(accountId, video.snippet.channelId);
  requireThat(video.status.uploadStatus === "processed" && video.status.privacyStatus !== "private", "Video unavailable.");
  const result = await request(threadPage, "/youtube/v3/commentThreads?part=snippet&videoId=" + receipt +
    "&maxResults=" + limit + "&order=time&textFormat=plainText");
  return readThreads(post, limit, result);
}

export function readThreads(post: CommunityPost, limit: number, result: typeof threadPage.Type): CommunityPage {
  const { receipt, accountId } = post;
  requireThat(result.items.length <= limit, "Oversized comment page.");
  const rows = result.items.map(({ id: threadId, snippet }) => {
    sameId(receipt, snippet.videoId);
    sameId(accountId, snippet.channelId);
    const { id: commentId, snippet: top } = snippet.topLevelComment;
    sameId(receipt, top.videoId);
    sameId(accountId, top.channelId);
    return {
      threadId, commentId, authorId: top.authorChannelId.value, text: top.textDisplay, updatedAt: top.updatedAt,
      canReply: snippet.isPublic && snippet.canReply && snippet.totalReplyCount === 0 && top.imageUrl === undefined,
    };
  });
  return { comments: attribute(post, rows), hasMore: !!result.nextPageToken };
}

async function instagram({ request }: SocialClient, post: CommunityPost, limit: number) {
  const path = graph + post.receipt;
  const item = await request(media, path + "?fields=id,owner,username,is_comment_enabled");
  sameId(post.receipt, item.id);
  sameId(post.accountId, item.owner.id);
  const fields = "id,from,user,text,timestamp,media,hidden,parent_id,replies.limit(1)%7Bid%7D";
  const result = await request(mediaPage, path + "/comments?fields=" + fields + "&limit=" + limit);
  return readMediaComments(post, limit, item, result);
}

export function readMediaComments(
  post: CommunityPost, limit: number, item: typeof media.Type, result: typeof mediaPage.Type,
): CommunityPage {
  requireThat(result.data.length <= limit, "Oversized comment page.");
  const rows: Incoming[] = [];
  for (const row of result.data) {
    sameId(post.receipt, row.media.id);
    if (row.user || row.from.username.toLowerCase() === item.username.toLowerCase()) continue;
    rows.push({
      threadId: row.id, commentId: row.id, authorId: row.from.id, text: row.text, updatedAt: row.timestamp,
      canReply: item.is_comment_enabled && !row.hidden && !row.replies?.data.length && !row.replies?.paging?.next,
    });
  }
  return { comments: attribute(post, rows), hasMore: !!result.paging?.next };
}

const refusal = /\b(?:(?:do not|don'?t|never) (?:reply|respond|tag me|mention me)|stop (?:replying|responding|tagging|mentioning)|no (?:more )?(?:replies|responses))\b/i;

export function classifyPublicComment(channel: string, text: string) {
  const normalized = text.normalize("NFKC").replaceAll("’", "'").replace(/\p{Cf}/gu, "").replace(/\s+/g, " ");
  const classified = classifyReply({ channel, text });
  return !suppress(classified) && refusal.test(normalized) ? "stop" : classified;
}

function attribute(post: CommunityPost, rows: Incoming[]) {
  const comments = new Map<string, CommunityComment>();
  const threads = new Map<string, string>();
  const blocked = new Set<string>();
  for (const row of rows) {
    const { authorId, commentId, threadId, text, updatedAt } = row;
    requireThat(Number.isFinite(Date.parse(updatedAt)) && text.trim() && !/[\p{Cs}]/u.test(text), "Unreadable comment.");
    const key = fingerprint([post.channel, post.accountId, post.receipt, commentId]);
    const digest = fingerprint([key, threadId, authorId, text, updatedAt]);
    const previous = comments.get(key);
    sameId(threads.get(threadId) ?? key, key);
    threads.set(threadId, key);
    if (previous) {
      sameId(previous.digest, digest);
      requireThat(previous.canReply === row.canReply, "Ambiguous reply status.");
      continue;
    }
    const kind = classifyPublicComment(post.channel, text);
    const suppressed = suppress(kind);
    if (suppressed) blocked.add(authorId);
    comments.set(key, { post, ...row, key, digest, kind, suppressed });
  }
  return [...comments.values()].filter(row => row.authorId !== post.accountId).map(row => ({
    ...row, suppressed: blocked.has(row.authorId),
    canReply: row.canReply && !blocked.has(row.authorId) && humanReply(row.kind),
  }));
}

export async function readCommunityPage(client: SocialClient, post: CommunityPost, limit: number): Promise<CommunityPage> {
  await verifyAccount(client, post);
  const read = post.channel === "youtube" ? youtube : instagram;
  return read(client, post, limit);
}
