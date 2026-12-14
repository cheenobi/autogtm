// spec/engine/index.md, "Story: Rehearse the plan offline"
// spec/engine/index.md, "Story: Produce videos"
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import type { Attachment } from "../../../emulators/.shared/emulators/gtm/web/lab-catalog.ts";
import { labMedia as sharedMedia } from "../../../emulators/.shared/emulators/gtm/web/lab-media.ts";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { makeVideo, renderVideo } from "./effectcraft.ts";
import { requireThat } from "./ledger.ts";

const execute = promisify(execFile);
const digest = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

export const labMedia = () => sharedMedia(render);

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
