// spec/engine/index.md, "Story: Review one exact action before release"
import { createHash } from "node:crypto";
import { closeSync, constants, fstatSync, mkdirSync, openSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Schema as S } from "effect";

export function requireThat(value: unknown, why: string): asserts value {
  if (!value) throw new Error(why);
}

export function fingerprint(value: unknown): string {
  const ordered = JSON.stringify(value, (_key, item: unknown) =>
    item && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0))
      : item);
  return createHash("sha256").update(ordered).digest("hex");
}

export function parse<T>(schema: S.Decoder<T>, input: unknown): T {
  return S.decodeUnknownSync(schema, { onExcessProperty: "error" })(input);
}

const event = S.Struct({
  seq: S.Int, scope: S.String, collection: S.String, key: S.String, at: S.Int,
  reason: S.String, data: S.String, previous: S.String, hash: S.String,
});

type Entry = typeof event.Type;

function digest(row: Omit<Entry, "hash" | "seq">): string {
  return fingerprint([row.previous, row.scope, row.collection, row.key, row.at, row.reason, row.data]);
}

export class Ledger {
  readonly db: DatabaseSync;
  principal = "";

  constructor(path: string) {
    if (path !== ":memory:") {
      mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
      const fd = openSync(path, constants.O_CREAT | constants.O_RDWR | constants.O_NOFOLLOW | constants.O_NONBLOCK, 0o600);
      try {
        const info = fstatSync(fd);
        requireThat(info.isFile() && (info.mode & 0o077) === 0 && info.nlink === 1 &&
          (!process.getuid || process.getuid() === info.uid), "Use a private ledger file owned by the current operator");
      } finally { closeSync(fd); }
    }
    this.db = new DatabaseSync(path, { timeout: 5000 });
    this.db.exec(`
      PRAGMA trusted_schema=OFF;
      PRAGMA journal_mode=WAL;
      PRAGMA synchronous=FULL;
      PRAGMA secure_delete=ON;
      CREATE TABLE IF NOT EXISTS documents (
        scope TEXT NOT NULL, collection TEXT NOT NULL, key TEXT NOT NULL,
        version INTEGER NOT NULL, data TEXT NOT NULL CHECK(json_valid(data)), PRIMARY KEY(scope,collection,key)
      ) STRICT;
      CREATE TABLE IF NOT EXISTS events (
        seq INTEGER PRIMARY KEY, scope TEXT NOT NULL, collection TEXT NOT NULL,
        key TEXT NOT NULL, at INTEGER NOT NULL, reason TEXT NOT NULL,
        data TEXT NOT NULL, previous TEXT NOT NULL, hash TEXT NOT NULL UNIQUE
      ) STRICT;
      CREATE INDEX IF NOT EXISTS history ON events(scope,collection,key,seq DESC);
      CREATE TRIGGER IF NOT EXISTS no_delete BEFORE DELETE ON events BEGIN SELECT raise(ABORT,'append only'); END;
      CREATE TRIGGER IF NOT EXISTS no_update BEFORE UPDATE ON events BEGIN SELECT raise(ABORT,'append only'); END;
    `);
    requireThat(!this.db.prepare("SELECT 1 FROM documents WHERE version<>1 LIMIT 1").get(), "Campaign database requires a schema upgrade");
    try { this.transaction(() => this.verify()); }
    catch (error) { this.db.close(); throw error; }
  }

  close(): void { this.db.close(); }

  firstEvent(scope: string, name: string, key: string) {
    const event = this.db.prepare("SELECT seq FROM events WHERE scope=? AND collection=? AND key=? ORDER BY seq LIMIT 1").get(scope,name,key);
    return parse(S.Int.check(S.isGreaterThan(0)),event?.seq);
  }

  transaction<T>(run: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const result = run();
      requireThat(!(result instanceof Promise), "Do not hold a transaction over browser work");
      this.db.exec("COMMIT");
      return result;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  verify() {
    let head = "";
    let count = 0;
    for (const raw of this.db.prepare("SELECT * FROM events ORDER BY seq").iterate()) {
      const row = parse(event, raw);
      count++;
      requireThat(row.seq === count && row.previous === head && row.hash === digest(row), "Broken campaign audit trail");
      head = row.hash;
    }
    const orphan = this.db.prepare(`SELECT 1 FROM documents d WHERE NOT EXISTS (
      SELECT 1 FROM events e WHERE d.scope=e.scope AND d.collection=e.collection AND d.key=e.key) LIMIT 1`).get();
    requireThat(!orphan, "Untracked document in campaign ledger");
    const changed = this.db.prepare(`SELECT e.data AS recorded,d.data AS actual FROM events e LEFT JOIN documents d
      ON e.scope=d.scope AND e.collection=d.collection AND e.key=d.key
      WHERE e.seq IN (SELECT MAX(seq) FROM events GROUP BY scope,collection,key)`);
    for (const row of changed.iterate()) {
      requireThat(row.recorded === (row.actual === null ? "erased" : fingerprint(row.actual)), "Modified document");
    }
    return { count, head };
  }

  activity(scope: string) {
    return this.db.prepare("SELECT seq,at,collection,key,reason,hash FROM events WHERE scope=? ORDER BY seq").all(scope);
  }

  write(scope: string, collection: string, key: string, value: unknown, at: number, reason: string) {
    requireThat(this.db.isTransaction, "Write outside transaction");
    if (this.principal) reason = this.principal + " " + reason;
    const last = this.db.prepare("SELECT hash FROM events ORDER BY seq DESC LIMIT 1").get();
    const previous = last ? parse(S.String, last.hash) : "";
    const raw = JSON.stringify(value);
    const data = raw === undefined ? "erased" : fingerprint(raw);
    if (raw === undefined) this.db.prepare("DELETE FROM documents WHERE scope=? AND collection=? AND key=?").run(scope, collection, key);
    else this.db.prepare("INSERT OR REPLACE INTO documents(scope,collection,key,version,data) VALUES(?,?,?,1,?)").run(scope, collection, key, raw);
    const hash = digest({ scope, collection, key, at, reason, data, previous });
    this.db.prepare("INSERT INTO events(scope,collection,key,at,reason,data,previous,hash) VALUES(?,?,?,?,?,?,?,?)")
      .run(scope, collection, key, at, reason, data, previous, hash);
  }

  collection<T>(scope: string, name: string, schema: S.Decoder<T>) {
    const read = (raw: unknown) => parse(schema, JSON.parse(parse(S.String, raw)));
    const find = (id: string) => {
      const row = this.db.prepare("SELECT data FROM documents WHERE scope=? AND collection=? AND key=? AND version=1")
        .get(scope, name, id);
      return row ? read(row.data) : undefined;
    };
    return {
      find,
      erase: (key: string, at: number) => this.write(scope, name, key, undefined, at, "erased"),
      get(id: string): T {
        const result = find(id);
        requireThat(result !== undefined, `Unknown ${name} in this workspace`);
        return result;
      },
      list: () => this.db.prepare(`SELECT data FROM documents WHERE scope=? AND collection=? AND version=1 ORDER BY rowid`)
        .all(scope, name).map(row => read(row.data)),
      put: (id: string, value: T, at: number, reason: string) => {
        const checked = parse(schema, value);
        this.write(scope, name, id, checked, at, reason);
        return checked;
      },
    };
  }
}
