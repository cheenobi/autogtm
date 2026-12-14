// spec/engine/index.md, "Story: Rehearse channel actions in the browser"
import { surfaces, validateAction, type BrowserAction } from "../../../emulators/.shared/gtm/web/browser-surfaces.ts";

export {
  accountStates, actionDigest, digest, forms, scenarios, story, surfaces, validateAction,
  type AccountState, type BrowserAction, type BrowserOutcome, type BrowserReply, type BrowserScenario, type Creative,
} from "../../../emulators/.shared/gtm/web/browser-surfaces.ts";

export function handoff(action: BrowserAction): { url: string; instructions: string } {
  const error = validateAction(action);
  const destination = surfaces.get(action.channel);
  if (error || !destination) throw new Error(error ?? "Unknown channel");
  const instructions = action.channel === "hackernews" || action.channel === "craigslist"
    ? destination.instructions
    : `${destination.instructions} Verify the signed-in account. Stop at any challenge. Record the provider receipt only after you complete the action yourself.`;
  return { url: destination.url, instructions };
}
