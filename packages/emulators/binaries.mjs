import { chmodSync, copyFileSync, realpathSync, symlinkSync } from "node:fs";
import { join } from "node:path";

export function fixtureAgents(home) {
  const binaries = ["codex", "claude"];
  symlinkSync(process.execPath, join(home, "node"));
  for (const name of binaries) {
    const command = join(home, name);
    copyFileSync(new URL("./.shared/emulators/gtm/fixtures/agent-fixture.mjs", import.meta.url), command);
    chmodSync(command, 0o700);
  }
  return { binaries, env: { PATH: home, HOME: home, TMPDIR: realpathSync(home), AUTOGTM_CODEX: join(home, "codex") } };
}
