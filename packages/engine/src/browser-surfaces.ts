// spec/engine/index.md, "Story: Rehearse a channel in the browser"
import { surfaces, validateAction, type BrowserAction } from "../../../emulators/.shared/emulators/gtm/web/browser-surfaces.ts";

export {
  accountStates, actionDigest, digest, forms, scenarios, story, surfaces, validateAction,
  type AccountState, type BrowserAction, type BrowserOutcome, type BrowserReply, type BrowserScenario, type Creative,
} from "../../../emulators/.shared/emulators/gtm/web/browser-surfaces.ts";

export function handoff(action: BrowserAction): { url: string; instructions: string } {
  const error = validateAction(action);
  const destination = surfaces.get(action.channel);
  if (error || !destination) throw new Error(error ?? "Unknown channel");
  return { url: destination.url, instructions: destination.instructions };
}
