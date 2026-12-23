// spec/app/index.md, "Story: Work one project from research to results"
import { type ChildProcess, execFile, spawn } from "node:child_process";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { Effect, Option } from "effect";
import { isRecord } from "./ledger-reader.ts";

export class EngineFailure extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export interface EngineOptions {
  readonly mainPath: string;
  readonly env: NodeJS.ProcessEnv;
  readonly timeoutMs: number;
}

export interface Engine {
  read(args: readonly string[]): Promise<unknown>;
  write(args: readonly string[], input?: object): Promise<unknown>;
  close(): void;
}

const late = "The engine did not answer in time. Nothing else was tried. Refresh before you repeat this.";
const register = () => pathToFileURL(createRequire(import.meta.url).resolve("vibelang/register")).href;

function engineMessage(raw: string) {
  const line = raw.trim();
  try {
    const parsed: unknown = JSON.parse(line);
    if (isRecord(parsed) && typeof parsed.error === "string") return parsed.error;
  } catch {
    return line.slice(0, 400);
  }
  return "The engine refused this request.";
}

function oneShot({ mainPath, env, timeoutMs }: EngineOptions, args: readonly string[], input?: object) {
  return new Promise<unknown>((resolve, reject) => {
    const child = execFile(process.execPath, ["--import", register(), mainPath, ...args, ...(input ? ["-"] : [])],
      { encoding: "utf8", env, maxBuffer: 16 * 1024 * 1024, timeout: timeoutMs, killSignal: "SIGKILL" }, (error, stdout, stderr) => {
        if (error?.killed) return reject(new EngineFailure(504, late));
        if (error) return reject(new EngineFailure(400, engineMessage(stderr || error.message)));
        try {
          resolve(stdout.trim() ? JSON.parse(stdout) : {});
        } catch {
          reject(new EngineFailure(502, "The engine answered in an unexpected form. Refresh and check the ledger."));
        }
      });
    child.stdin?.on("error", () => undefined);
    child.stdin?.end(input ? JSON.stringify(input) : "");
  });
}

const workerScript = (main: string) => `
  const { executeCli, formatCliError } = await import(${JSON.stringify(main)});
  process.on("message", async ({ id, args }) => {
    try {
      process.send({ id, ok: true, result: JSON.parse(JSON.stringify(await executeCli(args) ?? {})) });
    } catch (error) {
      process.send({ id, ok: false, error: formatCliError(error) });
    }
  });
  process.on("disconnect", () => process.exit(0));
`;

export function createEngine(options: EngineOptions): Engine {
  type Waiting = { settle: (result: unknown) => void; fail: (error: Error) => void };
  const waiting = new Map<number, Waiting>();
  let worker: ChildProcess | undefined;
  let nextId = 0;
  let closed = false;

  const stop = (child: ChildProcess | undefined, error: Error) => {
    if (!child || worker !== child) return;
    worker = undefined;
    child.kill("SIGKILL");
    for (const [id, { fail }] of waiting) {
      waiting.delete(id);
      fail(error);
    }
  };
  const start = () => {
    const child = spawn(process.execPath,
      ["--import", register(), "--input-type=module", "-e", workerScript(pathToFileURL(options.mainPath).href)],
      { env: options.env, stdio: ["ignore", "ignore", "ignore", "ipc"] });
    const lost = () => stop(child, new EngineFailure(502, "The engine stopped. Refresh to start it again."));
    child.on("message", (reply: unknown) => {
      if (!isRecord(reply) || typeof reply.id !== "number") return;
      const entry = waiting.get(reply.id);
      if (!entry) return;
      waiting.delete(reply.id);
      if (!waiting.size) child.unref();
      if (reply.ok === true) entry.settle(reply.result);
      else entry.fail(new EngineFailure(400, typeof reply.error === "string" ? reply.error : "The engine refused this request."));
    });
    child.once("error", lost);
    child.once("exit", lost);
    worker = child;
    return child;
  };

  return {
    async read(args) {
      if (closed) throw new EngineFailure(503, "The console is closing.");
      const child = worker ?? start();
      nextId += 1;
      const id = nextId;
      child.ref();
      const answer = new Promise<unknown>((settle, fail) => {
        waiting.set(id, { settle, fail });
        child.send({ id, args }, error => {
          if (error) stop(child, new EngineFailure(502, "The engine stopped. Refresh to start it again."));
        });
      });
      const settled = await Effect.runPromise(Effect.timeoutOption(Effect.exit(Effect.tryPromise(() => answer)), options.timeoutMs));
      if (Option.isNone(settled)) stop(child, new EngineFailure(504, late));
      return answer;
    },
    write: (args, input) => closed
      ? Promise.reject(new EngineFailure(503, "The console is closing.")) : oneShot(options, args, input),
    close() {
      closed = true;
      stop(worker, new EngineFailure(503, "The console is closing."));
    },
  };
}
