import { defineEventHandler } from "h3";
import { getDb } from "../../db";
import { listUsers } from "../../services/users";
import { requireCan } from "../../utils/auth";

export default defineEventHandler((event) => {
  requireCan(event, "user.manage");
  const db = getDb();
  const suppliers = db.prepare("SELECT lifnr, name, in_sap FROM suppliers ORDER BY name").all() as { lifnr: string; name: string; in_sap: number }[];
  return { users: listUsers(db), suppliers: suppliers.map((s) => ({ lifnr: s.lifnr, name: s.name, inSap: s.in_sap === 1 })) };
});
