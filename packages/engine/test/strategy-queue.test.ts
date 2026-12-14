// spec/engine/index.md, "Story: Plan a launch from product evidence"
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Schema as S } from "effect";
import { expect, test } from "vitest";
import { Workspace } from "../src/engine.ts";
import { channels, type TaskReport } from "../src/strategy.ts";

const planStatus = S.decodeUnknownSync(S.Array(S.Struct({ id: S.String, status: S.String })));
const motions = ["product", "job", "recruit", "gpu", "fundraise"];

// spec/engine/index.md, "Story: Coordinate parallel agents"
test("completes all channel plans across a restart and daily quota rollover without dispatch", { timeout: 120_000 }, () => {
  const dir = mkdtempSync(join(tmpdir(), "autogtm-planning-"));
  const file = join(dir, "simulation.sqlite");
  let workspace = new Workspace(file);
  try {
    for (const motion of motions) {
      const id = "practice-" + motion;
      const brief = {
        id, motion, name: "Practice", url: "https://study.example/", description: "Synthetic planning rehearsal",
        audience: "Testers", goals: ["Observe sequencing"], markets: ["West"], channels, evidence: ["record:test"],
      };
      const { tasks, product } = workspace.create({ brief });
      const receipt = { url: "record:test", observedOn: "2025-04-05", claim: "Simulated practice record" };
      workspace.run(id, "attest", { ...receipt, reviewer: "Simulation owner", note: "Prepared for the exercise" });
      workspace.run(id, "advance", { milliseconds: 0 });
      const limit = product.limits.turns;
      expect(tasks).toBeGreaterThan(limit);
      for (let index = 0; index < tasks; index++) {
        if (index === 15) {
          workspace.close();
          workspace = new Workspace(file);
        }
        if (index > 0 && index % limit === 0) {
          expect(planStatus(workspace.run(id, "plan")).some(task => task.status === "paused")).toBe(true);
          expect(() => workspace.claim(id, { agent: "overflow" })).toThrow("No eligible task");
          workspace.run(id, "advance", { milliseconds: 86_400_000 });
        }
        const task = workspace.claim(id, { agent: "worker-" + String(index % 3) });
        const report: TaskReport = {
          status: "ready",
          deliverables: task.deliverables.map(name => ({ name, content: "Simulation only", sourceIds: ["test"] })),
          sources: [{ id: "test", ...receipt }],
          gaps: [],
          nextStep: "Exercise next prepared item",
        };
        workspace.run(id, "report", { taskId: task.taskId, token: task.token, report });
      }
      const final = planStatus(workspace.run(id, "plan"));
      expect(final).toHaveLength(tasks);
      expect(final.every(task => task.status === "ready")).toBe(true);
      expect(final.at(-1)?.id).toBe("review");
      expect(final.filter(task => task.id.startsWith("prepare-")).map(task => task.id)).toEqual(channels.map(channel => "prepare-" + channel));
      expect(workspace.run(id, "status")).toMatchObject({ actions: [] });
    }
    expect(workspace.store.verify().count).toBeGreaterThan(motions.length * channels.length);
  } finally {
    workspace.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
