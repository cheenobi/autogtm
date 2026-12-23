import { type FormEvent, useId, useState } from "react";
import {
  type AccountRosterEntry,
  type AccountRosterOwner,
  type AccountRosterStatus,
  type UpsertAccountRosterInput,
} from "./gojiberry-types.ts";
import { HqInput } from "./HqControls.tsx";
import { formatChannelName } from "./hq-helpers.ts";

export interface HqAccountsTabProps {
  projectId: string;
  accounts: AccountRosterEntry[];
  busyKey: string | null;
  onSaveAccount: (input: UpsertAccountRosterInput) => Promise<boolean>;
}

const PLATFORM_OPTIONS = [
  { value: "gmail", label: "Gmail" },
  { value: "x", label: "X" },
  { value: "instagram", label: "Instagram" },
  { value: "linkedin", label: "LinkedIn" },
  { value: "luma", label: "Luma" },
  { value: "reddit", label: "Reddit" },
  { value: "github", label: "GitHub / HN" },
  { value: "apollo", label: "Apollo / Instantly" },
  { value: "meta-ads", label: "Meta / X Ads" },
  { value: "discord", label: "Discord" },
  { value: "telegram", label: "Telegram" },
  { value: "facebook", label: "Facebook" },
  { value: "youtube", label: "YouTube" },
] as const;

function StatusDot({ status }: { status: AccountRosterStatus }) {
  const cls =
    status === "ready"
      ? "size-1.5 shrink-0 rounded-full bg-ok"
      : status === "warm"
        ? "size-1.5 shrink-0 rounded-full bg-warn"
        : "size-1.5 shrink-0 rounded-full bg-destructive";
  return <span aria-hidden="true" className={cls} />;
}

