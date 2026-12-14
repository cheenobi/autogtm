// spec/engine/index.md, "Story: Rehearse channel actions in the browser"
import { chromium, type Browser } from "playwright";
import type { Creative } from "./browser-surfaces.ts";

const fps = 18;
const duration = 6;
const width = 720;
const height = 1280;

function integer(value: number, bytes = Math.max(1, Math.ceil(Math.log2(value + 1) / 8))): Buffer {
  const result = Buffer.alloc(bytes);
  result.writeUIntBE(value, 0, bytes);
  return result;
}

function element(id: number, ...values: (string | number | Buffer)[]): Buffer {
  const payload = Buffer.concat(values.map(value => typeof value === "number" ? integer(value) : Buffer.from(value)));
  const size = Math.max(1, Math.ceil(Math.log2(payload.length + 2) / 7));
  return Buffer.concat([integer(id), integer(payload.length + 2 ** (7 * size), size), payload]);
}

function webm(frames: string[]): Buffer {
  const header = element(0x1a45dfa3,
    element(0x4286, 1), element(0x42f7, 1), element(0x42f2, 4), element(0x42f3, 8),
    element(0x4282, "webm"), element(0x4287, 2), element(0x4285, 2));
  const length = Buffer.alloc(8);
  length.writeDoubleBE(frames.length * 1000 / fps);
  const info = element(0x1549a966, element(0x2ad7b1, 1000000), element(0x4d80, "AutoGTM"), element(0x5741, "AutoGTM"), element(0x4489, length));
  const tracks = element(0x1654ae6b, element(0xae,
    element(0xd7, 1), element(0x73c5, 1), element(0x83, 1), element(0x86, "V_VP8"),
    element(0x23e383, Math.round(1e9 / fps)), element(0xe0, element(0xb0, width), element(0xba, height))));
  const blocks = frames.map((data, index) => {
    const frame = Buffer.from(data, "base64");
    let offset = 12;
    while (offset + 8 < frame.length && frame.toString("ascii", offset, offset + 4) !== "VP8 ") {
      const skip = frame.readUInt32LE(offset + 4);
      offset += 8 + skip + (skip % 2);
    }
    if (offset + 14 > frame.length || frame.readUIntLE(offset + 11, 3) !== 0x2a019d) throw new Error("Chromium did not encode a VP8 frame");
    const size = frame.readUInt32LE(offset + 4);
    const start = offset + 8;
    return element(0xa3, 0x81, integer(Math.round(index * 1000 / fps), 2), 0x80, frame.subarray(start, start + size));
  });
  return Buffer.concat([header, element(0x18538067, info, tracks, element(0x1f43b675, element(0xe7, 0), ...blocks))]);
}

type CreativeInput = { width: number; height: number; body: string; count: number };

