import { execFileSync } from "node:child_process";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const revision = "c87fc83cee2efcd0914910287544f97d6b7e59fb";
const source = "apps/app/test/fixtures/twins";
const repo = process.argv[2];
if (!repo || process.argv.length !== 3) throw new Error("Supply the path to a local Grace checkout");
const read = path => execFileSync("git", ["-C", repo, "show", revision + ":" + path], { encoding: "utf8" });
const temp = await mkdtemp(join(tmpdir(), "autogtm-grace-"));
try {
  const feeds = {};
  await mkdir(join(temp, "src"));
  await writeFile(join(temp, "src/contract.mjs"), 'export const createDefaultCredentials = () => ({displayName:"Fixture owner"});\n');
  for (const site of ["instagram", "facebook", "youtube"]) {
    const module = "sites/" + site + (site === "youtube" ? "/data.mjs" : "/state.mjs");
    await mkdir(join(temp, "sites", site), { recursive: true });
    await writeFile(join(temp, module), read(source + "/" + module));
    const fixture = await import(pathToFileURL(join(temp, module)));
    const posts = site === "youtube" ? fixture.INITIAL_VIDEOS.slice(0, 5) : fixture.createState().getState().posts;
    feeds[site] = posts.map(post => {
      const item = {
        id: post.id, slug: post.shortcode ?? post.id, author: post.authorName ?? post.channel,
        title: post.title ?? post.imageAlt, body: post.body ?? post.caption ?? post.description,
        image: post.imageUrl ?? fixture.makePosterDataUri(post),
        comments: post.comments.map(comment => comment.text).filter(Boolean),
      };
      if (!item.image.startsWith("data:image/svg+xml") || !item.author || !item.title || !item.body) throw new Error("Unexpected fixture");
      return item;
    });
  }
  const output = { source: "gracefultechnology/grace", revision, path: source, feeds };
  await writeFile(new URL("grace.json", import.meta.url), JSON.stringify(output, null, 2) + "\n");
  await writeFile(new URL("LICENSE.grace", import.meta.url), read("LICENSE"));
} finally {
  await rm(temp, { recursive: true, force: true });
}
