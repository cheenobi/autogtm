import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { once } from "node:events";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir, userInfo } from "node:os";
import { delimiter, dirname, join, relative, resolve, sep } from "node:path";

type Manifest = {
  commit: string;
  gitBlobs: Record<string, string>;
  adapted: Record<string, { sha256: string }>;
  thirdParty: Record<string, { sha256: string }>;
};

const root = resolve(import.meta.dirname, "../vendor/thenetwork");
const node = process.execPath;
const [action, ...args] = process.argv.slice(2);
const usage = `Usage: pnpm network <command>
  verify      Check the imported sources against the pinned manifest
  setup       Install the frozen compatibility workspace and build the theme
  browsers    Install Chromium and prime the optional Browser Use driver with uvx
  audit       Audit the original service integrations against the emulator manifest [--json]
  parity      Run the HTTP twin suites and replay saved provider shapes locally
  typecheck   Check the original shell, tests and web app
  model       Run the campaign model, its safety check and reachability witnesses
  sim         Run one simulation [--quick] [--json] [--days N] [--seed N] [--city nyc,sf]
  gates       Run the multi-seed simulation and determinism checks [--quick] [--json]
  test        Run the original Vitest, browser and HTTP suites [test file ...]
  serve       Run the emulated in-memory console on loopback [--port N]
  cli         Run an offline command, e.g. cli doctor --json
`;

function verify() {
  const source: Manifest = JSON.parse(readFileSync(join(root, "SOURCE.json"), "utf8"));
  const files = [...Object.keys(source.gitBlobs), ...Object.keys(source.thirdParty)];
  for (const file of files) {
    const full = join(root, file);
    if (!realpathSync(full).startsWith(realpathSync(root) + sep)) throw new Error("Invalid source path " + file);
    const bytes = readFileSync(full);
    const digest = source.adapted[file]?.sha256 ?? source.thirdParty[file]?.sha256;
    const actual = digest
      ? createHash("sha256").update(bytes).digest("hex")
      : createHash("sha1").update("blob " + bytes.length + "\0").update(bytes).digest("hex");
    if (actual !== (digest ?? source.gitBlobs[file])) throw new Error("Source differs from manifest: " + file);
  }
  return { commit: source.commit, files: files.length, marketing: files.filter(f => f.startsWith("apps/marketing/")).length };
}

const env: NodeJS.ProcessEnv = {};
for (const key of ["PATH", "HOME", "USER", "LOGNAME", "TMPDIR", "TEMP", "TMP", "LANG", "LC_ALL", "CI", "PLAYWRIGHT_BROWSERS_PATH", "PG_BIN_DIR"]) {
  if (process.env[key]) env[key] = process.env[key];
}

async function run(executable: string, argv: string[], extra: NodeJS.ProcessEnv = {}) {
  const child = spawn(executable, argv, { cwd: root, stdio: "inherit", env: { ...env, ...extra } });
  const interrupt = () => child.kill("SIGINT");
  const terminate = () => child.kill("SIGTERM");
  process.once("SIGINT", interrupt);
  process.once("SIGTERM", terminate);
  try {
    const [code, signal] = await once(child, "exit");
    if (code !== 0) throw new Error(executable + " stopped with " + (signal || code));
  } finally {
    process.off("SIGINT", interrupt);
    process.off("SIGTERM", terminate);
  }
}

function link(destination: string, source: string) {
  const file = join(root, destination);
  const target = join(root, source);
  if (!existsSync(file)) {
    mkdirSync(dirname(file), { recursive: true });
    symlinkSync(relative(dirname(file), target), file, "dir");
  }
  if (realpathSync(file) !== realpathSync(target)) throw new Error("Unexpected dependency link " + file);
}

async function availablePort() {
  const server = createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  server.close();
  await once(server, "close");
  if (!address || typeof address === "string") throw new Error("Unable to choose a loopback port.");
  return address.port;
}

