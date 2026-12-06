import { defineEventHandler, getRouterParam } from "h3";
import { z } from "zod";
import { getDb } from "../../../db";
import { resetPassword, setActive } from "../../../services/users";
import { requestId, requireCan } from "../../../utils/auth";
import { fail } from "../../../utils/errors";
import { body } from "../../../utils/http";
import { idParam } from "../../../utils/schemas";

const schema = z.object({ action: z.enum(["disable", "enable", "reset_password"]) });

export default defineEventHandler(async (event) => {
  const admin = requireCan(event, "user.manage");
  const id = idParam.safeParse(getRouterParam(event, "id"));
  if (!id.success) fail(404, "User not found.");
  const { action } = await body(event, schema);
  const db = getDb();
  if (action === "reset_password") return { temporaryPassword: resetPassword(db, admin, id.data, requestId(event)) };
  setActive(db, admin, id.data, action === "enable", requestId(event));
  return { ok: true };
});
