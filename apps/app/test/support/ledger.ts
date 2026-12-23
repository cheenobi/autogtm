// spec/app/index.md, "Story: Approve messages and answer replies"
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { defaultEngineMainPath } from "../../server/console-bridge.ts";

export function seedLedger(dbPath: string, cacheDir: string, script: string, ...args: string[]): void {
  const registerUrl = pathToFileURL(createRequire(import.meta.url).resolve("vibelang/register")).href;
  const engineUrl = pathToFileURL(join(dirname(defaultEngineMainPath()), "engine.vibe")).href;
  const source = `
    const engine = ${JSON.stringify(engineUrl)};
    const { Workspace } = await import(engine);
    ${script}
  `;
  execFileSync(process.execPath, ["--import", registerUrl, "--input-type=module", "-e", source, dbPath, ...args], {
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
    env: { ...process.env, NODE_COMPILE_CACHE: cacheDir },
  });
}
