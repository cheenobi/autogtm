import { createHash } from "node:crypto";
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { gunzipSync } from "node:zlib";

const root = import.meta.dirname;
const archive = readFileSync(join(root, "gtm.json.gz"));
const lock = JSON.parse(readFileSync(join(root, "gtm.lock.json"), "utf8"));
const digest = data => createHash("sha256").update(data).digest("hex");
if (lock.version !== 1 || lock.repository !== "SlopDotCash/vibestack-emulators" || lock.directory !== "emulators/gtm" ||
    !/^[a-f0-9]{40}$/.test(lock.revision) || !/^[a-f0-9]{40}$/.test(lock.tree) || digest(archive) !== lock.sha256) {
  throw new Error("Unexpected shared emulator archive. Restore both files from the same GTM export.");
}
const files = JSON.parse(gunzipSync(archive, { maxOutputLength: 32 * 1024 * 1024 }));
const paths = Object.keys(files);
if (!paths.includes("service.ts") || paths.length !== Object.keys(lock.files).length) throw new Error("Incomplete GTM export");
const base = join(root, ".shared");
mkdirSync(base, { recursive: true });
if (!lstatSync(base).isDirectory()) throw new Error("Expected a local emulator directory");
const dest = join(base, "gtm");
const temp = mkdtempSync(join(base, "extract-"));
try {
  for (const path of paths) {
    if (!/^(?:service\.ts|(?:api|web|fixtures)\/(?:[\w-]+\/)*[\w.-]+)$/.test(path) ||
        path.includes("..") || path.includes("/.")) throw new Error("Invalid shared emulator path");
    const data = Buffer.from(files[path], "base64");
    if (digest(data) !== lock.files[path]) throw new Error("Invalid shared emulator asset " + path);
    const output = join(temp, path);
    mkdirSync(dirname(output), { recursive: true });
    writeFileSync(output, data, { flag: "wx" });
  }
  if (process.argv.includes("--check")) {
    if (!lstatSync(dest).isDirectory()) throw new Error("Invalid emulator directory");
    const entries = readdirSync(dest, { recursive: true, withFileTypes: true });
    if (entries.some(entry => !(entry.isFile() || entry.isDirectory())) ||
        entries.filter(entry => entry.isFile()).length !== paths.length ||
        paths.some(path => digest(readFileSync(join(dest, path))) !== lock.files[path])) {
      throw new Error("Local emulator drift. Run pnpm qa:sync.");
    }
  } else {
    rmSync(dest, { force: true, recursive: true });
    renameSync(temp, dest);
  }
  process.stdout.write("Shared GTM emulators " + lock.tree + " · " + paths.length + " files\n");
} finally {
  rmSync(temp, { force: true, recursive: true });
}
