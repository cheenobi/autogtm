// spec/engine/index.md, "Story: Rehearse the plan offline"
import { campaignLab } from "../../../emulators/.shared/emulators/gtm/web/lab-server.ts";
import { labAccess, labCharge, labCommit } from "../gen/engine.ts";
import { icon, money, prototype, tokens } from "./html-kit.ts";
import { labStory, ownBindings, sites } from "./lab-catalog.ts";
import { pinAlt } from "./lab-channels.ts";
import { reportPage, reportScript } from "./lab-report.ts";
import { startLabServices } from "./lab-services.ts";

export type { LabDocument } from "../../../emulators/.shared/emulators/gtm/web/lab-server.ts";
export const { startLab, labPrototype } = campaignLab({
  template: prototype("lab").html, tokens, glyph: icon, money, pinAlt, labStory, ownBindings,
  sites, labAccess, labCharge, labCommit, reportPage: () => reportPage(true), reportScript, startLabServices,
});
