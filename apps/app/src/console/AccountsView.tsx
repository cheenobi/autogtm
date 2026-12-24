import { useState } from "react";
import {
  accountDemand,
  type AccountRow,
  accountRows,
  dailyLimit,
  isBroken,
  pace,
  placeOf,
  platformName,
  setLogin,
  vaultParts,
} from "./accounts.ts";
import { AccountsAdd } from "./AccountsAdd.tsx";
import { type Desk } from "./desk.ts";
import { DomainList } from "./DomainList.tsx";
import { type AccountRosterStatus } from "./types.ts";
import { Button, Empty, Fact, Facts, Page, Row, Status } from "./ui.tsx";

const LOGIN_STATES: ReadonlyArray<{ value: AccountRosterStatus; label: string }> = [
  { value: "ready", label: "Ready" },
  { value: "warm", label: "Warming up" },
  { value: "needs_login", label: "Signed out" },
];

const HEADLINES = { "Signed out": "is signed out", Suspended: "is suspended", "Needs you": "needs you", "Warming up": "is warming up" };

function waitingWords(count: number): string {
  return count === 1 ? "1 item is waiting" : `${count} items are waiting`;
}

function Place({ row }: { row: AccountRow }) {
  if (!row.roster) return null;
  const place = placeOf(row.roster);
  const vault = vaultParts(row.roster.vaultRef);
  return (
    <>
      <Fact label={place.label} copy={place.value}>{place.value}</Fact>
      <Fact label="1Password item" copy={vault.item}>{vault.item}</Fact>
    </>
  );
}

function More({ desk, row }: { desk: Desk; row: AccountRow }) {
  const { ledger, roster } = row;
  const limit = pace(row);
  return (
    <>
      {roster ? <Fact label="Owner">{roster.owner === "shaw" ? "Shaw" : "Nubs"}</Fact> : null}
      {ledger && ledger.warmupDay > 0 ? <Fact label="Warm-up">Day {ledger.warmupDay}</Fact> : null}
      {limit ? <Fact label="Limit">{limit}</Fact> : null}
      {ledger?.linkFree ? <Fact label="Links">Not allowed yet</Fact> : null}
      {roster?.notes ? <Fact label="Notes">{roster.notes}</Fact> : null}
      {roster && desk.snapshot ? (
        <Fact label="Status">
          <select
            aria-label={`Status for ${row.handle}`}
            disabled={desk.busy !== null}
            value={roster.loginStatus}
            onChange={(event) => {
              const next = LOGIN_STATES.find((state) => state.value === event.target.value);
              if (next) void setLogin(desk, roster, next.value, "Saved");
            }}
            className="min-h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground"
          >
            {LOGIN_STATES.map((state) => <option key={state.value} value={state.value}>{state.label}</option>)}
          </select>
        </Fact>
      ) : null}
    </>
  );
}

function Broken({ desk, row, waiting }: { desk: Desk; row: AccountRow; waiting: number }) {
  const [open, setOpen] = useState(false);
  const { roster, state } = row;
  const name = platformName(row.platform);
  if (!state) return null;
  const canSignIn = roster && desk.snapshot && state === "Signed out";
  return (
    <section aria-label={`${name} ${row.handle}`} className="space-y-6 rounded-panel border border-border p-6 lg:p-8">
      <div className="space-y-2">
        <h2 className="flex items-center gap-3 text-xl font-semibold tracking-tight">
          <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-destructive" />
          {name} {HEADLINES[state]}
        </h2>
        <p className="wrap-anywhere text-muted-foreground">
          {row.handle}{waiting ? <strong className="font-medium text-foreground"> {waitingWords(waiting)} for it.</strong> : null}
        </p>
        {row.problem ? <p className="max-w-prose">{row.problem}</p> : null}
      </div>
      <Facts>
        <Place row={row} />
        {open ? <More desk={desk} row={row} /> : null}
      </Facts>
      <div className={canSignIn ? "flex flex-wrap gap-2" : "-ml-4"}>
        {canSignIn ? (
          <Button kind="primary" disabled={desk.busy !== null} onClick={() => void setLogin(desk, roster, "ready", "Saved")}>I signed in</Button>
        ) : null}
        <Button kind="quiet" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Less" : "More"}</Button>
      </div>
    </section>
  );
}

function Today({ row }: { row: AccountRow }) {
  const limit = dailyLimit(row);
  if (row.state) return <Status tone="warn">{row.state}</Status>;
  if (!row.skill || !limit) return null;
  const used = row.skill.dailyUsed;
  return (
    <span className="flex items-center gap-3 text-muted-foreground tabular-nums">
      {used > 0 ? <svg aria-hidden="true" className="hidden h-1.5 w-20 overflow-hidden rounded-full bg-secondary sm:block" preserveAspectRatio="none" viewBox="0 0 100 1">
        <rect className={used >= limit ? "fill-warn" : "fill-primary"} height="1" width={Math.min(100, (used / limit) * 100)} />
      </svg> : null}
      {used} of {limit} today
    </span>
  );
}

export function AccountsView({ desk }: { desk: Desk }) {
  const rows = accountRows(desk);
  const { waiting, missing } = accountDemand(desk, rows);
  const broken = rows.filter(isBroken);
  const working = rows.filter((row) => !isBroken(row));
  const canAdd = desk.snapshot !== null && desk.client.upsertAccount !== undefined;
  return (
    <Page title="Accounts" actions={canAdd ? <AccountsAdd desk={desk} /> : null}>
      {rows.length || missing.size ? null : <Empty>No accounts yet.</Empty>}
      {broken.length ? (
        <div className="space-y-4">
          {broken.map((row) => <Broken key={row.key} desk={desk} row={row} waiting={waiting.get(row.key) ?? 0} />)}
        </div>
      ) : null}
      {missing.size ? (
        <ul aria-label="Missing accounts" className="space-y-4">
          {[...missing].map(([platform, count]) => (
            <li key={platform} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
              <p><span className="font-medium">{platformName(platform)} has no account.</span> {waitingWords(count)}.</p>
              {canAdd ? <AccountsAdd desk={desk} platform={platform} /> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {working.length ? (
        <ul aria-label="Working accounts">
          {working.map((row) => (
            <Row key={row.key} title={platformName(row.platform)} note={row.handle} aside={<Today row={row} />}>
              <Facts>
                <Place row={row} />
                <More desk={desk} row={row} />
              </Facts>
            </Row>
          ))}
        </ul>
      ) : null}
      {desk.snapshot && desk.client.loadDomains ? <DomainList desk={desk} /> : null}
    </Page>
  );
}
