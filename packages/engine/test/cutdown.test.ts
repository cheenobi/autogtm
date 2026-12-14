// spec/engine/index.md, "Story: Produce and track marketing videos"
import { readFile } from "node:fs/promises";
import { Schema as S } from "effect";
import { expect, it } from "vitest";
import { versions } from "../src/cutdown.ts";
import { readVideo } from "../src/effectcraft-format.ts";
import { editVideo, makeVideo } from "../src/effectcraft.ts";
import { fingerprint, parse } from "../src/ledger.ts";
import { draft } from "../src/records.ts";

const json = S.fromJsonString(S.Json);
const brief = { title: "A city walk", copy: "Hear the city wake up.", cta: "Get the map", duration: 4 };
const first = { id: "bells", channel: "tiktok", hook: "What rings at dawn?" };
const campaign = { campaign: "field-notes", brief, variants: [first] };

it("reopens and independently edits all three campaign cuts with matching tracking metadata and timed captions", async () => {
  const sample = await readFile(new URL("../../../examples/video/versions.json", import.meta.url), "utf8");
  const result = versions(parse(json, sample));
  expect(result.manifest).toMatchObject({ campaign: "sound-walks", productId: "daybreak", versions: [
    { id: "guess-the-sound", channel: "tiktok", aspect: "9:16", width: 720, height: 1280, duration: 6 },
    { id: "before-sunrise", channel: "instagram", aspect: "4:5", width: 864, height: 1080, duration: 8 },
    { id: "follow-your-ears", channel: "youtube", aspect: "16:9", width: 1280, height: 720, duration: 10 },
  ] });
  expect(new Set(result.versions.map(v => v.hook)).size).toBe(3);
  expect(new Set(result.versions.map(v => v.cta)).size).toBe(3);
  expect(new Set(result.versions.map(v => v.asset)).size).toBe(3);
  for (const [i, { project, vtt, ...entry }] of result.versions.entries()) {
    expect(result.manifest.versions[i]).toEqual(entry);
    expect(entry.projectFile).toBe(entry.id + ".ecproj");
    expect(entry.vttFile).toBe(entry.id + ".vtt");
    const saved = parse(json, JSON.stringify(project));
    expect(entry.projectFingerprint).toBe(fingerprint(saved));
    const { input } = readVideo(saved);
    expect(input).toMatchObject({ title: entry.hook, cta: entry.cta, aspect: entry.aspect, duration: entry.duration, fps: 30 });
    expect(input.captions).toHaveLength(3);
    expect(vtt).toContain(input.captions[2].text);
    const edited = editVideo({ project: saved, changes: { cta: "Play it again" } });
    expect(readVideo(edited).input).toEqual({ ...input, cta: "Play it again" });
    expect(fingerprint(edited)).not.toBe(entry.projectFingerprint);
    expect(parse(draft, {
      id: "post-" + entry.id, campaign: result.manifest.campaign, accountId: "studio", kind: "post",
      body: input.copy, source: entry.projectFile, channel: entry.channel, asset: entry.asset,
    }).asset).toBe(entry.asset);
  }
});

it("inherits local media and caption timing, escapes WebVTT and keeps sibling edits isolated", () => {
  const media = { path: "clips/market.mp4", width: 720, height: 1280, fps: 24 };
  const captions = [{ start: 0.125, end: 4, text: "Bread & tea <here> -->" }];
  const base = { ...brief, media, captions, colors: { background: "#000033" } };
  const square = { ...first, id: "tea", hook: "Tea time?", aspect: "1:1", duration: 2,
    media: null, captions: [], colors: { accent: "#ff9900" } };
  const request = { ...campaign, brief: base, variants: [first, square] };
  const { versions: [long, short], manifest } = versions(request);
  expect(long.project).toEqual(makeVideo({ ...base, title: first.hook }));
  expect(long.vtt).toBe("WEBVTT\n\n00:00:00.125 --> 00:00:04.000\nBread &amp; tea &lt;here&gt; --&gt;\n");
  expect(readVideo(short.project).input).toMatchObject({
    title: square.hook, aspect: "1:1", media: null, captions: [], duration: 2, colors: { background: "#000033", accent: "#ff9900" },
  });
  expect(short.vtt).toBeUndefined();
  expect(short).not.toHaveProperty("vttFile");
  expect(versions({ ...request, variants: [square, first] }).manifest.versions).toEqual(manifest.versions.toReversed());
  const changed = versions({ ...request, variants: [{ ...first, cta: "See more" }] });
  expect(changed.manifest.versions[0].asset).not.toBe(long.asset);
});

it("rejects ambiguous output names, excess work, unsafe inputs and attempts to supply approval", () => {
  const many = Array.from({ length: 13 }, (_, i) => ({ ...first, id: "take-" + i, hook: "Sound " + i }));
  for (const invalid of [
    { variants: [] }, { variants: many }, { variants: [first, first] }, { approved: true },
    { brief: { ...brief, media: { path: "../private.png", width: 8, height: 8 } } },
  ]) expect(() => versions({ ...campaign, ...invalid })).toThrow();
  for (const invalid of [
    { id: "../outside" }, { id: "a/b" }, { id: "con" }, { id: "x.mp4" }, { channel: "unknown" },
    { hook: "bad\nline" }, { hook: "bad\u202etext" }, { hook: " " }, { cta: "tap\u0000" }, { qaApproved: true },
    { media: { path: "https://example.invalid/a.png", width: 8, height: 8 } }, { colors: { accent: "#101531" } },
    { aspect: "3:2" }, { duration: 0 }, { duration: 61 }, { fps: 0 }, { captions: [{ start: 0, end: 5, text: "Late" }] },
    { captions: [{ start: 0, end: 3, text: "One" }, { start: 2, end: 4, text: "Two" }] },
  ]) expect(() => versions({ ...campaign, variants: [first, { ...first, id: "second", ...invalid }] })).toThrow();
});

it("refuses clipped or invisible overlays and inherited captions that no longer fit", () => {
  const cut = (changes: object) => versions({ ...campaign, variants: [{ ...first, ...changes }] });
  expect(() => cut({ hook: "W".repeat(56) })).toThrow(/fit/);
  const motion = (x: number, opacity: number) => ({ keyframes: { title: [
    { time: 0, x, y: 50, opacity }, { time: 1, x: 50, y: 50, opacity },
  ] } });
  expect(() => cut(motion(0, 100))).toThrow(/overlay/);
  expect(() => cut(motion(50, 0))).toThrow(/overlay/);
  expect(readVideo(cut(motion(48, 100)).versions[0].project).input.keyframes).toMatchObject(motion(48, 100).keyframes);
  const fade = (time: number) => ({ keyframes: { title: [
    { time, x: 50, y: 50, opacity: 0 }, { time: 4, x: 50, y: 50, opacity: 100 },
  ] } });
  expect(() => cut(fade(3.999))).toThrow(/overlay/);
  expect(readVideo(cut(fade(0)).versions[0].project).input.keyframes).toMatchObject(fade(0).keyframes);
  const captions = [{ start: 1, end: 4, text: "Too long for the short cut" }];
  expect(() => versions({ ...campaign, brief: { ...brief, captions }, variants: [{ ...first, duration: 2 }] })).toThrow(/Captions/);
});
