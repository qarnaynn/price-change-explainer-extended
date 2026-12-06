import { defineEventHandler, setResponseStatus } from "h3";
import { getDb } from "../../db";
import { createUser } from "../../services/users";
import { actorOf, requestId, requireCan } from "../../utils/auth";
import { body } from "../../utils/http";
import { userCreateSchema } from "../../utils/schemas";

export default defineEventHandler(async (event) => {
  const admin = requireCan(event, "user.manage");
  const input = await body(event, userCreateSchema);
  const created = createUser(getDb(), actorOf(admin), input, requestId(event));
  setResponseStatus(event, 201);
  return { id: created.id, username: input.username, temporaryPassword: created.password };
});
