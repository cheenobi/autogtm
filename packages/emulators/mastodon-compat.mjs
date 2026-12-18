// spec/engine/index.md, "Story: Publish social posts"
// spec/engine/index.md, "A publication recovers only on an exact provider readback"
import { checkSocialCompatibility } from "./public-status.mjs";

await checkSocialCompatibility("mastodon");
