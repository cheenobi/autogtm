// spec/engine/index.md, "Story: Rehearse the plan offline"
import { readFileSync } from "node:fs";
import { Schema as S } from "effect";
import { channelSites } from "../../../emulators/.shared/emulators/gtm/web/lab-catalog.ts";
import type { Site } from "../../../emulators/.shared/emulators/gtm/web/lab-launch.ts";
import { surfaces } from "./browser-surfaces.ts";
import { escape as html } from "./html-kit.ts";
import { requireThat } from "./ledger.ts";
import { channels } from "./strategy.ts";

export { feeds, inboxFor, publicElements, referenceFor, type Article } from "../../../emulators/.shared/emulators/gtm/web/lab-catalog.ts";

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

export { actions, landings, launchSites, sourceDetails, type Site } from "../../../emulators/.shared/emulators/gtm/web/lab-launch.ts";
export { graceDetails } from "../../../emulators/.shared/emulators/gtm/web/lab-grace.ts";

const words = S.NonEmptyString;
const briefs = new Map(Object.entries(S.decodeUnknownSync(S.Record(words, S.Struct({
  title: words, metrics: S.NonEmptyArray(words), deliverables: S.NonEmptyArray(words),
})))(JSON.parse(readFileSync(new URL("../../../resources/strategy/channels.json", import.meta.url), "utf8")))));
export const sites: Map<string, Site> = channelSites(briefs);

requireThat(channels.length === surfaces.size && channels.every(id => sites.has(id) && surfaces.has(id)),
  "Update the offline journeys for the current channel briefs");
