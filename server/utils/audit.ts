import { createHash } from "node:crypto";
import type { Db } from "../db";
import { nowIso } from "./dates";

export type Actor = { id: number | null; name: string };

export type AuditEntry = {
  actor: Actor;
  action: string;
  targetType?: string;
  targetId?: string | number;
  oldValue?: unknown;
  newValue?: unknown;
  reason?: string | null;
  requestId?: string | null;
};

export const SYSTEM_ACTOR: Actor = { id: null, name: "system" };

function text(v: unknown): string | null {
  if (v === undefined || v === null) return null;
  return typeof v === "string" ? v : JSON.stringify(v);
}

function digest(prev: string, e: Record<string, unknown>): string {
  return createHash("sha256")
    .update(prev + "|" + JSON.stringify([e.ts, e.actor_id, e.actor_name, e.action, e.target_type, e.target_id, e.old_value, e.new_value, e.reason, e.request_id]))
    .digest("hex");
}

export function audit(db: Db, entry: AuditEntry): number {
  const last = db.prepare("SELECT hash FROM audit_log ORDER BY id DESC LIMIT 1").get() as { hash: string } | undefined;
  const prev = last?.hash ?? "genesis";
  const row = {
    ts: nowIso(),
    actor_id: entry.actor.id,
    actor_name: entry.actor.name,
    action: entry.action,
    target_type: entry.targetType ?? null,
    target_id: entry.targetId === undefined ? null : String(entry.targetId),
    old_value: text(entry.oldValue),
    new_value: text(entry.newValue),
    reason: entry.reason ?? null,
    request_id: entry.requestId ?? null,
  };
  const hash = digest(prev, row);
  const info = db
    .prepare(
      `INSERT INTO audit_log (ts, actor_id, actor_name, action, target_type, target_id, old_value, new_value, reason, request_id, prev_hash, hash)
       VALUES (@ts, @actor_id, @actor_name, @action, @target_type, @target_id, @old_value, @new_value, @reason, @request_id, @prev, @hash)`,
    )
    .run({ ...row, prev, hash });
  return Number(info.lastInsertRowid);
}

export function verifyAudit(db: Db): { ok: boolean; checked: number; brokenAt: number | null } {
  let prev = "genesis";
  let checked = 0;
  const rows = db.prepare("SELECT * FROM audit_log ORDER BY id").iterate() as IterableIterator<Record<string, unknown>>;
  for (const r of rows) {
    const expected = digest(prev, r);
    if (r.prev_hash !== prev || r.hash !== expected) {
      return { ok: false, checked, brokenAt: Number(r.id) };
    }
    prev = String(r.hash);
    checked += 1;
  }
  return { ok: true, checked, brokenAt: null };
}
