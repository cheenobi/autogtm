// spec/engine/index.md, "Story: Publish social posts"
import { Schema as S } from "effect";
import { creatorTime, creatorTimestampPresent, tiktokPublished, youtubePublished } from "../gen/engine.ts";
import { fingerprint } from "./ledger.ts";
import { pagePostId, postUri, readMetrics } from "./social-input.ts";
import {
  connect, graph, nodeId, numberId, ok, rehearsal, sameId, single, SocialFailure, tiktokId, tiktokQuery, verifyAccount,
  videoId, youtubeVideo, type SocialClient,
} from "./social-network.ts";
import type { SocialMetrics, SocialMetricsInput, SocialTransport } from "./social-types.ts";
import { auditReel, inspectContainer, readReelReceipt, type ReelReview } from "./social-reels.ts";

const count = S.Int.check(S.isBetween({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER }));
const decimal = S.String.check(S.isPattern(/^(?:0|[1-9]\d{0,15})$/));
const summary = S.Struct({ summary: S.Struct({ total_count: count }) });
const pagePost = S.Struct({
  id: S.NonEmptyString, reactions: summary, comments: summary,
  shares: S.optionalKey(S.Struct({ count })),
});
const tweet = S.Struct({ data: S.Struct({
  id: numberId, author_id: numberId, attachments: S.optionalKey(S.Unknown), public_metrics: S.Struct({
    impression_count: S.optionalKey(count), like_count: count, reply_count: count, retweet_count: count,
  }),
}) });
const mastodonPost = S.Struct({
  id: numberId, account: nodeId, favourites_count: count, replies_count: count, reblogs_count: count,
});
const bsky = S.Struct({ posts: S.Array(S.Struct({
  uri: S.NonEmptyString, author: S.Struct({ did: S.NonEmptyString }),
  likeCount: S.optionalKey(count), replyCount: S.optionalKey(count), repostCount: S.optionalKey(count),
})) });
const instagram = S.Struct({ data: S.Array(S.Struct({
  name: S.Literals(["views", "likes", "comments", "shares"]),
  period: S.Literal("lifetime"), values: S.Array(S.Struct({ value: count })),
})) });
const hash = S.String.check(S.isPattern(/^[a-f0-9]{64}$/));
const published = S.String.check(S.isPattern(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?Z$/));
const youtube = S.Struct({ items: S.Array(S.Struct({
  ...youtubeVideo.fields,
  snippet: S.Struct({ ...youtubeVideo.fields.snippet.fields, title:S.optionalKey(S.String),
    description:S.optionalKey(S.String), publishedAt:S.optionalKey(published) }),
  status: S.Struct({ ...youtubeVideo.fields.status.fields, selfDeclaredMadeForKids:S.optionalKey(S.Boolean),
    containsSyntheticMedia:S.optionalKey(S.Boolean) }),
  rehearsal_request_sha256:S.optionalKey(hash), rehearsal_video_sha256:S.optionalKey(hash),
  statistics: S.optionalKey(S.Struct({
    viewCount: decimal, likeCount: S.optionalKey(decimal), commentCount: S.optionalKey(decimal),
  })),
})) });
const tiktok = S.Struct({ data: S.Struct({ videos: S.Array(S.Struct({
  id: numberId, view_count: count, like_count: count, comment_count: count, share_count: count,
  create_time:S.optionalKey(S.Int.check(S.isBetween({minimum:1,maximum:8_640_000_000_000}))),
  rehearsal_video_sha256:S.optionalKey(hash), rehearsal_publish_id:S.optionalKey(tiktokId),
})) }), error: ok });
const status = S.Struct({ data: S.Struct({
  publish_id: S.optionalKey(tiktokId),
  status: S.Literals(["FAILED", "PROCESSING_UPLOAD", "SEND_TO_USER_INBOX", "PUBLISH_COMPLETE"]),
  publicaly_available_post_id: S.optionalKey(S.Array(S.Union([numberId, count]))),
}), error: ok });

function parseCount(raw?: string) {
  return raw === undefined ? null : S.decodeUnknownSync(count)(Number(raw));
}

