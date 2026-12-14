import { startLab } from "../packages/engine/src/lab.ts";

if (process.argv.length !== 2) throw new Error("Usage: pnpm qa:sites");
const lab = await startLab(Number(process.env.PORT ?? "47850"));
process.stdout.write("AutoGTM synthetic sites · " + lab.origin + "/\n");
for (const [key, origin] of Object.entries(lab.endpoints)) {
  process.stdout.write(key.toUpperCase() + "_BASE_URL=" + origin + "\n");
}
const stop = () => { void lab.close(); };
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
