import { defineEventHandler } from "h3";
import { getDb } from "../../db";
import { requireCan } from "../../utils/auth";

export default defineEventHandler((event) => {
  requireCan(event, "procurement.view");
  const rows = getDb()
    .prepare(
      `SELECT p.matnr, p.description, t.total AS sap_total, t.costing_date, o.material_total AS old_total
       FROM products p LEFT JOIN sap_costed_totals t ON t.product = p.matnr LEFT JOIN old_bom_totals o ON o.product = p.matnr ORDER BY p.matnr`,
    )
    .all() as { matnr: string; description: string; sap_total: string | null; costing_date: string | null; old_total: string | null }[];
  return { products: rows.map((r) => ({ matnr: r.matnr, description: r.description, sapTotal: r.sap_total, costingDate: r.costing_date, oldTotal: r.old_total })) };
});
