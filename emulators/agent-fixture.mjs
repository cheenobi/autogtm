#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import assert from "node:assert/strict";

const [command, ...args] = process.argv.slice(2);
const codex = basename(process.argv[1]) === "codex";
assert.equal(command, codex ? "exec" : "-p");
const mode = args[0] === "--model" ? args.splice(0, 2)[1] : "fixture";
assert.deepEqual(args, codex ? [
  "--ephemeral", "--sandbox", "read-only", "--ignore-user-config", "--skip-git-repo-check",
  "--disable", "shell_tool", "--disable", "unified_exec", "--disable", "apps", "--disable", "plugins",
  "-c", 'web_search="disabled"', "-o", resolve("result.json"), "-",
] : ["--no-session-persistence", "--strict-mcp-config", "--tools", ""]);
const prompt = readFileSync(0, "utf8");
assert.ok(prompt.startsWith("Return only JSON without markdown."));
const names = prompt.match(/exactly once in this set — (.+?)\. Include one or more source IDs/u)?.[1].split(", ");
const evidence = JSON.parse(prompt.match(/<evidence>(.+)<\/evidence>$/u)?.[1]);
assert.ok(names?.length && Array.isArray(evidence));
const source = evidence.find(row => row.origin === "supplied");
const result = source ? {
  status: "ready",
  deliverables: names.map(name => ({ name, sourceIds: ["s1"], content: "Local fixture for " + name + ". Human review required." })),
  sources: [{ id: "s1", url: source.url, observedOn: source.observedOn, claim: mode === "unsupported" ? "Invented claim" : source.claim }],
  gaps: [], nextStep: "Review this synthetic result locally.",
} : { status: "blocked", deliverables: [], sources: [], gaps: ["No supplied source"], nextStep: "Provide evidence." };
const output = mode === "malformed" ? "{" : JSON.stringify(result);
if (codex) writeFileSync(resolve("result.json"), output, { flag: "wx", mode: 0o600 });
else process.stdout.write(output);
