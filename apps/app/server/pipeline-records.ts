// spec/app/index.md, "Each message sits in one list"
import { DatabaseSync } from "node:sqlite";
import { readPost } from "../src/console/post.ts";
import type { EngineView, PipelineView } from "../src/console/view.ts";
import { isRecord, num, optStr, str } from "./ledger-reader.ts";

type Body = Record<string, unknown>;
type Letter = PipelineView["drafts"][number];

export function openLedger<T>(dbPath: string, read: (db: DatabaseSync) => T) {
  const db = new DatabaseSync(dbPath, { readOnly: true, timeout: 5000 });
  try {
    return read(db);
  } finally {
    db.close();
  }
}

export function record(row: unknown): Body {
  const data: unknown = isRecord(row) && typeof row.data === "string" ? JSON.parse(row.data) : undefined;
  return isRecord(data) ? data : {};
}

export const readRecords = (dbPath: string, project: string, collection: string) => openLedger(dbPath, db =>
  db.prepare("SELECT data FROM documents WHERE scope=? AND collection=? ORDER BY key").all(project, collection).map(record));

export const readRecord = (dbPath: string, project: string, collection: string, key: string) => record(openLedger(dbPath, db =>
  db.prepare("SELECT data FROM documents WHERE scope=? AND collection=? AND key=?").get(project, collection, key)));

const unsure = "Check whether this went out, then report what happened.";
const states: Partial<Record<string, readonly [Letter["state"], string]>> = {
  Draft: ["to-approve", "Read and approve this exact text."],
  Approved: ["ready-to-click", "Approved. A person posts it and reports what happened."],
  Reserved: ["ready-to-click", "Approved. A person posts it and reports what happened."],
  Uncertain: ["ready-to-click", unsure],
  Confirmed: ["sent", "Confirmed as sent."],
};

export function withPosts(dbPath: string, project: string, view: EngineView): PipelineView {
  const packets = new Map(readRecords(dbPath, project, "action").filter(row => row.erased !== true).map(row => {
    const packet = isRecord(row.packet) ? row.packet : {};
    return [str(packet.id), { packet, phase: isRecord(row.state) ? str(row.state.phase) : "", created: num(row.created) }] as const;
  }));
  const senders = new Map(readRecords(dbPath, project, "account").map(row => [str(row.id), str(row.sender)]));
  const labels = (id: string) => {
    const { packet = {}, phase = "" } = packets.get(id) ?? {};
    return {
      from: optStr(packet.sender) ?? (senders.get(str(packet.accountId)) || null), campaign: str(packet.campaign),
      asset: optStr(packet.asset), claimed: phase === "Reserved" || phase === "Uncertain",
    };
  };
  const listed = new Set(view.drafts.map(row => row.actionId));
  const letters = view.drafts.map((row): Letter => {
    const lost = packets.get(row.actionId)?.phase === "Uncertain";
    const { state = row.state, reason = row.reason } = lost ? { state: "ready-to-click" as const, reason: unsure } : {};
    return { ...row, contactId: row.contactId || null, subject: row.subject || null, state, reason, ...labels(row.actionId) };
  });
  const posts = [...packets].flatMap(([actionId, { packet, phase, created }]): Letter[] => {
    const place = states[phase];
    if (listed.has(actionId) || !place || packet.contactId || !["post", "comment"].includes(str(packet.kind))) return [];
    const body = str(packet.body);
    const { unresolved } = readPost(body);
    const held = place[0] === "to-approve" && unresolved;
    return [{
      actionId, contactId: null, channel: str(packet.channel), subject: optStr(packet.subject), body, createdAt: created,
      state: held ? "held" : place[0], reason: held ? "Settle this first: " + unresolved : place[1], ...labels(actionId),
    }];
  });
  return { ...view, drafts: [...letters, ...posts].sort((a, b) => b.createdAt - a.createdAt) };
}
