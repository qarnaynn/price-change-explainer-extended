import { defineEventHandler } from "h3";
import { getDb } from "../../db";
import { changePassword } from "../../services/users";
import { requestId, requireUser } from "../../utils/auth";
import { body } from "../../utils/http";
import { passwordChangeSchema } from "../../utils/schemas";

export default defineEventHandler(async (event) => {
  const user = requireUser(event, { allowPasswordChange: true });
  const input = await body(event, passwordChangeSchema);
  changePassword(getDb(), user, input.current, input.next, requestId(event));
  return { ok: true };
});
