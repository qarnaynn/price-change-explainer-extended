import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { config } from "../utils/config";
import { log } from "../utils/log";
import { migrations } from "./migrations";

export type Db = Database.Database;

let current: Db | null = null;

export function migrate(db: Db): string[] {
  db.exec("CREATE TABLE IF NOT EXISTS schema_migrations (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL)");
  const done = new Set((db.prepare("SELECT id FROM schema_migrations").all() as { id: string }[]).map((r) => r.id));
  const applied: string[] = [];
  for (const m of migrations) {
    if (done.has(m.id)) continue;
    const run = db.transaction(() => {
      db.exec(m.sql);
      db.prepare("INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)").run(m.id, new Date().toISOString());
    });
    run();
    applied.push(m.id);
  }
  return applied;
}

export function openDb(file: string): Db {
  if (file !== ":memory:") mkdirSync(dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");
  db.pragma("synchronous = NORMAL");
  migrate(db);
  return db;
}

export function dbFile(): string {
  return join(config().dataDir, "app.db");
}

export function getDb(): Db {
  if (!current) {
    current = openDb(dbFile());
    log("info", "database opened", { file: dbFile() });
  }
  return current;
}

export function closeDb(): void {
  if (current) {
    try {
      current.pragma("wal_checkpoint(TRUNCATE)");
    } catch (error) {
      log("warn", "checkpoint failed", { error: String(error) });
    }
    current.close();
    current = null;
    log("info", "database closed");
  }
}

export function setDb(db: Db | null): void {
  current = db;
}
