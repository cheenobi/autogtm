import { type ReactNode } from "react";
import { type Growth, type PlanGroup, type PlanState, count } from "./results-helpers.ts";

const FILLS = { primary: "fill-primary", muted: "fill-muted-foreground" };
const LAYOUTS = {
  stacked: { row: "grid-cols-[minmax(0,1fr)_auto]", value: "", bar: "col-span-2 h-3" },
  wide: { row: "grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[7rem_minmax(0,1fr)_7rem]", value: "sm:order-last", bar: "col-span-2 h-6 sm:col-span-1" },
  inline: { row: "grid-cols-[4rem_minmax(0,1fr)_3rem] text-sm", value: "order-last", bar: "h-3" },
};

export function BarRow({ label, value, note, length, tone = "primary", layout = "stacked" }: {
  label: ReactNode;
  value: ReactNode;
  note?: ReactNode;
  length: number;
  tone?: keyof typeof FILLS;
  layout?: keyof typeof LAYOUTS;
}) {
  const place = LAYOUTS[layout];
  return (
    <div className={`grid items-center gap-x-4 gap-y-2 ${place.row}`}>
      <span className={layout === "inline" ? "" : "font-medium"}>{label}</span>
      <span className={`text-right tabular-nums ${place.value}`}>{value}</span>
      <svg aria-hidden="true" className={`block w-full border-l border-border ${place.bar}`}>
        <rect className={FILLS[tone]} width={`${Math.max(0, Math.min(1, length)) * 100}%`} height="100%" rx="3" />
      </svg>
      {note ? <span className="col-span-2 text-sm text-muted-foreground">{note}</span> : null}
    </div>
  );
}

export function GrowthChart({ growth: { target, now, start, sentence } }: { growth: Growth }) {
  const last = target.at(-1) ?? now;
  const weeks = Math.max(1, last.week, now.week);
  const top = Math.max(1, now.users, ...target.map(({ users }) => users)) * 1.15;
  const ticks = now.week > weeks * 0.2 && now.week < weeks * 0.8 ? [0, now.week, weeks] : [0, weeks];
  const x = (week: number) => `${3 + (week / weeks) * 92}%`;
  const y = (users: number) => `${88 - (users / top) * 84}%`;
  return (
    <svg role="img" aria-label={sentence} className="block h-56 w-full overflow-visible text-sm">
      <line x1="0%" x2="100%" y1="88%" y2="88%" className="stroke-border" />
      {target.slice(1).map((point, index) => {
        const from = target[index] ?? point;
        return (
          <line
            key={point.week}
            x1={x(from.week)} y1={y(from.users)} x2={x(point.week)} y2={y(point.users)}
            className="stroke-muted-foreground stroke-[1.5]" strokeDasharray="6 4"
          />
        );
      })}
      <text x={x(last.week)} y={y(last.users)} dy={now.users > last.users ? 24 : -12} textAnchor="end" className="fill-muted-foreground">Target {count(last.users)}</text>
      {now.week > 0 ? (
        <line x1={x(0)} y1={y(start)} x2={x(now.week)} y2={y(now.users)} strokeLinecap="round" className="stroke-primary stroke-[2.5]" />
      ) : null}
      <circle cx={x(now.week)} cy={y(now.users)} r="6" className="fill-primary stroke-card stroke-2" />
      <text x={x(now.week)} y={y(now.users)} dy="-14" textAnchor="middle" className="fill-foreground font-semibold">{count(now.users)} users</text>
      {ticks.map((week) => (
        <text key={week} x={x(week)} y="99%" textAnchor={week === 0 ? "start" : week === weeks ? "end" : "middle"} className="fill-muted-foreground">Week {week}</text>
      ))}
    </svg>
  );
}

const BLOCKS: Readonly<Record<PlanState, string>> = {
  done: "bg-primary",
  doing: "bg-primary/70",
  next: "bg-primary/40",
  blocked: "bg-destructive",
  stale: "bg-warn",
  paused: "bg-warn",
  waiting: "bg-border",
};

export function PlanBar({ groups }: { groups: readonly PlanGroup[] }) {
  return (
    <div className="space-y-3">
      <div aria-hidden="true" className="flex h-4 gap-0.5 overflow-hidden rounded-sm">
        {groups.flatMap(({ state, tasks }) => tasks.map((task) => <span key={task.id} className={`min-w-0 flex-1 ${BLOCKS[state]}`} />))}
      </div>
      <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
        {groups.map(({ state, word, tasks }) => (
          <li key={state} className="flex items-center gap-2">
            <span aria-hidden="true" className={`size-2.5 rounded-sm ${BLOCKS[state]}`} />
            {word} <span className="text-muted-foreground tabular-nums">{tasks.length}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
