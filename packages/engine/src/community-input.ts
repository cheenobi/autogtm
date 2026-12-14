// spec/engine/index.md, "Story: Publish reviewed social content and reconcile delivery"
// spec/engine/index.md, "Story: Attribute responses and honor opt-outs"
import { Schema as S } from "effect";
import type { CommunityClaim, CommunityPost, CommunityReplyInput, CommunityReserve, CommunityTransport } from "./community-types.ts";
import { fingerprint, parse, requireThat } from "./ledger.ts";
import { readMetrics, socialExamples } from "./social-input.ts";
import { connect, numberId, rehearsal, sameId, SocialFailure, videoId } from "./social-network.ts";

import { seedPath } from "../../../emulators/.shared/gtm/api/community-emulator.ts";

export const pageLimit = 25;
export const youtubeId = S.String.check(S.isPattern(/^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,159}$/));
export const youtubeAuthor = S.String.check(S.isPattern(/^UC[A-Za-z0-9_-]{22}$/));
export const timestamp = S.String.check(S.isPattern(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?(?:Z|[+-]\d\d:?\d\d)$/));
export const incomingText = S.NonEmptyString.check(S.isMaxLength(10000));
const hash = S.String.check(S.isPattern(/^[a-f0-9]{64}$/));
const post = S.Struct({
  channel: S.Literals(["youtube", "instagram"]), accountId: S.NonEmptyString,
  receipt: S.NonEmptyString, state: S.Literal("confirmed"),
});
const pull = S.Struct({
  post, limit: S.optionalKey(S.Int.check(S.isBetween({ minimum: 1, maximum: pageLimit }))),
  seen: S.optionalKey(S.Array(hash).check(S.isMaxLength(1000))),
});
const reply = S.Struct({
  comment: S.Struct({
    post, key: hash, digest: hash, commentId: S.NonEmptyString, threadId: S.NonEmptyString,
    authorId: S.NonEmptyString, text: incomingText, updatedAt: timestamp,
    kind: S.Literals(["neutral", "positive", "objection"]), suppressed: S.Literal(false), canReply: S.Literal(true),
  }),
  text: S.NonEmptyString.check(S.isTrimmed(), S.isMaxLength(500)),
});
const reservation = S.Struct({
  state: S.Literal("reserved"), fingerprint: hash, suppressed: S.Literal(false),
  reviewedBy: S.NonEmptyString.check(S.isTrimmed(), S.isMaxLength(320), S.isPattern(/^[^\p{Cc}]+$/u)),
});
const youtubeReply = S.Struct({
  id: youtubeId,
  snippet: S.Struct({
    parentId: youtubeId, channelId: youtubeAuthor, authorChannelId: S.Struct({ value: youtubeAuthor }),
    videoId: S.optionalKey(videoId), textOriginal: S.NonEmptyString, moderationStatus: S.optionalKey(S.Literal("published")),
  }),
});
const instagramReply = S.Struct({ id: numberId, parent_id: S.optionalKey(numberId) });

function validatePost({ channel, accountId, receipt }: CommunityPost, transport: CommunityTransport) {
  requireThat(transport !== undefined, "Select a community transport.");
  const local = transport === "live" ? undefined : rehearsal(transport);
  readMetrics({ channel, accountId, receipt }, local);
  S.decodeUnknownSync(channel === "youtube" ? videoId : numberId)(receipt);
  return local;
}

export function readPull(input: unknown, transport: CommunityTransport) {
  const { post, limit = pageLimit, seen = [] } = structuredClone(parse(pull, input));
  return { post, limit, seen: new Set(seen), local: validatePost(post, transport) };
}

const seeded = S.Struct({ channel: S.String, receipt: S.String, seeded: S.Boolean, comments: S.Literal(2) });

export async function seedCommunityPost(input: unknown, transport: { origin: string }) {
  const { post, local } = readPull({ post: input }, transport);
  const { channel, receipt, accountId } = post;
  requireThat(local && accountId === socialExamples[channel].accountId, "Bad community rehearsal request");
  const result = await connect(channel, local).request(seeded, seedPath, { channel, receipt });
  requireThat(result.channel === channel && result.receipt === receipt, "Bad community rehearsal request");
  return { post, seeded: result.seeded, comments: result.comments };
}

export function readReply(input: unknown, transport: CommunityTransport) {
  const data = structuredClone(parse(reply, input));
  const { comment, text } = data;
  const local = validatePost(comment.post, transport);
  const youtube = comment.post.channel === "youtube";
  const id = S.decodeUnknownSync(youtube ? youtubeId : numberId);
  id(comment.commentId);
  id(comment.threadId);
  S.decodeUnknownSync(youtube ? youtubeAuthor : numberId)(comment.authorId);
  if (!youtube) sameId(comment.commentId, comment.threadId);
  requireThat(comment.authorId !== comment.post.accountId && !/[@＠<>\p{Cc}\p{Cf}\p{Cs}]/u.test(text)
    && !/(?:https?:\/\/|www\.)/i.test(text), "Unsupported public reply.");
  const digest = fingerprint({ action: "community.reply", transport: local ?? "live", ...data });
  return { data, local, digest };
}

export function communityReplyFingerprint(input: CommunityReplyInput, transport: CommunityTransport): string {
  try {
    return readReply(input, transport).digest;
  } catch {
    throw new SocialFailure("rejected", "Invalid comment or public reply for review.");
  }
}

export function reserveReply(reserve: CommunityReserve, claim: CommunityClaim) {
  try {
    const result = parse(reservation, reserve(Object.freeze(claim)));
    sameId(claim.fingerprint, result.fingerprint);
  } catch {
    throw new SocialFailure("rejected", "Missing an exact, one-time approval or recipient clearance.");
  }
}

export function readReceipt({ comment, text }: CommunityReplyInput, response: unknown) {
  const { post, commentId, threadId, authorId } = comment;
  let receipt: string;
  if (post.channel === "instagram") {
    const result = S.decodeUnknownSync(instagramReply)(response);
    if (result.parent_id !== undefined) sameId(commentId, result.parent_id);
    receipt = result.id;
  } else {
    const result = S.decodeUnknownSync(youtubeReply)(response);
    sameId(commentId, result.snippet.parentId);
    sameId(post.accountId, result.snippet.authorChannelId.value);
    sameId(post.accountId, result.snippet.channelId);
    if (result.snippet.videoId !== undefined) sameId(post.receipt, result.snippet.videoId);
    sameId(text, result.snippet.textOriginal);
    receipt = result.id;
  }
  requireThat(![commentId, threadId, post.receipt, post.accountId, authorId].includes(receipt), "Invalid reply receipt.");
  return receipt;
}
