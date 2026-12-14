// spec/engine/index.md, "Story: Review one exact action before release"
// spec/engine/index.md, "Story: Publish reviewed social content and reconcile delivery"
// spec/engine/index.md, "Story: Rehearse channel actions in the browser"
import { serviceChannel } from "../gen/engine.ts";
import { surfaces } from "./browser-surfaces.ts";
import { handoffKinds } from "./handoff.ts";
import { requireThat } from "./ledger.ts";
import { channelBrief, channels } from "./strategy.ts";

const publication = new Map([
  ["instagram", "Publish reviewed images and Reels. Verify public media and ownership before release."],
  ["facebook", "Publish Page text or an original Page Reel. Read back Reel status and lifetime plays separately."],
  ["x", "Publish text or one original MP4. Keep human media attestations visible."],
  ["youtube", "Upload a reviewed MP4. Only the processed, matching public or unlisted upload can confirm."],
  ["tiktok", "Upload an MP4 to the creator inbox. The creator edits and publishes. Verify one public result."],
  ["linkedin", "The member reviews and shares one public text post interactively. No scheduling or automatic direct messages."],
  ["pinterest", "Publish an approved image Pin to an owned board with the reviewed description and destination."],
  ["threads", "Publish an approved text post. Check publishing quota and the resulting post."],
  ["mastodon", "Publish a text status on the authorized instance."],
  ["bluesky", "Publish text for the authenticated account."],
]);

function route(channel: string) {
  const ui = surfaces.get(channel);
  requireThat(ui, "Choose a channel from channels");
  const linked = serviceChannel(channel);
  const publish = publication.get(channel);
  requireThat(linked === !!publish, "Provider guide needs review");
  const paid = channel.endsWith("-ads") || channel === "newswire";
  const readOnly = channel === "craigslist" || channel === "hackernews";
  const manual = handoffKinds(channel);
  const local = channel === "pinterest" ? "pinterest" : channel === "threads" ? "threads" :
    channel === "linkedin" ? "professional" : "social";
  const nativeComments = channel === "youtube" || channel === "instagram";
  const mode = readOnly ? "research only" : paid ? "operator placement" : linked ? "reviewed provider post" :
    channel === "email" ? "reviewed email" : "operator interface";
  const localServices = ["marketing", ...(linked ? [local] : []), ...(nativeComments ? ["community"] : []),
    ...(channel === "facebook" ? ["page-reels"] : []), ...(channel === "email" ? ["mail"] : [])];
  const commands = readOnly ? ["research"] : paid ? ["distribution", "action", "reconcile",
    ...(channel.endsWith("-ads") ? ["ad-results", "paid-close", "allocation"] : ["paid-close"])] :
    channel === "creators" || channel === "partners" ? ["plan", "action", "contact-review", "attest", "field-proof"] :
    channel === "email" ? ["campaign-preview", "mail-verify", "mail-draft", "mail-send", "mail-poll"] :
      linked ? [channel === "linkedin" ? "member-share" : "deliver",
        ...(channel === "linkedin" ? [] : ["social-metrics"]), ...(nativeComments ? ["community-pull", "community-release"] : ["social-triage"])] :
        channel === "chatgpt" ? ["chat-review", "tools", "tools-http"] :
          channel === "video" ? ["video-produce", "video-report"] : channel === "image" ? ["creative"] :
            channel === "aeo" || channel === "seo" ? ["discovery", "visibility", "search-performance"] : ["plan", "action"];
  const review = channel === "tiktok" ? "Creator completion required" :
    channel === "linkedin" ? "Member confirmation required" :
      channel === "email" ? "Unsent draft or verified opt-in and separate mail release" :
        linked ? "Exact approval and an authorized provider account" :
          readOnly ? "No outbound action" : paid ? "Manual order and operator evidence" : "Human completion where supported";
  return { channel, title: ui.label, mode, interface: ui.url, review, ...(publish ? { publish } : {}),
    commands: manual.length ? [...commands, "review-handoff"] : commands, privateHandoffKinds: manual,
    localServices, checks: ui.instructions, assignment: channelBrief(channel) };
}

export function interfaces(channel?: string) {
  const visible = channel === undefined ? channels : [channel];
  return {
    scope: "Supported routes only. No account, provider, price or credential check was performed.",
    simulation: "Provider writes and browser submissions use local emulators. Public reads and CLI agent calls can still leave the machine.",
    evidence: "A local receipt exercises the workflow. Review current provider access, quota, pricing and policy before live use.",
    operations: [
      { route:"Public research", commands:["research", "company-scout", "press-watch", "job-watch"], sharing:"Explicit public reads make network requests. Supplied documents stay local." },
      { route:"Agent work", commands:["work", "cycle"], sharing:"An authorized CLI worker can share its assignment and evidence externally. Confirm the selected provider and budget first." },
      { route:"Assistant", commands:["tools", "tools-http", "chat-review"], sharing:"A connected client can receive approved material. A review session returns advice only." },
      { route:"Apollo", commands:["apollo-search", "apollo-match"], sharing:"A live search shares filters. An approved enrichment can consume credits. A match grants no outreach authority." },
      { route:"Gmail", commands:["mail-verify", "mail-draft", "mail-send", "mail-poll"], sharing:"Local MIME stays on disk. Provider drafts upload content. Only a separate release can send. Sent verification cannot establish inbox delivery." },
      { route:"Field evidence", commands:["field-proof"], sharing:"Local evidence and follow-up checks only. Operator testimony cannot activate a placement or authorize payment." },
      { route:"Placement", commands:["distribution", "ad-results", "paid-close", "allocation"], sharing:"The operator can incur real charges at the provider. A browser estimate is synthetic." },
    ],
    channels: visible.map(route),
  };
}
