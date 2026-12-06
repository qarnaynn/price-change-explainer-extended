import bcrypt from "bcryptjs";
import { createHash, randomBytes } from "node:crypto";
import type { H3Event } from "h3";
import { createError, deleteCookie, getCookie, setCookie } from "h3";
import type { Db } from "../db";
import { getDb } from "../db";
import { audit } from "./audit";
import { config } from "./config";
import { nowIso } from "./dates";
import { can, type Action, type Role } from "./policy";

export const COOKIE = "sid";
const BCRYPT_ROUNDS = 10;

export type SessionUser = {
  id: number;
  username: string;
  displayName: string;
  role: Role;
  lifnr: string | null;
  mustChangePassword: boolean;
};

type UserRow = {
  id: number;
  username: string;
  display_name: string;
  role: Role;
  lifnr: string | null;
  password_hash: string;
  must_change_password: number;
  active: number;
  failed_logins: number;
  locked_until: string | null;
};

const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", BCRYPT_ROUNDS);

const WEAK = new Set(["password", "password123", "123456789012", "qwertyuiopas", "changemechangeme", "administrator", "letmein12345"]);

export function hashPassword(plain: string): string {
  return bcrypt.hashSync(plain, BCRYPT_ROUNDS);
}

export function passwordProblem(plain: string): string | null {
  if (plain.length < 12) return "Use at least 12 characters.";
  if (plain.length > 72) return "Use at most 72 characters.";
  if (WEAK.has(plain.toLowerCase())) return "That password is too easy to guess.";
  if (new Set(plain).size < 5) return "Use a more varied password.";
  return null;
}

export function randomPassword(): string {
  const alphabet = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(16);
  let out = "";
  for (const b of bytes) out += alphabet[b % alphabet.length];
  return out;
}

function sha(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function toSessionUser(r: UserRow): SessionUser {
  return {
    id: r.id,
    username: r.username,
    displayName: r.display_name,
    role: r.role,
    lifnr: r.lifnr,
    mustChangePassword: r.must_change_password === 1,
  };
}

export type LoginResult =
  | { ok: true; token: string; user: SessionUser }
  | { ok: false; reason: "invalid" | "locked" };

export function login(db: Db, username: string, password: string, requestId: string | null): LoginResult {
  const cfg = config();
  const row = db.prepare("SELECT * FROM users WHERE username = ?").get(username) as UserRow | undefined;
  const now = nowIso();
  if (!row || !row.active) {
    bcrypt.compareSync(password, DUMMY_HASH);
    audit(db, { actor: { id: null, name: username.slice(0, 64) }, action: "login.failure", targetType: "user", targetId: username.slice(0, 64), reason: row ? "disabled" : "unknown user", requestId });
    return { ok: false, reason: "invalid" };
  }
  if (row.locked_until && row.locked_until > now) {
    audit(db, { actor: { id: row.id, name: row.username }, action: "login.locked", targetType: "user", targetId: row.id, requestId });
    return { ok: false, reason: "locked" };
  }
  if (!bcrypt.compareSync(password, row.password_hash)) {
    const fails = row.failed_logins + 1;
    const lock = fails >= cfg.maxFailedLogins ? new Date(Date.now() + cfg.lockMinutes * 60000).toISOString() : null;
    db.prepare("UPDATE users SET failed_logins = ?, locked_until = ? WHERE id = ?").run(lock ? 0 : fails, lock, row.id);
    audit(db, { actor: { id: row.id, name: row.username }, action: lock ? "login.lockout" : "login.failure", targetType: "user", targetId: row.id, reason: "bad password", requestId });
    return { ok: false, reason: "invalid" };
  }
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + cfg.sessionTtlHours * 3600000).toISOString();
  const tx = db.transaction(() => {
    db.prepare("UPDATE users SET failed_logins = 0, locked_until = NULL, last_login_at = ? WHERE id = ?").run(now, row.id);
    db.prepare("INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)").run(sha(token), row.id, now, expires);
    audit(db, { actor: { id: row.id, name: row.username }, action: "login.success", targetType: "user", targetId: row.id, requestId });
  });
  tx();
  return { ok: true, token, user: toSessionUser(row) };
}

export function logout(db: Db, token: string | undefined, user: SessionUser | null, requestId: string | null): void {
  if (!token) return;
  db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(sha(token));
  if (user) audit(db, { actor: { id: user.id, name: user.username }, action: "logout", targetType: "user", targetId: user.id, requestId });
}

export function userForToken(db: Db, token: string | undefined): SessionUser | null {
  if (!token) return null;
  const row = db
    .prepare(
      `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ? AND u.active = 1`,
    )
    .get(sha(token), nowIso()) as UserRow | undefined;
  return row ? toSessionUser(row) : null;
}

export function dropSessionsFor(db: Db, userId: number): void {
  db.prepare("DELETE FROM sessions WHERE user_id = ?").run(userId);
}

export function dropExpiredSessions(db: Db): number {
  return db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(nowIso()).changes;
}

export function setSessionCookie(event: H3Event, token: string): void {
  const cfg = config();
  setCookie(event, COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: cfg.cookieSecure,
    path: "/",
    maxAge: cfg.sessionTtlHours * 3600,
  });
}

export function clearSessionCookie(event: H3Event): void {
  deleteCookie(event, COOKIE, { path: "/", httpOnly: true, sameSite: "lax", secure: config().cookieSecure });
}

export function sessionToken(event: H3Event): string | undefined {
  return getCookie(event, COOKIE);
}

export function currentUser(event: H3Event): SessionUser | null {
  const ctx = event.context as { user?: SessionUser | null; resolved?: boolean };
  if (!ctx.resolved) {
    ctx.user = userForToken(getDb(), sessionToken(event));
    ctx.resolved = true;
  }
  return ctx.user ?? null;
}

export function requireUser(event: H3Event, opts: { allowPasswordChange?: boolean } = {}): SessionUser {
  const user = currentUser(event);
  if (!user) throw createError({ statusCode: 401, statusMessage: "Unauthorized", message: "Please sign in." });
  if (user.mustChangePassword && !opts.allowPasswordChange) {
    throw createError({ statusCode: 403, statusMessage: "Forbidden", message: "Change your password first.", data: { code: "password_change_required" } });
  }
  return user;
}

export function requireCan(event: H3Event, action: Action): SessionUser {
  const user = requireUser(event);
  if (!can(user.role, action)) throw createError({ statusCode: 403, statusMessage: "Forbidden", message: "You are not allowed to do that." });
  return user;
}

export function requestId(event: H3Event): string {
  return ((event.context as { requestId?: string }).requestId as string) ?? "";
}

export function actorOf(user: SessionUser) {
  return { id: user.id, name: user.username };
}
