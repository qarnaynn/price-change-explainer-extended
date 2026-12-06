import { defineEventHandler, setResponseStatus } from "h3";
import { getDb } from "../../db";
import { createExport } from "../../services/export";
import { requestId, requireCan } from "../../utils/auth";

export default defineEventHandler((event) => {
  const user = requireCan(event, "export.create");
  setResponseStatus(event, 201);
  return createExport(getDb(), user, requestId(event));
});
