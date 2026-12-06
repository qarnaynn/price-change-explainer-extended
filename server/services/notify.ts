import { appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import type { Db } from "../db";
import { config } from "../utils/config";
import { nowIso } from "../utils/dates";
import { log } from "../utils/log";

export function notifyUsers(db: Db, userIds: number[], message: string): void {
  const ins = db.prepare("INSERT INTO notifications (user_id, created_at, message) VALUES (?, ?, ?)");
  const now = nowIso();
  const mail: { to: string; message: string }[] = [];
  for (const id of userIds) {
    ins.run(id, now, message);
    const u = db.prepare("SELECT contact_email FROM users WHERE id = ?").get(id) as { contact_email: string | null } | undefined;
    if (u?.contact_email) mail.push({ to: u.contact_email, message });
  }
  if (mail.length) {
    try {
      mkdirSync(config().dataDir, { recursive: true });
      for (const m of mail) appendFileSync(join(config().dataDir, "outbox.log"), JSON.stringify({ ts: now, ...m }) + "\n");
    } catch (error) {
      log("warn", "outbox write failed", { error: String(error) });
    }
  }
}

export function usersWithRole(db: Db, role: string): number[] {
  return (db.prepare("SELECT id FROM users WHERE role = ? AND active = 1").all(role) as { id: number }[]).map((r) => r.id);
}

export function supplierUsers(db: Db, lifnr: string): number[] {
  return (db.prepare("SELECT id FROM users WHERE lifnr = ? AND active = 1").all(lifnr) as { id: number }[]).map((r) => r.id);
}
