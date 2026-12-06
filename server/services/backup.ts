import { mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import type { Db } from "../db";
import { config } from "../utils/config";

export function backupDir(): string {
  return join(config().dataDir, "backups");
}

export async function createBackup(db: Db, keep = 14): Promise<{ name: string; bytes: number }> {
  const dir = backupDir();
  mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..*$/, "").replace("T", "-");
  const name = `app-${stamp}.db`;
  await db.backup(join(dir, name));
  const files = readdirSync(dir).filter((f) => /^app-\d{8}-\d{6}\.db$/.test(f)).sort();
  for (const old of files.slice(0, Math.max(0, files.length - keep))) rmSync(join(dir, old), { force: true });
  return { name, bytes: statSync(join(dir, name)).size };
}

export function listBackups(): { name: string; bytes: number; modified: string }[] {
  const dir = backupDir();
  try {
    return readdirSync(dir)
      .filter((f) => /^app-\d{8}-\d{6}\.db$/.test(f))
      .sort()
      .reverse()
      .slice(0, 20)
      .map((f) => {
        const s = statSync(join(dir, f));
        return { name: f, bytes: s.size, modified: s.mtime.toISOString() };
      });
  } catch {
    return [];
  }
}
