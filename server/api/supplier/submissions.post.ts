import { defineEventHandler, setResponseStatus } from "h3";
import { getDb } from "../../db";
import { createSubmission, presentSubmission } from "../../services/submissions";
import { requestId, requireCan } from "../../utils/auth";
import { body } from "../../utils/http";
import { submissionSchema } from "../../utils/schemas";

export default defineEventHandler(async (event) => {
  const user = requireCan(event, "submission.create");
  const input = await body(event, submissionSchema);
  const db = getDb();
  const { submission, duplicate } = createSubmission(db, user, input, requestId(event));
  setResponseStatus(event, duplicate ? 200 : 201);
  return { duplicate, submission: presentSubmission(db, submission) };
});
