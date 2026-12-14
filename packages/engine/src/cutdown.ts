// spec/engine/index.md, "Story: Produce and track marketing videos"
import { Schema as S } from "effect";
import { readVideo } from "./effectcraft-format.ts";
import { brief, edit, type Scene } from "./effectcraft-scene.ts";
import { editVideo, makeVideo, type VideoBrief } from "./effectcraft.ts";
import { fingerprint, parse, requireThat } from "./ledger.ts";
import { id } from "./records.ts";

const { title, ...overrides } = edit.fields.changes.fields;
const variant = S.Struct({
  id: id.check(S.isPattern(/^(?!(?:con|prn|aux|nul|com\d|lpt\d)$)[a-z0-9][a-z0-9_-]{0,63}$/u)),
  channel: S.Literals(["tiktok", "youtube", "instagram", "facebook", "linkedin", "x", "threads", "bluesky", "mastodon", "pinterest", "video"]),
  hook: S.requiredKey(title),
  ...overrides,
});
const family = S.Struct({
  campaign: id, productId: S.optionalKey(id), brief, variants: S.Array(variant).check(S.isBetweenLength(1, 12)),
});

function webVtt(captions: VideoBrief["captions"]) {
  if (!captions?.length) return;
  const stamp = (seconds: number) => new Date(Math.round(seconds * 1000)).toISOString().slice(11, 23);
  return "WEBVTT\n\n" + captions.map(({ start, end, text }) =>
    stamp(start) + " --> " + stamp(end) + "\n" + text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
  ).join("\n\n") + "\n";
}

function checkOverlays({ width, height, layers, fps }: Scene) {
  const span = width * (width > height ? 0.49 : 0.84);
  const frame = (time: number) => Math.round(time * 1000) * fps / 1000;
  for (const layer of layers) {
    if (layer.type !== "Text") continue;
    requireThat(!/\p{Bidi_Control}/u.test(layer.text), "Remove bidirectional controls from video text");
    if (!layer.custom) continue;
    const button = layer.name === "Call to action";
    const half = button ? span * 0.89 / 2 : span / 2;
    const baseline = layer.size * 0.34;
    const lines = layer.text.split("\n").length;
    const top = button ? baseline + Math.min(width, height) * 0.05 : layer.size;
    const bottom = button ? top - 2 * baseline : layer.size * (0.25 + (lines - 1) * 1.2);
    const visible = layer.keys.some((key, i, keys) => {
      const first = i === 0 ? 0 : Math.floor(frame(keys[i - 1].time)) + 1;
      return key.opacity > 0 && first < frame(keys[i + 1]?.time ?? layer.end);
    });
    requireThat(visible && layer.keys.every(k => k.x >= half && k.x <= width - half && k.y >= top && k.y + bottom <= height),
      layer.name + " overlay must be visible and fit the frame");
  }
}

export function versions(input: unknown) {
  const { brief: base, variants, ...campaign } = parse(family, input);
  requireThat(new Set(variants.map(v => v.id)).size === variants.length, "Use a unique ID for each video variant");
  const master = makeVideo(base);
  const cuts = variants.map(({ id, channel, hook, ...changes }) => {
    const project = editVideo({ project: master, changes: { ...changes, title: hook } });
    const { scene, input: resolved } = readVideo(project);
    checkOverlays(scene);
    const projectFingerprint = fingerprint(project);
    const vtt = webVtt(resolved.captions);
    const entry = {
      id, channel, hook, cta: resolved.cta, aspect: resolved.aspect, duration: scene.duration, fps: scene.fps,
      width: scene.width, height: scene.height, projectFingerprint, asset: "video-" + projectFingerprint,
      projectFile: id + ".ecproj", ...(vtt && { vttFile: id + ".vtt" }),
    };
    return { entry, project, vtt };
  });
  return {
    versions: cuts.map(({ entry, project, vtt }) => ({ ...entry, project, vtt })),
    manifest: { ...campaign, versions: cuts.map(cut => cut.entry) },
  };
}
