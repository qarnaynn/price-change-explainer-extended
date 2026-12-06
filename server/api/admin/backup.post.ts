import { defineEventHandler, setResponseStatus } from "h3";
import { getDb } from "../../db";
import { createBackup } from "../../services/backup";
import { audit } from "../../utils/audit";
import { actorOf, requestId, requireCan } from "../../utils/auth";

export default defineEventHandler(async (event) => {
  const admin = requireCan(event, "backup.create");
  const db = getDb();
  const made = await createBackup(db);
  audit(db, { actor: actorOf(admin), action: "backup.create", targetType: "backup", targetId: made.name, newValue: { bytes: made.bytes }, requestId: requestId(event) });
  setResponseStatus(event, 201);
  return made;
});