function AccountAddForm({
  projectId,
  busyKey,
  onSaveAccount,
  onCancel,
}: {
  projectId: string;
  busyKey: string | null;
  onSaveAccount: (input: UpsertAccountRosterInput) => Promise<boolean>;
  onCancel: () => void;
}) {
  const formId = useId();
  const [platform, setPlatform] = useState("gmail");
  const [label, setLabel] = useState("");
  const [handleOrEmail, setHandleOrEmail] = useState("");
  const [chromeProfile, setChromeProfile] = useState("");
  const [owner, setOwner] = useState<AccountRosterOwner>("nubs");
  const [loginStatus, setLoginStatus] = useState<AccountRosterStatus>("ready");
  const [vaultRef, setVaultRef] = useState("1Password · GTM Vault / ");
  const [notes, setNotes] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    if (!label.trim() || !handleOrEmail.trim() || !chromeProfile.trim() || !vaultRef.trim()) {
      setFormError("Complete all required fields. Never enter a password — use a 1Password reference.");
      return;
    }
    const ok = await onSaveAccount({
      projectId,
      platform,
      label: label.trim(),
      handleOrEmail: handleOrEmail.trim(),
      chromeProfile: chromeProfile.trim(),
      owner,
      loginStatus,
      vaultRef: vaultRef.trim(),
      notes: notes.trim() || null,
    });
    if (ok) onCancel();
  };

  return (
    <form
      onSubmit={(event) => void handleSubmit(event)}
      aria-labelledby={`${formId}-heading`}
      className="space-y-4 rounded-lg border border-border bg-card p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 id={`${formId}-heading`} className="text-sm font-medium text-foreground">
          Add Account &amp; Chrome Profile Binding
        </h2>
        <span className="text-xs text-muted-foreground">No passwords allowed</span>
      </div>

      {formError ? (
        <div
          role="alert"
          className="rounded-md border border-destructive/30 bg-destructive-wash px-3 py-2 text-xs text-destructive"
        >
          {formError}
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div className="space-y-1">
          <label htmlFor={`${formId}-platform`} className="block text-xs font-medium text-muted-foreground">
            Platform
          </label>
          <select
            id={`${formId}-platform`}
            name="platform"
            value={platform}
            onChange={(event) => setPlatform(event.target.value)}
            className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
          >
            {PLATFORM_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label htmlFor={`${formId}-label`} className="block text-xs font-medium text-muted-foreground">
            Account Label
          </label>
          <HqInput
            id={`${formId}-label`}
            name="label"
            type="text"
            required
            value={label}
            onChange={(event) => setLabel(event.target.value)}
            placeholder="e.g. Official X"
            className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor={`${formId}-handle`} className="block text-xs font-medium text-muted-foreground">
            Handle or Email
          </label>
          <HqInput
            id={`${formId}-handle`}
            name="handleOrEmail"
            type="text"
            required
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            value={handleOrEmail}
            onChange={(event) => setHandleOrEmail(event.target.value)}
            placeholder="@handle or ops@domain.com"
            className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor={`${formId}-profile`} className="block text-xs font-medium text-muted-foreground">
            Chrome Profile
          </label>
          <HqInput
            id={`${formId}-profile`}
            name="chromeProfile"
            type="text"
            required
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            value={chromeProfile}
            onChange={(event) => setChromeProfile(event.target.value)}
            placeholder="e.g. Alpha Phone · Official X"
            className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor={`${formId}-owner`} className="block text-xs font-medium text-muted-foreground">
            Owner
          </label>
          <select
            id={`${formId}-owner`}
            name="owner"
            value={owner}
            onChange={(event) => setOwner(event.target.value === "shaw" ? "shaw" : "nubs")}
            className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
          >
            <option value="nubs">Nubs</option>
            <option value="shaw">Shaw</option>
          </select>
        </div>

        <div className="space-y-1">
          <label htmlFor={`${formId}-status`} className="block text-xs font-medium text-muted-foreground">
            Status
          </label>
          <select
            id={`${formId}-status`}
            name="loginStatus"
            value={loginStatus}
            onChange={(event) => {
              const val = event.target.value;
              setLoginStatus(val === "ready" || val === "warm" ? val : "needs_login");
            }}
            className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
          >
            <option value="ready">Ready</option>
            <option value="warm">Warm</option>
            <option value="needs_login">Needs Login</option>
          </select>
        </div>

        <div className="space-y-1 sm:col-span-2">
          <label htmlFor={`${formId}-vault`} className="block text-xs font-medium text-muted-foreground">
            1Password Reference
          </label>
          <HqInput
            id={`${formId}-vault`}
            name="vaultRef"
            type="text"
            required
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            value={vaultRef}
            onChange={(event) => setVaultRef(event.target.value)}
            placeholder="1Password · GTM Vault / Account Name"
            className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor={`${formId}-notes`} className="block text-xs font-medium text-muted-foreground">
            Notes (optional)
          </label>
          <HqInput
            id={`${formId}-notes`}
            name="notes"
            type="text"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="AI disclosure, warmup status..."
            className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
          />
        </div>
      </div>

      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={busyKey !== null}
          className="rounded-md bg-primary px-3.5 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-45"
        >
          {busyKey === "account-save" ? "Saving..." : "Save Account"}
        </button>
      </div>
    </form>
  );
}

function AccountsRosterTable({
  accounts,
  busyKey,
  copiedKey,
  onCopy,
  onStatusChange,
}: {
  accounts: AccountRosterEntry[];
  busyKey: string | null;
  copiedKey: string | null;
  onCopy: (key: string, value: string) => void;
  onStatusChange: (entry: AccountRosterEntry, nextStatus: AccountRosterStatus) => void;
}) {
  return (
    <div
      tabIndex={0}
      role="region"
      aria-label="Accounts and Chrome profiles roster"
      data-hq-table-wrap=""
      className="rounded-lg border border-border bg-card"
    >
      <table className="w-full table-fixed border-collapse text-left text-xs">
        <thead className="border-b border-border bg-muted text-muted-foreground">
          <tr>
            <th scope="col" className="w-[21%] px-3.5 py-2.5 font-medium">Account</th>
            <th scope="col" className="w-[23%] px-3 py-2.5 font-medium">Handle / Email</th>
            <th scope="col" className="w-[21%] px-3 py-2.5 font-medium">Chrome Profile</th>
            <th scope="col" className="w-[7%] px-2.5 py-2.5 font-medium">Owner</th>
            <th scope="col" className="w-[12%] px-2.5 py-2.5 font-medium">Status</th>
            <th scope="col" className="w-[16%] px-3.5 py-2.5 font-medium">1Password Ref</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {accounts.length === 0 ? (
            <tr>
              <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                No accounts bound yet for this project. Click &quot;+ Add Account&quot; to add one.
              </td>
            </tr>
          ) : (
            accounts.map((entry) => {
              const handleKey = `handle:${entry.id}`;
              const profileKey = `profile:${entry.id}`;
              return (
                <tr key={entry.id} className="transition-colors hover:bg-muted/60">
                  <th scope="row" className="px-3.5 py-3 font-medium text-foreground">
                    <div className="flex items-center gap-1.5">
                      <span className="shrink-0 rounded border border-border bg-secondary px-1.5 py-0.5 text-xs font-medium text-secondary-foreground">
                        {formatChannelName(entry.platform)}
                      </span>
                      <span className="truncate" title={entry.label}>{entry.label}</span>
                    </div>
                    {entry.notes ? (
                      <div className="mt-1 truncate font-normal text-muted-foreground" title={entry.notes}>
                        {entry.notes}
                      </div>
                    ) : null}
                  </th>
                  <td className="px-3 py-3">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="truncate font-mono text-foreground" title={entry.handleOrEmail}>
                        {entry.handleOrEmail}
                      </span>
                      <button
                        type="button"
                        onClick={() => onCopy(handleKey, entry.handleOrEmail)}
                        className="shrink-0 rounded border border-border bg-background px-1.5 py-0.5 text-xs text-muted-foreground hover:bg-secondary hover:text-foreground"
                      >
                        {copiedKey === handleKey ? "Copied" : "Copy"}
                      </button>
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="truncate text-foreground" title={entry.chromeProfile}>
                        {entry.chromeProfile}
                      </span>
                      <button
                        type="button"
                        onClick={() => onCopy(profileKey, entry.chromeProfile)}
                        className="shrink-0 rounded border border-border bg-background px-1.5 py-0.5 text-xs text-muted-foreground hover:bg-secondary hover:text-foreground"
                      >
                        {copiedKey === profileKey ? "Copied" : "Copy"}
                      </button>
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-2.5 py-3 font-medium text-foreground">
                    {entry.owner === "shaw" ? "Shaw" : "Nubs"}
                  </td>
                  <td className="whitespace-nowrap px-2.5 py-3">
                    <div className="inline-flex items-center gap-1.5">
                      <StatusDot status={entry.loginStatus} />
                      <select
                        aria-label={`Login status for ${entry.label}`}
                        disabled={busyKey !== null}
                        value={entry.loginStatus}
                        onChange={(event) => {
                          const val = event.target.value;
                          const next: AccountRosterStatus =
                            val === "ready" || val === "warm" ? val : "needs_login";
                          onStatusChange(entry, next);
                        }}
                        className="rounded border border-border bg-background px-1.5 py-0.5 text-xs text-foreground"
                      >
                        <option value="ready">Ready</option>
                        <option value="warm">Warm</option>
                        <option value="needs_login">Needs Login</option>
                      </select>
                    </div>
                  </td>
                  <td className="truncate px-3.5 py-3 text-muted-foreground" title={entry.vaultRef}>
                    {entry.vaultRef.replace(/^1Password\s*·\s*/u, "")}
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}

export function HqAccountsTab({
  projectId,
  accounts,
  busyKey,
  onSaveAccount,
}: HqAccountsTabProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const readyCount = accounts.filter((a) => a.loginStatus === "ready").length;
  const warmCount = accounts.filter((a) => a.loginStatus === "warm").length;
  const needsLoginCount = accounts.filter((a) => a.loginStatus === "needs_login").length;

  const copyValue = (key: string, value: string) => {
    void navigator.clipboard?.writeText(value).catch(() => undefined);
    setCopiedKey(key);
  };

  const handleQuickStatusChange = (entry: AccountRosterEntry, nextStatus: AccountRosterStatus) => {
    void onSaveAccount({
      id: entry.id,
      projectId: entry.projectId,
      platform: entry.platform,
      label: entry.label,
      handleOrEmail: entry.handleOrEmail,
      chromeProfile: entry.chromeProfile,
      owner: entry.owner,
      loginStatus: nextStatus,
      vaultRef: entry.vaultRef,
      notes: entry.notes,
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5 tabular-nums">
            <StatusDot status="ready" />
            {readyCount} Ready
          </span>
          <span className="inline-flex items-center gap-1.5 tabular-nums">
            <StatusDot status="warm" />
            {warmCount} Warm
          </span>
          <span className="inline-flex items-center gap-1.5 tabular-nums">
            <StatusDot status="needs_login" />
            {needsLoginCount} Needs Login
          </span>
          <span>·</span>
          <span>Vault references only — 0 passwords stored</span>
        </div>

        <button
          type="button"
          aria-expanded={formOpen}
          onClick={() => setFormOpen((prev) => !prev)}
          className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
        >
          {formOpen ? "Cancel" : "+ Add Account"}
        </button>
      </div>

      {formOpen ? (
        <AccountAddForm
          projectId={projectId}
          busyKey={busyKey}
          onSaveAccount={onSaveAccount}
          onCancel={() => setFormOpen(false)}
        />
      ) : null}

      <AccountsRosterTable
        accounts={accounts}
        busyKey={busyKey}
        copiedKey={copiedKey}
        onCopy={copyValue}
        onStatusChange={handleQuickStatusChange}
      />
    </div>
  );
}
