import { useState } from "react";
import { formatMoney, taskStatusToneClass } from "./format.ts";
import { type AudienceSummary, type PlanTask, type ProductDetail } from "./types.ts";

export interface OverviewTasksPanelProps {
  detail: ProductDetail;
}

function TaskQueueSection({ tasks, audiences }: { tasks: PlanTask[]; audiences: AudienceSummary[] }) {
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [audienceFilter, setAudienceFilter] = useState<string>("all");

  const statusCounts = new Map<string, number>();
  for (const task of tasks) {
    statusCounts.set(task.status, (statusCounts.get(task.status) ?? 0) + 1);
  }
  const availableStatuses = ["all", ...statusCounts.keys()];
  const filteredTasks = tasks.filter((task) => {
    if (statusFilter !== "all" && task.status !== statusFilter) return false;
    if (audienceFilter !== "all" && task.audienceId !== audienceFilter) return false;
    return true;
  });

  return (
    <section aria-label="Task queue" className="rounded-panel border border-border bg-card p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">
            Task Queue ({filteredTasks.length} of {tasks.length})
          </h2>
          <p className="text-xs text-muted-foreground">
            Dependency-ordered execution plan generated from the product brief and audience hypotheses.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {audiences.length > 0 ? (
            <select
              aria-label="Filter tasks by audience"
              value={audienceFilter}
              onChange={(event) => setAudienceFilter(event.target.value)}
              className="rounded-md border border-input bg-background px-2.5 py-1.5 text-xs text-foreground"
            >
              <option value="all">All audiences</option>
              {audiences.map((aud) => (
                <option key={aud.id} value={aud.id}>
                  {aud.id}
                </option>
              ))}
            </select>
          ) : null}
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter tasks by status">
            {availableStatuses.map((status) => {
              const count = status === "all" ? tasks.length : statusCounts.get(status) ?? 0;
              const active = statusFilter === status;
              return (
                <button
                  key={status}
                  type="button"
                  onClick={() => setStatusFilter(status)}
                  className={
                    active
                      ? "rounded-md border border-primary bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground"
                      : "rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:bg-accent"
                  }
                >
                  {status} ({count})
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="mt-4 max-h-96 overflow-y-auto rounded-lg border border-border">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="sticky top-0 bg-muted text-muted-foreground">
            <tr className="border-b border-border">
              <th className="px-3 py-2 font-medium">Task</th>
              <th className="px-3 py-2 font-medium">Role</th>
              <th className="px-3 py-2 font-medium">Channel</th>
              <th className="px-3 py-2 font-medium">Deps</th>
              <th className="px-3 py-2 font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border bg-card">
            {filteredTasks.map((task) => (
              <tr key={task.id}>
                <td className="px-3 py-2">
                  <div className="font-medium text-foreground">{task.title}</div>
                  <div className="font-mono text-muted-foreground">{task.id}</div>
                </td>
                <td className="px-3 py-2 text-muted-foreground">{task.role}</td>
                <td className="px-3 py-2 font-mono text-foreground">{task.channel ?? "—"}</td>
                <td className="px-3 py-2 font-mono text-muted-foreground">{task.dependsOn.length}</td>
                <td className="px-3 py-2">
                  <span className={`rounded-full border px-2 py-0.5 font-medium ${taskStatusToneClass(task.status)}`}>
                    {task.status}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function OverviewTasksPanel({ detail }: OverviewTasksPanelProps) {
  const readyCount = detail.tasks.filter((task) => task.status === "ready").length;
  const progressPct = detail.tasks.length > 0 ? Math.round((readyCount / detail.tasks.length) * 100) : 0;

  return (
    <div className="space-y-6">
      <section aria-label="Product brief and safety posture" className="grid gap-4 lg:grid-cols-12">
        <div className="rounded-panel border border-border bg-card p-5 shadow-sm lg:col-span-8">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-foreground">{detail.name}</h2>
              <p className="mt-0.5 font-mono text-xs text-primary">{detail.url}</p>
            </div>
            <span className="rounded-full border border-border bg-secondary px-2.5 py-0.5 text-xs font-medium text-secondary-foreground">
              {detail.motion}
            </span>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-foreground">{detail.description}</p>

          <div className="mt-4 grid gap-4 border-t border-border pt-4 sm:grid-cols-2">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Launch Goals</h3>
              <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-foreground">
                {detail.goals.map((goal) => (
                  <li key={goal} className="flex gap-2">
                    <span className="text-primary">•</span>
                    <span>{goal}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Hard Safety Exclusions
              </h3>
              <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-foreground">
                {detail.exclusions.map((rule) => (
                  <li key={rule} className="flex gap-2">
                    <span className="text-destructive">×</span>
                    <span>{rule}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        <div className="rounded-panel border border-border bg-card p-5 shadow-sm lg:col-span-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Campaign Guardrails & Totals</h3>
          <dl className="mt-3 grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-lg border border-border bg-background p-2.5">
              <dt className="text-muted-foreground">Tasks Ready</dt>
              <dd className="mt-1 font-mono text-base font-semibold text-foreground">
                {readyCount}/{detail.tasks.length}
              </dd>
            </div>
            <div className="rounded-lg border border-border bg-background p-2.5">
              <dt className="text-muted-foreground">Daily Send Cap</dt>
              <dd className="mt-1 font-mono text-base font-semibold text-foreground">{detail.limits.sends}</dd>
            </div>
            <div className="rounded-lg border border-border bg-background p-2.5">
              <dt className="text-muted-foreground">Delivered / Replies</dt>
              <dd className="mt-1 font-mono text-base font-semibold text-foreground">
                {detail.totals.delivered} / {detail.totals.replies}
              </dd>
            </div>
            <div className="rounded-lg border border-border bg-background p-2.5">
              <dt className="text-muted-foreground">Revenue</dt>
              <dd className="mt-1 font-mono text-base font-semibold text-foreground">
                {formatMoney(detail.totals.revenueCents)}
              </dd>
            </div>
          </dl>
          <div className="mt-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Plan completion</span>
              <span className="font-mono font-medium text-foreground">{progressPct}%</span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-primary" style={{ width: `${progressPct}%` }} />
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-1.5">
            {detail.channels.map((channel) => (
              <span
                key={channel}
                className="rounded border border-border bg-secondary px-2 py-0.5 font-mono text-xs text-secondary-foreground"
              >
                {channel}
              </span>
            ))}
          </div>
        </div>
      </section>

      <section aria-label="Audience hypotheses" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-foreground">
            Audience Hypotheses ({detail.audiences.length})
          </h2>
          <span className="text-xs text-muted-foreground">Markets: {detail.markets.join(", ")}</span>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {detail.audiences.map((aud) => (
            <article key={aud.id} className="rounded-panel border border-border bg-card p-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-mono text-sm font-semibold text-foreground">{aud.id}</h3>
                <span className="rounded-full border border-border bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground">
                  metric: {aud.successMetric}
                </span>
              </div>
              <p className="mt-2 text-xs font-medium text-foreground">{aud.audience}</p>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{aud.hypothesis}</p>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5 text-xs">
                <div className="flex flex-wrap gap-1">
                  {aud.channels.map((ch) => (
                    <span key={ch} className="rounded bg-muted px-1.5 py-0.5 font-mono text-foreground">
                      {ch}
                    </span>
                  ))}
                </div>
                <span className="font-mono text-muted-foreground">
                  {aud.delivered} sent · {aud.positive} pos · {aud.successes} wins
                </span>
              </div>
            </article>
          ))}
        </div>
      </section>

      {detail.accounts.length > 0 ? (
        <section aria-label="Enrolled product accounts" className="rounded-panel border border-border bg-card p-5 shadow-sm">
          <h2 className="text-base font-semibold text-foreground">
            Enrolled Accounts ({detail.accounts.length})
          </h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-border text-muted-foreground">
                  <th className="py-2 pr-4 font-medium">Account</th>
                  <th className="py-2 pr-4 font-medium">Channel</th>
                  <th className="py-2 pr-4 font-medium">Sender</th>
                  <th className="py-2 pr-4 font-medium">Status</th>
                  <th className="py-2 pr-4 font-medium">Warmup / Cap</th>
                  <th className="py-2 font-medium">Risk</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {detail.accounts.map((acc) => (
                  <tr key={acc.id}>
                    <td className="py-2.5 pr-4 font-mono font-medium text-foreground">{acc.id}</td>
                    <td className="py-2.5 pr-4 uppercase text-foreground">{acc.channel}</td>
                    <td className="py-2.5 pr-4 font-mono text-foreground">{acc.sender}</td>
                    <td className="py-2.5 pr-4">
                      <span
                        className={
                          acc.status === "ready"
                            ? "rounded-full border border-ok/30 bg-ok-wash px-2 py-0.5 font-medium text-ok"
                            : "rounded-full border border-warn/30 bg-warn-wash px-2 py-0.5 font-medium text-warn"
                        }
                      >
                        {acc.status}
                      </span>
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-foreground">
                      Day {acc.warmupDay} · {acc.dailyCap}/day
                    </td>
                    <td className="py-2.5 font-mono text-foreground">{acc.risk}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      <TaskQueueSection key={detail.productId} tasks={detail.tasks} audiences={detail.audiences} />
    </div>
  );
}
