import { Input } from "@autogtm/design-system";
import { type FormEvent, useState } from "react";
import { fixRecord, fixWords, projectDomains, zoneFile } from "./accounts.ts";
import { type Desk } from "./desk.ts";
import { type DomainAuditItem, type ProviderSetupBlueprint } from "./types.ts";
import { Button, CopyButton, Details, Row, Section, Status } from "./ui.tsx";

const PROVIDERS: Readonly<Record<ProviderSetupBlueprint["id"], string>> = {
  "cloudflare-resend": "Cloudflare and Resend",
  "google-workspace-gmail": "Google Workspace",
};

function DnsRecord({ type, host, value, priority, note }: { type: string; host: string; value: string; priority?: number; note: string }) {
  return (
    <li className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
      <div className="min-w-0 flex-1 basis-64 space-y-1">
        <p className="wrap-anywhere"><span className="font-medium">{type}</span> <span className="text-muted-foreground">on</span> {host}</p>
        <p className="font-mono text-sm wrap-anywhere">{priority === undefined ? null : `${priority} `}{value}</p>
        <p className="text-sm text-muted-foreground">{note}</p>
      </div>
      <CopyButton value={value} what={`${type} for ${host}`} />
    </li>
  );
}

function Setup({ item }: { item: DomainAuditItem }) {
  const [chosen, setChosen] = useState<ProviderSetupBlueprint["id"]>(
    item.mx.providerHint?.toLowerCase().includes("google") ? "google-workspace-gmail" : "cloudflare-resend",
  );
  const plan = item.providerBlueprints.find((entry) => entry.id === chosen) ?? item.providerBlueprints[0];
  if (!plan) return null;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <select
          aria-label="Mail provider"
          value={plan.id}
          onChange={(event) => setChosen(event.target.value === "google-workspace-gmail" ? "google-workspace-gmail" : "cloudflare-resend")}
          className="min-h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground"
        >
          {item.providerBlueprints.map((entry) => <option key={entry.id} value={entry.id}>{PROVIDERS[entry.id]}</option>)}
        </select>
        <CopyButton key={plan.id} value={zoneFile(plan)} label="Copy all records" />
      </div>
      <ul className="space-y-6">
        {plan.records.map((record) => (
          <DnsRecord key={`${record.type}:${record.host}:${record.value}`} {...record} note={record.purpose} />
        ))}
      </ul>
    </div>
  );
}

function Domain({ item, startOpen }: { item: DomainAuditItem; startOpen: boolean }) {
  const count = item.fixes.length;
  const need = count ? `Needs ${count} ${count === 1 ? "record" : "records"}` : "Not ready";
  return (
    <Row
      startOpen={startOpen}
      title={item.domain}
      aside={item.readyForColdEmail ? <span className="text-muted-foreground">Ready to send</span> : <Status tone="warn">{need}</Status>}
    >
      <div className="space-y-6">
        {count ? (
          <ul aria-label={`Records for ${item.domain}`} className="space-y-6">
            {item.fixes.map((fix) => <DnsRecord key={`${fix.recordType}:${fix.host}`} {...fixRecord(fix)} note={fixWords(fix)} />)}
          </ul>
        ) : null}
        {item.fixes.some((fix) => fix.suggestedRecord.includes("<")) ? (
          <p className="text-sm">Replace the part in &lt; &gt; with the value from your mail provider.</p>
        ) : null}
        {item.providerBlueprints.length ? <Details label="Set up from scratch"><Setup item={item} /></Details> : null}
      </div>
    </Row>
  );
}

export function DomainList({ desk }: { desk: Desk }) {
  const [domains, setDomains] = useState<DomainAuditItem[] | null>(null);
  const [typed, setTyped] = useState("");
  const [asked, setAsked] = useState<string | null>(null);
  const { client, detail, busy } = desk;
  const shown = projectDomains(domains ?? [], detail.productId, asked);

  const checkAll = async () => {
    const found = await desk.run("domains", async () => client.loadDomains?.({ refresh: true }));
    if (found) setDomains(found.domains);
  };
  const checkOne = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const domain = typed.trim();
    if (!domain) return;
    const found = await desk.run("domain-check", async () => client.checkDomain?.(domain));
    if (!found) return;
    setDomains((last) => [found.domain, ...(last ?? []).filter((item) => item.domain !== found.domain.domain)]);
    setAsked(found.domain.domain);
    setTyped("");
  };

  return (
    <Section
      title="Email domains"
      actions={(
        <Button disabled={busy !== null} onClick={() => void checkAll()}>
          {busy === "domains" ? "Checking" : domains ? "Check again" : "Check domains"}
        </Button>
      )}
    >
      {shown.length ? <ul aria-label="Checked domains">{shown.map((item) => <Domain key={`${item.domain}:${item.domain === asked}`} item={item} startOpen={item.domain === asked} />)}</ul> : null}
      {client.checkDomain ? (
        <form onSubmit={(event) => void checkOne(event)} className="flex max-w-md items-end gap-2">
          <label className="min-w-0 flex-1 space-y-2 text-sm">
            <span className="block text-muted-foreground">Check another domain</span>
            <Input
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              className="block min-h-10 w-full rounded-md border border-input bg-background px-3 text-foreground"
            />
          </label>
          <Button type="submit" disabled={busy !== null || !typed.trim()}>{busy === "domain-check" ? "Checking" : "Check"}</Button>
        </form>
      ) : null}
    </Section>
  );
}
