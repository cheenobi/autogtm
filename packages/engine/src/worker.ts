// spec/engine/index.md, "Story: Coordinate parallel agents"
// spec/engine/marketingPolicy.md, "Story: Enforce daily LLM budgets, queue backpressure, and cross-surface contact hygiene"
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync } from "node:fs";
import { lstat, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Schema as S } from "effect";
import { type AgentObservation, checkAgentBudget, cliTimeout, finishAgent, startAgent, workerAssignment } from "./agent-budget.ts";
import { queue } from "./agents.ts";
import type { Workspace } from "./engine.ts";
import { parse, requireThat } from "./ledger.ts";
import { amount, id } from "./records.ts";

const config = S.Struct({
  ...workerAssignment.fields,
  taskId: S.optionalKey(id), audienceId: S.optionalKey(id),
  parallel: S.optionalKey(S.Int.check(S.isBetween({ minimum:1, maximum:4 }))),
  turns: S.optionalKey(S.Int.check(S.isBetween({ minimum:1, maximum:100 }))),
});
type Options = typeof config.Type;
const event = S.decodeUnknownSync(S.Struct({ type: S.String }));
const codexUsage = S.decodeUnknownSync(S.Struct({ usage: S.Struct({
  input_tokens: amount, cached_input_tokens: amount, output_tokens: amount,
}) }));
const claudeUsage = S.decodeUnknownSync(S.Struct({
  type: S.Literal("result"), subtype: S.String, is_error: S.Boolean, result: S.optionalKey(S.String),
  total_cost_usd: S.optionalKey(S.Number.check(S.isBetween({ minimum: 0, maximum: 9_000_000 }))),
  modelUsage: S.Record(S.String, S.Struct({
    inputTokens: amount, outputTokens: amount, cacheReadInputTokens: amount, cacheCreationInputTokens: amount,
  })),
}));
const recorded = S.is(S.Struct({ report: S.Struct({ status: S.String }) }));
const maxBytes = 2_000_000;
type Output = { usage: AgentObservation; report?: unknown };

function decoded(text: string): unknown {
  try { return JSON.parse(text.trim().replace(/^\x60{3}(?:json)?\s*/i,"").replace(/\s*\x60{3}$/,"")); }
  catch { return undefined; }
}

async function result(codex: boolean, text: string, file: string, ok: boolean): Promise<Output> {
  if (!codex) {
    const row = claudeUsage(decoded(text));
    const providerTokens = parse(amount, Object.values(row.modelUsage).reduce((sum, model) =>
      sum + model.inputTokens + model.outputTokens + model.cacheReadInputTokens + model.cacheCreationInputTokens, 0));
    const successful = ok && row.subtype === "success" && !row.is_error && providerTokens > 0;
    const estimate = row.total_cost_usd;
    return { usage: { successful, providerTokens,
      ...(estimate === undefined ? {} : { providerEstimateMicros: Math.ceil(estimate * 1_000_000) }) },
      report: successful && row.result ? decoded(row.result) : undefined };
  }
  const lines = text.trim().split(/\r?\n/u).map(line => decoded(line));
  const events = lines.map(line => event(line).type);
  const last = lines.length - 1;
  requireThat(events.indexOf("turn.completed") === last, "Missing or ambiguous agent usage");
  const { usage } = codexUsage(lines[last]);
  requireThat(usage.cached_input_tokens <= usage.input_tokens, "Invalid cached token count");
  const providerTokens = parse(amount, usage.input_tokens + usage.output_tokens);
  const successful = ok && providerTokens > 0 && !events.includes("turn.failed") && !events.includes("error");
  const stats = successful ? await lstat(file).catch(() => undefined) : undefined;
  const report = stats?.isFile() && stats.size <= maxBytes ? decoded(await readFile(file, "utf8")) : undefined;
  return { usage: { successful, providerTokens }, report };
}

