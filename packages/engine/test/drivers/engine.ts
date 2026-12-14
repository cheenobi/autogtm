// spec/engine/index.md, "Story: Review one exact action before release"
import type { Driver, Options } from "../../gen/engine.conformance.ts";
import { propose, recordTransition, Refusal } from "../../src/dispatch.ts";
import { Workspace } from "../../src/engine.ts";

const workspace = new Workspace(":memory:");
workspace.create({ brief: {
  id: "product", name: "Trial", url: "https://demo.example", description: "Fictional product",
  markets: ["North"], audience: "Operators", goals: ["Test"], channels: ["newsletter"],
} });
workspace.run("product", "account", {
  id: "news", sender: "Trial", channel: "newsletter", dailyCap: 1, warmupDay: 1, risk: 0, linkFree: false, suspended: false,
});
const tables = workspace.tables("product");

function receive(key: string, input: unknown) {
  try {
    workspace.store.transaction(() => recordTransition(tables, tables.actions.get(key), input, workspace.now()));
    return "accepted" as const;
  } catch (error) {
    if (error instanceof Refusal) return "refused" as const;
    throw error;
  }
}

export const options: Options = { keys: ["first", "second"] };
export const driver: Driver = {
  reset() {
    workspace.store.transaction(() => {
      for (const id of ["first", "second"]) {
        const at = workspace.now();
        if (tables.actions.find(id)) tables.actions.erase(id, at);
        propose(tables, "product", { id, accountId: "news", channel: "newsletter", kind: "post",
          campaign: "spring", body: "The April feature", target: "Readers", source: "release", review: "editor", rights: "owned" }, at, true);
      }
    });
  },
  dispatch: receive,
  receive,
  observe(key) { return tables.actions.get(key).state; },
};
