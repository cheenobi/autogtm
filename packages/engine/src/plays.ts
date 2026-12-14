// spec/engine/index.md, "Story: Plan a launch from product evidence"
import { readFileSync } from "node:fs";
import { Schema as S } from "effect";
import { id, label, motion as motionId, text } from "./records.ts";

const play = S.Struct({
  id,
  title: label,
  trigger: label,
  instructions: text,
  deliverables: S.NonEmptyArray(id),
  metric: label,
  stop: label,
  source: label,
});
const catalog = S.Struct({ plays: S.Record(motionId, S.NonEmptyArray(play)) });
const path = new URL("../../../resources/research/expansion.json", import.meta.url);
const { plays } = S.decodeUnknownSync(catalog)(JSON.parse(readFileSync(path, "utf8")));
const byMotion = new Map(Object.entries(plays));

export function playsFor(motion: string) {
  const entries = byMotion.get(motion);
  if (!entries) throw new Error("Unknown motion");
  return entries.map(entry => ({ ...entry, deliverables: [...entry.deliverables] }));
}
