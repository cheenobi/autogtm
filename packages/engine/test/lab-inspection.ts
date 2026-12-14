// spec/engine/index.md, "Story: Test the marketing plan without provider credits"
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { gzipSync } from "node:zlib";
import { Schema as S } from "effect";
import { chromium } from "playwright";
import { reportPage } from "../src/lab-report.ts";

const execute = promisify(execFile);
const root = new URL("../../../", import.meta.url);
const file = (name: string) => fileURLToPath(new URL(name, root));
const decode = S.decodeUnknownSync(S.JsonObject);

async function run(script: string, args: string[] = []) {
  const PLAYWRIGHT_BROWSERS_PATH = chromium.executablePath().split(/[/\\]chromium-\d+[/\\]/)[0];
  const { stdout } = await execute(process.execPath, [file("emulators/" + script + ".mjs"), ...args], {
    env: { PLAYWRIGHT_BROWSERS_PATH }, maxBuffer: 4_000_000, encoding: "utf8",
  });
  const result = decode(JSON.parse(stdout));
  if (result.synthetic !== true) throw new Error("Only synthetic results may enter the offline package");
  return result;
}

export async function inspection(pages: string) {
  const api = await run("traffic", ["--examples"]);
  const agents = await run("workers");
  const delivery = await run("scenario", [file("examples/launch/qa.json")]);
  const measurement = await run("scenario", [file("examples/launch/qa-measurement.json")]);
  const data = { plan: reportPage(), pages, api, agents, delivery, measurement };
  const payload = gzipSync(JSON.stringify(data)).toString("base64");
  const template = readFileSync(new URL("prototype/inspection.html", root), "utf8");
  return template.replace('id="payload"></script>', 'id="payload">' + payload + "</script>");
}
