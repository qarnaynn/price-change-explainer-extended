import { defineEventHandler, getQuery } from "h3";
import { getDb } from "../../db";
import { requireCan } from "../../utils/auth";
import { page } from "../../utils/http";

export default defineEventHandler((event) => {
  requireCan(event, "audit.read");
  const db = getDb();
  const q = getQuery(event);
  const { limit, offset } = page(event);
  const where: string[] = [];
  const args: string[] = [];
  if (typeof q.action === "string" && /^[a-z._]{1,40}$/.test(q.action)) {
    where.push("action LIKE ?");
    args.push(q.action + "%");
  }
  if (typeof q.actor === "string" && q.actor.trim()) {
    where.push("actor_name LIKE ?");
    args.push("%" + q.actor.trim().slice(0, 40).replace(/[%_]/g, "") + "%");
  }
  const w = where.length ? "WHERE " + where.join(" AND ") : "";
  const total = (db.prepare(`SELECT COUNT(*) n FROM audit_log ${w}`).get(...args) as { n: number }).n;
  const rows = db.prepare(`SELECT id, ts, actor_name, action, target_type, target_id, old_value, new_value, reason, request_id FROM audit_log ${w} ORDER BY id DESC LIMIT ? OFFSET ?`).all(...args, limit, offset) as Record<string, string | number | null>[];
  return {
    total,
    entries: rows.map((r) => ({ id: r.id, ts: r.ts, actor: r.actor_name, action: r.action, targetType: r.target_type, targetId: r.target_id, oldValue: r.old_value, newValue: r.new_value, reason: r.reason, requestId: r.request_id })),
  };
});
