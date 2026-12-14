const name = process.argv[2];
const port = Number(process.env.PORT);
if (!Number.isSafeInteger(port) || port < 1024 || port > 65535) throw new Error("Expected a local port between 1024 and 65535");

async function launch() {
  if (name === "marketing") {
    const { startBrowserEmulator } = await import("../packages/engine/src/browser-emulator.ts");
    const server = await startBrowserEmulator(port);
    return { origin: server.origin, close: server.stop };
  }
  if (name === "apollo") {
    const { startApolloEmulator } = await import("../packages/engine/src/apollo.ts");
    return startApolloEmulator(port);
  }
  if (name === "social") {
    const { startSocialEmulator } = await import("../packages/engine/src/social-emulator.ts");
    return startSocialEmulator(port);
  }
  if (name === "boards") {
    const { startBoardsEmulator } = await import("../packages/engine/src/boards-emulator.ts");
    return startBoardsEmulator(port);
  }
  if (name === "community") {
    const { startCommunityEmulator } = await import("../packages/engine/src/community-emulator.ts");
    return startCommunityEmulator(port);
  }
  if (name === "mail") {
    const { startMailEmulator, demoSender } = await import("../packages/engine/src/mail-emulator.ts");
    return startMailEmulator(demoSender, port);
  }
  throw new Error("Expected marketing, apollo, social, boards, community or mail");
}

const server = await launch();
if (server.origin !== "http://127.0.0.1:" + port) {
  await server.close();
  throw new Error("Emulator bound to an unexpected address");
}
const stop = () => { void server.close(); };
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
