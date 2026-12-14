// spec/engine/index.md, "Story: Test the marketing plan without provider credits"
// spec/engine/index.md, "Story: Produce and track marketing videos"
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import type { ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { makeVideo, renderVideo } from "./effectcraft.ts";
import { requireThat } from "./ledger.ts";

const execute = promisify(execFile);
const digest = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
export type Attachment = {
  hash: string; type: "video/mp4" | "image/jpeg"; bytes: number; name: string; poster: string;
};
export function mediaType(channel: string, kind: string) {
  if (kind === "reel" || kind === "clip" || (kind === "post" && ["youtube", "tiktok"].includes(channel))) return "video/mp4";
  if (kind === "post" && ["instagram", "pinterest"].includes(channel)) return "image/jpeg";
}

async function render() {
  const dir = await mkdtemp(join(tmpdir(), "autogtm-creative-"));
  try {
    const path = join(dir, "market.mp4");
    const brief: unknown = JSON.parse(await readFile(new URL("../../../examples/video/launch.json", import.meta.url), "utf8"));
    const video = await renderVideo(makeVideo(brief), path);
    const { stdout } = await execute("ffmpeg", ["-nostdin", "-loglevel", "error", "-protocol_whitelist", "file",
      "-ss", "1.5", "-i", path, "-frames:v", "1", "-threads", "1", "-f", "image2pipe", "-vcodec", "mjpeg", "pipe:1"],
    { encoding: "buffer", timeout: 15000, maxBuffer: 4 * 1024 * 1024 });
    const bytes = await readFile(path);
    requireThat(video.sha256 === digest(bytes) && bytes.length > 32 && bytes.length <= 16 * 1024 * 1024 &&
      stdout.length > 100 && stdout.readUInt16BE() === 0xffd8 && stdout.readUInt16BE(stdout.length - 2) === 0xffd9,
    "Invalid lab creative");
    const poster = digest(stdout);
    const photo: Attachment = { hash: poster, type: "image/jpeg", bytes: stdout.length, name: "Field Notes cover", poster };
    const clip: Attachment = { hash: video.sha256, type: "video/mp4", bytes: bytes.length,
      name: `Field Notes · ${video.width} × ${video.height} · ${video.duration} s`, poster };
    return [{ file: photo, data: stdout }, { file: clip, data: bytes }];
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export function labMedia() {
  let cache: ReturnType<typeof render> | undefined;
  async function attachment(channel: string, kind: string) {
    const type = mediaType(channel, kind);
    if (!type) return;
    cache ??= render();
    const asset = (await cache).find(row => row.file.type === type);
    requireThat(asset, "No matching test asset");
    return asset.file;
  }
  async function bytes(file: Attachment) {
    const asset = (await cache)?.find(row => row.file.hash === file.hash);
    requireThat(asset && asset.file.type === file.type && asset.data.length === file.bytes &&
      digest(asset.data) === file.hash, "Reviewed asset changed");
    return asset.data;
  }
  async function serve(res: ServerResponse, hash: string, range?: string) {
    const asset = (await cache)?.find(row => row.file.hash === hash);
    requireThat(asset, "Unknown attachment");
    const { file, data } = asset;
    const headers = {
      "content-type": file.type, "cache-control": "private, no-store", "x-content-type-options": "nosniff",
      "accept-ranges": "bytes", "cross-origin-resource-policy": "same-origin",
    };
    if (!range) {
      res.writeHead(200, { ...headers, "content-length": file.bytes });
      res.end(data);
      return;
    }
    const slice = /^bytes=(\d{1,9})-(\d{0,9})$/.exec(range);
    const start = Number(slice?.[1]);
    const end = Math.min(file.bytes - 1, Number(slice?.[2] || file.bytes - 1));
    if (!slice || start > end) {
      res.writeHead(416, { ...headers, "content-range": "bytes */" + file.bytes });
      res.end();
      return;
    }
    res.writeHead(206, { ...headers, "content-range": `bytes ${start}-${end}/${file.bytes}`, "content-length": end - start + 1 });
    res.end(data.subarray(start, end + 1));
  }
  return { attachment, bytes, serve };
}
