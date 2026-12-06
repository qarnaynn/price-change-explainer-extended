import { defineEventHandler, setResponseStatus } from "h3";
import { getDb } from "../../db";
import { audit } from "../../utils/audit";
import { actorOf, requestId, requireCan } from "../../utils/auth";
import { nowIso } from "../../utils/dates";
import { body } from "../../utils/http";
import { supplierCreateSchema } from "../../utils/schemas";

export default defineEventHandler(async (event) => {
  const admin = requireCan(event, "supplier.manage");
  const input = await body(event, supplierCreateSchema);
  const db = getDb();
  const result = db.transaction(() => {
    const n = (db.prepare("SELECT COUNT(*) n FROM suppliers WHERE lifnr LIKE 'NEW-%'").get() as { n: number }).n + 1;
    const lifnr = `NEW-${String(n).padStart(4, "0")}`;
    db.prepare("INSERT INTO suppliers (lifnr, name, country, currency, in_sap, created_at) VALUES (?, ?, ?, ?, 0, ?)").run(lifnr, input.name, input.country ?? null, input.currency ?? null, nowIso());
    audit(db, { actor: actorOf(admin), action: "supplier.create", targetType: "supplier", targetId: lifnr, newValue: { name: input.name, inSap: false }, requestId: requestId(event) });
    return lifnr;
  })();
  setResponseStatus(event, 201);
  return { lifnr: result, inSap: false };
});
