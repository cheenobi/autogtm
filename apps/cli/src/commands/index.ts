import { defineLazyCommand, type RegisteredCommand } from "../runner.ts";
import { statusCommand } from "./status.ts";

const deployCommand = defineLazyCommand({
  name: "deploy",
  summary: "Plan, deploy, verify or destroy on Cloudflare",
  usage: "pnpm cli deploy [--stage <name>] [--dry-run] [--verify] [--destroy] [--url <url>] [--json]",
  flags: {
    stage: { kind: "string", short: "s", description: "Stage (default dev_<user>_<worktree>)" },
    "dry-run": { kind: "boolean", description: "Plan only, change nothing" },
    verify: { kind: "boolean", description: "Probe the deployed URL, or --url alone" },
    destroy: { kind: "boolean", description: "Destroy the stage" },
    url: { kind: "string", description: "URL to verify" },
  },
  load: async () => (await import("./deploy.ts")).runDeploy,
});

const deviceCommand = defineLazyCommand({
  name: "device",
  summary: "Serve the app to a phone on this network, with a QR code",
  usage: "pnpm cli device [--app <path>] [--port <number>] [--host <address>] [--ios] [--android] [--capacitor] [--target <device>] [--https] [--json]",
  flags: {
    app: { kind: "string", short: "a", description: "App package (default apps/app)" },
    port: { kind: "string", short: "p", description: "Port (default Vite's, or the next free one)" },
    host: { kind: "string", description: "IPv4 address (default every network address)" },
    ios: { kind: "boolean", description: "Open in an iOS Simulator" },
    android: { kind: "boolean", description: "Open in an Android emulator or USB phone" },
    capacitor: { kind: "boolean", description: "Open in the Capacitor shell (with --ios or --android)" },
    target: { kind: "string", description: "Simulator or AVD name, UDID or adb serial" },
    https: { kind: "boolean", description: "Serve HTTPS with a self-signed certificate" },
  },
  load: async () => (await import("./device.ts")).runDevice,
});

const emulateCommand = defineLazyCommand({
  name: "emulate",
  summary: "Audit services, check emulators, capture real APIs or verify parity",
  usage: "pnpm cli emulate <audit|status|capture|verify|start|stop|ps> [options] [--json]",
  flags: {
    manifest: { kind: "string", description: "Manifest (default packages/emulators/manifest.json)" },
    "strict-verified": { kind: "boolean", description: "Fail on an unverified or stale emulator" },
    service: { kind: "string", description: "Service (capture, verify)" },
    url: { kind: "string", description: "Live API URL (capture)" },
    method: { kind: "string", description: "HTTP method (capture, verify)" },
    header: { kind: "string", multiple: true, description: "Key: Value header (capture, verify)" },
    body: { kind: "string", description: "JSON or text body (capture, verify)" },
    out: { kind: "string", description: "Redacted capture file (capture)" },
    capture: { kind: "string", description: "Redacted capture file (verify)" },
    "emulator-url": { kind: "string", description: "Local emulator URL (verify)" },
    path: { kind: "string", description: "Emulator request path (verify)" },
    "allow-extra-keys": { kind: "boolean", description: "Allow extra response keys (verify)" },
    "ignore-key": { kind: "string", multiple: true, description: "Response key to skip when diffing" },
    timeout: { kind: "string", description: "Startup timeout in ms (start)" },
  },
  load: async () => (await import("./emulate.ts")).runEmulate,
});

const qaCommand = defineLazyCommand({
  name: "qa",
  summary: "Plan, run, record or inspect story QA",
  usage: "pnpm cli qa <plan|run|record|status|trace|clean> [options] [--json]",
  flags: {
    changed: { kind: "boolean", description: "Only stories touched by local or branch changes" },
    base: { kind: "string", description: "Base git ref for --changed" },
    story: { kind: "string", description: "Story id, slug or title" },
    all: { kind: "boolean", description: "Every story" },
    "no-cache": { kind: "boolean", description: "Ignore cached receipts" },
    summary: { kind: "boolean", description: "Totals only (plan, run, status)" },
    status: { kind: "string", description: "pass or fail (record)" },
    evidence: { kind: "string", description: "Evidence bundle (record)" },
    note: { kind: "string", description: "Short note (record)" },
    branch: { kind: "string", description: "Receipt branch" },
  },
  load: async () => (await import("./qa.ts")).runQa,
});

export const commands: readonly RegisteredCommand[] = [
  statusCommand,
  deployCommand,
  deviceCommand,
  emulateCommand,
  qaCommand,
];
