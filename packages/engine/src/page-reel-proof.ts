// spec/engine/index.md, "Story: Publish reviewed social content and reconcile delivery"
import { Schema as S } from "effect";
import { pageReelChallenge, pageReelConfirmed, pageReelPublished, pageReelReadback, pageReelTime, pageReelTransfer } from "../gen/engine.ts";
import { parse, requireThat } from "./ledger.ts";
import type { PageReelReview } from "./page-reel-input.ts";
import { pageReelPlays } from "./page-reel-store.ts";
import { numberId } from "./social-network.ts";
import { captionDigest } from "./social-reels.ts";

const digest = S.String.check(S.isPattern(/^[a-f0-9]{64}$/));
const time = S.String.check(S.isPattern(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|\+00:?00)$/));
const phase = S.Struct({status:S.NonEmptyString});
const transferred = S.Int.check(S.isGreaterThanOrEqualTo(0));
const video = S.Struct({
  id:S.optionalKey(numberId), from:S.optionalKey(S.Struct({id:numberId,name:S.optionalKey(S.String)})),
  created_time:S.optionalKey(time),
  status:S.optionalKey(S.Struct({
    video_status:S.optionalKey(S.NonEmptyString),
    uploading_phase:S.optionalKey(S.Struct({
      ...phase.fields,bytes_transferred:S.optionalKey(transferred),bytes_transfered:S.optionalKey(transferred),
    })),
    processing_phase:S.optionalKey(phase),
    publishing_phase:S.optionalKey(S.Struct({...phase.fields,publish_status:S.optionalKey(S.NonEmptyString)})),
  })),
  description:S.optionalKey(S.String), rehearsal_description_sha256:S.optionalKey(digest),
  rehearsal_video_sha256:S.optionalKey(digest),
});
const name = "blue_reels_play_count";
const insights = S.Struct({
  data:S.Tuple([S.Struct({
    id:S.NonEmptyString, name:S.Literal(name), period:S.Literal("lifetime"),
    title:S.optionalKey(S.String), description:S.optionalKey(S.String),
    values:S.Tuple([S.Struct({value:pageReelPlays})]),
  })]),
});

export function pageReelMetrics(plays:number|null) {
  return {metric:name, period:"lifetime", excludesReplays:true, available:plays !== null, plays} as const;
}
export type PageReelMetrics = ReturnType<typeof pageReelMetrics>;

export class PageReelConflict extends Error {}

const graphAccessError = S.Struct({error:S.Struct({code:S.Literals([102,190])})});

// spec/engine/index.md, "Story: Lease a healthy account and resolve takeover"
export function pageReelAccessChallenge(path:string, status:number, headers:readonly string[], body?:unknown) {
  const challenged = headers.some(value => /^(?:Bearer|OAuth)\b/i.test(value)) || S.is(graphAccessError)(body);
  return pageReelChallenge(path !== "/health",status,path.includes("/video_insights?"),challenged);
}

type Read = <T>(schema:S.Decoder<T>, path:string) => Promise<T>;
function compare(value:string|undefined, expected:string) {
  return value === undefined ? "missing" : value === expected ? "same" : "different";
}

// spec/engine/index.md, "Bound each Page Reel request and distinguish missing proof from conflicting identity"
export async function verifyPageReel(
  read:Read, review:PageReelReview, videoId:string, submittedAt:number, size:number, local:boolean,
  acknowledged:boolean, matched:(createdAt:number)=>void, priorCreated?:number,
) {
  const id = parse(numberId,videoId);
  const item = await read(video,id+"?fields=status,created_time,from,id,description");
  const created = Date.parse(item.created_time ?? "");
  const valid = Number.isSafeInteger(created) && new Date(created).toISOString().slice(0,19) === item.created_time?.slice(0,19);
  const within = valid && pageReelTime(submittedAt,created,Date.now());
  const upload = item.status?.uploading_phase;
  const publishing = item.status?.publishing_phase;
  const published = pageReelPublished(item.status?.video_status ?? "",publishing?.status ?? "",publishing?.publish_status ?? "");
  const transfer = pageReelTransfer(upload?.status ?? "",item.status?.processing_phase?.status ?? "",
    upload?.bytes_transferred ?? -1,upload?.bytes_transfered ?? -1,size);
  const proof = pageReelReadback(local,compare(item.id,id),compare(item.from?.id,review.pageId),
    compare(item.description,review.caption),compare(item.rehearsal_description_sha256,captionDigest(review.caption)),
    compare(item.rehearsal_video_sha256,review.assetHash),valid && priorCreated !== undefined && priorCreated !== created,
    within,transfer,published);
  if (proof === "conflict") throw new PageReelConflict("Review the original Page Reel, owner, media, caption and timestamp.");
  const exact = proof === "matched";
  requireThat(exact,"Waiting for exact Page Reel publication evidence");
  matched(created);
  requireThat(acknowledged,"Missing publish acknowledgement");
  const {data:[row]} = await read(insights,id+"/video_insights?metric="+name);
  const bound = row.id === id+"/video_insights/"+name+"/lifetime";
  if (!bound) throw new PageReelConflict("Review the Reel insight identity.");
  requireThat(pageReelConfirmed(acknowledged,exact,published,bound),"Waiting for verified Page Reel plays");
  return row.values[0].value;
}
