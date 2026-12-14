import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

export default function prepareAssets() {
  if (process.env.TURBO_HASH && existsSync(path.resolve(import.meta.dirname, "../dist/index.html"))) return;
  const windows = process.platform === "win32";
  execFileSync(windows ? "pnpm.cmd" : "pnpm", ["--filter", "{.}...", "run", "build"], {
    cwd: path.resolve(import.meta.dirname, ".."),
    stdio: "inherit",
    shell: windows,
    env: { ...process.env, NODE_ENV: "production" },
  });
}
