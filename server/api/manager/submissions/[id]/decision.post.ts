import { defineEventHandler, getRouterParam } from "h3";
import { getDb } from "../../../../db";
import { decideSubmission, presentSubmission } from "../../../../services/submissions";
import { requestId, requireCan } from "../../../../utils/auth";
import { fail } from "../../../../utils/errors";
import { body } from "../../../../utils/http";
import { decisionSchema, idParam } from "../../../../utils/schemas";

export default defineEventHandler(async (event) => {
  const user = requireCan(event, "submission.decide");
  const id = idParam.safeParse(getRouterParam(event, "id"));
  if (!id.success) fail(404, "Submission not found.");
  const input = await body(event, decisionSchema);
  const db = getDb();
  return { submission: presentSubmission(db, decideSubmission(db, user, id.data, input.decision, input.note, requestId(event))) };
});
