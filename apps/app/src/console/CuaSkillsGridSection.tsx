import { compactPath, formatTimestamp, shortDigest } from "./format.ts";
import {
  type CuaOutcomeSummary,
  type CuaProfileIsolationSummary,
  type CuaSkillSummary,
} from "./types.ts";

export interface CuaSkillsGridSectionProps {
  skills: CuaSkillSummary[];
  outcomes: CuaOutcomeSummary[];
  profileIsolation: CuaProfileIsolationSummary;
}

const PLATFORM_TITLES: Readonly<Record<string, string>> = {
  x: "X",
  instagram: "Instagram",
  tiktok: "TikTok",
  linkedin: "LinkedIn",
  partiful: "Partiful",
  reddit: "Reddit",
};

function outcomeTone(state: string): string {
  if (state === "completed") return "border-ok/30 bg-ok-wash text-ok";
  if (state.startsWith("paused_")) return "border-warn/30 bg-warn-wash text-warn";
  return "border-destructive/30 bg-destructive-wash text-destructive";
}

function profileBadgeClass(status: CuaSkillSummary["browserProfile"]["status"]): string {
  if (status === "bound") return "border-ok/30 bg-ok-wash text-ok";
  return "border-border bg-secondary text-secondary-foreground";
}

export function CuaSkillsGridSection({
  skills,
  outcomes,
  profileIsolation,
}: CuaSkillsGridSectionProps) {
  return (
    <section aria-label="CUA platform skills and Chrome profile isolation" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-foreground">
            6 Platform CUA Skills &amp; Per-Product Chrome Profile Isolation
          </h2>
          <p className="text-xs text-muted-foreground">
            Scope <span className="font-mono text-foreground">{profileIsolation.isolationScope}</span> · Root{" "}
            <span className="font-mono text-foreground" title={profileIsolation.profileRoot}>
              {compactPath(profileIsolation.profileRoot)}
            </span>{" "}
            · One signed-in account required · dry run by default · 0 auto-sends.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded-full border border-ok/30 bg-ok-wash px-2.5 py-0.5 text-xs font-semibold text-ok">
            Isolated Chrome Profile ({profileIsolation.boundCount}/{skills.length} bound)
          </span>
          <span className="rounded-full border border-border bg-secondary px-2.5 py-0.5 font-mono text-xs text-secondary-foreground">
            source: {profileIsolation.source}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {skills.map((skill) => {
          const profile = skill.browserProfile;
          const spacingMinutes = Math.max(1, Math.round(skill.minIntervalSeconds / 60));
          return (
            <article key={skill.platform} className="rounded-panel border border-border bg-card p-4 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-foreground">
                    {PLATFORM_TITLES[skill.platform] ?? skill.platform}
                  </h3>
                  <div className="mt-0.5 font-mono text-xs text-muted-foreground" title={skill.sha256}>
                    v{skill.version} · {shortDigest(skill.sha256)}
                  </div>
                </div>
                <span
                  className={
                    skill.safetyGatesVerified
                      ? "rounded-full border border-ok/30 bg-ok-wash px-2 py-0.5 text-xs font-medium text-ok"
                      : "rounded-full border border-warn/30 bg-warn-wash px-2 py-0.5 text-xs font-medium text-warn"
                  }
                >
                  {skill.safetyGatesVerified ? "6/6 Gates" : "Check Gates"}
                </span>
              </div>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {skill.surfaces.map((surface) => {
                  const driver = skill.driverBySurface[surface] ?? (surface === "browser" ? "chrome-devtools" : "lcu");
                  const isDefault = surface === skill.defaultSurface;
                  return (
                    <span
                      key={surface}
                      className={
                        isDefault
                          ? "rounded border border-primary/40 bg-accent px-2 py-0.5 font-mono text-xs font-medium text-accent-foreground"
                          : "rounded border border-border bg-muted px-2 py-0.5 font-mono text-xs text-muted-foreground"
                      }
                    >
                      {surface} ({driver})
                    </span>
                  );
                })}
              </div>

              <dl className="mt-3 grid grid-cols-3 gap-2 rounded-lg border border-border bg-background p-2.5 text-xs">
                <div>
                  <dt className="text-muted-foreground">Hourly</dt>
                  <dd className="mt-0.5 font-mono font-semibold text-foreground">
                    {skill.hourlyUsed}/{skill.hourlyLimit}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Daily</dt>
                  <dd className="mt-0.5 font-mono font-semibold text-foreground">
                    {skill.dailyUsed}/{skill.dailyLimit}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Spacing</dt>
                  <dd className="mt-0.5 font-mono font-semibold text-foreground">{spacingMinutes}m</dd>
                </div>
              </dl>

              <div className="mt-3 rounded-lg border border-border bg-muted p-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${profileBadgeClass(profile.status)}`}>
                    {profile.status === "bound" ? "Isolated Profile Bound"
                      : profile.status === "unconfigured" ? "No account configured" : "Profile unavailable"}
                  </span>
                  <span className="font-mono text-muted-foreground">1 acct only</span>
                </div>
                <div className="mt-1.5 truncate font-mono text-foreground" title={profile.profileId}>
                  {profile.profileId}
                </div>
                <div className="mt-0.5 truncate font-mono text-muted-foreground" title={profile.profileDir}>
                  {compactPath(profile.profileDir)}
                </div>
                <div className="mt-1 flex items-center justify-between gap-2 text-muted-foreground">
                  <span>
                    Handle:{" "}
                    <span className="font-mono text-foreground">
                      {profile.expectedHandle ?? profile.expectedAccount ?? "unassigned"}
                    </span>
                  </span>
                  <span className="font-mono">
                    {skill.completedRuns} ok · {skill.pausedRuns} paused
                  </span>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {outcomes.length > 0 ? (
        <div className="rounded-panel border border-border bg-card p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Recent CUA Ledger Outcomes ({outcomes.length})
            </h3>
            <span className="font-mono text-xs text-muted-foreground">autoRetryAllowed: false</span>
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-border text-muted-foreground">
                  <th className="py-2 pr-3 font-medium">Action</th>
                  <th className="py-2 pr-3 font-medium">Platform / Surface</th>
                  <th className="py-2 pr-3 font-medium">State</th>
                  <th className="py-2 pr-3 font-medium">Profile</th>
                  <th className="py-2 pr-3 font-medium">Evidence</th>
                  <th className="py-2 font-medium">Recorded</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {outcomes.slice(0, 8).map((run) => (
                  <tr key={run.id}>
                    <td className="py-2 pr-3 font-mono text-foreground">{run.actionId}</td>
                    <td className="py-2 pr-3 font-mono text-muted-foreground">
                      {run.platform} · {run.surface}
                    </td>
                    <td className="py-2 pr-3">
                      <span className={`rounded-full border px-2 py-0.5 font-medium ${outcomeTone(run.state)}`}>
                        {run.state}
                      </span>
                    </td>
                    <td className="py-2 pr-3 font-mono text-muted-foreground">{run.profileId ?? "—"}</td>
                    <td className="max-w-xs truncate py-2 pr-3 text-foreground" title={run.evidence}>
                      {run.evidence}
                    </td>
                    <td className="py-2 font-mono text-muted-foreground">{formatTimestamp(run.recordedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </section>
  );
}