async function test() {
  if (args.some(file => !/^(?:apps\/marketing\/test|tests\/(?:qa|e2e))\/[\w.-]+\.test\.ts$/.test(file))) {
    throw new Error("Expected test file paths relative to vendor/thenetwork.");
  }
  const binary = [
    env.PG_BIN_DIR,
    ...["16", "17", "18"].flatMap(v => ["/opt/homebrew/opt/postgresql@" + v + "/bin", "/usr/lib/postgresql/" + v + "/bin"]),
    ...(env.PATH ?? "").split(delimiter),
  ].find(dir => dir && existsSync(join(dir, "pg_ctl")) && existsSync(join(dir, "initdb")));
  if (!binary) throw new Error("Set PG_BIN_DIR to the bin directory of PostgreSQL 16 or later.");
  const username = userInfo().username;
  const port = await availablePort();
  const scratch = mkdtempSync(join(tmpdir(), "autogtm-network-"));
  const data = join(scratch, "pg");
  const password = join(scratch, "password");
  const pg = {
    USER: username,
    PG_BIN_DIR: binary,
    PATH: [binary, env.PATH].join(delimiter),
    PGPASSWORD: randomBytes(32).toString("hex"),
    OBSERVATORY_PG_DIR: data,
    OBSERVATORY_PG_PORT: String(port),
    NETWORK_DATABASE_URL: "postgres://" + encodeURIComponent(username) + "@127.0.0.1:" + port + "/network",
    LIVE_TEST_EXISTING_POSTGRES_ONLY: "1",
    REQUIRE_PG: "1",
    LC_ALL: "C",
  };
  try {
    writeFileSync(password, pg.PGPASSWORD + "\n", { mode: 0o600 });
    await run(join(binary, "initdb"), ["-D", data, "-U", username, "-A", "scram-sha-256", "--pwfile", password, "-E", "UTF8", "--no-locale"], pg);
    rmSync(password);
    appendFileSync(join(data, "postgresql.conf"), "\nport = " + port + "\nlisten_addresses = '127.0.0.1,::1'\nunix_socket_directories = ''\n");
    await run(join(binary, "pg_ctl"), ["-D", data, "-l", join(scratch, "postgres.log"), "-w", "start"], pg);
    await run(join(binary, "createdb"), ["-h", "127.0.0.1", "-p", String(port), "-U", username, "network"], pg);
    await run(node, ["--import", "tsx", "packages/db/dev-pg.ts", "up"], pg);
    await run(node, ["node_modules/vitest/vitest.mjs", "run", ...args], pg);
  } finally {
    if (existsSync(join(data, "postmaster.pid"))) {
      await run(join(binary, "pg_ctl"), ["-D", data, "-m", "fast", "-w", "stop"], pg);
    }
    rmSync(scratch, { recursive: true, force: true });
  }
}

async function main() {
  if (!action || ["help", "-h", "--help"].includes(action)) return process.stdout.write(usage);
  const verified = verify();
  if (action === "verify") return process.stdout.write(JSON.stringify(verified) + "\n");
  if (action === "setup") {
    await run("pnpm", ["install", "--frozen-lockfile", "--ignore-scripts", "--prefer-offline"]);
    link("tools/vibestack/node_modules", "node_modules");
    link("packages/ui/node_modules/playwright", "node_modules/playwright");
    return run(node, ["packages/design-system/build.ts", "build"]);
  }
  if (!existsSync(join(root, "packages/design-system/generated/theme.css"))) throw new Error("Run pnpm network setup first.");
  switch (action) {
    case "browsers":
      await run(node, ["node_modules/playwright/cli.js", "install", "chromium"]);
      return run("uvx", ["--no-build", "--from", "browser-use==1.0.9", "python", "-c", "import browser_harness"]);
    case "typecheck":
      return run(node, ["node_modules/typescript/bin/tsc", "--noEmit", "-p", "apps/marketing/tsconfig.json"]);
    case "audit":
      if (args.some(arg => arg !== "--json")) throw new Error(usage);
      return run(node, ["--import", "tsx", "scripts/vibestack-emulate.ts", "audit", ...args]);
    case "parity":
      return run(node, ["node_modules/vitest/vitest.mjs", "run", "packages/mock-services/test"], { NETWORK_PARITY_ONLY: "1" });
    case "model":
      return run(node, ["scripts/quint-check.ts", "marketing_campaign", "--jobs", "2"]);
    case "gates":
      if (args.some(arg => !["--quick", "--json"].includes(arg))) throw new Error(usage);
      return run(node, ["--import", "tsx", "gates.ts", ...args]);
    case "test":
      return test();
    case "serve": {
      const port = args.length ? Number(args[1]) : 4949;
      if ((args.length && (args[0] !== "--port" || args.length !== 2)) || !Number.isInteger(port) || port < 0 || port > 65535) throw new Error(usage);
      return run(node, ["--import", "tsx", "apps/marketing/src/server.ts"], {
        MARKETING_EMULATE: "1", MARKETING_ENV: "development", MARKETING_HOST: "127.0.0.1", MARKETING_PORT: String(port),
      });
    }
    case "sim":
    case "cli": {
      const request = action === "sim" ? ["sim", ...args] : args;
      if (!["sim", "cities", "desire-lanes", "doctor", "bandit", "video-lint", "vip-invite", "playbook-lint"].includes(request[0])) throw new Error(usage);
      return run(node, ["--import", "tsx", "apps/marketing/src/cli.ts", ...request]);
    }
    default:
      throw new Error(usage);
  }
}

main().catch(error => {
  process.stderr.write(String(error) + "\n");
  process.exitCode = 1;
});
