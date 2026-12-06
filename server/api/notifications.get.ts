import { defineEventHandler } from "h3";
import { getDb } from "../db";
import { requireUser } from "../utils/auth";

export default defineEventHandler((event) => {
  const user = requireUser(event);
  const rows = getDb().prepare("SELECT id, created_at, message, read_at FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 30").all(user.id) as { id: number; created_at: string; message: string; read_at: string | null }[];
  return { notifications: rows.map((r) => ({ id: r.id, createdAt: r.created_at, message: r.message, read: r.read_at !== null })) };
});
