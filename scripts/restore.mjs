import { copyFileSync, existsSync, renameSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { dataDir, loadSqlite } from "./lib-sqlite.mjs";

const source = process.argv[2];
if (!source) {
  console.error("usage: node scripts/restore.mjs <backup-file>   (stop the app first)");
  process.exit(1);
}
const Database = loadSqlite();
const from = resolve(source);
if (!existsSync(from)) {
  console.error(`No such file: ${from}`);
  process.exit(1);
}
const check = new Database(from, { readonly: true });
const result = check.pragma("integrity_check", { simple: true });
const tables = check.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE name IN ('submissions','audit_log','users')").get().n;
check.close();
rmSync(`${from}-wal`, { force: true });
rmSync(`${from}-shm`, { force: true });
if (result !== "ok" || tables !== 3) {
  console.error("That file is not a healthy backup. Nothing was changed.");
  process.exit(1);
}
const dir = dataDir();
const target = join(dir, "app.db");
if (existsSync(target)) renameSync(target, join(dir, `app.db.before-restore-${Date.now()}`));
rmSync(`${target}-wal`, { force: true });
rmSync(`${target}-shm`, { force: true });
copyFileSync(from, target);
console.log(`Restored ${from} to ${target}. Start the app again.`);
