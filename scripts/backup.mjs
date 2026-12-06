import { mkdirSync, readdirSync, rmSync, existsSync } from "node:fs";
import { join } from "node:path";
import { dataDir, loadSqlite } from "./lib-sqlite.mjs";

const Database = loadSqlite();
const dir = dataDir();
const file = join(dir, "app.db");
if (!existsSync(file)) {
  console.error(`No database at ${file}`);
  process.exit(1);
}
const out = join(dir, "backups");
mkdirSync(out, { recursive: true });
const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..*$/, "").replace("T", "-");
const name = `app-${stamp}.db`;
const db = new Database(file, { readonly: true });
await db.backup(join(out, name));
db.close();
const keep = Number(process.env.BACKUP_KEEP ?? 14);
const all = readdirSync(out).filter((f) => /^app-\d{8}-\d{6}\.db$/.test(f)).sort();
for (const old of all.slice(0, Math.max(0, all.length - keep))) rmSync(join(out, old), { force: true });
console.log(`Backup written: ${join(out, name)}`);