async function infer({ agent, model, estimatedCostMicros }: Options, prompt: string): Promise<Output> {
  const cwd = mkdtempSync(join(tmpdir(), "autogtm-agent-"));
  try {
    const { HOME, PATH, USER, LOGNAME, SHELL, TMPDIR, CODEX_HOME, CLAUDE_CONFIG_DIR } = process.env;
    const output = join(cwd, "result.json");
    const codex = agent === "codex";
    const override = model ? ["--model",model] : [];
    const cap = estimatedCostMicros ? ["--max-budget-usd", (estimatedCostMicros / 1_000_000).toFixed(6)] : [];
    const args = codex
      ? ["exec","--json",...override,"--ephemeral","--sandbox","read-only","--ignore-user-config","--skip-git-repo-check",
        "--disable","shell_tool","--disable","unified_exec","--disable","apps","--disable","plugins",
        "-c",'web_search="disabled"',"-o",output,"-"]
      : ["-p",...override,"--output-format","json",...cap,"--no-session-persistence","--strict-mcp-config","--tools",""];
    const binary = codex ? process.env.AUTOGTM_CODEX ?? "codex" : "claude";
    const child = spawn(binary, args, { cwd, env:{ HOME, PATH, USER, LOGNAME, SHELL, TMPDIR, CODEX_HOME, CLAUDE_CONFIG_DIR },
      timeout: cliTimeout, killSignal: "SIGKILL", stdio:["pipe","pipe","ignore"] });
    const parts: Buffer[] = [];
    let bytes = 0;
    child.stdout.on("data", (chunk: Buffer) => {
      bytes += chunk.byteLength;
      if (bytes > maxBytes) child.kill("SIGKILL");
      else parts.push(chunk);
    });
    const done = once(child, "close");
    child.stdin.on("error", () => child.kill("SIGKILL"));
    child.stdin.end("Return only JSON without markdown. Do not invoke tools. Work solely from the provided evidence.\n" + prompt);
    const code: unknown = (await done)[0];
    requireThat(bytes <= maxBytes, "Agent output exceeded its limit");
    return await result(codex, Buffer.concat(parts).toString("utf8"), output, code === 0);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

async function assign(w: Workspace, productId: string, options: Options, selected: string, check?: () => void) {
  const { id, token, taskId, prompt } = startAgent(w, productId, options, selected, check);
  const response: Output = await infer(options, prompt).catch(() => ({ usage: { successful: false } }));
  const usage = finishAgent(w, productId, id, token, response.usage);
  const submit = (report: unknown) => {
    const saved = w.run(productId, "report", { taskId, token, report });
    requireThat(recorded(saved), "Missing task report");
    return { ...saved, usage };
  };
  if (response.report) {
    try { return submit(response.report); }
    catch { return failed(); }
  }
  return failed();

  function failed() {
    return submit({ status:"blocked", deliverables:[], sources:[], gaps:["Agent failed or returned invalid usage or results."],
      nextStep:"Inspect agent-usage and local CLI authentication. Reclaim this task explicitly after review." });
  }
}

export async function work(workspace: Workspace, productId: string, value: unknown, check?: () => void) {
  const options = parse(config,value);
  const limit = options.taskId ? 1 : options.turns ?? 1;
  const finished: unknown[] = [];
  checkAgentBudget(workspace, productId, options);
  while (finished.length < limit) {
    const tasks = queue(workspace.tables(productId), productId, workspace.now()).tasks;
    const batch = tasks.filter(task => (!options.audienceId || task.audienceId === options.audienceId) &&
      (options.taskId ? task.id === options.taskId : task.status === "available"))
      .slice(0,Math.min(options.parallel ?? 1, limit - finished.length));
    if (!batch.length) break;
    const outcomes = await Promise.allSettled(batch.map(task => assign(workspace, productId, options, task.id, check)));
    let held = false;
    for (const result of outcomes) {
      if (result.status === "fulfilled") {
        finished.push(result.value);
        if (result.value.usage.held || result.value.report.status !== "ready") held = true;
      } else {
        held = true;
        finished.push({ status:"blocked", reason:"Check agent-usage, the plan and the current lease before trying again." });
      }
    }
    if (held) break;
  }
  return finished;
}
