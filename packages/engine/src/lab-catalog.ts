// spec/engine/index.md, "Story: Test the marketing plan without provider credits"
import { readFileSync } from "node:fs";
import { Schema as S } from "effect";
import { surfaces } from "./browser-surfaces.ts";
import { requireThat } from "./ledger.ts";
import { channels } from "./strategy.ts";

export const labStory = 'spec/engine/index.md, "Story: Test the marketing plan without provider credits"';
export const outcomeActions = {
  contributors: "Record a first build", enthusiasts: "Record trial signup", enterprise: "Record evaluation meeting",
  gatherings: "Confirm gathering invitation", introductions: "Confirm introduction invitation",
  pilot: "Record venue pilot", walk: "Buy the test walk",
};
export type Goal = keyof typeof outcomeActions;
export const actions = {
  ...outcomeActions,
  like: "Like", save: "Save",
  post: "Publish post", clip: "Publish video", send: "Submit test email", reel: "Share Reel", comment: "Post comment", message: "Send message",
  reply: "Send reply", draft: "Save draft", submit: "Submit for review", ad: "Place test ad",
  record: "Save record", generate: "Generate preview", match: "Match person", research: "Search",
};
export type Operation = keyof typeof actions;
export type Site = {
  id: string; label: string; home: string; title: string; prompt: string; section: string;
  operations: Operation[]; deliverables: readonly string[]; metrics: readonly string[];
};
const words = S.NonEmptyString;
const feed = S.Struct({
  id: words, slug: words, author: words, title: words, body: words, image: words, comments: S.Array(words),
  info: S.optionalKey(S.Struct({
    byline: words, age: words, likes: S.Int, shares: S.optionalKey(S.Int), location: S.optionalKey(words),
    duration: S.optionalKey(words), views: S.optionalKey(words), category: S.optionalKey(words),
  })),
});
export type Article = typeof feed.Type;
function load<T>(name: string, schema: S.Decoder<T>) {
  return S.decodeUnknownSync(schema)(JSON.parse(readFileSync(new URL("../../../" + name, import.meta.url), "utf8")));
}
export const landings = new Map(Object.entries(load("emulators/launch-pages.json", S.Record(words, S.Struct({
  source: words, provenance: words, title: words, head: S.Array(words), content: S.optionalKey(words),
  sections: S.optionalKey(S.Array(S.Struct({
    id: words, classes: words, heading: words, text: S.String, kicker: S.String,
    options: S.Array(S.Struct({ key: S.Literals(["screen", "model"]), value: words, label: words, pressed: S.Boolean })),
  }))),
})))));
export const launchSites = new Map<string, Site>();
function launch(id: string, label: string, deliverables: string[], metrics: string[], ...operations: Goal[]) {
  const page = landings.get(id);
  requireThat(page && !launchSites.has(id), "Missing product page");
  launchSites.set(id, { id, label, home: "home", title: page.title, prompt: page.provenance, section: "Launch",
    operations, deliverables, metrics });
}
launch("alpha-phone", "Alpha Phone", ["First reproducible build", "Trial signup", "Enterprise evaluation"],
  ["activation", "signup", "meeting"], "contributors", "enthusiasts", "enterprise");
launch("the-network", "The Network", ["Requested gathering", "Requested introduction"],
  ["Confirmed invitation"], "gatherings", "introductions");
launch("field-notes", "Field Notes", ["Venue pilot", "Paid walk"], ["Meeting and sale examples"], "pilot", "walk");

export const grace = new Map(Object.entries(load("emulators/grace.json", S.Struct({
  feeds: S.Record(words, S.Array(feed)),
})).feeds));
const briefs = new Map(Object.entries(load("resources/strategy/channels.json", S.Record(words, S.Struct({
  title: words, metrics: S.NonEmptyArray(words), deliverables: S.NonEmptyArray(words),
})))));
export const sites = new Map<string, Site>();
function add(section: string, id: string, home: string, prompt: string, ...operations: Operation[]) {
  const brief = briefs.get(id);
  const label = surfaces.get(id)?.label ?? new Map([
    ["greenhouse", "Greenhouse"], ["lever", "Lever"], ["ashby", "Ashby"], ["apollo", "Apollo"],
  ]).get(id);
  requireThat(label && !sites.has(id) && operations.length > 0, "Unexpected lab surface " + id);
  if (grace.has(id)) operations.push("like", "save");
  sites.set(id, { id, label, home, prompt, section, operations,
    title: brief?.title ?? prompt, deliverables: brief?.deliverables ?? [], metrics: brief?.metrics ?? [] });
}

