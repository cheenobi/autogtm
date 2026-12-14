import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export function prepareWebsites(root, home, required) {
  const bundle = join(root, ".cache/qa-twins/vibestack-websites.tar.gz");
  if (!required && !existsSync(bundle)) return {};
  if (!existsSync(bundle) || !existsSync(bundle + ".sha256")) {
    throw new Error("Copy vibestack-websites.tar.gz and its .sha256 from a trusted vibestack-emulators build into .cache/qa-twins/. See README.");
  }
  const bytes = readFileSync(bundle);
  const digest = createHash("sha256").update(bytes).digest("hex");
  if (readFileSync(bundle + ".sha256", "utf8").trim() !== digest + "  vibestack-websites.tar.gz") {
    throw new Error("Website bundle checksum mismatch");
  }
  const checkout = join(home, "websites");
  mkdirSync(checkout);
  execFileSync("tar", ["-xzf", "-", "-C", checkout], { input: bytes, env: { PATH: "/usr/bin:/bin" } });
  for (const path of ["src/server.ts", "qa/agent.mjs", "emulators/manifest.json"]) {
    if (!existsSync(join(checkout, path))) throw new Error("Missing website bundle file " + path);
  }
  process.stderr.write("Local website QA · " + digest + "\n");
  return { VIBESTACK_EMULATORS_DIR: checkout };
}
