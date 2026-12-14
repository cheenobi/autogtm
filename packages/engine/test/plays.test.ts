// spec/engine/index.md, "Story: Plan a launch from product evidence"
import { readFileSync } from "node:fs";
import { Schema as S } from "effect";
import { assert, expect, test } from "vitest";
import { playsFor } from "../src/plays.ts";
import { parseTaskReport } from "../src/strategy.ts";

const journeys = [
  { motion: "product", first: "first-run-log", next: "release-calendar", metric: "activation", stop: "voting" },
  { motion: "job", first: "verified-openings", next: "application-packet", metric: "claims", stop: "submission" },
  { motion: "recruit", first: "search-mandate", next: "interview-handoff", metric: "held interviews", stop: "permission" },
  { motion: "gpu", first: "pilot-protocol", next: "cost-scenarios", metric: "idle GPU-hours", stop: "expired terms" },
  { motion: "fundraise", first: "diligence-index", next: "commitment-register", metric: "settled cents", stop: "unsigned" },
];

test.each(journeys)("orders evidence before the $motion decision and exposes its limits", ({ motion, first, next, metric, stop }) => {
  const plays = playsFor(motion);
  const prerequisite = plays.findIndex(play => play.deliverables.includes(first));
  const decision = plays.findIndex(play => play.deliverables.includes(next));
  expect(prerequisite).toBeGreaterThanOrEqual(0);
  expect(decision).toBeGreaterThan(prerequisite);
  expect(plays[decision].metric).toContain(metric);
  expect(plays[decision].stop).toContain(stop);
  expect(plays.every(play => play.id.startsWith(motion + "-"))).toBe(true);
});

test("requires the rehearsal evidence and blocker review before an activation report is ready", () => {
  const play = playsFor("product").find(item => item.id === "product-activation");
  assert.isDefined(play);
  const task = { ...play, channel: "github", role: "Developer advocate", dependsOn: [], prompt: play.instructions, metrics: [play.metric] };
  const report = {
    status: "ready",
    deliverables: [
      { name: "first-run-log", content: "Two of three rehearsals completed without help.", sourceIds: ["run"] },
      { name: "release-blockers", content: "The export needs a documented permission.", sourceIds: ["run"] },
    ],
    sources: [{ id: "run", url: "https://demo.example/rehearsal", observedOn: "2026-02-03", claim: "One export needed help." }],
    gaps: [],
    nextStep: "Repeat the export after updating the guide.",
  };
  expect(parseTaskReport(task, report).deliverables.map(item => item.name)).toEqual(play.deliverables);
  expect(() => parseTaskReport(task, { ...report, deliverables: report.deliverables.slice(0, 1) })).toThrow("Missing deliverables");
  expect(() => parseTaskReport(task, { ...report, sources: [] })).toThrow("traceable evidence");
});

test("resolves every play to a pinned review and uses all thirteen projects", () => {
  const path = new URL("../../../resources/research/expansion.json", import.meta.url);
  const list = S.NonEmptyArray(S.NonEmptyString);
  const source = S.Struct({
    repo: S.NonEmptyString, url: S.NonEmptyString, commit: S.NonEmptyString,
    license: S.NonEmptyString, licenseCaveat: S.NonEmptyString, paths: list, adopted: list, rejected: list,
  });
  const catalog = S.decodeUnknownSync(S.Struct({ sources: S.Array(source) }))(JSON.parse(readFileSync(path, "utf8")));
  const plays = journeys.flatMap(({ motion }) => playsFor(motion));
  const sources = new Set(catalog.sources.map(source => source.repo));
  expect(catalog.sources).toHaveLength(13);
  expect(sources.size).toBe(13);
  expect(new Set(plays.map(play => play.source))).toEqual(sources);
  expect(new Set(plays.map(play => play.id)).size).toBe(plays.length);
  for (const review of catalog.sources) {
    expect(review.url).toBe("https://github.com/" + review.repo);
    expect(review.commit).toMatch(/^[0-9a-f]{40}$/u);
    expect(review.licenseCaveat.trim()).not.toBe("");
    expect([...review.paths, ...review.adopted, ...review.rejected].every(item => item.trim())).toBe(true);
  }
  for (const play of plays) {
    expect(play.deliverables.length).toBeGreaterThan(0);
    expect(new Set(play.deliverables).size).toBe(play.deliverables.length);
    for (const value of [play.title, play.trigger, play.instructions, play.metric, play.stop, ...play.deliverables]) {
      expect(value.trim()).not.toBe("");
    }
  }
});

test("isolates edits to the play order, instructions and required outputs between campaigns", () => {
  const first = playsFor("gpu");
  const expected = structuredClone(first);
  first[0].instructions = "Private campaign edit";
  first[0].deliverables.length = 0;
  first.reverse();
  expect(playsFor("gpu")).toEqual(expected);
});

test.each(["", "launch", "jobs", "GPU", "job ", " product", "__proto__", "constructor", "toString"])(
  "refuses the unknown motion %j without returning a default campaign",
  motion => {
    expect(() => playsFor(motion)).toThrow("Unknown motion");
  },
);
