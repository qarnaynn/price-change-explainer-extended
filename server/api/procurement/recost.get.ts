import { defineEventHandler } from "h3";
import { getDb } from "../../db";
import { recostProduct } from "../../services/recost";
import { requireCan } from "../../utils/auth";
import { todayIn } from "../../utils/dates";
import { query } from "../../utils/http";
import { recostQuerySchema } from "../../utils/schemas";

export default defineEventHandler((event) => {
  requireCan(event, "procurement.view");
  const q = query(event, recostQuerySchema);
  const db = getDb();
  const includePending = q.includePending === "1";
  const result = recostProduct(db, q.product, q.date, { includePending });
  const statuses = includePending ? "'approved','pending'" : "'approved'";
  const dates = (
    db
      .prepare(
        `SELECT DISTINCT s.effective_date d FROM submissions s JOIN bom_lines b ON b.matnr = s.matnr
         WHERE b.product = ? AND s.status IN (${statuses}) AND s.effective_date >= ? ORDER BY d LIMIT 12`,
      )
      .all(q.product, todayIn()) as { d: string }[]
  ).map((r) => r.d);
  return { today: todayIn(), changeDates: dates, recost: result };
});
