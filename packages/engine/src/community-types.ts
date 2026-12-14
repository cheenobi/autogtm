// spec/engine/index.md, "Story: Publish reviewed social content and reconcile delivery"
// spec/engine/index.md, "Story: Attribute responses and honor opt-outs"
import type { classifyReply } from "./inbound.ts";
import type { SocialTransport } from "./social-types.ts";

export type CommunityTransport = "live" | SocialTransport;

export interface CommunityPost {
  channel: "youtube" | "instagram";
  accountId: string;
  receipt: string;
  state: "confirmed";
}

export interface CommunityPullInput {
  post: CommunityPost;
  limit?: number;
  seen?: readonly string[];
}

export interface CommunityComment {
  post: CommunityPost;
  key: string;
  digest: string;
  commentId: string;
  threadId: string;
  authorId: string;
  text: string;
  updatedAt: string;
  kind: ReturnType<typeof classifyReply>;
  suppressed: boolean;
  canReply: boolean;
}

export interface CommunityPage {
  comments: CommunityComment[];
  hasMore: boolean;
}

export interface CommunityReplyInput {
  comment: CommunityComment;
  text: string;
}

export interface CommunityClaim extends CommunityPost {
  key: string;
  digest: string;
  authorId: string;
  commentId: string;
  fingerprint: string;
}

export interface CommunityReservation {
  state: "reserved";
  fingerprint: string;
  reviewedBy: string;
  suppressed: false;
}

export type CommunityReserve = (claim: Readonly<CommunityClaim>) => CommunityReservation | undefined;
