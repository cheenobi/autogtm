import { project } from "vibestack/testing/vitest";
import { workspace } from "./workspace.ts";

export default project({ root: import.meta.dirname, plugins: [workspace] });
