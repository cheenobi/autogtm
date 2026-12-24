import { useState } from "react";
import { planGroups, taskTitle } from "./settings.ts";
import { type ProductDetail } from "./types.ts";
import { Details } from "./ui.tsx";

// spec/engine/index.md, "Story: Coordinate parallel agents"
export function SettingsPlan({ tasks, audiences }: Pick<ProductDetail, "tasks" | "audiences">) {
  const [audienceId, setAudienceId] = useState("");
  if (tasks.length === 0) return null;
  const shown = audienceId ? tasks.filter((task) => task.audienceId === audienceId) : tasks;
  return (
    <section aria-label="Plan" data-story='spec/engine/index.md, "Story: Coordinate parallel agents"' data-quint="assignable">
      <Details label={tasks.some((task) => task.status === "blocked") ? "Plan, blocked" : "Plan"}>
        <div className="space-y-6">
          {audiences.length > 1 ? (
            <select
              aria-label="Audience"
              value={audienceId}
              onChange={(event) => setAudienceId(event.target.value)}
              className="block min-h-10 w-full max-w-sm rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="">All audiences</option>
              {audiences.map((item) => <option key={item.id} value={item.id}>{item.audience}</option>)}
            </select>
          ) : null}
          {planGroups(shown).map(({ word, tasks: group }) => (
            <div key={word} className="space-y-2 text-sm">
              <h3 className="font-semibold">{word}</h3>
              <ul className="space-y-2">
                {group.map((task) => (
                  <li key={task.id}>
                    {taskTitle(task)}
                    {task.agent ? <span className="text-muted-foreground">, {task.agent}</span> : null}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Details>
    </section>
  );
}
