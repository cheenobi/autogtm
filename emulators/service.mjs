import "./shared.mjs";

const name = process.argv[2];
const port = Number(process.env.PORT);
if (!Number.isSafeInteger(port) || port < 1024 || port > 65535) throw new Error("Expected a local port between 1024 and 65535");

async function launch() {
  if (name === "lab" || name === "social") await import("vibelang/register");
  if (name === "lab") {
    const { startLab } = await import("../packages/engine/src/lab.vibe");
    return startLab(port);
  }
  if (name === "social") {
    const { startSocialEmulator } = await import("../packages/engine/src/social-emulator.vibe");
    return startSocialEmulator(port);
  }
  const { startGtmService } = await import("./.shared/emulators/gtm/service.ts");
  return startGtmService(name, port);
}

const server = await launch();
if (server.origin !== "http://127.0.0.1:" + port) {
  await server.close();
  throw new Error("Emulator bound to an unexpected address");
}
const stop = () => { void server.close(); };
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
