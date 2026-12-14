// spec/engine/index.md, "Story: Produce and track marketing videos"
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { link, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, it } from "vitest";
import { mixVideo } from "../src/audio.ts";

const run = promisify(execFile);
const music = { role: "music", demo: "daybreak", rightsConfirmed: true, trimMs: 0, startMs: 0, durationMs: 8000, gainDb: -6 };
const ffmpeg = (...args: string[]) => run("ffmpeg", ["-v", "error", "-nostdin", "-n", ...args]);

async function trailer(dir: string) {
  const video = join(dir, "edit.mp4");
  await ffmpeg("-f", "lavfi", "-i", "color=c=#191334:s=160x90:r=30:d=8", "-c:v", "libx264", "-pix_fmt", "yuv420p",
    "-an", "-metadata", "title=private_source_tag", video);
  return video;
}

async function sound(file: string) {
  const { stdout } = await run("ffmpeg", ["-v", "error", "-i", file, "-map", "0:a:0", "-ac", "1", "-ar", "48000",
    "-t", "2", "-f", "f32le", "pipe:1"], { encoding: "buffer" });
  return (startMs: number, durationMs: number) => {
    let power = 0;
    for (let i = startMs * 48; i < (startMs + durationMs) * 48; i++) power += stdout.readFloatLE(i * 4) ** 2;
    return Math.sqrt(power / (durationMs * 48));
  };
}

async function picture(file: string) {
  const { stdout } = await run("ffmpeg", ["-v", "error", "-i", file, "-map", "0:v:0", "-c:v", "copy",
    "-f", "h264", "pipe:1"], { encoding: "buffer" });
  return createHash("sha256").update(stdout).digest("hex");
}

it("mixes the original demo under a trailer, verifies copied video, strips metadata and refuses accidental replacement", async () => {
  const dir = await mkdtemp("audio-test-");
  try {
    const file = new URL("../../../examples/video/mix.json", import.meta.url);
    const example: unknown = JSON.parse(await readFile(file, "utf8"));
    expect(example).toEqual({ video: ".autogtm/edit.mp4", replaceAudio: false, tracks: [music] });
    const video = await trailer(dir);
    const input = { video, replaceAudio: false, tracks: [music] };
    const output = join(dir, "mix.mp4");
    const result = await mixVideo(input, output);
    const bytes = await readFile(output);
    expect(result).toMatchObject({
      output, mediaType: "video/mp4", sha256: createHash("sha256").update(bytes).digest("hex"), bytes: bytes.length,
      duration: 8, width: 160, height: 90, frames: 240, fps: 30, tracks: 1, audioCodec: "aac", replacedAudio: false,
    });
    expect((await stat(output)).mode & 0o777).toBe(0o600);
    expect(bytes.includes("private_source_tag")).toBe(false);
    expect(await picture(output)).toEqual(await picture(video));
    const { stdout } = await run("ffprobe", ["-v", "error", "-show_entries", "stream=codec_name,channels,sample_rate,duration",
      "-of", "json", output]);
    expect(JSON.parse(stdout)).toMatchObject({ streams: [
      { codec_name: "h264", duration: "8.000000" }, { codec_name: "aac", channels: 2, sample_rate: "48000" },
    ] });
    expect((await sound(output))(100, 1400)).toBeGreaterThan(0.02);
    const second = join(dir, "second.mp4");
    await expect(mixVideo(input, output)).rejects.toThrow(/already exists/);
    await expect(mixVideo({ ...input, video: output }, second)).rejects.toThrow(/replaceAudio/);
    await expect(mixVideo({ ...input, replaceAudio: true }, second)).rejects.toThrow(/replaceAudio/);
    const replaced = await mixVideo({ ...input, video: output, replaceAudio: true, tracks: [{ ...music, gainDb: -18 }] }, second);
    expect(replaced.replacedAudio).toBe(true);
    expect(replaced.sha256).not.toBe(result.sha256);
    expect(await picture(second)).toEqual(await picture(video));
    expect(await readFile(output)).toEqual(bytes);
    expect((await readdir(dir)).sort()).toEqual(["edit.mp4", "mix.mp4", "second.mp4"]);
  } finally { await rm(dir, { recursive: true, force: true }); }
}, 30000);