function validateReceipt({ receipt, accountId, channel }: SocialMetricsInput) {
  switch (channel) {
    case "bluesky": return postUri(receipt, accountId);
    case "facebook": return pagePostId(receipt, accountId);
    case "youtube": return S.decodeUnknownSync(videoId)(receipt.replace(/^upload:/, ""));
    case "tiktok":
      if (receipt.startsWith("inbox:")) return S.decodeUnknownSync(tiktokId)(receipt.slice(6));
      return S.decodeUnknownSync(numberId)(receipt);
    case "x":
    case "instagram":
    case "mastodon": return S.decodeUnknownSync(numberId)(receipt);
  }
}

async function publishedTikTokId({ request }: SocialClient, id: string) {
  if (S.is(numberId)(id)) return id;
  const { data } = await request(status, "/v2/post/publish/status/fetch/", { publish_id: id });
  if (data.publish_id !== undefined) sameId(id,data.publish_id);
  const ids = data.publicaly_available_post_id ?? [];
  if (!tiktokPublished(data.status,ids.length)) {
    throw new SocialFailure("takeover", "Identify a single public TikTok video before recording metrics.");
  }
  return S.decodeUnknownSync(numberId)(String(single(ids)));
}

// spec/engine/index.md, "YouTube and TikTok publications are confirmed by exact provider status"
type UploadReview = {submittedAt:number; assetHash:string; requestHash?:string};

export function youtubeRequest(title:string, description:string, privacyStatus:string, selfDeclaredMadeForKids:boolean, containsSyntheticMedia:boolean) {
  return {snippet:{title,description},status:{privacyStatus,selfDeclaredMadeForKids,containsSyntheticMedia}};
}

export async function readYouTube(
  client:SocialClient, accountId:string, id:string, privacy?:string, review?:UploadReview, local?:string,
) {
  const item = single((await client.request(youtube,"/youtube/v3/videos?part=snippet,status,statistics&id="+id)).items);
  const {snippet,status} = item;
  const stamp = snippet.publishedAt;
  const time = stamp ? Date.parse(stamp) : NaN;
  const timely = !review || (!!stamp && Number.isSafeInteger(time) &&
    new Date(time).toISOString().slice(0,19) === stamp.slice(0,19) && creatorTime(review.submittedAt,time,Date.now()));
  const requestHash = local ? item.rehearsal_request_sha256 : fingerprint({
    snippet:{title:snippet.title,description:snippet.description},
    status:{privacyStatus:status.privacyStatus,selfDeclaredMadeForKids:status.selfDeclaredMadeForKids,
      containsSyntheticMedia:status.containsSyntheticMedia},
  });
  const exact = !review || (!!review.requestHash && requestHash === review.requestHash &&
    (!local || item.rehearsal_video_sha256 === review.assetHash));
  if (!youtubePublished(status.uploadStatus,privacy ?? status.privacyStatus,status.privacyStatus,
    item.id === id,snippet.channelId === accountId,exact,timely)) {
    throw new SocialFailure("takeover","YouTube video is not confirmed as published.");
  }
  return item.statistics;
}

