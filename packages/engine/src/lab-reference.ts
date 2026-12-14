// spec/engine/index.md, "Story: Rehearse the plan offline"
import { readFileSync } from "node:fs";
import { referenceCapture } from "../../../emulators/.shared/gtm/web/lab-reference.ts";

const root = new URL("../../../resources/lab/", import.meta.url);
export const { referencePage, sourceDetails } =
  referenceCapture(JSON.parse(readFileSync(new URL("reference-pages.json", root), "utf8")), new URL("reference-scenes/", root));
