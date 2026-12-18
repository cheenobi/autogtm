import "./shared.mjs";

const name = process.argv[2];
const port = Number(process.env.PORT);
const managed = process.send && process.env.PORT === "0";
if (!managed && (!Number.isSafeInteger(port) || port < 1024 || port > 65535)) throw new Error("Expected a local port between 1024 and 65535");

async function launch() {
  await import("vibelang/register");
  if (name === "lab") {
    const { startLab } = await import("../engine/src/lab.vibe");
    return startLab(port);
  }
  if (name === "social") {
    const { startSocialEmulator } = await import("../engine/src/social-emulator.vibe");
    return startSocialEmulator(port);
  }
  const { startGtmService } = await import("./.shared/emulators/gtm/service.vibe");
  return startGtmService(name, port);
}

const server = await launch();
const bound = Number(new URL(server.origin).port);
if (server.origin !== "http://127.0.0.1:" + bound || bound < 1024 || (!managed && bound !== port)) {
  await server.close();
  throw new Error("Emulator bound to an unexpected address");
}
const stop = () => { void server.close(); };
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
if (managed) {
  process.once("disconnect", stop);
  process.send(bound);
}