async function measure(
  client:SocialClient, {channel,accountId,receipt}:SocialMetricsInput, id:string, privacy?:string, review?:UploadReview, local?:string,
):Promise<SocialMetrics & {creationSecond?:number}> {
  const { request } = client;
  switch (channel) {
    case "x": {
      const { data } = await request(tweet, "/2/tweets/" + id + "?tweet.fields=attachments,author_id,public_metrics");
      sameId(id, data.id);
      sameId(accountId, data.author_id);
      if (data.attachments !== undefined) throw new SocialFailure("takeover", "Use the reviewed media receipt for an X post with attachments.");
      const metrics = data.public_metrics;
      return { views: metrics.impression_count ?? null, likes: metrics.like_count, comments: metrics.reply_count, shares: metrics.retweet_count };
    }
    case "facebook": {
      const fields = "id,reactions.type(LIKE).limit(0).summary(total_count),comments.limit(0).summary(true),shares";
      const post = await request(pagePost, graph + id + "?fields=" + fields);
      sameId(id, post.id);
      return {
        views: null, likes: post.reactions.summary.total_count, comments: post.comments.summary.total_count,
        shares: post.shares?.count ?? null,
      };
    }
    case "instagram": {
      const media = await request(S.Struct({ id: numberId, owner: nodeId }), graph + id + "?fields=id,owner");
      sameId(id, media.id);
      sameId(accountId, media.owner.id);
      const { data } = await request(instagram, graph + id + "/insights?metric=views,likes,comments,shares");
      const result: SocialMetrics = { views: null, likes: null, comments: null, shares: null };
      for (const row of data) {
        if (result[row.name] !== null) throw new Error("Duplicate insight");
        result[row.name] = single(row.values).value;
      }
      return result;
    }
    case "mastodon": {
      const post = await request(mastodonPost, "/api/v1/statuses/" + id);
      sameId(id, post.id);
      sameId(accountId, post.account.id);
      return { views: null, likes: post.favourites_count, comments: post.replies_count, shares: post.reblogs_count };
    }
    case "bluesky": {
      const post = single((await request(bsky, "/xrpc/app.bsky.feed.getPosts?uris=" + encodeURIComponent(id))).posts);
      sameId(id, post.uri);
      sameId(accountId, post.author.did);
      return { views: null, likes: post.likeCount ?? null, comments: post.replyCount ?? null, shares: post.repostCount ?? null };
    }
    case "youtube": {
      const stats = await readYouTube(client,accountId,id,privacy,review,local);
      if (!stats) throw new Error("Missing YouTube statistics");
      return { views: parseCount(stats.viewCount), likes: parseCount(stats.likeCount), comments: parseCount(stats.commentCount), shares: null };
    }
    case "tiktok": {
      const result = await request(tiktok, tiktokQuery, {
        filters: { video_ids: [id] },
      });
      const post = single(result.data.videos);
      sameId(id, post.id);
      if (review) {
        if (local && (post.rehearsal_video_sha256 !== review.assetHash ||
          (receipt.startsWith("inbox:") && "inbox:"+post.rehearsal_publish_id !== receipt))) {
          throw new Error("TikTok upload differs from the reviewed request");
        }
        if (!creatorTimestampPresent(post.create_time !== undefined, review.submittedAt, (post.create_time ?? 0) * 1000, Date.now())) {
          throw new Error("Unexpected TikTok publication time");
        }
      }
      return { views: post.view_count, likes: post.like_count, comments: post.comment_count, shares: post.share_count,
        ...(post.create_time !== undefined ? {creationSecond:post.create_time} : {}) };
    }
  }
}

export async function publication(
  input:unknown, transport?:SocialTransport, privacy?:string, review?:ReelReview|UploadReview, attempted?:boolean,
) {
  try {
    const local = rehearsal(transport);
    const data = readMetrics(input, local);
    const reel = review && "caption" in review ? review : undefined;
    const upload = review && "assetHash" in review ? review : undefined;
    if (upload && data.channel !== "youtube" && data.channel !== "tiktok") throw new Error("Expected a video upload");
    if (reel !== undefined && data.channel !== "instagram") throw new Error("Expected Instagram");
    const lookup = reel === undefined ? undefined : readReelReceipt(data.receipt, reel);
    const photo = data.channel === "instagram" && !lookup && attempted !== undefined ?
      /^container:([1-9]\d{0,29})(?::media:([1-9]\d{0,29}))?$/.exec(data.receipt) : null;
    const id = lookup || photo ? data.receipt : validateReceipt(data);
    const client = connect(data.channel, local);
    await verifyAccount(client, data);
    if (photo && !photo[2]) await inspectContainer(client,photo[1],undefined,attempted);
    const receipt = lookup ? await auditReel(client, data.accountId, lookup, local,attempted) : photo ?
      S.decodeUnknownSync(numberId)(photo[2]) :
      data.channel === "tiktok" ? await publishedTikTokId(client, id) : id;
    const {creationSecond,...result} = await measure(client, data, receipt, privacy, upload, local);
    if (Object.values(result).every(value => value === null)) throw new Error("Missing metrics");
    return { receipt, result, ...(creationSecond !== undefined ? {creationSecond} : {}) };
  } catch (error) {
    if (error instanceof SocialFailure) throw error;
  }
  throw new Error("No verified metrics for this social account and receipt.");
}


export async function socialMetrics(input: unknown, transport?: SocialTransport): Promise<SocialMetrics> {
  return (await publication(input, transport)).result;
}
