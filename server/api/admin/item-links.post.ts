import { defineEventHandler, setResponseStatus } from "h3";
import { getDb } from "../../db";
import { audit } from "../../utils/audit";
import { actorOf, requestId, requireCan } from "../../utils/auth";
import { nowIso } from "../../utils/dates";
import { fail } from "../../utils/errors";
import { body } from "../../utils/http";
import { itemLinkSchema } from "../../utils/schemas";

export default defineEventHandler(async (event) => {
  const admin = requireCan(event, "supplier.manage");
  const input = await body(event, itemLinkSchema);
  const db = getDb();
  if (!db.prepare("SELECT 1 FROM suppliers WHERE lifnr = ?").get(input.lifnr)) fail(422, "That supplier does not exist.", { field: "lifnr" });
  db.transaction(() => {
    const item = db.prepare("SELECT 1 FROM items WHERE matnr = ?").get(input.matnr);
    if (!item) {
      if (!input.description) fail(422, "This item is not known yet. Add a description to create it.", { field: "description" });
      db.prepare("INSERT INTO items (matnr, description, in_sap, created_at) VALUES (?, ?, 0, ?)").run(input.matnr, input.description, nowIso());
    }
    const info = db.prepare("INSERT OR IGNORE INTO item_suppliers (matnr, lifnr, in_sap) VALUES (?, ?, 0)").run(input.matnr, input.lifnr);
    if (info.changes === 0) fail(409, "That supplier is already linked to the item.");
    audit(db, { actor: actorOf(admin), action: "link.create", targetType: "item_supplier", targetId: `${input.matnr}/${input.lifnr}`, newValue: { inSap: false, newItem: !item }, requestId: requestId(event) });
  })();
  setResponseStatus(event, 201);
  return { ok: true };
});
