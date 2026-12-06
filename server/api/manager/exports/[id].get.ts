import { defineEventHandler, getRouterParam, setHeader } from "h3";
import { getDb } from "../../../db";
import { readExport } from "../../../services/export";
import { requireCan } from "../../../utils/auth";
import { fail } from "../../../utils/errors";
import { idParam } from "../../../utils/schemas";

export default defineEventHandler((event) => {
  requireCan(event, "export.read");
  const id = idParam.safeParse(getRouterParam(event, "id"));
  if (!id.success) fail(404, "Export not found.");
  const file = readExport(getDb(), id.data);
  setHeader(event, "content-type", "text/csv; charset=utf-8");
  setHeader(event, "content-disposition", `attachment; filename="${file.filename}"`);
  return file.content;
});
