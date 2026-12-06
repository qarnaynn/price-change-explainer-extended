import { defineEventHandler, getRouterParam } from "h3";
import { getDb } from "../../../../db";
import { presentSubmission, withdrawSubmission } from "../../../../services/submissions";
import { requestId, requireCan } from "../../../../utils/auth";
import { fail } from "../../../../utils/errors";
import { idParam } from "../../../../utils/schemas";

export default defineEventHandler((event) => {
  const user = requireCan(event, "submission.withdraw_own");
  const id = idParam.safeParse(getRouterParam(event, "id"));
  if (!id.success) fail(404, "Submission not found.");
  const db = getDb();
  return { submission: presentSubmission(db, withdrawSubmission(db, user, id.data, requestId(event))) };
});
