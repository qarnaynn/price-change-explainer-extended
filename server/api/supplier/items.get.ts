import { defineEventHandler } from "h3";
import { getDb } from "../../db";
import { baselineFor } from "../../services/submissions";
import { requireCan } from "../../utils/auth";
import { todayIn } from "../../utils/dates";

export default defineEventHandler((event) => {
  const user = requireCan(event, "submission.create");
  const db = getDb();
  const today = todayIn();
  const rows = db
    .prepare("SELECT i.matnr, i.description, i.uom, l.in_sap FROM item_suppliers l JOIN items i ON i.matnr = l.matnr WHERE l.lifnr = ? ORDER BY i.description")
    .all(user.lifnr) as { matnr: string; description: string; uom: string | null; in_sap: number }[];
  const pending = new Map((db.prepare("SELECT matnr, id FROM submissions WHERE lifnr = ? AND status = 'pending'").all(user.lifnr) as { matnr: string; id: number }[]).map((r) => [r.matnr, r.id]));
  const currencies = [...new Set(["MYR", ...(db.prepare("SELECT DISTINCT currency FROM fx_rates ORDER BY currency").all() as { currency: string }[]).map((r) => r.currency)])];
  return {
    today,
    currencies,
    items: rows.map((r) => ({ matnr: r.matnr, description: r.description, uom: r.uom, inSap: r.in_sap === 1, current: baselineFor(db, r.matnr, user.lifnr!, today), pendingSubmission: pending.get(r.matnr) ?? null })),
  };
});
