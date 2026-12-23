// spec/app/index.md, "Story: Browse the workspace"
import { expect, it } from "vitest";
import { inboxItems, isWaiting } from "../src/console/inbox-items.ts";
import { splitPostAndFirstReply } from "../src/console/posts.ts";
import { type CreativeAsset, type GojiberrySnapshot } from "../src/console/types.ts";
import { approvalOf, assetOf, contentOf, detailOf, hash, runOf, snapshotOf } from "./console-fixtures.ts";

const film = assetOf("alpha-phone", "launch-cut", { description: "Launch film", digest: hash("a"), firstReplyText: "A signed app for stock Android" });
const approval = approvalOf("viral-cut", "b", {
  title: "Alpha Launcher Cold Open [IR CLEAR]", target: "astro-video",
  body: "Claims: S1, S2\nwe made a free open source android launcher\n\nFirst reply:\ngithub.com/AlphaPhone/alpha",
});
const queues: Partial<GojiberrySnapshot> = { contentQueue: [contentOf(approval)], approvalQueue: [approval] };
const upload = runOf("viral", { platform: "video-upload", target: "video-upload:astro-video", subject: "Other cut", exactCopy: "Other post", stopBeforeButton: "Publish", status: "replied", replyText: "Private customer response" });

function read(assets: CreativeAsset[], given: Partial<GojiberrySnapshot>) {
  const items = inboxItems({ detail: detailOf("alpha-phone", { assets }), snapshot: snapshotOf("alpha-phone", { ...queues, ...given }), prospects: null });
  return { all: items, at: (id: string) => items.find((item) => item.id === id) };
}

it("splits a post from its first reply", () => {
  expect(splitPostAndFirstReply("people really spent $700 on a brick\n\nFirst reply:\nsource + apk: github.com/AlphaPhone/alpha"))
    .toEqual({ mainPost: "people really spent $700 on a brick", firstReply: "source + apk: github.com/AlphaPhone/alpha" });
});

it("offers clean copy with the exact approval it came from", () => {
  const { all, at } = read([film], {});
  expect(all).toHaveLength(2);
  expect(at("content:viral-cut")).toMatchObject({
    title: "Alpha Launcher Cold Open", body: "we made a free open source android launcher", firstReply: "github.com/AlphaPhone/alpha",
    hold: null, act: { kind: "queue", entry: { fingerprint: hash("b") } },
  });
  expect(at("asset:launch-cut")).toMatchObject({ title: "Launch film", outcome: "No post uses this video yet.", act: { kind: "none" } });
});

it("holds copy that needs sign-off and never approves a reply or a finished run", () => {
  const review = { ...approval, title: "Video [NEEDS IR REVIEW]" };
  const held = read([film], { contentQueue: [contentOf(review)], approvalQueue: [review], cuaActions: [{ ...upload, mediaPath: "media/launch-cut-2.mp4" }] });
  expect(held.at("content:viral-cut")).toMatchObject({ word: { text: "Needs sign-off" }, hold: { text: "Needs sign-off." } });
  expect(held.at("asset:launch-cut")?.outcome).toBe("No post uses this video yet.");
  expect(held.at("cua:viral")).toMatchObject({ group: "reply", incoming: "Private customer response", act: { kind: "none" } });

  const finished = read([film], { cuaActions: [{ ...upload, mediaPath: `media/launch-cut-${"a".repeat(12)}.mp4`, status: "completed_by_human" }] });
  expect(finished.at("asset:launch-cut")).toMatchObject({ group: "done", outcome: "Sent", act: { kind: "none" } });
});

it("holds a message that matches more than one video", () => {
  const { all } = read(["one", "two"].map((id) => ({ ...film, id, linkedDraftIds: ["viral-cut"] })), {});
  const waiting = all.filter(isWaiting);
  expect(waiting).toHaveLength(1);
  expect(waiting[0]?.hold?.text).toBe("This matches more than one message.");
});
