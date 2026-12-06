import type { Db } from "../db";
import { audit, type Actor } from "../utils/audit";
import type { SessionUser } from "../utils/auth";
import { actorOf, dropSessionsFor, hashPassword, passwordProblem, randomPassword } from "../utils/auth";
import { config } from "../utils/config";
import { nowIso } from "../utils/dates";
import { fail } from "../utils/errors";
import bcrypt from "bcryptjs";
import type { z } from "zod";
import type { userCreateSchema } from "../utils/schemas";

export type UserInput = z.infer<typeof userCreateSchema>;

export function listUsers(db: Db) {
  return (db
    .prepare(
      `SELECT u.id, u.username, u.display_name, u.role, u.lifnr, s.name AS supplier_name, u.contact_email, u.active, u.must_change_password, u.locked_until, u.created_at, u.last_login_at
       FROM users u LEFT JOIN suppliers s ON s.lifnr = u.lifnr ORDER BY u.id`,
    )
    .all() as Record<string, unknown>[]).map((r) => ({
    id: r.id,
    username: r.username,
    displayName: r.display_name,
    role: r.role,
    lifnr: r.lifnr,
    supplierName: r.supplier_name,
    contactEmail: r.contact_email,
    active: r.active === 1,
    mustChangePassword: r.must_change_password === 1,
    locked: Boolean(r.locked_until && String(r.locked_until) > nowIso()),
    createdAt: r.created_at,
    lastLoginAt: r.last_login_at,
  }));
}

export function createUser(db: Db, actor: Actor, input: UserInput, requestId: string | null, opts: { password?: string; mustChange?: boolean } = {}): { id: number; password: string } {
  if (db.prepare("SELECT 1 FROM users WHERE username = ?").get(input.username)) fail(409, "That username is taken.", { field: "username" });
  if (input.lifnr && !db.prepare("SELECT 1 FROM suppliers WHERE lifnr = ?").get(input.lifnr)) fail(422, "That supplier does not exist.", { field: "lifnr" });
  const password = opts.password ?? randomPassword();
  const id = db.transaction(() => {
    const info = db
      .prepare("INSERT INTO users (username, display_name, role, lifnr, contact_email, password_hash, must_change_password, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .run(input.username, input.displayName, input.role, input.lifnr ?? null, input.contactEmail || null, hashPassword(password), opts.mustChange === false ? 0 : 1, nowIso());
    const newId = Number(info.lastInsertRowid);
    audit(db, { actor, action: "user.create", targetType: "user", targetId: newId, newValue: { username: input.username, role: input.role, lifnr: input.lifnr ?? null }, requestId });
    return newId;
  })();
  return { id, password };
}

export function setActive(db: Db, admin: SessionUser, id: number, active: boolean, requestId: string | null): void {
  const row = db.prepare("SELECT id, username, active, role FROM users WHERE id = ?").get(id) as { id: number; username: string; active: number; role: string } | undefined;
  if (!row) fail(404, "User not found.");
  if (row.id === admin.id && !active) fail(409, "You cannot disable your own account.");
  if (!active && row.role === "admin") {
    const others = (db.prepare("SELECT COUNT(*) n FROM users WHERE role = 'admin' AND active = 1 AND id <> ?").get(id) as { n: number }).n;
    if (others === 0) fail(409, "There must be at least one active administrator.");
  }
  db.transaction(() => {
    db.prepare("UPDATE users SET active = ?, disabled_at = ?, failed_logins = 0, locked_until = NULL WHERE id = ?").run(active ? 1 : 0, active ? null : nowIso(), id);
    if (!active) dropSessionsFor(db, id);
    audit(db, { actor: actorOf(admin), action: active ? "user.enable" : "user.disable", targetType: "user", targetId: id, oldValue: { active: row.active === 1 }, newValue: { active }, requestId });
  })();
}

export function resetPassword(db: Db, admin: SessionUser, id: number, requestId: string | null): string {
  const row = db.prepare("SELECT id FROM users WHERE id = ?").get(id);
  if (!row) fail(404, "User not found.");
  const password = randomPassword();
  db.transaction(() => {
    db.prepare("UPDATE users SET password_hash = ?, must_change_password = 1, failed_logins = 0, locked_until = NULL WHERE id = ?").run(hashPassword(password), id);
    dropSessionsFor(db, id);
    audit(db, { actor: actorOf(admin), action: "user.password_reset", targetType: "user", targetId: id, requestId });
  })();
  return password;
}

export function changePassword(db: Db, user: SessionUser, current: string, next: string, requestId: string | null): void {
  const row = db.prepare("SELECT password_hash FROM users WHERE id = ?").get(user.id) as { password_hash: string };
  if (!bcrypt.compareSync(current, row.password_hash)) fail(422, "Your current password is not right.", { field: "current" });
  const problem = passwordProblem(next);
  if (problem) fail(422, problem, { field: "next" });
  if (current === next) fail(422, "Choose a different password from the old one.", { field: "next" });
  db.transaction(() => {
    db.prepare("UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?").run(hashPassword(next), user.id);
    audit(db, { actor: actorOf(user), action: "user.password_change", targetType: "user", targetId: user.id, requestId });
  })();
}

export function bootstrapAdmin(db: Db): { created: boolean; reason?: string } {
  const cfg = config();
  const count = (db.prepare("SELECT COUNT(*) n FROM users").get() as { n: number }).n;
  if (count > 0) return { created: false };
  if (!cfg.bootstrapUsername) return { created: false, reason: "no users yet and BOOTSTRAP_ADMIN_USERNAME is not set" };
  let hash = cfg.bootstrapPasswordHash;
  if (!hash) {
    const problem = passwordProblem(cfg.bootstrapPassword);
    if (problem) return { created: false, reason: `BOOTSTRAP_ADMIN_PASSWORD is not usable: ${problem}` };
    hash = hashPassword(cfg.bootstrapPassword);
  } else if (!/^\$2[aby]\$\d{2}\$/.test(hash)) {
    return { created: false, reason: "BOOTSTRAP_ADMIN_PASSWORD_HASH is not a bcrypt hash" };
  }
  const username = cfg.bootstrapUsername.toLowerCase();
  db.transaction(() => {
    const info = db.prepare("INSERT INTO users (username, display_name, role, password_hash, must_change_password, created_at) VALUES (?, ?, 'admin', ?, 0, ?)").run(username, "Administrator", hash, nowIso());
    audit(db, { actor: { id: null, name: "system" }, action: "user.create", targetType: "user", targetId: Number(info.lastInsertRowid), newValue: { username, role: "admin", via: "bootstrap" } });
  })();
  return { created: true };
}

export function anonymiseOldAccounts(db: Db, days: number = config().anonymiseAfterDays): number {
  const cutoff = new Date(Date.now() - days * 86400000).toISOString();
  const rows = db.prepare("SELECT id FROM users WHERE active = 0 AND disabled_at IS NOT NULL AND disabled_at < ? AND contact_email IS NOT NULL").all(cutoff) as { id: number }[];
  for (const r of rows) {
    db.transaction(() => {
      db.prepare("UPDATE users SET contact_email = NULL, display_name = 'Former user #' || id, username = 'former-' || id WHERE id = ?").run(r.id);
      audit(db, { actor: { id: null, name: "system" }, action: "user.anonymise", targetType: "user", targetId: r.id });
    })();
  }
  return rows.length;
}