it("places trimmed mono voice and stereo music, preserves pauses and applies the reviewed decibels", async () => {
  const dir = await mkdtemp("audio-test-");
  try {
    const video = await trailer(dir);
    const voice = join(dir, "voice.wav");
    const bed = join(dir, "bed.wav");
    await ffmpeg("-f", "lavfi", "-i", "sine=frequency=880:sample_rate=44100:duration=0.9",
      "-af", "adelay=100:all=1", "-ac", "1", "-c:a", "pcm_s16le", voice);
    await ffmpeg("-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000:duration=2", "-ac", "2", "-c:a", "pcm_s16le", bed);
    const take = { role: "voice", path: voice, trimMs: 100, startMs: 100, durationMs: 400, gainDb: 0, rightsConfirmed: true };
    const tracks = [take, { ...take, startMs: 600, gainDb: -12 },
      { ...take, role: "music", path: bed, trimMs: 500, startMs: 1100, gainDb: -12 }];
    const mix = await mixVideo({ video, tracks, replaceAudio: false }, join(dir, "voiced.mp4"));
    const level = await sound(mix.output);
    expect(mix.tracks).toBe(3);
    expect(level(10, 50)).toBeLessThan(0.001);
    expect(level(140, 40)).toBeGreaterThan(0.05);
    expect(level(200, 200)).toBeGreaterThan(0.05);
    expect(level(700, 200) / level(200, 200)).toBeCloseTo(10 ** (-12 / 20), 1);
    expect(level(1200, 200)).toBeGreaterThan(0.01);
    expect(level(1600, 200)).toBeLessThan(0.001);
    const blocked = join(dir, "blocked.mp4");
    for (const change of [{ trimMs: 601 }, { startMs: 7601 }]) {
      await expect(mixVideo({ video, replaceAudio: false, tracks: [{ ...take, ...change }] }, blocked)).rejects.toThrow(/exceed/);
    }
    const extra = join(dir, "extra.mp4");
    await ffmpeg("-i", mix.output, "-map", "0:v:0", "-map", "0:a:0", "-map", "0:a:0", "-c", "copy", extra);
    await expect(mixVideo({ video: extra, replaceAudio: true, tracks }, blocked)).rejects.toThrow();
    expect(await readdir(dir)).not.toContain("blocked.mp4");
  } finally { await rm(dir, { recursive: true, force: true }); }
}, 30000);

it("refuses unsafe sources, missing rights, arbitrary filters and unbounded plans without exposing their values", async () => {
  const input = { video: "source.mp4", replaceAudio: false, tracks: [music] };
  for (const invalid of [
    { video: "../outside.mp4" }, { video: "file:///input.mp4" }, { video: "/tmp/input.mp4" }, { replaceAudio: undefined },
    { tracks: [] }, { tracks: Array.from({ length: 9 }, () => music) }, { filter: "sensitive" },
    ...[
      { gainDb: -49 }, { gainDb: 7 }, { gainDb: Number.NaN }, { gainDb: "sensitive" }, { role: "voice" },
      { role: "unknown" }, { demo: "other" }, { rightsConfirmed: false }, { rightsConfirmed: undefined },
      { trimMs: -1 }, { trimMs: 120001 }, { startMs: 0.2 }, { startMs: 60001 }, { durationMs: 0 },
      { durationMs: 60001 }, { path: "extra.wav" }, { filter: "sensitive" },
    ].map(change => ({ tracks: [{ ...music, ...change }] })),
    ...["https://outside.invalid/file.wav", "pipe:0", "/tmp/raw.wav", ".env", "../outside.wav", "inside/../audio.wav",
      "audio.wav?sensitive", "-bad.wav", ".hidden/audio.wav", "input.wav;bad", "bed.mp3"].map(path => ({
      tracks: [{ role: "music", path, trimMs: 0, startMs: 0, durationMs: 1000, gainDb: 0, rightsConfirmed: true }],
    })),
  ]) {
    await expect(mixVideo({ ...input, ...invalid }, "out.mp4")).rejects.toThrow(
      /^Expected a local MP4, explicit replaceAudio and 1–8 rights-confirmed WAV or demo tracks with bounded timing and gain$/);
  }
  for (const output of ["../bad.mp4", "pipe:1", "https://invalid/out.mp4", "clip.webm", "-a.mp4", "out;x.mp4"]) {
    await expect(mixVideo(input, output)).rejects.toThrow(/output path/);
  }
  const dir = await mkdtemp("audio-test-");
  try {
    const video = await trailer(dir);
    const output = join(dir, "out.mp4");
    const alias = join(dir, "alias.mp4");
    await symlink("edit.mp4", alias);
    await expect(mixVideo({ ...input, video: alias }, output)).rejects.toThrow(/symlinks/);
    const wav = join(dir, "take.wav");
    await writeFile(wav, "#EXTM3U\nhttps://example.invalid/other");
    const take = { role: "voice", path: wav, rightsConfirmed: true, trimMs: 0, startMs: 0, durationMs: 400, gainDb: -1 };
    await expect(mixVideo({ video, tracks: [take], replaceAudio: false }, output)).rejects.toThrow(/PCM WAV/);
    const large = join(dir, "high-resolution.wav");
    await ffmpeg("-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000:duration=1", "-c:a", "pcm_s24le", large);
    await expect(mixVideo({ video, tracks: [{ ...take, path: large }], replaceAudio: false }, output)).rejects.toThrow(/PCM WAV/);
    await link(wav, join(dir, "also.wav"));
    await expect(mixVideo({ video, tracks: [take], replaceAudio: false }, output)).rejects.toThrow(/local file/);
    expect((await readdir(dir)).sort()).toEqual(["alias.mp4", "also.wav", "edit.mp4", "high-resolution.wav", "take.wav"]);
  } finally { await rm(dir, { recursive: true, force: true }); }
}, 30000);
