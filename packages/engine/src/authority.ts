// spec/engine/index.md, "Story: Freeze operations and separate product accounts"
import { randomBytes, randomUUID } from "node:crypto";
import { closeSync, constants, fstatSync, openSync, readFileSync, writeFileSync } from "node:fs";
import { Schema as S } from "effect";
import { deviceRelease, mayOwn, operational, sessionReady } from "../gen/engine.ts";
import { canonical, day } from "./contacts.ts";
import { fingerprint, parse, requireThat } from "./ledger.ts";
import { accountInput, amount, id, type Tables } from "./records.ts";

export function operator(database: string, enroll: boolean) {
  const file = process.env.AUTOGTM_OPERATOR_KEY_FILE ?? database + ".operator-key";
  requireThat(database !== ":memory:" || process.env.AUTOGTM_OPERATOR_KEY_FILE, "Live operation needs a private operator key file");
  if (enroll && !process.env.AUTOGTM_OPERATOR_KEY_FILE) {
    writeFileSync(file, randomBytes(32), { flag:"wx", mode:0o600 });
  }
  const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = fstatSync(fd);
    requireThat(stat.isFile() && stat.size === 32 && stat.nlink === 1 && (stat.mode & 0o077) === 0
      && (process.getuid === undefined || stat.uid === process.getuid()), "Expected a private 32-byte operator key");
    return fingerprint(readFileSync(fd).toString("hex"));
  } finally { closeSync(fd); }
}

export function active(tables: Tables, productId: string) {
  return operational(tables.control.find("lockdown")?.locked ?? false, tables.products.get(productId).paused, true);
}

export function enroll(tables: Tables, productId: string, value: unknown, at: number) {
  const input = parse(accountInput, value);
  requireThat(tables.products.get(productId).brief.channels.includes(input.channel), "Channel not selected in plan");
  const previous = tables.accounts.find(input.id);
  requireThat(!previous || (input.channel === previous.channel && input.sender === previous.sender
    && input.providerId === previous.providerId && !!input.device === !!previous.device), "Account identity is immutable");
  const identities = [canonical(input.channel, input.sender)];
  if (input.providerId) identities.push(input.channel + ":provider:" + input.providerId);
  for (const identity of identities) {
    const key = fingerprint(identity);
    const owner = tables.senders.find(key);
    requireThat(mayOwn(!!owner, owner?.productId === productId, owner?.accountId === input.id), "Sender already belongs to another account");
    if (!owner) tables.senders.put(key, { productId, accountId:input.id }, at, "account owner");
  }
  return tables.accounts.put(input.id, { ...input, productId, takeover:previous?.takeover ?? false,
    created:previous?.created ?? at }, at, "account configured");
}

export function identity(account: ReturnType<Tables["accounts"]["get"]>) {
  const { id, channel, sender, productId, postalAddress, providerId, device } = account;
  return fingerprint({ id, channel, sender, productId, postalAddress, providerId, device });
}

export function holder(tables: Tables, accountId: string, at: number) {
  const current = tables.devices.find(accountId);
  return current && current.expires > at ? current : undefined;
}

export function lease(tables: Tables, productId: string, value: unknown, at: number) {
  const data = parse(S.Struct({ id, worker:id, seconds:amount, online:S.Boolean, battery:amount, temperature:S.Int, voip:S.Boolean }), value);
  const account = tables.accounts.get(data.id);
  const old = tables.devices.find(data.id);
  const utc = Math.floor(at / day);
  const used = old?.day === utc ? old.used : 0;
  const busy = !!holder(tables, data.id, at) || tables.actions.list().some(row =>
    row.packet.accountId === data.id && ["Reserved","Uncertain"].includes(row.state.phase));
  requireThat(!account.suspended && sessionReady(data.online, busy, account.takeover, data.battery, data.temperature, used,
    account.warmupDay, !active(tables, productId), false, data.seconds, data.voip), "Unsafe or busy device");
  const token = randomUUID();
  const expires = at + data.seconds * 1000;
  tables.devices.put(data.id, { worker:data.worker, tokenHash:fingerprint(token), expires, day:utc, used }, at, "device lease");
  return { worker:data.worker, token, expires, used };
}

export const reading = S.Struct({ token:id, worker:id, observed:amount, online:S.Boolean, battery:amount, temperature:S.Int });

export function useDevice(tables: Tables, accountId: string, value: unknown, at: number) {
  const account = tables.accounts.get(accountId);
  const current = holder(tables, accountId, at);
  if (!current && !account.device && value === undefined) return;
  requireThat(current && value, "Device execution requires a current lease and reading");
  const data = parse(reading, value);
  const utc = Math.floor(at / day);
  const used = current.day === utc ? current.used : 0;
  requireThat(deviceRelease(current.worker, data.worker, current.expires, at, current.tokenHash === fingerprint(data.token),
    data.observed, data.online, data.battery, data.temperature, used, account.warmupDay, account.takeover,
    !active(tables, account.productId), false), "Device holder, telemetry or warm-up check failed");
  tables.devices.put(accountId, { ...current, used:used + 1, day:utc }, at, "device step");
}
