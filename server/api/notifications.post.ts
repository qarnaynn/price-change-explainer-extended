import { defineEventHandler } from "h3";
import { getDb } from "../db";
import { requireUser } from "../utils/auth";
import { nowIso } from "../utils/dates";

export default defineEventHandler((event) => {
  const user = requireUser(event);
  getDb().prepare("UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL").run(nowIso(), user.id);
  return { ok: true };
});