add("Mail", "email", "mail/u/0", "Subject", "draft", "message", "reply", "send");
for (const channel of ["press", "podcast", "partners", "referral", "creators", "vc", "sales"]) {
  add("Mail", channel, "mail/u/0", "Subject", "draft", "message", "reply");
}
add("Social", "linkedin", "feed", "Start a post", "post", "comment", "message", "reply");
add("Social", "x", "home", "What’s happening?", "post", "clip", "comment", "message", "reply");
add("Social", "instagram", "feed", "Write a caption…", "post", "reel", "comment", "message", "reply");
add("Social", "facebook", "home", "What’s on your mind?", "post", "reel", "comment", "message", "reply");
add("Social", "threads", "following", "What’s new?", "post", "comment", "message", "reply");
add("Social", "bluesky", "home", "What’s up?", "post", "comment", "message", "reply");
add("Social", "tiktok", "studio", "Video description", "post", "comment", "message", "reply");
add("Social", "youtube", "channel/studio", "Description", "post", "comment", "reply");
add("Social", "pinterest", "pin-creation-tool", "Pin description", "post", "comment", "message", "reply");
add("Social", "mastodon", "home", "What’s on your mind?", "post", "comment", "message", "reply");
add("Groups", "reddit", "r/fieldnotes", "Post body", "post", "comment", "message", "reply");
add("Groups", "discord", "channels/studio/workshops", "Message #workshops", "message", "reply");
add("Groups", "slack", "client/studio/community", "Message #community", "message", "reply");
add("Groups", "whatsapp", "chats", "Type a message", "message", "reply");
add("Groups", "telegram", "a", "Broadcast a message", "post", "message", "reply");
add("Groups", "sms", "web/conversations", "Text message", "message", "reply");
add("Groups", "github", "studio/field-notes/discussions", "Write a comment", "comment", "reply", "post");
add("Publishing", "producthunt", "posts/new", "Tagline", "submit", "comment", "reply");
add("Publishing", "newsletter", "publish/posts", "Newsletter body", "post", "comment", "reply");
add("Publishing", "newswire", "releases", "Release text", "submit");
add("Publishing", "directory", "listings", "Listing description", "submit");
add("Publishing", "community", "workshops/events", "Event details", "submit", "comment", "reply");
add("Publishing", "events", "manage/events", "Event overview", "submit", "message", "reply");
add("Research", "hackernews", "newsguidelines.html", "Submission guidelines", "research");
add("Research", "craigslist", "search", "Aggregate listings", "research");
add("Research", "research", "search", "Search the web", "research");
add("Research", "seo", "search-console", "Inspect a URL", "research");
add("Research", "aeo", "answers", "Ask a question", "research");
add("Research", "apollo", "people", "Search people", "research", "match");
for (const id of ["greenhouse", "lever", "ashby"]) add("Research", id, "example/jobs", "Search open roles", "research");
add("Creative", "chatgpt", "chat", "Ask anything", "generate");
add("Creative", "image", "images", "Describe an image", "generate");
add("Creative", "video", "videos", "Describe your video", "generate");
add("Records", "crm", "contacts", "Notes", "record");
add("Ads", "google-ads", "aw/campaigns", "Search ad description", "ad");
add("Ads", "meta-ads", "adsmanager/manage/campaigns", "Primary text", "ad");
add("Ads", "linkedin-ads", "campaignmanager", "Introductory text", "ad");
add("Ads", "tiktok-ads", "i18n/campaign", "Ad text", "ad");
add("Ads", "x-ads", "campaigns", "Promoted post", "ad");

requireThat(channels.length === surfaces.size && channels.every(id => sites.has(id) && surfaces.has(id)),
  "Update the offline journeys for the current channel briefs");

export function inboxFor(site: Site) {
  switch (site.id) {
    case "instagram": return "direct/inbox";
    case "facebook": return "messages";
    case "youtube": return "channel/comments";
    case "linkedin": return "messaging";
    case "x": return "messages";
    default: return site.section === "Mail" ? "mail/u/0/inbox" : "inbox";
  }
}

export function fixtureArticles(site: Site): readonly Article[] {
  const brief = site.title;
  const topic = new Map([
    ["hackernews", "Show HN · Read the submission guidelines before sharing a demo. No automated participation."],
    ["craigslist", "Brooklyn · Three venue listings this week. Aggregate totals only."],
    ["aeo", "Field Notes offers a Brooklyn market audio walk. Source [1] field-notes.example/pilot"],
    ["seo", "field-notes.example/pilot · Excluded by noindex · 0 search impressions"],
    ["research", "Field Notes venue pilot · Venues can host a recorded tour of the stalls in their market."],
    ["crm", "Maya Ortiz · Venue coordinator · Requested a Saturday pilot · Next step is a call."],
    ["github", "First Android build · Reproduce the emulator setup and report the build result."],
    ["events", "Saturday market walk · Brooklyn · Four places available · Registration required."],
  ]).get(site.id);
  return grace.get(site.id) ?? [{
    id: "workshop", slug: "workshop", author: "Maya Ortiz", title: brief,
    body: topic ?? "Our market workshop opens on Saturday. Can you share a short example for a small team?",
    image: "", comments: [],
  }];
}
