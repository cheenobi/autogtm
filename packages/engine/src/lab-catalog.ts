// spec/engine/index.md, "Story: Rehearse the plan offline"
import { readFileSync } from "node:fs";
import { Schema as S } from "effect";
import { escapeHtml as html } from "vibestack/emulate";
import { channelActions, channelSites, type Site as ChannelSite } from "../../../emulators/.shared/gtm/web/lab-catalog.ts";
import { surfaces } from "./browser-surfaces.ts";
import { requireThat } from "./ledger.ts";
import { channels } from "./strategy.ts";

export { feeds, inboxFor, publicElements, referenceFor, type Article } from "../../../emulators/.shared/gtm/web/lab-catalog.ts";

export const labStory = 'spec/engine/index.md, "Story: Rehearse the plan offline"';
const own = new Set(["labAccess", "labCommit", "labCharge"]);
const access = new Set(["signIn", "verify", "signOut"]);
const charges = new Set(["Billing", "Pay with test balance", "Simulate decline", "Refund test purchase"]);
const citation = /data-story="spec\/index\.md, &quot;Story: [^&"]+&quot;" data-quint="(\w+)"/g;
const label = (page: string, at: number) => {
  const start = page.lastIndexOf("<", at), end = page.indexOf(">", at) + 1, tag = page.slice(start, end);
  const close = page.indexOf("</" + (/^<(\w+)/.exec(tag)?.[1] ?? ""), end);
  return /title="([^"]*)"/.exec(tag)?.[1] ?? /value="([^"]*)"/.exec(tag)?.[1] ?? page.slice(end, close).replace(/<[^>]*>/g, "").trim();
};
export const ownBindings = (page: string) => page.replace(citation, (_, action: string, at: number) =>
  `data-story="${html(labStory)}" data-quint="${own.has(action) ? action : access.has(action) ? "labAccess" : charges.has(label(page, at)) ? "labCharge" : "labCommit"}"`);

export const outcomeActions = {
  contributors: "Record a first build", enthusiasts: "Record trial signup", enterprise: "Record evaluation meeting",
  gatherings: "Confirm gathering invitation", introductions: "Confirm introduction invitation",
  pilot: "Record venue pilot", walk: "Buy the test walk",
};
export type Goal = keyof typeof outcomeActions;
export const actions = { ...outcomeActions, ...channelActions };
export type Operation = keyof typeof actions;
export type Site = ChannelSite<Operation>;
const words = S.NonEmptyString;
function load<T>(name: string, schema: S.Decoder<T>) {
  return S.decodeUnknownSync(schema)(JSON.parse(readFileSync(new URL("../../../" + name, import.meta.url), "utf8")));
}
export const landings = new Map(Object.entries(load("resources/lab/launch-pages.json", S.Record(words, S.Struct({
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

const briefs = new Map(Object.entries(load("resources/strategy/channels.json", S.Record(words, S.Struct({
  title: words, metrics: S.NonEmptyArray(words), deliverables: S.NonEmptyArray(words),
})))));
export const sites: Map<string, Site> = channelSites(briefs);

requireThat(channels.length === surfaces.size && channels.every(id => sites.has(id) && surfaces.has(id)),
  "Update the offline journeys for the current channel briefs");
