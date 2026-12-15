import { verifyShared } from "./shared.mjs";

const revision = verifyShared();
const { startLab } = await import("../packages/engine/src/lab.vibe");

const port = process.argv[2] ?? process.env.PORT ?? "47850";
if (process.argv.length > 3 || !/^\d{1,5}$/.test(port) || Number(port) > 65535) {
  throw new Error("Usage: pnpm qa:sites [port]");
}
const lab = await startLab(Number(port));
process.stdout.write("lalalune/vibestack-emulators " + revision + " · " + lab.origin + "/\n");
for (const [key, origin] of Object.entries(lab.endpoints)) {
  process.stdout.write(key.toUpperCase() + "_BASE_URL=" + origin + "\n");
}
const stop = () => { void lab.close(); };
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
