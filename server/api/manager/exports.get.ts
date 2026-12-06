import { defineEventHandler } from "h3";
import { getDb } from "../../db";
import { listExports } from "../../services/export";
import { requireCan } from "../../utils/auth";

export default defineEventHandler((event) => {
  requireCan(event, "export.read");
  const db = getDb();
  const waiting = (db.prepare("SELECT COUNT(*) n FROM submissions WHERE status = 'approved' AND exported_at IS NULL").get() as { n: number }).n;
  return { waiting, exports: listExports(db) };
});