function paint(input: CreativeInput) {
  const canvas = document.createElement("canvas");
  const { width: w, height: h, count } = input;
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("Unable to initialize preview canvas");
  const pieces = input.body.split(/\n+|(?<=[.!?])\s+/).map(line => line.trim()).filter(Boolean);
  const title = pieces[0];
  const detail = pieces.slice(1).join(" ");
  const margin = w * 0.08;
  const maxWidth = w - 2 * margin;
  const portrait = count > 1;
  const top = h * (portrait ? 0.48 : 0.41);
  const fit = (text: string, weight: number, start: number, cap: number) => {
    const chars = Array.from(text);
    for (let size = start; size >= 12; size -= 2) {
      ctx.font = `${weight} ${size}px Arial, sans-serif`;
      const lines: string[] = [];
      let current = "";
      for (const char of chars) {
        if (ctx.measureText(current + char).width > maxWidth) {
          const space = current.lastIndexOf(" ");
          lines.push(space > 0 ? current.slice(0, space) : current);
          current = space > 0 ? current.slice(space + 1) : "";
        }
        current += char;
      }
      if (current) lines.push(current);
      const lineHeight = size * 1.12;
      if (lines.length * lineHeight <= cap) return { font: ctx.font, lines, lineHeight };
    }
    throw new Error("Creative is too long for a single frame");
  };
  const heading = fit(title, 700, Math.round(w * 0.105), h * (detail ? 0.24 : 0.37));
  const description = fit(detail, 400, Math.round(w * 0.041), h * 0.15);
  const frames: string[] = [];
  for (let frame = 0; frame < count; frame++) {
    const progress = portrait ? frame / count : 0.12;
    const phase = progress * 2 * Math.PI;
    const fill = ctx.createLinearGradient(0, 0, w, h);
    fill.addColorStop(0, "#172644");
    fill.addColorStop(0.65, "#0d1322");
    fill.addColorStop(1, "#151c2b");
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.translate(w * 0.61, top * 0.39);
    ctx.rotate(-0.38 + Math.cos(phase) * 0.13);
    for (let i = 0; i < 27; i++) {
      const factor = i / 26;
      const theta = phase + factor * 2.1;
      ctx.beginPath();
      ctx.ellipse(Math.sin(theta) * 0.085 * w, 0, (0.18 + 0.49 * factor) * w,
        top * (0.09 + 0.21 * factor), Math.sin(theta) * 0.15, 0, Math.PI * 2);
      ctx.strokeStyle = `hsla(${204 - 41 * factor},95%,68%,${0.78 - factor * 0.55})`;
      ctx.lineWidth = w * 0.002;
      ctx.stroke();
    }
    ctx.restore();
    const ballX = (0.62 + 0.26 * Math.sin(phase)) * w;
    const ballY = (0.41 + 0.11 * Math.cos(phase + 0.8)) * top;
    const radius = Math.min(w * 0.145, top * 0.25);
    const light = ctx.createRadialGradient(ballX - radius * 0.4, ballY - radius * 0.5, 0, ballX, ballY, radius);
    light.addColorStop(0, "#fffee0");
    light.addColorStop(0.46, "#c5f978");
    light.addColorStop(0.92, "#52ae98");
    light.addColorStop(1, "#73fda8");
    ctx.fillStyle = light;
    ctx.beginPath();
    ctx.arc(ballX, ballY, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.textBaseline = "top";
    ctx.fillStyle = "#f9fbff";
    ctx.font = heading.font;
    heading.lines.forEach((line, i) => ctx.fillText(line, margin, top + i * heading.lineHeight, maxWidth));
    ctx.font = description.font;
    ctx.fillStyle = "#c1cee6";
    const below = top + heading.lines.length * heading.lineHeight + 0.025 * h;
    description.lines.forEach((line, i) => ctx.fillText(line, margin, below + i * description.lineHeight, maxWidth));
    ctx.fillStyle = "#37465a";
    ctx.fillRect(margin, h * 0.935, maxWidth, 5);
    ctx.fillStyle = "#b8f578";
    ctx.fillRect(margin, h * 0.935, maxWidth * (portrait ? (frame + 1) / count : 0.25), 5);
    frames.push(canvas.toDataURL(portrait ? "image/webp" : "image/png", 0.87).split(",")[1]);
  }
  return frames;
}

export async function drawCreative(browser: Browser, kind: "image" | "video", body: string): Promise<Creative> {
  if (!body.trim() || body.length > 24000 || (kind !== "image" && kind !== "video")) throw new Error("Invalid creative brief");
  const context = await browser.newContext({ serviceWorkers: "block" });
  try {
    await context.route("**/*", route => route.abort("blockedbyclient"));
    const page = await context.newPage();
    const image = kind === "image";
    const frames = await page.evaluate(paint, {
      width: image ? 1200 : width,
      height: image ? 1200 : height,
      count: image ? 1 : duration * fps,
      body: body.length > 600 ? Array.from(body).slice(0, 599).join("") + "…" : body,
    });
    return image ? { mediaType: "image/png", data: frames[0] } : { mediaType: "video/webm", data: webm(frames).toString("base64") };
  } finally {
    await context.close();
  }
}

export async function renderCreative(kind: "image" | "video", body: string): Promise<Creative> {
  const browser = await chromium.launch({ headless: true });
  try { return await drawCreative(browser, kind, body); }
  finally { await browser.close(); }
}
