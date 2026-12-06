import { resolve } from "node:path";
import { openDb, type Db } from "../server/db";
import { runImport } from "../server/legacy/import";
import { SYSTEM_ACTOR } from "../server/utils/audit";
import { toSessionUser, type SessionUser } from "../server/utils/auth";
import { createUser } from "../server/services/users";
import { addDays, todayIn } from "../server/utils/dates";
import { config } from "../server/utils/config";

export function futureDate(days = 60): string {
  return addDays(todayIn(config().timezone), days);
}

export const EXPORTS = resolve("sample_data/exports");
export const COMPANY = resolve("sample_data/company_files");

export async function freshDb(): Promise<Db> {
  const db = openDb(":memory:");
  await runImport(db, EXPORTS, COMPANY, SYSTEM_ACTOR);
  return db;
}

export function addUser(db: Db, username: string, role: SessionUser["role"], lifnr?: string): SessionUser {
  const made = createUser(db, SYSTEM_ACTOR, { username, displayName: username, role, lifnr } as never, null, { password: "a-long-test-password", mustChange: false });
  return toSessionUser({ id: made.id, username, display_name: username, role, lifnr: lifnr ?? null, password_hash: "", must_change_password: 0, active: 1, failed_logins: 0, locked_until: null });
}

export function supplierWithItems(db: Db, min = 2): { lifnr: string; items: string[] } {
  const rows = db.prepare("SELECT lifnr, GROUP_CONCAT(matnr) items, COUNT(*) n FROM item_suppliers GROUP BY lifnr HAVING n >= ? ORDER BY n DESC").all(min) as { lifnr: string; items: string; n: number }[];
  return { lifnr: rows[0].lifnr, items: rows[0].items.split(",") };
}

export function input(over: Partial<{ matnr: string; price: string; currency: string; per: number; effectiveDate: string; reason: string; idempotencyKey: string }> = {}) {
  return { matnr: "100005", price: "1.00", currency: "MYR", per: 1, effectiveDate: futureDate(), reason: "Raw material cost up this quarter", idempotencyKey: "key-" + Math.random().toString(36).slice(2, 12), ...over };
}
